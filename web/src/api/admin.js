import { apiFetch } from './client';

// back-end/src/modules/admin — chỉ tài khoản ADMIN gọi được.

// filters: { search, role, status } — bỏ qua field rỗng; status 'DELETED' = tài khoản đã xóa
export async function fetchUsers(filters = {}) {
  const params = new URLSearchParams(
    Object.entries(filters).filter(([, value]) => value)
  );
  const query = params.toString();
  const res = await apiFetch(`/api/admin/users${query ? `?${query}` : ''}`);
  return res.metadata || [];
}

// changes: { role?, status? }
export async function updateUser(id, changes) {
  const res = await apiFetch(`/api/admin/users/${id}`, { method: 'PATCH', body: changes });
  return res.metadata;
}

// Xóa mềm: khôi phục lại được bằng restoreUser
export async function deleteUser(id) {
  await apiFetch(`/api/admin/users/${id}`, { method: 'DELETE' });
}

export async function restoreUser(id) {
  await apiFetch(`/api/admin/users/${id}/restore`, { method: 'POST' });
}

export async function fetchAdminStats(filters = {}) {
  const params = new URLSearchParams(
    Object.entries(filters).filter(([, value]) => value !== undefined && value !== '')
  );
  const q = params.toString();
  const res = await apiFetch(`/api/admin/stats${q ? `?${q}` : ''}`);
  return res.metadata;
}
