const pool = require('../../config/database');

/**
 * Danh sách tài khoản (không trả password_hash) kèm số tàu đang sở hữu.
 * Mọi bộ lọc đều tuỳ chọn: search khớp tên / SĐT / email.
 */
const listUsers = async ({ search, role, status }) => {
  const query = `
    SELECT
      u.id, u.full_name, u.phone, u.email, u.avatar_url, u.role, u.status,
      u.created_at, u.updated_at,
      COUNT(v.id)::int AS vessel_count
    FROM users u
    LEFT JOIN vessels v ON v.owner_id = u.id
    WHERE ($1::text IS NULL OR u.full_name ILIKE $1 OR u.phone ILIKE $1 OR u.email ILIKE $1)
      AND ($2::user_role IS NULL OR u.role = $2)
      AND ($3::user_status IS NULL OR u.status = $3)
    GROUP BY u.id
    ORDER BY u.created_at DESC
  `;
  const values = [search ? `%${search}%` : null, role || null, status || null];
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
     WHERE id = $3
     RETURNING id, full_name, phone, email, role, status, updated_at`,
    [role || null, status || null, userId]
  );
  return result.rows[0] || null;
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
    countBy('users', 'role'),
    countBy('users', 'status'),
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

module.exports = { listUsers, updateUser, getStats };
