const pool = require('../../config/database');
const env = require('../../config/env');

const httpError = require('../../utils/httpError');

/**
 * Tạo đơn hàng từ 1 offer đã ACCEPTED, chạy trong transaction của nơi gọi (client).
 * Tự động tạo order + order_item + cập nhật batch status = SOLD.
 */
const createOrderFromOffer = async (client, offer) => {
  // Lấy listing info
  const listingResult = await client.query(
    'SELECT * FROM seafood_listings WHERE id = $1',
    [offer.listing_id]
  );
  const listing = listingResult.rows[0];
  if (!listing) throw httpError(404, 'Listing không tồn tại');

  // Mẻ cá phải còn trên chợ (chưa bị "Mua ngay" giữ hoặc đã bán) và đúng chủ
  const batchResult = await client.query(
    `SELECT b.status, b.quantity_kg, v.owner_id
     FROM seafood_batches b JOIN vessels v ON v.id = b.vessel_id
     WHERE b.id = $1 FOR UPDATE OF b`,
    [listing.batch_id]
  );
  const batch = batchResult.rows[0];
  if (batch?.status !== 'AVAILABLE') {
    throw httpError(409, 'Mẻ cá này đã được người khác mua hoặc đang được giữ chờ thanh toán');
  }
  if (batch.owner_id !== offer.seller_id) throw httpError(403, 'Người bán không phải chủ của mẻ cá này');
  if (Number(offer.quantity_kg) !== Number(batch.quantity_kg)) {
    throw httpError(409, 'Khối lượng thỏa thuận không khớp mẻ cá (chỉ bán cả mẻ). Hãy gửi đề xuất mới');
  }

  const totalAmount = parseFloat(offer.quantity_kg) * parseFloat(offer.price_per_kg);

  // Tạo order
  const orderResult = await client.query(
    `INSERT INTO orders (buyer_id, seller_id, total_amount, status, accepted_offer_id, note)
     VALUES ($1, $2, $3, 'CONFIRMED', $4, $5)
     RETURNING *`,
    [offer.buyer_id, offer.seller_id, totalAmount, offer.id, `Thỏa thuận giá qua chat`]
  );
  const order = orderResult.rows[0];

  // Tạo order item
  await client.query(
    `INSERT INTO order_items (order_id, listing_id, quantity_kg, price_per_kg)
     VALUES ($1, $2, $3, $4)`,
    [order.id, offer.listing_id, offer.quantity_kg, offer.price_per_kg]
  );

  // Cập nhật listing status = SOLD
  await client.query(
    `UPDATE seafood_listings SET status = 'SOLD', updated_at = NOW() WHERE id = $1`,
    [offer.listing_id]
  );

  // Cập nhật batch status = SOLD
  await client.query(
    `UPDATE seafood_batches SET status = 'SOLD', updated_at = NOW() WHERE id = $1`,
    [listing.batch_id]
  );

  // Cập nhật conversation gắn order_id
  await client.query(
    `UPDATE conversations SET order_id = $1, updated_at = NOW() WHERE id = $2`,
    [order.id, offer.conversation_id]
  );

  return order;
};

/**
 * Lấy danh sách đơn hàng của 1 user (cả mua lẫn bán).
 * userId = null -> toàn bộ đơn trong hệ thống (ADMIN).
 */
