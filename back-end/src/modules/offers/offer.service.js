const pool = require('../../config/database');
const orderService = require('../orders/order.service');
const httpError = require('../../utils/httpError');

const OFFER_CLOSED_MESSAGE = 'Đề xuất này đã được xử lý hoặc đã hết hạn';

const assertBatchOpen = (batch, quantityKg) => {
  if (batch.status !== 'AVAILABLE') {
    throw httpError(409, 'Mẻ cá này đã được người khác mua hoặc đang được giữ chờ thanh toán');
  }
  // Chỉ bán cả mẻ, giống "Mua ngay"
  if (Number(quantityKg) !== Number(batch.quantity_kg)) {
    throw httpError(400, `Chỉ bán cả mẻ ${Number(batch.quantity_kg)} kg. Hãy mở lại mẻ cá từ Chợ để thương lượng đúng khối lượng`);
  }
};

/** Mẻ cá phải tồn tại, thuộc đúng người bán, còn trên chợ và được chào mua cả mẻ. */
const assertBatchCanBeOffered = async ({ batchId, sellerId, quantityKg }) => {
  const result = await pool.query(
    `SELECT b.status, b.quantity_kg, v.owner_id
     FROM seafood_batches b JOIN vessels v ON v.id = b.vessel_id
     WHERE b.id = $1`,
    [batchId]
  );
  const batch = result.rows[0];
  if (!batch) throw httpError(404, 'Không tìm thấy mẻ cá');
  if (batch.owner_id !== sellerId) throw httpError(403, 'Người bán không phải chủ của mẻ cá này');
  assertBatchOpen(batch, quantityKg);
};

/**
 * Tạo offer (đề xuất giá) trong cuộc thương lượng.
 * Người mua (buyer) đề xuất giá cho listing của người bán (seller).
 */
const createOffer = async ({ conversationId, listingId, buyerId, sellerId, quantity_kg, price_per_kg, message, parentOfferId }) => {
  const result = await pool.query(
    `INSERT INTO offers (conversation_id, listing_id, buyer_id, seller_id, quantity_kg, price_per_kg, message, parent_offer_id, expires_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, NOW() + INTERVAL '24 hours')
     RETURNING *`,
    [conversationId, listingId, buyerId, sellerId, quantity_kg, price_per_kg, message || null, parentOfferId || null]
  );
  return result.rows[0];
};

/**
 * Chấp nhận offer, hủy các offer PENDING khác và sinh đơn hàng trong CÙNG transaction:
 * không tạo được đơn thì offer vẫn giữ nguyên PENDING.
 */
const acceptOffer = async (offerId) => {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    // Khóa hội thoại trước để 2 offer cùng hội thoại được chấp nhận đồng thời không deadlock
    await client.query(
      'SELECT id FROM conversations WHERE id = (SELECT conversation_id FROM offers WHERE id = $1) FOR UPDATE',
      [offerId]
    );

    const updated = await client.query(
      `UPDATE offers SET status = 'ACCEPTED', responded_at = NOW()
       WHERE id = $1 AND status = 'PENDING' AND (expires_at IS NULL OR expires_at > NOW())
       RETURNING *`,
      [offerId]
    );
    const offer = updated.rows[0];
    if (!offer) throw httpError(409, OFFER_CLOSED_MESSAGE);

    // Hủy các offer PENDING khác trong cùng conversation
    await client.query(
      `UPDATE offers SET status = 'EXPIRED', responded_at = NOW()
       WHERE conversation_id = $1 AND id <> $2 AND status = 'PENDING'`,
      [offer.conversation_id, offerId]
    );

    const order = await orderService.createOrderFromOffer(client, offer);

    await client.query('COMMIT');
    return { offer, order };
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
};

/**
 * Từ chối offer
 */
