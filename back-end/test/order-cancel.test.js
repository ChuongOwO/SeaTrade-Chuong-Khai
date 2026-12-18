const test = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { once } = require('node:events');
const express = require('express');
const jwt = require('jsonwebtoken');

// RUN_ORDER_DB_TESTS=1 node --test test/order-cancel.test.js
// Dùng PostgreSQL local đã migrate. Chỉ tạo bản sao bảng rỗng trong schema riêng.
test('Hủy đơn và trả mẻ cá về chợ', { skip: process.env.RUN_ORDER_DB_TESTS !== '1' }, async t => {
  const env = require('../src/config/env');
  assert.ok(['localhost', '127.0.0.1'].includes(new URL(env.dbUrl).hostname));
  env.jwtSecret = randomUUID();
  const pool = require('../src/config/database');
  const schema = 'cancel_test_' + randomUUID().replaceAll('-', '');
  pool.options.options = '-c search_path=' + schema;
  await pool.query('CREATE SCHEMA ' + schema);
  t.after(async () => {
    try { await pool.query('DROP SCHEMA ' + schema + ' CASCADE'); }
    finally { await pool.end(); }
  });
  const tables = ['orders', 'order_items', 'payments', 'seafood_batches', 'seafood_listings',
    'users', 'vessels', 'seafood_species', 'offers', 'conversations', 'messages', 'notifications'];
  for (const table of tables) {
    await pool.query(`CREATE TABLE ${schema}.${table} (LIKE public.${table} INCLUDING ALL)`);
  }
  const service = require('../src/modules/orders/order.service');
  const payments = require('../src/modules/payments/payment.service');
  const app = express();
  app.use('/api/orders', require('../src/modules/orders/order.routes'));
  app.use((err, req, res, next) => res.status(err.statusCode || 500).json({ message: err.message }));
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.close());
  const [buyer, seller, stranger, vessel, species] = Array.from({ length: 5 }, () => randomUUID());
  await pool.query("INSERT INTO users(id,full_name,password_hash) SELECT id,'Test','-' FROM unnest($1::uuid[]) id", [[buyer, seller, stranger]]);
  await pool.query("INSERT INTO vessels(id,owner_id,vessel_name,vessel_code) VALUES($1,$2,'Test','T')", [vessel, seller]);
  await pool.query("INSERT INTO seafood_species(id,name_vi) VALUES($1,'Cá')", [species]);
  const cancel = async (id, user) => {
    const url = `http://127.0.0.1:${server.address().port}/api/orders/${id}/cancel`;
    const headers = user ? { Authorization: 'Bearer ' + jwt.sign({ id: user }, env.jwtSecret) } : {};
    const response = await fetch(url, { method: 'POST', headers });
    if (response.status >= 500) assert.fail(await response.text());
    return response.status;
  };
  const create = async (negotiated = false) => {
    const batch = randomUUID(), listing = randomUUID();
    await pool.query('INSERT INTO seafood_batches(id,vessel_id,species_id,quantity_kg) VALUES($1,$2,$3,2)', [batch, vessel, species]);
    await pool.query(`INSERT INTO seafood_listings(id,batch_id,seller_id,title,price_per_kg,quantity_available,status)
      VALUES($1,$2,$3,'Test',10000,2,'PUBLISHED')`, [listing, batch, seller]);
    if (!negotiated) return service.createBuyNowOrder(batch, buyer);
    const chat = await require('../src/modules/chat/chat.service').findOrCreateConversation(buyer, seller);
    const offers = require('../src/modules/offers/offer.service');
    const offer = await offers.createOffer({ conversationId: chat.id, listingId: listing, buyerId: buyer,
      sellerId: seller, quantity_kg: 2, price_per_kg: 9000 });
    return (await offers.acceptOffer(offer.id)).order;
  };
  const state = async id => (await pool.query(
    `SELECT o.status, l.status AS listing, b.status AS batch, o.hold_expires_at AS hold
     FROM orders o JOIN order_items i ON i.order_id=o.id JOIN seafood_listings l ON l.id=i.listing_id
     JOIN seafood_batches b ON b.id=l.batch_id WHERE o.id=$1`, [id])).rows[0];
  const released = { status: 'CANCELLED', listing: 'PUBLISHED', batch: 'AVAILABLE', hold: null };

  await t.test('Người mua hủy Mua ngay, thông báo cho người bán, chặn hủy lặp và người ngoài', async () => {
    const { id } = await create();
    assert.equal(await cancel(id), 401);
    assert.equal(await cancel(id, stranger), 403);
    assert.equal(await cancel('bad-id', buyer), 400);
    assert.equal(await cancel(randomUUID(), buyer), 404);
    assert.equal(await cancel(id, buyer), 200);
    assert.deepEqual(await state(id), released);
    assert.equal(await cancel(id, seller), 409);
    const notifications = await pool.query('SELECT user_id,content FROM notifications');
    assert.equal(notifications.rowCount, 1);
    assert.equal(notifications.rows[0].user_id, seller);
    assert.match(notifications.rows[0].content, /Người mua đã hủy/);
  });
  await t.test('Người bán hủy đơn đã chốt giá, cho phép bán lại', async () => {
    const { id } = await create(true);
    assert.equal((await state(id)).batch, 'SOLD');
    assert.equal(await cancel(id, seller), 200);
    assert.deepEqual(await state(id), released);
    const { rows: [item] } = await pool.query(
      'SELECT batch_id FROM seafood_listings l JOIN order_items i ON l.id=i.listing_id WHERE i.order_id=$1', [id]);
    const next = await service.createBuyNowOrder(item.batch_id, stranger);
    assert.equal(await cancel(id, buyer), 409);
    assert.equal((await state(next.id)).batch, 'RESERVED');
    assert.equal(await cancel(next.id, stranger), 200);
    assert.deepEqual(await state(next.id), released);
  });
  await t.test('Chặn link VNPay đang chờ và thời gian chờ IPN, cho hủy sau khi thất bại', async () => {
    const { id } = await create();
    await pool.query(`INSERT INTO payments(order_id,amount,payment_method,expires_at)
      VALUES($1,20000,'VNPAY',now()+interval '2 minutes')`, [id]);
    assert.equal(await cancel(id, buyer), 409);
    await pool.query("UPDATE payments SET expires_at=now()-interval '2 minutes' WHERE order_id=$1", [id]);
    assert.equal(await cancel(id, seller), 409);
    await pool.query("UPDATE orders SET hold_expires_at=now()-interval '2 minutes' WHERE id=$1", [id]);
    assert.deepEqual(await service.releaseExpiredHolds(), []);
    assert.equal((await state(id)).batch, 'RESERVED');
    await pool.query("UPDATE payments SET status='FAILED' WHERE order_id=$1", [id]);
    assert.equal(await cancel(id, seller), 200);
    assert.deepEqual(await state(id), released);
  });
  await t.test('Không trả hàng sai khi tin đăng đã đổi trạng thái', async () => {
    const { id } = await create();
    await pool.query("UPDATE seafood_listings SET status='EXPIRED' WHERE id IN (SELECT listing_id FROM order_items WHERE order_id=$1)", [id]);
    assert.equal(await cancel(id, seller), 409);
    const current = await state(id);
    assert.equal(current.status, 'CONFIRMED');
    assert.equal(current.batch, 'RESERVED');
  });
  await t.test('Không hủy đơn đã trả tiền hoặc đang giao, kể cả qua quản trị', async () => {
    const { id } = await create();
    await payments.confirmReceived({ orderId: id, sellerId: seller, method: 'CASH' });
    assert.equal(await cancel(id, buyer), 409);
    await assert.rejects(service.updateOrderStatus(id, 'CANCELLED'), { statusCode: 409 });
    assert.equal((await state(id)).batch, 'SOLD');
    const shipping = await create(true);
    await service.updateOrderStatus(shipping.id, 'IN_TRANSIT');
    assert.equal(await cancel(shipping.id, seller), 409);
  });
  await t.test('Hủy qua quản trị và tự nhả hàng quá hạn', async () => {
    const a = await create(true), b = await create();
    await service.updateOrderStatus(a.id, 'CANCELLED');
    await pool.query("UPDATE orders SET hold_expires_at=now()-interval '1 minute' WHERE id=$1", [b.id]);
    await service.releaseExpiredHolds();
    assert.deepEqual(await state(a.id), released);
    assert.deepEqual(await state(b.id), released);
  });
  await t.test('Hủy và xác nhận tiền đồng thời chỉ một thao tác thành công', async () => {
    const { id } = await create();
    const results = await Promise.allSettled([service.cancelOrder(id, buyer),
      payments.confirmReceived({ orderId: id, sellerId: seller, method: 'CASH' })]);
    assert.equal(results.filter(x => x.status === 'fulfilled').length, 1);
    assert.equal(results.find(x => x.status === 'rejected').reason.statusCode, 409);
    if (results[0].status === 'fulfilled') assert.deepEqual(await state(id), released);
    else assert.equal((await state(id)).batch, 'SOLD');
  });
});