const getOrdersByUser = async (userId) => {
  const result = await pool.query(
    `SELECT 
       o.id, o.total_amount, o.status, o.created_at, o.note, o.accepted_offer_id,
       o.purchase_type, o.hold_expires_at,
       EXISTS (SELECT 1 FROM payments p WHERE p.order_id = o.id AND p.status = 'PAID') AS is_paid,
       (
         SELECT json_build_object(
           'id', p.id,
           'amount', p.amount,
           'payment_method', p.payment_method,
           'status', p.status,
           'transaction_code', p.transaction_code,
           'gateway_txn_no', p.gateway_txn_no,
           'bank_code', p.bank_code,
           'response_code', p.response_code,
           'txn_status', p.txn_status,
           'vnp_create_date', p.vnp_create_date,
           'paid_at', p.paid_at,
           'seller_confirmed_at', p.seller_confirmed_at,
           'created_at', p.created_at
         )
         FROM payments p
         WHERE p.order_id = o.id
         ORDER BY (p.status = 'PAID') DESC, p.created_at DESC
         LIMIT 1
       ) AS payment,
       json_build_object('id', buyer.id, 'full_name', buyer.full_name, 'phone', buyer.phone) AS buyer,
       json_build_object('id', seller.id, 'full_name', seller.full_name, 'phone', seller.phone) AS seller,
       json_agg(json_build_object(
         'listing_id', oi.listing_id,
         'quantity_kg', oi.quantity_kg,
         'price_per_kg', oi.price_per_kg,
         'subtotal', oi.subtotal,
         'species_name', COALESCE(b.species_detail_name, s.name_vi),
         'species_group', s.name_vi,
         'vessel_code', v.vessel_code,
         'vessel_name', v.vessel_name
       )) AS items
     FROM orders o
     JOIN users buyer ON o.buyer_id = buyer.id
     JOIN users seller ON o.seller_id = seller.id
     LEFT JOIN order_items oi ON oi.order_id = o.id
     LEFT JOIN seafood_listings l ON oi.listing_id = l.id
     LEFT JOIN seafood_batches b ON l.batch_id = b.id
     LEFT JOIN seafood_species s ON b.species_id = s.id
     LEFT JOIN vessels v ON b.vessel_id = v.id
     WHERE $1::uuid IS NULL OR o.buyer_id = $1 OR o.seller_id = $1
     GROUP BY o.id, buyer.id, seller.id
     ORDER BY o.created_at DESC`,
    [userId]
  );
  return result.rows;
};

const updateOrderStatus = async (orderId, status) => {
  if (status === 'CANCELLED' || status === 'REJECTED') {
    return closeOrder(orderId, { admin: true, status });
  }
  const result = await pool.query(
    `UPDATE orders SET status = $1, updated_at = NOW()
     WHERE id = $2 AND status NOT IN ('CANCELLED', 'REJECTED') RETURNING id, status, updated_at`,
    [status, orderId]
  );
  return result.rows[0] || null;
};

/**
 * "Mua ngay": mua CẢ MẺ theo giá niêm yết. Mẻ cá bị giữ (RESERVED) trong orderHoldMinutes phút
 * để người mua thanh toán; hết hạn mà chưa trả thì releaseExpiredHolds() trả mẻ cá về chợ.
 */
const createBuyNowOrder = async (batchId, buyerId) => {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    // Khoá mẻ cá: 2 người bấm Mua ngay cùng lúc thì chỉ 1 người được.
    const batchRes = await client.query(
      `SELECT b.id, b.status, b.quantity_kg, v.owner_id,
              COALESCE(b.species_detail_name, s.name_vi) AS species_name
       FROM seafood_batches b
       JOIN vessels v ON v.id = b.vessel_id
       JOIN seafood_species s ON s.id = b.species_id
       WHERE b.id = $1 FOR UPDATE OF b`,
      [batchId]
    );
    const batch = batchRes.rows[0];
    if (!batch) throw httpError(404, 'Không tìm thấy mẻ cá');
    if (batch.owner_id === buyerId) throw httpError(400, 'Bạn không thể mua mẻ cá của chính mình');
    if (batch.status !== 'AVAILABLE') {
      throw httpError(409, 'Mẻ cá này đã được người khác mua hoặc đang được giữ chờ thanh toán');
    }

    const listingRes = await client.query(
      'SELECT id, price_per_kg FROM seafood_listings WHERE batch_id = $1 ORDER BY created_at DESC LIMIT 1 FOR UPDATE',
      [batchId]
    );
    const listing = listingRes.rows[0];
    const pricePerKg = Number(listing?.price_per_kg || 0);
    if (!listing || !(pricePerKg > 0)) {
      throw httpError(409, 'Mẻ cá chưa có giá niêm yết. Hãy nhắn tin để thương lượng với người bán.');
    }

    const quantityKg = Number(batch.quantity_kg);
    const totalAmount = Math.round(quantityKg * pricePerKg); // VNPay chỉ nhận số nguyên VND
    const holdExpiresAt = new Date(Date.now() + env.orderHoldMinutes * 60 * 1000);

    const orderRes = await client.query(
      `INSERT INTO orders (buyer_id, seller_id, total_amount, status, purchase_type, hold_expires_at, note)
       VALUES ($1, $2, $3, 'CONFIRMED', 'BUY_NOW', $4, 'Mua ngay cả mẻ theo giá niêm yết')
       RETURNING *`,
      [buyerId, batch.owner_id, totalAmount, holdExpiresAt]
    );
    const order = orderRes.rows[0];

    await client.query(
      'INSERT INTO order_items (order_id, listing_id, quantity_kg, price_per_kg) VALUES ($1, $2, $3, $4)',
      [order.id, listing.id, quantityKg, pricePerKg]
    );
    await client.query(
      "UPDATE seafood_listings SET status = 'RESERVED', updated_at = NOW() WHERE id = $1",
      [listing.id]
    );
    await client.query(
      "UPDATE seafood_batches SET status = 'RESERVED', updated_at = NOW() WHERE id = $1",
      [batchId]
    );

    await client.query('COMMIT');
    return { ...order, quantity_kg: quantityKg, price_per_kg: pricePerKg, species_name: batch.species_name };
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
};