const rejectOffer = async (offerId) => {
  const result = await pool.query(
    `UPDATE offers SET status = 'REJECTED', responded_at = NOW()
     WHERE id = $1 AND status = 'PENDING'
     RETURNING *`,
    [offerId]
  );
  if (!result.rows[0]) throw httpError(409, OFFER_CLOSED_MESSAGE);
  return result.rows[0];
};

/**
 * Trả giá (counter) → reject offer cũ, tạo offer mới với giá mới
 */
const counterOffer = async (originalOfferId, { price_per_kg, quantity_kg, message }) => {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    // Reject offer cũ
    const old = await client.query(
      `UPDATE offers SET status = 'COUNTERED', responded_at = NOW()
       WHERE id = $1 AND status = 'PENDING' AND (expires_at IS NULL OR expires_at > NOW())
       RETURNING *`,
      [originalOfferId]
    );
    const oldOffer = old.rows[0];
    if (!oldOffer) throw httpError(409, OFFER_CLOSED_MESSAGE);

    const batchResult = await client.query(
      'SELECT b.status, b.quantity_kg FROM seafood_listings l JOIN seafood_batches b ON b.id = l.batch_id WHERE l.id = $1',
      [oldOffer.listing_id]
    );
    assertBatchOpen(batchResult.rows[0], quantity_kg || oldOffer.quantity_kg);

    // buyer/seller giữ nguyên; người đưa ra giá mới suy từ chuỗi parent_offer_id (xem getOfferById)
    const newOffer = await client.query(
      `INSERT INTO offers (conversation_id, listing_id, buyer_id, seller_id, quantity_kg, price_per_kg, message, parent_offer_id, expires_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, NOW() + INTERVAL '24 hours')
       RETURNING *`,
      [
        oldOffer.conversation_id, oldOffer.listing_id,
        oldOffer.buyer_id, oldOffer.seller_id,
        quantity_kg || oldOffer.quantity_kg,
        price_per_kg,
        message || null,
        originalOfferId
      ]
    );

    await client.query('COMMIT');
    return newOffer.rows[0];
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
};

/**
 * Lấy thông tin 1 offer (kèm tên loài cá và người đưa ra mức giá đó).
 * Offer gốc luôn do người mua gửi và chỉ bên nhận mới được trả giá, nên hai bên luân phiên
 * theo chuỗi parent_offer_id: độ sâu chẵn là người mua, lẻ là người bán.
 */
const getOfferById = async (offerId) => {
  const result = await pool.query(
    `WITH RECURSIVE chain AS (
       SELECT id, parent_offer_id, 0 AS depth FROM offers WHERE id = $1
       UNION ALL
       SELECT p.id, p.parent_offer_id, c.depth + 1 FROM offers p JOIN chain c ON p.id = c.parent_offer_id
     )
     SELECT o.*, COALESCE(b.species_detail_name, s.name_vi) AS species_name,
            CASE WHEN (SELECT MAX(depth) FROM chain) % 2 = 0 THEN o.buyer_id ELSE o.seller_id END AS proposer_id
     FROM offers o
     JOIN seafood_listings l ON o.listing_id = l.id
     JOIN seafood_batches b ON l.batch_id = b.id
     JOIN seafood_species s ON b.species_id = s.id
     WHERE o.id = $1`,
    [offerId]
  );
  return result.rows[0];
};

/**
 * Lấy tất cả offers trong 1 conversation
 */
const getOffersByConversation = async (conversationId) => {
  const result = await pool.query(
    `SELECT o.*, COALESCE(b.species_detail_name, s.name_vi) AS species_name
     FROM offers o
     JOIN seafood_listings l ON o.listing_id = l.id
     JOIN seafood_batches b ON l.batch_id = b.id
     JOIN seafood_species s ON b.species_id = s.id
     WHERE o.conversation_id = $1
     ORDER BY o.created_at DESC`,
    [conversationId]
  );
  return result.rows;
};

module.exports = {
  assertBatchCanBeOffered,
  createOffer,
  acceptOffer,
  rejectOffer,
  counterOffer,
  getOfferById,
  getOffersByConversation
};
