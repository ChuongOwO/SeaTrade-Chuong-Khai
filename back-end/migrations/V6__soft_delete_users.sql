-- ============================================================
-- V6: Xóa mềm tài khoản người dùng
-- Chạy bằng: npm run db:migrate (PHẢI chạy trước khi deploy back-end bản có xóa mềm,
-- vì middleware xác thực đọc cột này ở mọi request)
-- ============================================================

-- NULL = tài khoản bình thường. Có giá trị = admin đã xóa: không đăng nhập được, ẩn khỏi
-- danh sách, nhưng đơn hàng và tin nhắn cũ vẫn giữ nguyên.
ALTER TABLE users
    ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ;