/**
 * Gọi trong transaction ngay khi đơn có khoản PAID (VNPay hoặc người bán xác nhận đã nhận tiền).
 * Đơn Mua ngay đang giữ hàng -> bán hẳn mẻ cá và bỏ hạn giữ. Đơn thương lượng: mẻ cá đã SOLD sẵn.
 */
const finalizePaidOrder = async (client, orderId) => {
  const res = await client.query(
    'UPDATE orders SET hold_expires_at = NULL, updated_at = NOW() WHERE id = $1 AND hold_expires_at IS NOT NULL RETURNING id',
    [orderId]
  );
  if (res.rowCount === 0) return;
  await client.query(
    `UPDATE seafood_listings SET status = 'SOLD', updated_at = NOW()
     WHERE id IN (SELECT listing_id FROM order_items WHERE order_id = $1)`,
    [orderId]
  );
  await client.query(
    `UPDATE seafood_batches SET status = 'SOLD', updated_at = NOW()
     WHERE id IN (SELECT l.batch_id FROM order_items oi JOIN seafood_listings l ON l.id = oi.listing_id
                  WHERE oi.order_id = $1)`,
    [orderId]
  );
};

// Chờ thêm sau khi link VNPay hết hạn để IPN đến muộn vẫn kịp ghi nhận trước khi huỷ đơn.
const IPN_GRACE_MINUTES = 5;

// Khóa đơn trước, giống luồng tạo link VNPay và xác nhận nhận tiền.
// Đọc lại payments sau khi lấy khóa để thấy cả khoản vừa được ghi nhận.
const closeOrder = async (orderId, { userId, admin = false, expired = false, status = 'CANCELLED' }) => {
  if (!/^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i.test(orderId)) {
    throw httpError(400, 'Mã đơn hàng không hợp lệ');
  }
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const { rows: [order] } = await client.query(
      `SELECT id, buyer_id, seller_id, status, purchase_type FROM orders WHERE id = $1
       ${expired ? "AND hold_expires_at < NOW() AND status = 'CONFIRMED' FOR UPDATE SKIP LOCKED" : 'FOR UPDATE'}`,
      [orderId]
    );
    if (expired && !order) {
      await client.query('ROLLBACK');
      return null;
    }
    if (!order) throw httpError(404, 'Không tìm thấy đơn hàng');
    let actor;
    if (expired) actor = 'system';
    else if (admin) actor = 'admin';
    else if (userId === order.buyer_id) actor = 'buyer';
    else if (userId === order.seller_id) actor = 'seller';
    else throw httpError(403, 'Bạn không tham gia giao dịch này');
    if (!['PENDING', 'CONFIRMED'].includes(order.status)) {
      throw httpError(409, 'Đơn đã đóng hoặc đã giao cho bên vận chuyển. Vui lòng tải lại giao dịch.');
    }
    const payment = await client.query(
      `SELECT status FROM payments WHERE order_id = $1
       AND (status IN ('PAID', 'REFUNDED') OR
         (status = 'PENDING' AND (expires_at IS NULL OR expires_at > NOW() - make_interval(mins => $2))))
       ORDER BY (status = 'PENDING') LIMIT 1`,
      [orderId, IPN_GRACE_MINUTES]
    );
    if (expired && payment.rowCount) {
      await client.query('ROLLBACK');
      return null;
    }
    if (payment.rows[0]?.status === 'PENDING') {
      throw httpError(409, 'Đang chờ VNPay xác nhận. Hãy hủy trên trang VNPay rồi thử lại, hoặc chờ 5 phút sau khi liên kết hết hạn.');
    }
    if (payment.rowCount) throw httpError(409, 'Đơn đã ghi nhận thanh toán, không thể hủy.');

    const label = { buyer: 'Người mua', seller: 'Người bán', admin: 'Quản trị viên' }[actor];
    const note = expired ? 'Hết thời gian giữ hàng, chưa thanh toán'
      : status === 'REJECTED' ? 'Đơn bị từ chối' : `${label} đã hủy giao dịch`;
    const result = await client.query(
      `UPDATE orders SET status = $2, hold_expires_at = NULL, note = $3, updated_at = NOW()
       WHERE id = $1 RETURNING id, status, updated_at`,
      [orderId, status, note]
    );
    await releaseInventory(client, order);
    if (admin || expired) {
      await client.query(
        `INSERT INTO notifications (user_id, title, content, notification_type, reference_id)
         SELECT uid, $1, 'Mẻ cá đã quay lại chợ.', 'ORDER', $2 FROM unnest($3::uuid[]) AS uid`,
        [note, orderId, expired ? [order.buyer_id] : [order.buyer_id, order.seller_id]]
      );
    }
    await client.query('COMMIT');
    return { ...result.rows[0], cancelled_by: actor };
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
};

