const bcrypt = require('bcryptjs');
const pool = require('../../config/database');
const env = require('../../config/env');
const { generateOtp, generateResetToken, hashSecret, matchesHash } = require('../../services/otp.service');

const OTP_EXPIRY_MINUTES = 5;
const MAX_OTP_ATTEMPTS = 5;
const RESET_TOKEN_EXPIRY_MINUTES = 15;
const MAX_OTP_REQUESTS_PER_HOUR = 5;

const INVALID_OTP_MESSAGE = 'OTP không hợp lệ hoặc đã hết hạn';
const INVALID_TOKEN_MESSAGE = 'Phiên đặt lại mật khẩu không hợp lệ hoặc đã hết hạn. Vui lòng yêu cầu OTP mới';

const minutesFromNow = (minutes) => new Date(Date.now() + minutes * 60 * 1000);

// Tài khoản được tự đặt lại mật khẩu. ADMIN bị loại vì chế độ demo hiện OTP ngay trong phản hồi.
const RESETTABLE_USER = "deleted_at IS NULL AND status = 'ACTIVE' AND role <> 'ADMIN'";

const findResettableUser = async (phone) => {
  const result = await pool.query(`SELECT id FROM users WHERE phone = $1 AND ${RESETTABLE_USER}`, [phone]);
  return result.rows[0] || null;
};

const isRateLimited = async (userId) => {
  const result = await pool.query(
    `SELECT COUNT(*)::int AS count FROM password_reset_tokens
     WHERE user_id = $1 AND created_at > NOW() - INTERVAL '1 hour'`,
    [userId]
  );
  return result.rows[0].count >= MAX_OTP_REQUESTS_PER_HOUR;
};

const createOtp = async (userId) => {
  const otp = generateOtp();
  await pool.query('UPDATE password_reset_tokens SET used = TRUE WHERE user_id = $1 AND used = FALSE', [userId]);
  await pool.query(
    'INSERT INTO password_reset_tokens (user_id, otp_hash, expires_at) VALUES ($1, $2, $3)',
    [userId, hashSecret(otp), minutesFromNow(OTP_EXPIRY_MINUTES)]
  );
  return otp;
};

// [POST] /api/auth/forgot-password
const forgotPassword = async (req, res, next) => {
  try {
    // Chưa có dịch vụ gửi SMS/email: chỉ hoạt động ở chế độ demo (OTP_DEMO_MODE=true)
    if (!env.otpDemoMode) {
      return res.status(503).json({
        status: 503,
        message: 'Chức năng đặt lại mật khẩu đang tạm tắt. Vui lòng liên hệ quản trị viên',
      });
    }

    const response = {
      status: 200,
      message: 'Nếu số điện thoại thuộc tài khoản được phép đặt lại mật khẩu, mã OTP đã được tạo',
    };
    const user = await findResettableUser(req.body.phone);
    if (!user) return res.json(response);

    if (await isRateLimited(user.id)) {
      return res.status(429).json({ status: 429, message: 'Bạn đã yêu cầu quá nhiều lần. Vui lòng thử lại sau 1 giờ.' });
    }
    res.json({ ...response, dev_otp: await createOtp(user.id) });
  } catch (error) {
    next(error);
  }
};

const findActiveOtp = async (userId) => {
  const result = await pool.query(
    `SELECT id, otp_hash, attempts FROM password_reset_tokens
     WHERE user_id = $1 AND used = FALSE AND expires_at > NOW()
     ORDER BY created_at DESC LIMIT 1`,
    [userId]
  );
  return result.rows[0] || null;
};

// Đếm lượt thử TRƯỚC khi so mã, trong 1 câu UPDATE, để gửi song song không vượt được giới hạn
const consumeAttempt = async (otpId) => {
  const result = await pool.query(
    `UPDATE password_reset_tokens SET attempts = attempts + 1
     WHERE id = $1 AND attempts < $2 AND reset_token IS NULL RETURNING attempts`,
    [otpId, MAX_OTP_ATTEMPTS]
  );
  return result.rows[0]?.attempts;
};

// [POST] /api/auth/verify-reset-otp
const verifyResetOtp = async (req, res, next) => {
  const { phone, otp } = req.body;
  try {
    const user = await findResettableUser(phone);
    const activeOtp = user && (await findActiveOtp(user.id));
    if (!activeOtp) return res.status(400).json({ status: 400, message: INVALID_OTP_MESSAGE });

    const attempts = await consumeAttempt(activeOtp.id);
    if (!attempts) {
      return res.status(429).json({ status: 429, message: 'Mã OTP đã dùng hoặc nhập sai quá nhiều lần. Vui lòng yêu cầu OTP mới.' });
    }
    if (!matchesHash(otp, activeOtp.otp_hash)) {
      return res.status(400).json({ status: 400, message: `OTP không đúng. Còn ${MAX_OTP_ATTEMPTS - attempts} lần thử.` });
    }

    const resetToken = generateResetToken();
    const expiresAt = minutesFromNow(RESET_TOKEN_EXPIRY_MINUTES);
    const updated = await pool.query(
      `UPDATE password_reset_tokens SET reset_token = $1, reset_token_expires_at = $2
       WHERE id = $3 AND reset_token IS NULL AND used = FALSE`,
      [hashSecret(resetToken), expiresAt, activeOtp.id]
    );
    if (updated.rowCount === 0) return res.status(400).json({ status: 400, message: INVALID_OTP_MESSAGE });

    res.json({ status: 200, message: 'Xác thực OTP thành công', metadata: { resetToken, expiresAt } });
  } catch (error) {
    next(error);
  }
};

/** Dùng token đúng 1 lần và đổi mật khẩu trong cùng transaction; trả về false nếu token không hợp lệ. */
const applyNewPassword = async (resetToken, passwordHash) => {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const token = await client.query(
      `UPDATE password_reset_tokens SET used = TRUE
       WHERE reset_token = $1 AND used = FALSE AND reset_token_expires_at > NOW() RETURNING user_id`,
      [hashSecret(resetToken)]
    );
    const userId = token.rows[0]?.user_id;
    const user = await client.query(
      `UPDATE users SET password_hash = $1, updated_at = NOW() WHERE id = $2 AND ${RESETTABLE_USER}`,
      [passwordHash, userId]
    );
    const isApplied = user.rowCount === 1;
    await client.query(isApplied ? 'COMMIT' : 'ROLLBACK');
    return isApplied;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
};

// [POST] /api/auth/reset-password
const resetPassword = async (req, res, next) => {
  const { resetToken, newPassword } = req.body;
  try {
    const passwordHash = await bcrypt.hash(newPassword, 10);
    if (!(await applyNewPassword(resetToken, passwordHash))) {
      return res.status(400).json({ status: 400, message: INVALID_TOKEN_MESSAGE });
    }
    res.json({ status: 200, message: 'Đặt lại mật khẩu thành công. Vui lòng đăng nhập với mật khẩu mới.' });
  } catch (error) {
    next(error);
  }
};

module.exports = { forgotPassword, verifyResetOtp, resetPassword };
