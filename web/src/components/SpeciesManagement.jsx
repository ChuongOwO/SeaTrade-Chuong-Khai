import React, { useState, useEffect } from 'react';
import { Fish, Plus, Pencil, Trash2, Search, RefreshCw, AlertTriangle } from 'lucide-react';
import { fetchSpecies, createSpecies, updateSpecies, deleteSpecies } from '../api/seafood';

const EMPTY_FORM = {
  name_vi: '',
  name_en: '',
  scientific_name: '',
  description: '',
  image_url: '',
  status: true
};

const STATUS_FILTERS = {
  ALL: { label: 'Tất cả', match: () => true },
  ACTIVE: { label: 'Đang dùng', match: (item) => item.status },
  INACTIVE: { label: 'Tạm ngưng', match: (item) => !item.status }
};

// Ảnh mẫu là URL do admin nhập, có thể hỏng -> ẩn ảnh để hiện icon nền thay vì ảnh vỡ
const hideBrokenImage = (e) => { e.currentTarget.style.display = 'none'; };

function SpeciesThumb({ item }) {
  return (
    <div className="w-10 h-10 rounded-xl bg-sky-50 border border-sky-100 shrink-0 overflow-hidden relative flex items-center justify-center">
      <Fish className="w-5 h-5 text-sky-500" />
      {item.image_url && (
        <img src={item.image_url} alt="" className="absolute inset-0 w-full h-full object-cover" onError={hideBrokenImage} />
      )}
    </div>
  );
}

