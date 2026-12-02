const jwt = require('jsonwebtoken');
const env = require('../config/env');
const pool = require('../config/database');

const unauthorized = (res, message) => res.status(401).json({ status: 401, message });

const decodeToken = (token) => {
  try {
    return jwt.verify(token, env.jwtSecret);
  } catch {
    return null;
  }
};

const authMiddleware = async (req, res, next) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return unauthorized(res, 'Không tìm thấy Token xác thực (Unauthorized)');
  }

  const decoded = decodeToken(authHeader.split(' ')[1]);
  if (!decoded) return unauthorized(res, 'Token không hợp lệ hoặc đã hết hạn (Unauthorized)');

  try {
    // Đọc DB mỗi request để khóa, xóa, đổi vai trò có hiệu lực ngay, không chờ token hết hạn (30 ngày)
    const result = await pool.query('SELECT role, status, deleted_at FROM users WHERE id = $1', [decoded.id]);
    const user = result.rows[0];
    if (!user || user.deleted_at || user.status !== 'ACTIVE') {
      return unauthorized(res, 'Tài khoản không còn hoạt động. Vui lòng liên hệ quản trị viên');
    }

    // Đính kèm thông tin user vào request để các middleware/controller sau sử dụng
    req.user = { ...decoded, role: user.role };
  } catch (error) {
    return next(error);
  }
  next();
};

module.exports = authMiddleware;
