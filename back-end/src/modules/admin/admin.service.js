const pool = require('../../config/database');
const httpError = require('../../utils/httpError');

// Giá trị lọc riêng của trang Người Dùng, không phải giá trị trong enum user_status
const DELETED_FILTER = 'DELETED';

/**
 * Danh sách tài khoản (không trả password_hash) kèm số tàu đang sở hữu.
 * Mọi bộ lọc đều tuỳ chọn: search khớp tên / SĐT / email.
 */
const listUsers = async ({ search, role, status }) => {
  const query = `
    SELECT
      u.id, u.full_name, u.phone, u.email, u.avatar_url, u.role, u.status,
      u.created_at, u.updated_at, u.deleted_at,
      COUNT(v.id)::int AS vessel_count
    FROM users u
    LEFT JOIN vessels v ON v.owner_id = u.id
    WHERE ($1::text IS NULL OR u.full_name ILIKE $1 OR u.phone ILIKE $1 OR u.email ILIKE $1)
      AND ($2::user_role IS NULL OR u.role = $2)
      AND ($3::user_status IS NULL OR u.status = $3)
      AND (u.deleted_at IS NOT NULL) = $4
    GROUP BY u.id
    ORDER BY u.created_at DESC
  `;
  const showDeleted = status === DELETED_FILTER;
  const values = [search ? `%${search}%` : null, role || null, showDeleted ? null : status || null, showDeleted];
  const result = await pool.query(query, values);
  return result.rows;
};

// Chỉ cập nhật field được truyền (role / status), field còn lại giữ nguyên
const updateUser = async (userId, { role, status }) => {
  const result = await pool.query(
    `UPDATE users
     SET role = COALESCE($1::user_role, role),
         status = COALESCE($2::user_status, status),
         updated_at = NOW()
     WHERE id = $3 AND deleted_at IS NULL
     RETURNING id, full_name, phone, email, role, status, updated_at`,
    [role || null, status || null, userId]
  );
  return result.rows[0] || null;
};

const findActiveUser = async (userId) => {
  const result = await pool.query(
    'SELECT id, full_name, phone, role, status FROM users WHERE id = $1 AND deleted_at IS NULL',
    [userId]
  );
  return result.rows[0] || null;
};

/** Kiểm tra trước khi xóa mềm; trả về tài khoản nếu được phép xóa. */
const assertUserDeletable = async (userId, adminId) => {
  if (userId === adminId) throw httpError(400, 'Không thể tự xóa tài khoản của chính mình');
  const user = await findActiveUser(userId);
  if (!user) throw httpError(404, 'Không tìm thấy người dùng');
  if (user.role === 'ADMIN') throw httpError(409, 'Không thể xóa tài khoản quản trị viên. Hãy đổi vai trò trước');
  await assertNoOpenOrders(pool, userId);
  return user;
};

const assertNoOpenOrders = async (db, userId) => {
  const result = await db.query(
    `SELECT COUNT(*)::int AS count FROM orders
     WHERE (buyer_id = $1 OR seller_id = $1) AND status IN ('PENDING', 'CONFIRMED', 'IN_TRANSIT')`,
    [userId]
  );
  const { count } = result.rows[0];
  if (count > 0) throw httpError(409, `Tài khoản còn ${count} đơn hàng chưa hoàn tất. Hãy xử lý hoặc hủy các đơn này trước khi xóa`);
};

/**
 * Xóa mềm: giữ đơn hàng và tin nhắn, rút tàu và mẻ đang bán khỏi hệ thống.
 * Khóa theo thứ tự chào giá -> mẻ cá -> tài khoản, giống luồng chốt giá và Mua ngay, để không deadlock.
 */
const deleteUser = async (userId, adminId) => {
  await assertUserDeletable(userId, adminId);

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query(
      `UPDATE offers SET status = 'CANCELLED', responded_at = NOW()
       WHERE (buyer_id = $1 OR seller_id = $1) AND status = 'PENDING'`,
      [userId]
    );
    await client.query(
      `UPDATE seafood_batches SET status = 'EXPIRED', updated_at = NOW()
       WHERE status = 'AVAILABLE' AND vessel_id IN (SELECT id FROM vessels WHERE owner_id = $1)`,
      [userId]
    );
    // FOR UPDATE chặn cả khóa ngoại của đơn đang được tạo đồng thời (UPDATE thường thì không)
    await client.query('SELECT id FROM users WHERE id = $1 FOR UPDATE', [userId]);
    const deleted = await client.query(
      `UPDATE users SET deleted_at = NOW(), updated_at = NOW()
       WHERE id = $1 AND deleted_at IS NULL AND role <> 'ADMIN'
       RETURNING id, full_name, phone, role, status, deleted_at`,
      [userId]
    );
    if (!deleted.rows[0]) throw httpError(409, 'Tài khoản vừa được thay đổi, hãy tải lại danh sách');
    // Kiểm tra lại sau khi khóa: đơn vừa tạo đồng thời cũng chặn việc xóa
    await assertNoOpenOrders(client, userId);
    await client.query("UPDATE vessels SET status = 'INACTIVE', updated_at = NOW() WHERE owner_id = $1", [userId]);
    await client.query('COMMIT');
    return deleted.rows[0];
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
};