const cancelOrder = (orderId, userId) => closeOrder(orderId, { userId });

// Chốt giá qua chat đánh dấu SOLD ngay, còn Mua ngay chỉ đánh dấu RESERVED.
// Một đơn cũ không được mở bán lại mẻ đang thuộc giao dịch khác.
const releaseInventory = async (client, order) => {
  const expected = order.purchase_type === 'BUY_NOW' ? 'RESERVED' : 'SOLD';
  const items = await client.query(
    `SELECT l.id, l.batch_id FROM order_items i JOIN seafood_listings l ON l.id = i.listing_id
     WHERE i.order_id = $1`, [order.id]
  );
  if (!items.rowCount) return;
  const batches = await client.query(
    `UPDATE seafood_batches b SET status = 'AVAILABLE', updated_at = NOW()
     WHERE b.id = ANY($1::uuid[]) AND b.status = $2
       AND NOT EXISTS (
         SELECT 1 FROM seafood_listings l JOIN order_items i ON i.listing_id = l.id
         JOIN orders o ON o.id = i.order_id
         WHERE l.batch_id = b.id AND o.id <> $3 AND o.status NOT IN ('CANCELLED', 'REJECTED')
       )`, [items.rows.map(i => i.batch_id), expected, order.id]
  );
  const listings = await client.query(
    `UPDATE seafood_listings SET status = 'PUBLISHED', updated_at = NOW()
     WHERE id = ANY($1::uuid[]) AND status = $2`, [items.rows.map(i => i.id), expected]
  );
  if (batches.rowCount !== items.rowCount || listings.rowCount !== items.rowCount) {
    throw httpError(409, 'Trạng thái mẻ cá đã thay đổi. Không thể tự động trả hàng về chợ.');
  }
};

/**
 * Huỷ các đơn Mua ngay quá hạn giữ hàng mà chưa thanh toán, trả mẻ cá về chợ.
 * Không huỷ khi còn link VNPay đang hiệu lực (cộng thời gian chờ IPN).
 */
const releaseExpiredHolds = async () => {
  const expired = await pool.query(
    "SELECT id FROM orders WHERE hold_expires_at < NOW() AND status = 'CONFIRMED'"
  );
  // Mỗi đơn một transaction để lỗi dữ liệu của một mẻ không giữ lại các mẻ khác.
  const released = [];
  for (const { id } of expired.rows) {
    try {
      const order = await closeOrder(id, { expired: true });
      if (order) released.push(order);
    } catch (error) {
      console.error('[ORDER] Không thể nhả đơn', id, error.message);
    }
  }
  return released;
};

module.exports = {
  createOrderFromOffer,
  getOrdersByUser,
  updateOrderStatus,
  cancelOrder,
  createBuyNowOrder,
  finalizePaidOrder,
  releaseExpiredHolds,
};
