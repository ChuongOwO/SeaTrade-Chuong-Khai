import React, { useState } from 'react';
import { LogIn, AlertCircle } from 'lucide-react';
import { loginAccount, logoutAccount } from '../api/auth';
import { ApiError } from '../api/client';
import { buildUserFromBackend, isAdminRole, ADMIN_ONLY_MESSAGE } from '../api/roleMeta';

// Web chỉ dành cho quản trị viên nên không có đăng ký: ngư dân và thương lái tạo tài khoản
// trên ứng dụng di động, tài khoản ADMIN được nâng quyền bằng back-end/scripts/make-admin.js.
export default function LoginScreen({ onLogin, notice = '' }) {
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(notice);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    if (!phone.trim() || !password) {
      setError('Vui lòng nhập số điện thoại và mật khẩu');
      return;
    }

    setLoading(true);
    try {
      const user = buildUserFromBackend(await loginAccount({ phone: phone.trim(), password }));
      if (!isAdminRole(user.role)) {
        logoutAccount();
        setError(ADMIN_ONLY_MESSAGE);
        return;
      }
      onLogin(user);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Có lỗi xảy ra, vui lòng thử lại');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center p-6 bg-slate-50">
      <div className="w-full max-w-xl glass-panel stack-v">
        <div className="text-center space-y-2">
          <img src="/logo.png" alt="" className="w-16 h-16 rounded-2xl shadow-lg shadow-sky-500/20 mx-auto" />
          <h1 className="font-display text-2xl font-extrabold bg-clip-text text-transparent bg-gradient-to-r from-sky-600 via-cyan-600 to-coral-600">
            SeaTrade AI
          </h1>
          <p className="text-sm text-slate-500">Đăng nhập trang quản trị</p>
        </div>

        <form onSubmit={handleSubmit} className="stack-v" noValidate>
          <div>
            <label htmlFor="phone" className="text-xs font-bold text-slate-600 block mb-1">Số điện thoại</label>
            <input
              id="phone"
              name="phone"
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="VD: 0912345678"
              autoComplete="tel"
              className="input-field w-full"
            />
          </div>

          <div>
            <label htmlFor="password" className="text-xs font-bold text-slate-600 block mb-1">Mật khẩu</label>
            <input
              id="password"
              name="password"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              autoComplete="current-password"
              className="input-field w-full"
            />
          </div>

          {error && (
            <div role="alert" className="flex items-start gap-2 px-3 py-2 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="btn btn-primary btn-lg w-full disabled:opacity-60 disabled:cursor-not-allowed"
          >
            <LogIn className="w-4 h-4" />
            {loading ? 'Đang xử lý...' : 'Đăng nhập'}
          </button>

          <p className="text-center text-xs text-slate-500">
            Ngư dân và thương lái vui lòng dùng ứng dụng di động SeaTrade AI.
          </p>
        </form>
      </div>
    </div>
  );
}