// Chỉ mở lại tài khoản; tàu và mẻ cá phải bật lại bằng tay
const restoreUser = async (userId) => {
  const result = await pool.query(
    `UPDATE users SET deleted_at = NULL, updated_at = NOW()
     WHERE id = $1 AND deleted_at IS NOT NULL
     RETURNING id, full_name, phone, role, status, deleted_at`,
    [userId]
  );
  if (!result.rows[0]) throw httpError(404, 'Không tìm thấy tài khoản đã xóa');
  return result.rows[0];
};

// table/column là hằng số nội bộ (không lấy từ request) nên ghép chuỗi an toàn
const countBy = async (table, column, whereClause = '', params = []) => {
  const query = `SELECT ${column} AS key, COUNT(*)::int AS count FROM ${table} ${whereClause ? 'WHERE ' + whereClause : ''} GROUP BY ${column}`;
  const result = await pool.query(query, params);
  return Object.fromEntries(result.rows.map(row => [row.key, row.count]));
};

const PERIOD_CONDITIONS = {
  today: (field) => `${field} >= CURRENT_DATE`,
  '7days': (field) => `${field} >= NOW() - INTERVAL '7 days'`,
  '30days': (field) => `${field} >= NOW() - INTERVAL '30 days'`
};

/**
 * Điều kiện lọc thời gian cho cột `field` (hằng số nội bộ, không lấy từ request).
 * Khoảng ngày (startDate/endDate dạng YYYY-MM-DD, đã validate ở route) được ưu tiên
 * hơn period; endDate tính trọn ngày nên dùng `< endDate + 1 ngày`.
 */
const buildDateFilter = (field, { period = 'all', startDate, endDate } = {}) => {
  const conditions = [];
  const params = [];

  if (startDate) {
    params.push(startDate);
    conditions.push(`${field} >= $${params.length}::date`);
  }
  if (endDate) {
    params.push(endDate);
    conditions.push(`${field} < $${params.length}::date + INTERVAL '1 day'`);
  }
  if (!startDate && !endDate && PERIOD_CONDITIONS[period]) {
    conditions.push(PERIOD_CONDITIONS[period](field));
  }

  const whereSql = conditions.join(' AND ');
  return { whereSql, andSql: whereSql && ` AND ${whereSql}`, params };
};

/**
 * Số liệu tổng quan cho trang Thống Kê của web admin.
 * Giá trị giao dịch bỏ qua đơn CANCELLED / REJECTED.
 * Lọc theo period ('all' | 'today' | '7days' | '30days') hoặc startDate / endDate.
 * Số liệu người dùng và tàu luôn là toàn bộ, không lọc theo thời gian.
 */
const getStats = async (filters = {}) => {
  const period = filters.period || 'all';
  const dateFilter = buildDateFilter('created_at', filters);
  const { andSql, params } = dateFilter;

  const revenueQuery = `
    SELECT COALESCE(SUM(total_amount), 0)::float AS total_value, COUNT(*)::int AS order_count
    FROM orders
    WHERE status NOT IN ('CANCELLED', 'REJECTED') ${andSql}
  `;

  const batchDateFilter = buildDateFilter('b.created_at', filters);
  const speciesVolumeQuery = `
    SELECT s.name_vi AS species, SUM(b.quantity_kg)::float AS total_kg, COUNT(*)::int AS batch_count
    FROM seafood_batches b
    JOIN seafood_species s ON s.id = b.species_id
    ${batchDateFilter.whereSql && `WHERE ${batchDateFilter.whereSql}`}
    GROUP BY s.name_vi
    ORDER BY total_kg DESC
  `;

  // Kỳ ngắn (hôm nay / 7 ngày) gom theo ngày, còn lại gom theo tháng
  const isDailyTrend = period === 'today' || period === '7days';
  const bucket = isDailyTrend ? 'day' : 'month';
  const bucketLabel = isDailyTrend ? 'DD/MM' : 'YYYY-MM';
  const trendQuery = `
    SELECT to_char(date_trunc('${bucket}', created_at), '${bucketLabel}') AS month,
           COUNT(*)::int AS order_count,
           COALESCE(SUM(total_amount), 0)::float AS total_value
    FROM orders
    WHERE status NOT IN ('CANCELLED', 'REJECTED') ${andSql}
    GROUP BY 1, date_trunc('${bucket}', created_at)
    ORDER BY date_trunc('${bucket}', created_at) ASC
  `;

  const [
    usersByRole,
    usersByStatus,
    vesselsByStatus,
    batchesByStatus,
    ordersByStatus,
    revenue,
    speciesVolume,
    monthlyOrders
  ] = await Promise.all([
    countBy('users', 'role', 'deleted_at IS NULL'),
    countBy('users', 'status', 'deleted_at IS NULL'),
    countBy('vessels', 'status'),
    countBy('seafood_batches', 'status', dateFilter.whereSql, params),
    countBy('orders', 'status', dateFilter.whereSql, params),
    pool.query(revenueQuery, params),
    pool.query(speciesVolumeQuery, batchDateFilter.params),
    pool.query(trendQuery, params)
  ]);

  return {
    period,
    users: { by_role: usersByRole, by_status: usersByStatus },
    vessels: { by_status: vesselsByStatus },
    batches: { by_status: batchesByStatus },
    orders: { by_status: ordersByStatus, ...revenue.rows[0] },
    species_volume: speciesVolume.rows,
    monthly_orders: monthlyOrders.rows
  };
};

module.exports = { listUsers, updateUser, findActiveUser, assertUserDeletable, deleteUser, restoreUser, getStats };
