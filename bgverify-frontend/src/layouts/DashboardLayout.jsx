import { useState, useEffect } from 'react';
import { Outlet, NavLink, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useNotifications } from '../context/NotificationContext';
import {
  LayoutDashboard,
  Shield,
  Users,
  Briefcase,
  FileSearch,
  Wallet,
  Building2,
  ScrollText,
  LogOut,
  Menu,
  X,
  Bell,
  ChevronDown,
  Search,
  Globe,
  CheckCircle2,
  AlertTriangle,
  Trash2,
  ArrowLeftRight,
  PanelLeft,
  GripVertical,
} from 'lucide-react';
import ThemeToggle from '../components/ThemeToggle';

const navItems = {
  admin: [
    { to: '/admin', icon: LayoutDashboard, label: 'Dashboard', end: true },
    { to: '/admin/verifications', icon: FileSearch, label: 'Verifications' },
    { to: '/admin/review', icon: Shield, label: 'Review Queue' },
    { to: '/admin/portals', icon: Globe, label: 'Verify Portals' },
    { to: '/admin/organizations', icon: Building2, label: 'Company Accounts' },
    { to: '/admin/audit', icon: ScrollText, label: 'Audit & Security' },
  ],
  company: [
    { to: '/company', icon: LayoutDashboard, label: 'Dashboard', end: true },
    { to: '/company/roles', icon: Briefcase, label: 'Roles & Sectors' },
    { to: '/company/candidates', icon: Users, label: 'Candidates' },
    { to: '/company/verifications', icon: FileSearch, label: 'Verifications' },
    { to: '/company/review', icon: Shield, label: 'Review Queue' },
    { to: '/company/portals', icon: Globe, label: 'Verify Portals' },
    { to: '/company/wallet', icon: Wallet, label: 'Wallet & BGCoins' },
  ],
  candidate: [
    { to: '/candidate', icon: LayoutDashboard, label: 'Dashboard', end: true },
    { to: '/candidate/tasks', icon: FileSearch, label: 'My Tasks & Uploads' },
    { to: '/candidate/documents', icon: ScrollText, label: 'Documents' },
  ],
};