export default function SpeciesManagement() {
  const [speciesList, setSpeciesList] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');

  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [formError, setFormError] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleteError, setDeleteError] = useState('');
  const [isDeleting, setIsDeleting] = useState(false);

  const loadSpecies = async () => {
    setIsLoading(true);
    setErrorMsg('');
    try {
      setSpeciesList(await fetchSpecies());
    } catch (err) {
      setErrorMsg(err.message);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadSpecies();
  }, []);

  const replaceSpecies = (updated) =>
    setSpeciesList(list => list.map(s => (s.id === updated.id ? { ...s, ...updated } : s)));

  const term = searchTerm.trim().toLowerCase();
  const visibleSpecies = speciesList.filter(item =>
    STATUS_FILTERS[statusFilter].match(item) &&
    [item.name_vi, item.name_en, item.scientific_name].some(val => (val || '').toLowerCase().includes(term))
  );

  const updateField = (field) => (e) => {
    const value = e.target.type === 'checkbox' ? e.target.checked : e.target.value;
    setForm(prev => ({ ...prev, [field]: value }));
  };

  const openForm = (item = null) => {
    setEditingId(item?.id ?? null);
    setForm(item
      ? Object.fromEntries(Object.keys(EMPTY_FORM).map(key => [key, item[key] ?? EMPTY_FORM[key]]))
      : EMPTY_FORM);
    setFormError('');
    setFormOpen(true);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setIsSaving(true);
    setFormError('');
    // Chuỗi rỗng -> null để xoá giá trị cũ; status (boolean) giữ nguyên
    const payload = Object.fromEntries(
      Object.entries(form).map(([key, val]) => [key, typeof val === 'string' ? val.trim() || null : val])
    );
    try {
      if (editingId) {
        replaceSpecies(await updateSpecies(editingId, payload));
      } else {
        const created = await createSpecies(payload);
        setSpeciesList(list => [created, ...list]);
      }
      setFormOpen(false);
    } catch (err) {
      setFormError(err.message);
    } finally {
      setIsSaving(false);
    }
  };

  const toggleStatus = async (item) => {
    setErrorMsg('');
    try {
      replaceSpecies(await updateSpecies(item.id, { status: !item.status }));
    } catch (err) {
      setErrorMsg(err.message);
    }
  };

  const openDelete = (item) => {
    setDeleteTarget(item);
    setDeleteError('');
  };

  const confirmDelete = async () => {
    setIsDeleting(true);
    setDeleteError('');
    try {
      await deleteSpecies(deleteTarget.id);
      setSpeciesList(list => list.filter(s => s.id !== deleteTarget.id));
      setDeleteTarget(null);
    } catch (err) {
      // 409: loài đang được mẻ cá dùng (khoá ngoại ON DELETE RESTRICT)
      setDeleteError(err.status === 409
        ? 'Loài này đang có mẻ cá sử dụng nên không xóa được. Hãy chuyển sang "Tạm ngưng" để ẩn khỏi danh mục.'
        : err.message);
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <div className="page-section">

      <div className="page-header page-header-row">
        <div>
          <h2 className="page-header-title">Danh Mục Loài Hải Sản</h2>
          <p className="page-header-desc">
            Các loài được phép đăng bán và dùng để gắn nhãn kết quả nhận diện AI.
            Loài tạm ngưng không xóa dữ liệu cũ, chỉ ẩn khỏi danh sách chọn khi đăng bán.
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button type="button" onClick={loadSpecies} className="btn btn-outline" disabled={isLoading}>
            <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} /> Tải lại
          </button>
          <button type="button" onClick={() => openForm()} className="btn btn-primary">
            <Plus className="w-4 h-4" /> Thêm Loài
          </button>
        </div>
      </div>

      <div className="glass-panel stack-v">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 section-divider">
          <h3 className="section-title">
            <Fish className="w-5 h-5 text-sky-600" /> Danh Sách Loài ({speciesList.length})
          </h3>

          <div className="filter-bar flex flex-wrap items-center gap-2.5 sm:w-auto">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                placeholder="Tìm tên Việt, Anh, khoa học..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="input-field input-search w-60"
                aria-label="Tìm loài hải sản"
              />
            </div>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="input-field"
              aria-label="Lọc theo trạng thái"
            >
              {Object.entries(STATUS_FILTERS).map(([value, { label, match }]) => (
                <option key={value} value={value}>{label} ({speciesList.filter(match).length})</option>
              ))}
            </select>
          </div>
        </div>

        {errorMsg && (
          <p className="text-sm text-rose-600 flex items-center gap-1.5" role="alert">
            <AlertTriangle className="w-4 h-4 shrink-0" /> {errorMsg}
          </p>
        )}

        <div className="overflow-x-auto rounded-xl border border-slate-100">
          <table className="w-full text-left border-collapse data-table">
            <thead>
              <tr>
                <th>Loài</th>
                <th>Tên Tiếng Anh</th>
                <th>Tên Khoa Học</th>
                <th className="text-center">Trạng Thái</th>
                <th className="text-right">Thao Tác</th>
              </tr>
            </thead>
            <tbody>
              {visibleSpecies.map(item => (
                <tr key={item.id}>
                  <td>
                    <div className="flex items-center gap-3">
                      <SpeciesThumb item={item} />
                      <div className="min-w-0">
                        <p className="font-bold text-slate-900">{item.name_vi}</p>
                        {item.description && (
                          <p className="text-xs text-slate-500 truncate max-w-[12rem] sm:max-w-xs" title={item.description}>{item.description}</p>
                        )}
                      </div>
                    </div>
                  </td>
                  <td className="text-slate-700">{item.name_en || '—'}</td>
                  <td className="italic text-slate-500">{item.scientific_name || '—'}</td>
                  <td className="text-center">
                    <button
                      type="button"
                      onClick={() => toggleStatus(item)}
                      className={`badge-sm ${item.status ? 'badge-emerald' : 'badge-amber'}`}
                      title={item.status ? 'Bấm để tạm ngưng' : 'Bấm để dùng lại'}
                    >
                      {item.status ? 'Đang dùng' : 'Tạm ngưng'}
                    </button>
                  </td>
                  <td className="text-right whitespace-nowrap">
                    <button type="button" onClick={() => openForm(item)} className="btn btn-ghost btn-icon" aria-label={`Sửa ${item.name_vi}`}>
                      <Pencil className="w-4 h-4" />
                    </button>
                    <button type="button" onClick={() => openDelete(item)} className="btn btn-ghost btn-icon text-rose-600" aria-label={`Xóa ${item.name_vi}`}>
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </td>
                </tr>
              ))}
              {!isLoading && visibleSpecies.length === 0 && (
                <tr>
                  <td colSpan={5} className="text-center text-slate-500 py-10">
                    {speciesList.length === 0 ? 'Chưa có loài nào. Bấm "Thêm Loài" để tạo loài đầu tiên.' : 'Không có loài nào khớp bộ lọc.'}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {formOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-3 sm:p-6">
          <form
            onSubmit={handleSubmit}
            className="bg-white max-w-lg w-full p-5 sm:p-8 space-y-5 relative border border-slate-200 rounded-2xl shadow-2xl max-h-[90vh] overflow-y-auto"
          >
            <button type="button" onClick={() => setFormOpen(false)} className="btn btn-ghost btn-icon absolute right-3 top-3 sm:right-5 sm:top-5 text-lg" aria-label="Đóng">
              ✕
            </button>

            <h3 className="text-xl font-bold text-slate-900">
              {editingId ? 'Sửa Loài Hải Sản' : 'Thêm Loài Hải Sản'}
            </h3>

            <div>
              <label htmlFor="species-name-vi" className="text-xs font-bold text-slate-600 block mb-1">Tên tiếng Việt *</label>
              <input id="species-name-vi" required maxLength={150} value={form.name_vi} onChange={updateField('name_vi')} className="input-field w-full" placeholder="VD: Cá ngừ vây vàng" />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="species-name-en" className="text-xs font-bold text-slate-600 block mb-1">Tên tiếng Anh</label>
                <input id="species-name-en" maxLength={150} value={form.name_en} onChange={updateField('name_en')} className="input-field w-full" placeholder="VD: Yellowfin tuna" />
              </div>
              <div>
                <label htmlFor="species-scientific" className="text-xs font-bold text-slate-600 block mb-1">Tên khoa học</label>
                <input id="species-scientific" maxLength={200} value={form.scientific_name} onChange={updateField('scientific_name')} className="input-field w-full italic" placeholder="VD: Thunnus albacares" />
              </div>
            </div>

            <div>
              <label htmlFor="species-image" className="text-xs font-bold text-slate-600 block mb-1">Link ảnh minh họa</label>
              <div className="flex items-center gap-3">
                <input id="species-image" type="url" value={form.image_url} onChange={updateField('image_url')} className="input-field w-full" placeholder="https://..." />
                <SpeciesThumb item={form} />
              </div>
            </div>

            <div>
              <label htmlFor="species-description" className="text-xs font-bold text-slate-600 block mb-1">Mô tả</label>
              <textarea id="species-description" rows={3} value={form.description} onChange={updateField('description')} className="input-field w-full" placeholder="Đặc điểm nhận biết, mùa vụ, tiêu chuẩn độ tươi..." />
            </div>

            <label className="flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
              <input type="checkbox" checked={form.status} onChange={updateField('status')} className="w-4 h-4" />
              Cho phép chọn loài này khi đăng bán
            </label>

            {formError && <p className="text-sm text-rose-600" role="alert">{formError}</p>}

            <div className="flex justify-end gap-3 pt-2">
              <button type="button" onClick={() => setFormOpen(false)} className="btn btn-secondary" disabled={isSaving}>Hủy</button>
              <button type="submit" className="btn btn-primary" disabled={isSaving}>
                {isSaving ? 'Đang lưu...' : editingId ? 'Lưu Thay Đổi' : 'Thêm Loài'}
              </button>
            </div>
          </form>
        </div>
      )}

      {deleteTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-3 sm:p-6">
          <div className="bg-white max-w-sm w-full p-6 space-y-4 border border-slate-200 rounded-2xl shadow-2xl text-center">
            <div className="w-12 h-12 rounded-full bg-rose-100 text-rose-600 flex items-center justify-center mx-auto">
              <Trash2 className="w-6 h-6" />
            </div>
            <h3 className="text-base font-bold text-slate-900">Xóa loài {deleteTarget.name_vi}?</h3>
            <p className="text-sm text-slate-500">Hành động này không thể hoàn tác. Lịch sử giá tham khảo của loài cũng bị xóa theo.</p>
            {deleteError && <p className="text-sm text-rose-600" role="alert">{deleteError}</p>}
            <div className="flex justify-center gap-3 pt-2">
              <button type="button" onClick={() => setDeleteTarget(null)} className="btn btn-secondary" disabled={isDeleting}>Hủy</button>
              <button type="button" onClick={confirmDelete} className="btn btn-destructive" disabled={isDeleting}>
                {isDeleting ? 'Đang xóa...' : 'Xóa Loài'}
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}
