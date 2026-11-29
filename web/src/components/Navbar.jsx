import React, { useState, useEffect } from 'react';
import {
  Menu,
  X,
  ShieldCheck,
  Navigation,
  BarChart3,
  BookOpen,
  Radio,
  Wifi,
  Package,
  Ship,
  Users,
  Bot,
  LogOut,
  Fish
} from 'lucide-react';
import { getAllowedTabs } from '../config/permissions';

const NAV_GROUPS = [
  {
    label: 'Quản Trị Hệ Thống',
    items: [
      { id: 'admin', label: 'Web Admin', icon: ShieldCheck },
      { id: 'ai-assistant', label: 'Trợ Lý AI', icon: Bot },
      { id: 'species', label: 'Loài Hải Sản', icon: Fish },
      { id: 'orders', label: 'Đơn Hàng', icon: Package },
      { id: 'fleet', label: 'Đội Tàu', icon: Ship },
      { id: 'users', label: 'Người Dùng', icon: Users },
      { id: 'analytics', label: 'Thống Kê', icon: BarChart3 }
    ]
  },
  {
    label: 'Hải Trình',
    items: [
      { id: 'sea-map', label: 'Bản Đồ Hải Trình', icon: Navigation }
    ]
  },
  {
    label: 'Thông Tin',
    items: [
      { id: 'user-manual', label: 'Hướng Dẫn', icon: BookOpen }
    ]
  }
];

// Sidebar điều hướng — thay cho thanh nav ngang trước đây từng phải nhồi 8 tab
// vào 1 hàng (rất rối khi nhiều màn hình). Nhóm theo chức năng, xếp dọc.
//
// RBAC: mỗi mục chỉ hiện ra nếu vai trò hiện tại (currentUser.role) được phép
// dùng tab đó theo config/permissions.js — 1 nhóm không còn mục nào (VD:
// "Quản Trị Hệ Thống" với Thuyền Trưởng/Thương Lái) sẽ bị ẩn cả nhóm luôn,
// tránh hiện tiêu đề nhóm trống trơn.
//
// Màn hình < 1024px: sidebar ẩn thành ngăn kéo, mở bằng nút menu trên thanh
// .mobile-topbar (CSS trong index.css quyết định khi nào thanh này hiện).
export default function Navbar({ activeTab, setActiveTab, offlineMode, setOfflineMode, currentUser, onLogout }) {
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const allowedTabs = getAllowedTabs(currentUser?.role);
  const visibleGroups = NAV_GROUPS
    .map((group) => ({
      ...group,
      items: group.items.filter((item) => allowedTabs.includes(item.id))
    }))
    .filter((group) => group.items.length > 0);
  const activeLabel = NAV_GROUPS.flatMap((group) => group.items).find((item) => item.id === activeTab)?.label;

  useEffect(() => {
    if (!isMenuOpen) return undefined;
    const closeOnEscape = (e) => { if (e.key === 'Escape') setIsMenuOpen(false); };
    document.addEventListener('keydown', closeOnEscape);
    return () => document.removeEventListener('keydown', closeOnEscape);
  }, [isMenuOpen]);

  const selectTab = (tabId) => {
    setActiveTab(tabId);
    setIsMenuOpen(false);
    window.scrollTo({ top: 0 });
  };

  return (
    <>
    <header className="mobile-topbar">
      <button
        type="button"
        onClick={() => setIsMenuOpen(true)}
        className="btn btn-ghost btn-icon"
        aria-label="Mở menu"
        aria-expanded={isMenuOpen}
        aria-controls="app-sidebar"
      >
        <Menu className="w-5 h-5" />
      </button>
      <img src="/logo.png" alt="" className="w-7 h-7 rounded-lg shrink-0" />
      <p className="font-display text-sm font-extrabold text-slate-900 truncate">{activeLabel || 'SeaTrade AI'}</p>
    </header>

    {isMenuOpen && <div className="sidebar-backdrop" onClick={() => setIsMenuOpen(false)} aria-hidden="true" />}

    <aside id="app-sidebar" className={`sidebar ${isMenuOpen ? 'is-open' : ''}`}>
      <div className="sidebar-brand flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <img src="/logo.png" alt="" className="w-9 h-9 rounded-xl shrink-0" />
          <div className="min-w-0">
            <h1 className="font-display text-sm font-extrabold tracking-tight text-slate-900 truncate">SeaTrade AI</h1>
            <p className="text-[11px] text-slate-400 truncate">Giao thương hải sản & AI</p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setIsMenuOpen(false)}
          className="sidebar-close btn btn-ghost btn-icon"
          aria-label="Đóng menu"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <nav className="sidebar-nav">
        {visibleGroups.map((group) => (
          <div key={group.label}>
            <p className="sidebar-nav-group-label">{group.label}</p>
            {group.items.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => selectTab(item.id)}
                  title={item.label}
                  aria-label={item.label}
                  aria-current={isActive ? 'page' : undefined}
                  className={`sidebar-nav-item w-full ${isActive ? 'active' : ''}`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="sidebar-label-full truncate">{item.label}</span>
                </button>
              );
            })}
          </div>
        ))}
      </nav>

      <div className="sidebar-footer stack-v" style={{ gap: '0.6rem' }}>
        <button
          onClick={() => setOfflineMode(!offlineMode)}
          className={`w-full flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-medium border transition-all ${
            offlineMode
              ? 'bg-amber-50 border-amber-200 text-amber-700 hover:bg-amber-100'
              : 'bg-emerald-50 border-emerald-200 text-emerald-700 hover:bg-emerald-100'
          }`}
          title="Mô phỏng sóng yếu ngoài khơi: Lưu dữ liệu ngoại tuyến (Offline Sync)"
          aria-label={offlineMode ? 'Đang bật chế độ Offline, bấm để chuyển sang GPS & 4G Online' : 'Đang bật GPS & 4G Online, bấm để chuyển sang chế độ Offline'}
        >
          {offlineMode ? <Radio className="w-3.5 h-3.5 animate-pulse shrink-0" /> : <Wifi className="w-3.5 h-3.5 shrink-0" />}
          <span className="sidebar-label-full truncate">{offlineMode ? 'Chế độ Offline' : 'GPS & 4G Online'}</span>
        </button>

        {currentUser && (
          <div className="flex items-center gap-2 pt-2 border-t border-slate-100">
            <div className="w-7 h-7 rounded-full bg-slate-100 flex items-center justify-center text-slate-500 text-xs font-bold shrink-0">
              {currentUser.name?.charAt(0)?.toUpperCase() || '?'}
            </div>
            <div className="min-w-0 flex-1 sidebar-label-full">
              <p className="text-xs font-bold text-slate-800 truncate">{currentUser.name}</p>
              <p className="text-[10px] text-slate-400 truncate">{currentUser.roleLabel}</p>
            </div>
            <button
              onClick={onLogout}
              title="Đăng xuất"
              aria-label="Đăng xuất"
              className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors shrink-0"
            >
              <LogOut className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>
    </aside>
    </>
  );
}
