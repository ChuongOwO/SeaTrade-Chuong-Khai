const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const pool = require('../../config/database');
const env = require('../../config/env');

// Vai trò được phép TỰ chọn khi đăng ký công khai (RBAC). Trước đây `role`
// lấy thẳng từ req.body không kiểm tra gì -> ai cũng tự đăng ký được vai trò
// ADMIN. Muốn có tài khoản Admin thật, phải tự đổi cột `role` trực tiếp trong
// database, ví dụ: UPDATE users SET role = 'ADMIN' WHERE phone = '0912345678';
const PUBLIC_REGISTER_ROLES = ['FISHERMAN', 'TRADER', 'COLLECTOR'];

// [POST] /api/auth/register
const register = async (req, res, next) => {
  const { phone, email, password, full_name } = req.body;

  try {
    // 1. Kiểm tra đầu vào cơ bản
    if (!phone || !password || !full_name) {
      return res.status(400).json({ status: 400, message: 'Vui lòng nhập đầy đủ Số điện thoại, Mật khẩu và Họ tên' });
    }

    // 2. Kiểm tra user đã tồn tại chưa
    const checkUser = await pool.query('SELECT id FROM users WHERE phone = $1', [phone]);
    if (checkUser.rows.length > 0) {
      return res.status(409).json({ status: 409, message: 'Số điện thoại này đã được đăng ký' });
    }

    // 3. Hash mật khẩu
    const salt = await bcrypt.genSalt(10);
    const password_hash = await bcrypt.hash(password, salt);

    // 4. Chốt vai trò đăng ký: chỉ nhận giá trị trong danh sách cho phép tự
    // chọn công khai (không bao giờ tin trực tiếp req.body.role); giá trị lạ
    // hoặc bỏ trống -> mặc định FISHERMAN.
    const requestedRole = (req.body.role || '').toString().toUpperCase();
    const userRole = PUBLIC_REGISTER_ROLES.includes(requestedRole) ? requestedRole : 'FISHERMAN';

    // 5. Lưu vào database
    const insertQuery = `
      INSERT INTO users (phone, email, password_hash, full_name, role)
      VALUES ($1, $2, $3, $4, $5)
      RETURNING id, phone, full_name, role, status, created_at
    `;
    const values = [phone, email || null, password_hash, full_name, userRole];
    const newUser = await pool.query(insertQuery, values);

    const user = newUser.rows[0];

    // 6. Tạo Token
    const token = jwt.sign(
      { id: user.id, role: user.role },
      env.jwtSecret,
      { expiresIn: '30d' }
    );

    res.status(201).json({
      status: 201,
      message: 'Đăng ký tài khoản thành công',
      metadata: { user, token }
    });

  } catch (error) {
    next(error);
  }
};

// [POST] /api/auth/login
const login = async (req, res, next) => {
  const { phone, password } = req.body;

  try {
    if (!phone || !password) {
      return res.status(400).json({ status: 400, message: 'Vui lòng nhập số điện thoại và mật khẩu' });
    }

    // 1. Lấy thông tin user từ DB
    const userResult = await pool.query('SELECT * FROM users WHERE phone = $1', [phone]);
    if (userResult.rows.length === 0) {
      return res.status(401).json({ status: 401, message: 'Số điện thoại hoặc mật khẩu không đúng' });
    }

    const user = userResult.rows[0];

    // 2. Kiểm tra mật khẩu
    const isMatch = await bcrypt.compare(password, user.password_hash);
    if (!isMatch) {
      return res.status(401).json({ status: 401, message: 'Số điện thoại hoặc mật khẩu không đúng' });
    }

    // 3. Kiểm tra trạng thái tài khoản
    if (user.deleted_at) {
      return res.status(403).json({ status: 403, message: 'Tài khoản của bạn đã bị xóa. Vui lòng liên hệ quản trị viên' });
    }
    if (user.status !== 'ACTIVE') {
      return res.status(403).json({ status: 403, message: 'Tài khoản của bạn đã bị vô hiệu hóa hoặc khóa' });
    }

    // 4. Tạo JWT Token
    const token = jwt.sign(
      { id: user.id, role: user.role },
      env.jwtSecret,
      { expiresIn: '30d' }
    );

    // Xóa password_hash trước khi trả về client
    delete user.password_hash;

    res.json({
      status: 200,
      message: 'Đăng nhập thành công',
      metadata: { user, token }
    });

  } catch (error) {
    next(error);
  }
};

// [GET] /api/auth/me
const getMe = async (req, res, next) => {
  try {
    // req.user được gán từ auth.middleware.js
    const userId = req.user.id;

    const userResult = await pool.query(
      'SELECT id, phone, email, full_name, avatar_url, role, status, created_at FROM users WHERE id = $1', 
      [userId]
    );

    if (userResult.rows.length === 0) {
      return res.status(404).json({ status: 404, message: 'Không tìm thấy thông tin người dùng' });
    }

    res.json({
      status: 200,
      message: 'Lấy thông tin người dùng thành công',
      metadata: userResult.rows[0]
    });
  } catch (error) {
    next(error);
  }
};

// ============================================================
// 4. UPLOAD AVATAR
// ============================================================
const uploadAvatar = async (req, res, next) => {
  try {
    const userId = req.user.id;
    
    if (!req.file) {
      return res.status(400).json({ status: 400, message: 'Vui lòng chọn một file ảnh' });
    }

    // Tạo URL công khai cho file ảnh
    // Lưu ý: Trong môi trường thực tế, domain có thể lấy từ biến môi trường
    const protocol = req.protocol;
    const host = req.get('host');
    const avatarUrl = `${protocol}://${host}/uploads/avatars/${req.file.filename}`;

    // Cập nhật DB
    await pool.query('UPDATE users SET avatar_url = $1, updated_at = NOW() WHERE id = $2', [avatarUrl, userId]);

    res.json({
      status: 200,
      message: 'Cập nhật ảnh đại diện thành công',
      metadata: {
        avatar_url: avatarUrl
      }
    });

  } catch (error) {
    next(error);
  }
};

module.exports = {
  register,
  login,
  getMe,
  uploadAvatar
};