export default function DashboardLayout() {
  const { user, logout, isAdmin, isCompany, isCandidate } = useAuth();
  const { notifications, unreadCount, markAsRead, markAllRead, clearAll } = useNotifications();
  const navigate = useNavigate();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [sidebarClosed, setSidebarClosed] = useState(() => localStorage.getItem('bgverify_sidebar_closed') === 'true');
  const [sidebarSide, setSidebarSide] = useState(() => localStorage.getItem('bgverify_sidebar_side') || 'left');
  const [sidebarWidth, setSidebarWidth] = useState(() => {
    const saved = parseInt(localStorage.getItem('bgverify_sidebar_width') || '272', 10);
    return Number.isFinite(saved) ? Math.min(400, Math.max(210, saved)) : 272;
  });
  const [isResizing, setIsResizing] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);

  useEffect(() => {
    localStorage.setItem('bgverify_sidebar_closed', String(sidebarClosed));
  }, [sidebarClosed]);

  useEffect(() => {
    localStorage.setItem('bgverify_sidebar_side', sidebarSide);
  }, [sidebarSide]);

  useEffect(() => {
    localStorage.setItem('bgverify_sidebar_width', String(sidebarWidth));
  }, [sidebarWidth]);

  useEffect(() => {
    if (!isResizing) return;
    const handleMouseMove = (e) => {
      const nextWidth =
        sidebarSide === 'left'
          ? e.clientX
          : window.innerWidth - e.clientX;
      setSidebarWidth(Math.min(400, Math.max(210, nextWidth)));
    };
    const handleMouseUp = () => setIsResizing(false);
    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, [isResizing, sidebarSide]);

  const handleHeaderDragStart = (e) => {
    if (e.target.closest('button')) return;
    const startX = e.clientX;
    const onMouseUp = (upEvent) => {
      window.removeEventListener('mouseup', onMouseUp);
      if (Math.abs(upEvent.clientX - startX) > 60) {
        setSidebarSide(upEvent.clientX > window.innerWidth / 2 ? 'right' : 'left');
      }
    };
    window.addEventListener('mouseup', onMouseUp);
  };

  const role = isAdmin ? 'admin' : isCompany ? 'company' : 'candidate';
  const items = navItems[role] || [];

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  const getRoleBadge = () => {
    if (isAdmin) return { text: 'Platform Admin', color: 'bg-red-500/20 text-red-300' };
    if (isCompany) return { text: 'HR Manager', color: 'bg-amber-500/20 text-amber-300' };
    return { text: 'Candidate', color: 'bg-emerald-500/20 text-emerald-300' };
  };

  const badge = getRoleBadge();

  return (
    <div className="dashboard-layout" style={{ '--sidebar-width': `${sidebarWidth}px` }}>
      {/* Sidebar Overlay for mobile */}
      {sidebarOpen && (
        <div
          className="sidebar-overlay"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside
        className={`sidebar ${sidebarSide === 'right' ? 'sidebar-right' : ''} ${sidebarClosed ? 'sidebar-closed' : ''} ${sidebarOpen ? 'sidebar-open' : ''}`}
      >
        <div
          className={`sidebar-resize-handle ${isResizing ? 'active' : ''}`}
          onMouseDown={() => setIsResizing(true)}
          title="Drag to resize sidebar width"
        />

        <div
          className="sidebar-header"
          onMouseDown={handleHeaderDragStart}
          style={{ cursor: 'grab' }}
          title="Drag header left/right to move sidebar"
        >
          <div className="sidebar-logo">
            <div className="logo-icon">
              <Shield size={24} />
            </div>
            <div>
              <h1 className="logo-text">BGVerify</h1>
              <span className="logo-sub">.ai</span>
            </div>
          </div>
          <div className="sidebar-header-actions">
            <button
              type="button"
              className="sidebar-icon-btn"
              onClick={() => setSidebarSide((s) => (s === 'left' ? 'right' : 'left'))}
              title={`Move sidebar to ${sidebarSide === 'left' ? 'right' : 'left'}`}
              aria-label="Move sidebar side"
            >
              <ArrowLeftRight size={14} />
            </button>
            <button
              type="button"
              className="sidebar-close-btn"
              onClick={() => {
                setSidebarOpen(false);
                setSidebarClosed(true);
              }}
              title="Close sidebar"
              aria-label="Close sidebar"
            >
              <X size={16} />
            </button>
          </div>
        </div>

        <nav className="sidebar-nav">
          {items.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) =>
                `nav-link ${isActive ? 'nav-link-active' : ''}`
              }
              onClick={() => setSidebarOpen(false)}
            >
              <item.icon size={20} />
              <span>{item.label}</span>
            </NavLink>
          ))}
        </nav>

        <div className="sidebar-footer">
          <div className="sidebar-user-info">
            <div className="user-avatar">
              {user?.firstName?.[0]}{user?.lastName?.[0]}
            </div>
            <div className="user-meta">
              <p className="user-name">{user?.firstName} {user?.lastName}</p>
              <span className={`role-badge ${badge.color}`}>{badge.text}</span>
            </div>
          </div>
          <button className="logout-btn" onClick={handleLogout} title="Logout">
            <LogOut size={18} />
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div
        className="main-wrapper"
        style={{
          marginLeft: sidebarClosed || sidebarSide === 'right' ? 0 : `${sidebarWidth}px`,
          marginRight: sidebarClosed || sidebarSide === 'left' ? 0 : `${sidebarWidth}px`,
        }}
      >
        {/* Top Header */}
        <header className="top-header">
          <div className="header-left">
            <button
              type="button"
              className="mobile-menu-btn"
              onClick={() => {
                setSidebarClosed(false);
                setSidebarOpen(true);
              }}
              title="Open menu"
            >
              <Menu size={22} />
            </button>
            {sidebarClosed && (
              <button
                type="button"
                className="sidebar-toggle-btn"
                onClick={() => setSidebarClosed(false)}
                title="Open sidebar"
                aria-label="Open sidebar"
              >
                <PanelLeft size={18} />
              </button>
            )}
            <div className="search-bar">
              <Search size={18} />
              <input type="text" placeholder="Search verifications, candidates..." />
            </div>
          </div>
          <div className="header-right">
            <ThemeToggle />
            <div style={{ position: 'relative' }}>
              <button
                className="notification-btn"
                onClick={() => {
                  setNotifOpen(!notifOpen);
                  setProfileOpen(false);
                }}
                title="Notifications"
                aria-label="Notifications"
              >
                <Bell size={20} />
                {unreadCount > 0 && <span className="notification-dot"></span>}
              </button>

              {notifOpen && (
                <div
                  style={{
                    position: 'absolute',
                    top: 'calc(100% + 10px)',
                    right: 0,
                    width: '360px',
                    maxWidth: '92vw',
                    background: 'var(--bg-card)',
                    border: '1px solid var(--border-default)',
                    borderRadius: '14px',
                    boxShadow: '0 18px 45px rgba(0, 0, 0, 0.25)',
                    zIndex: 1000,
                    overflow: 'hidden',
                  }}
                >
                  <div
                    style={{
                      padding: '12px 16px',
                      borderBottom: '1px solid var(--border-subtle)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: '8px',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <span style={{ fontSize: '13px', fontWeight: 700, color: 'var(--text-primary)' }}>
                        Notifications
                      </span>
                      {unreadCount > 0 && (
                        <span
                          style={{
                            fontSize: '11px',
                            fontWeight: 700,
                            padding: '1px 7px',
                            borderRadius: '999px',
                            background: 'rgba(239, 68, 68, 0.16)',
                            color: '#ef4444',
                          }}
                        >
                          {unreadCount} new
                        </span>
                      )}
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      {notifications.length > 0 && (
                        <>
                          <button
                            type="button"
                            onClick={markAllRead}
                            style={{ background: 'none', border: 'none', fontSize: '11px', color: 'var(--accent-blue)', cursor: 'pointer', fontWeight: 600 }}
                          >
                            Mark all read
                          </button>
                          <button
                            type="button"
                            onClick={clearAll}
                            title="Clear notifications"
                            style={{ background: 'none', border: 'none', color: 'var(--text-muted)', cursor: 'pointer', display: 'flex', alignItems: 'center' }}
                          >
                            <Trash2 size={13} />
                          </button>
                        </>
                      )}
                    </div>
                  </div>

                  <div style={{ maxHeight: '340px', overflowY: 'auto' }}>
                    {notifications.length === 0 ? (
                      <div style={{ padding: '28px 16px', textAlign: 'center', fontSize: '12px', color: 'var(--text-muted)' }}>
                        No notifications yet. Portal test results and verification alerts will appear here.
                      </div>
                    ) : (
                      notifications.map((n) => (
                        <div
                          key={n.id}
                          onClick={() => markAsRead(n.id)}
                          style={{
                            padding: '12px 16px',
                            borderBottom: '1px solid var(--border-subtle)',
                            background: n.read ? 'transparent' : 'var(--bg-elevated)',
                            cursor: 'pointer',
                            display: 'flex',
                            gap: '10px',
                            alignItems: 'flex-start',
                          }}
                        >
                          <div style={{ marginTop: '2px', flexShrink: 0 }}>
                            {n.type === 'success' ? (
                              <CheckCircle2 size={16} color="#10b981" />
                            ) : (
                              <AlertTriangle size={16} color="#ef4444" />
                            )}
                          </div>
                          <div style={{ flex: 1, minWidth: 0 }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '6px' }}>
                              <span style={{ fontSize: '12px', fontWeight: 700, color: 'var(--text-primary)' }}>
                                {n.title}
                              </span>
                              <span
                                style={{
                                  fontSize: '10px',
                                  fontWeight: 700,
                                  padding: '1px 6px',
                                  borderRadius: '999px',
                                  background: n.type === 'success' ? 'rgba(16, 185, 129, 0.14)' : 'rgba(239, 68, 68, 0.14)',
                                  color: n.type === 'success' ? '#10b981' : '#ef4444',
                                }}
                              >
                                {n.type === 'success' ? 'PASSED' : 'FAILED'}
                              </span>
                            </div>
                            <p style={{ margin: '4px 0 0', fontSize: '12px', color: 'var(--text-secondary)', lineHeight: 1.45 }}>
                              {n.message}
                            </p>
                            <div style={{ fontSize: '10px', color: 'var(--text-muted)', marginTop: '4px' }}>
                              {new Date(n.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                            </div>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>
            <div className="profile-dropdown-wrapper">
              <button
                className="profile-trigger"
                onClick={() => {
                  setProfileOpen(!profileOpen);
                  setNotifOpen(false);
                }}
              >
                <div className="user-avatar-sm">
                  {user?.firstName?.[0]}{user?.lastName?.[0]}
                </div>
                <ChevronDown size={16} />
              </button>
              {profileOpen && (
                <div className="profile-dropdown">
                  <div className="dropdown-header">
                    <p className="dropdown-name">{user?.firstName} {user?.lastName}</p>
                    <p className="dropdown-email">{user?.email}</p>
                  </div>
                  <div className="dropdown-divider"></div>
                  <button className="dropdown-item" onClick={handleLogout}>
                    <LogOut size={16} />
                    <span>Sign Out</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Page Content */}
        <main className="page-content">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
