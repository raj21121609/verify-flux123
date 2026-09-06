// src/pages/AppShell.jsx — Apple/Linear-Grade Workspace Shell with Left Sidebar & Command Bar
import React, { useState, useEffect } from 'react';
import { Routes, Route, Link, useLocation, useNavigate, Navigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import VerifyFluxStudio from './VerifyFluxStudio';
import Dashboard from './Dashboard';
import PricingPage from './PricingPage';
import Button from '../components/ui/Button';

export default function AppShell() {
  const { user, signOut } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [commandOpen, setCommandOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  // Keyboard shortcut Cmd+K / Ctrl+K
  useEffect(() => {
    const handleKeyDown = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
        e.preventDefault();
        setCommandOpen((prev) => !prev);
      }
      if (e.key === 'Escape') {
        setCommandOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  const handleSignOut = async () => {
    await signOut();
    navigate('/');
  };

  const navItems = [
    {
      id: 'overview',
      path: '/app/overview',
      label: 'Overview',
      icon: (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <rect x="3" y="3" width="7" height="7" rx="1.5" />
          <rect x="14" y="3" width="7" height="7" rx="1.5" />
          <rect x="14" y="14" width="7" height="7" rx="1.5" />
          <rect x="3" y="14" width="7" height="7" rx="1.5" />
        </svg>
      ),
    },
    {
      id: 'videos',
      path: '/app/videos',
      label: 'Video Library',
      icon: (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <polygon points="23 7 16 12 23 17 23 7" />
          <rect x="1" y="5" width="15" height="14" rx="2" />
        </svg>
      ),
    },
    {
      id: 'studio',
      path: '/app/studio',
      label: 'Studio',
      badge: 'PRO',
      icon: (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2" />
        </svg>
      ),
    },
    {
      id: 'rules',
      path: '/app/rules',
      label: 'Access Rules',
      icon: (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
        </svg>
      ),
    },
    {
      id: 'domains',
      path: '/app/domains',
      label: 'Domains',
      icon: (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <circle cx="12" cy="12" r="10" />
          <line x1="2" y1="12" x2="22" y2="12" />
          <path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z" />
        </svg>
      ),
    },
    {
      id: 'viewers',
      path: '/app/viewers',
      label: 'Live Viewers',
      icon: (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
          <circle cx="9" cy="7" r="4" />
          <path d="M23 21v-2a4 4 0 0 0-3-3.87" />
          <path d="M16 3.13a4 4 0 0 1 0 7.75" />
        </svg>
      ),
    },
    {
      id: 'analytics',
      path: '/app/analytics',
      label: 'Analytics',
      icon: (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <line x1="18" y1="20" x2="18" y2="10" />
          <line x1="12" y1="20" x2="12" y2="4" />
          <line x1="6" y1="20" x2="6" y2="14" />
        </svg>
      ),
    },
    {
      id: 'security',
      path: '/app/security',
      label: 'Security',
      icon: (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <circle cx="12" cy="12" r="10" />
          <path d="m4.93 4.93 14.14 14.14" />
        </svg>
      ),
    },
    {
      id: 'api',
      path: '/app/api',
      label: 'Developer API',
      icon: (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <polyline points="16 18 22 12 16 6" />
          <polyline points="8 6 2 12 8 18" />
        </svg>
      ),
    },
    {
      id: 'settings',
      path: '/app/settings',
      label: 'Settings & Billing',
      icon: (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <circle cx="12" cy="12" r="3" />
          <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z" />
        </svg>
      ),
    },
  ];

  const isActive = (targetPath) => {
    if (targetPath === '/app/studio') {
      return location.pathname === '/app/studio' || location.pathname === '/app' || location.pathname === '/app/';
    }
    return location.pathname === targetPath || location.pathname.startsWith(targetPath + '/');
  };

  const handleNavClick = (e, targetPath) => {
    const isTargetStudio = targetPath === '/app/studio';
    const isCurrentStudio = location.pathname === '/app/studio';
    if (isTargetStudio !== isCurrentStudio) {
      e.preventDefault();
      window.location.href = targetPath;
    } else {
      setMobileMenuOpen(false);
    }
  };

  return (
    <div
      style={{
        display: 'flex',
        minHeight: '100vh',
        background: 'var(--bg-canvas)',
        color: 'var(--text-primary)',
        fontFamily: 'var(--font-sans)',
      }}
    >
      {/* ─── Left Sidebar ─── */}
      <aside
        style={{
          width: sidebarCollapsed ? '72px' : '256px',
          background: 'var(--bg-surface)',
          borderRight: '1px solid var(--border)',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          position: 'sticky',
          top: 0,
          height: '100vh',
          zIndex: 40,
          transition: 'width 200ms cubic-bezier(0.16, 1, 0.3, 1)',
          flexShrink: 0,
        }}
        className="vf-sidebar"
      >
        {/* Workspace Brand Header */}
        <div>
          <div
            style={{
              padding: '18px 20px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: sidebarCollapsed ? 'center' : 'space-between',
              borderBottom: '1px solid var(--border-subtle)',
            }}
          >
            <Link
              to="/app/studio"
              onClick={(e) => handleNavClick(e, '/app/studio')}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '10px',
                textDecoration: 'none',
                overflow: 'hidden',
              }}
            >
              <div
                style={{
                  width: '30px',
                  height: '30px',
                  borderRadius: '7px',
                  background: 'var(--text-primary)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                }}
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="var(--bg-primary)" strokeWidth="2.2">
                  <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
                </svg>
              </div>
              {!sidebarCollapsed && (
                <div>
                  <div style={{ fontSize: '14px', fontWeight: 700, color: 'var(--text-primary)', letterSpacing: '-0.02em', lineHeight: 1.2 }}>
                    Verify Flux
                  </div>
                  <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                    Production Workspace
                  </div>
                </div>
              )}
            </Link>

            {!sidebarCollapsed && (
              <button
                onClick={() => setSidebarCollapsed(true)}
                style={{
                  background: 'none',
                  border: 'none',
                  color: 'var(--text-muted)',
                  cursor: 'pointer',
                  padding: '4px',
                }}
                title="Collapse sidebar"
              >
                ◀
              </button>
            )}
          </div>

          {/* Quick Action Button */}
          {!sidebarCollapsed ? (
            <div style={{ padding: '16px 16px 8px' }}>
              <Link
                to="/app/studio"
                onClick={(e) => handleNavClick(e, '/app/studio')}
                style={{ textDecoration: 'none', display: 'block' }}
              >
                <Button
                  variant="primary"
                  size="md"
                  icon={<span>⚡</span>}
                  style={{ width: '100%', borderRadius: '8px', fontSize: '13px' }}
                >
                  Protect New Video
                </Button>
              </Link>
            </div>
          ) : (
            <div style={{ padding: '16px 12px 8px', textAlign: 'center' }}>
              <Link
                to="/app/studio"
                onClick={(e) => handleNavClick(e, '/app/studio')}
                title="Protect New Video"
                style={{ textDecoration: 'none' }}
              >
                <button
                  style={{
                    width: '38px',
                    height: '38px',
                    borderRadius: '8px',
                    background: 'var(--text-primary)',
                    color: 'var(--bg-primary)',
                    border: 'none',
                    cursor: 'pointer',
                    fontSize: '16px',
                  }}
                >
                  +
                </button>
              </Link>
            </div>
          )}

          {/* Navigation Links List */}
          <nav style={{ padding: '8px 10px', display: 'flex', flexDirection: 'column', gap: '2px' }}>
            {navItems.map((item) => {
              const active = isActive(item.path);
              return (
                <Link
                  key={item.id}
                  to={item.path}
                  onClick={(e) => handleNavClick(e, item.path)}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '10px',
                    padding: sidebarCollapsed ? '10px 0' : '9px 12px',
                    justifyContent: sidebarCollapsed ? 'center' : 'flex-start',
                    borderRadius: '8px',
                    textDecoration: 'none',
                    fontSize: '13px',
                    fontWeight: active ? 600 : 500,
                    color: active ? 'var(--text-primary)' : 'var(--text-secondary)',
                    background: active ? 'var(--bg-secondary)' : 'transparent',
                    border: active ? '1px solid var(--border-subtle)' : '1px solid transparent',
                    transition: 'all 150ms ease',
                  }}
                  onMouseEnter={(e) => {
                    if (!active) e.currentTarget.style.background = 'var(--bg-surface-hover)';
                  }}
                  onMouseLeave={(e) => {
                    if (!active) e.currentTarget.style.background = 'transparent';
                  }}
                  title={sidebarCollapsed ? item.label : undefined}
                >
                  <span style={{ color: active ? 'var(--accent)' : 'inherit', display: 'flex' }}>
                    {item.icon}
                  </span>
                  {!sidebarCollapsed && (
                    <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {item.label}
                    </span>
                  )}
                  {!sidebarCollapsed && item.badge && (
                    <span
                      style={{
                        fontSize: '9px',
                        fontWeight: 700,
                        padding: '1px 5px',
                        borderRadius: '4px',
                        background: 'var(--accent-soft)',
                        color: 'var(--accent)',
                      }}
                    >
                      {item.badge}
                    </span>
                  )}
                </Link>
              );
            })}
          </nav>
        </div>

        {/* Sidebar Footer & User Profile */}
        <div style={{ padding: '16px 14px', borderTop: '1px solid var(--border-subtle)' }}>
          {sidebarCollapsed ? (
            <button
              onClick={() => setSidebarCollapsed(false)}
              style={{
                background: 'none',
                border: 'none',
                color: 'var(--text-muted)',
                cursor: 'pointer',
                width: '100%',
                padding: '6px 0',
              }}
              title="Expand sidebar"
            >
              ▶
            </button>
          ) : (
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', overflow: 'hidden' }}>
                <div
                  style={{
                    width: '28px',
                    height: '28px',
                    borderRadius: '50%',
                    background: 'var(--accent-soft)',
                    color: 'var(--accent)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontWeight: 700,
                    fontSize: '12px',
                    flexShrink: 0,
                  }}
                >
                  {(user?.displayName || user?.email || 'U')[0].toUpperCase()}
                </div>
                <div style={{ overflow: 'hidden' }}>
                  <div style={{ fontSize: '13px', fontWeight: 600, color: 'var(--text-primary)', whiteSpace: 'nowrap', textOverflow: 'ellipsis', overflow: 'hidden' }}>
                    {user?.displayName || user?.email?.split('@')[0] || 'Alex Chen'}
                  </div>
                  <div style={{ fontSize: '11px', color: 'var(--status-active)', display: 'flex', alignItems: 'center', gap: '4px' }}>
                    <span style={{ width: '5px', height: '5px', borderRadius: '50%', background: 'currentColor' }} />
                    <span>Online & Protected</span>
                  </div>
                </div>
              </div>

              <button
                onClick={handleSignOut}
                style={{
                  background: 'none',
                  border: 'none',
                  color: 'var(--text-muted)',
                  cursor: 'pointer',
                  fontSize: '12px',
                  padding: '4px 6px',
                  borderRadius: '4px',
                }}
                title="Sign out"
              >
                Sign Out
              </button>
            </div>
          )}
        </div>
      </aside>

      {/* ─── Main Content Canvas ─── */}
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', minWidth: 0 }}>
        {/* Top App Header & Command Bar */}
        <header
          style={{
            height: '60px',
            background: 'rgba(255, 255, 255, 0.45)',
            backdropFilter: 'blur(28px) saturate(210%)',
            WebkitBackdropFilter: 'blur(28px) saturate(210%)',
            borderBottom: '1px solid var(--border-subtle)',
            boxShadow: '0 1px 2px 0 rgba(0, 0, 0, 0.02)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '0 28px',
            position: 'sticky',
            top: 0,
            zIndex: 30,
            transition: 'background-color 0.25s ease',
          }}
        >
          {/* Left Search / Command Palette Launcher */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
            <button
              onClick={() => setCommandOpen(true)}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '12px',
                padding: '7px 14px',
                borderRadius: '8px',
                border: '1px solid var(--border)',
                background: 'var(--bg-secondary)',
                color: 'var(--text-muted)',
                fontSize: '13px',
                cursor: 'pointer',
                minWidth: '220px',
                textAlign: 'left',
              }}
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <circle cx="11" cy="11" r="8" />
                <line x1="21" y1="21" x2="16.65" y2="16.65" />
              </svg>
              <span>Search videos, domains, rules...</span>
              <kbd
                style={{
                  marginLeft: 'auto',
                  fontSize: '10px',
                  fontFamily: 'var(--font-mono)',
                  padding: '2px 5px',
                  background: 'var(--bg-surface)',
                  border: '1px solid var(--border)',
                  borderRadius: '4px',
                }}
              >
                ⌘K
              </kbd>
            </button>
          </div>

          {/* Right Controls */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            {/* Live Security Shield Indicator */}
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
                padding: '4px 10px',
                borderRadius: '999px',
                background: 'var(--status-active-bg)',
                border: '1px solid var(--status-active-border)',
                fontSize: '12px',
                color: 'var(--status-active)',
                fontWeight: 500,
              }}
            >
              <span style={{ width: '6px', height: '6px', borderRadius: '50%', background: 'currentColor' }} />
              <span>Security Active</span>
            </div>

            {/* Upgrade CTA */}
            <Link to="/app/upgrade" style={{ textDecoration: 'none' }}>
              <Button variant="secondary" size="sm">
                Plans & Upgrade
              </Button>
            </Link>
          </div>
        </header>

        {/* Dynamic Route View Mount */}
        <main style={{ flex: 1, padding: '32px 36px', overflowY: 'auto' }}>
          <Routes>
            <Route path="/" element={<Navigate to="/app/studio" replace />} />
            <Route path="/studio" element={<VerifyFluxStudio />} />
            <Route path="/overview" element={<Dashboard view="overview" />} />
            <Route path="/videos" element={<Dashboard view="videos" />} />
            <Route path="/rules" element={<Dashboard view="rules" />} />
            <Route path="/domains" element={<Dashboard view="domains" />} />
            <Route path="/viewers" element={<Dashboard view="viewers" />} />
            <Route path="/analytics" element={<Dashboard view="analytics" />} />
            <Route path="/security" element={<Dashboard view="security" />} />
            <Route path="/api" element={<Dashboard view="api" />} />
            <Route path="/settings" element={<Dashboard view="settings" />} />
            <Route path="/upgrade" element={<PricingPage />} />
            <Route path="*" element={<Navigate to="/app/studio" replace />} />
          </Routes>
        </main>
      </div>

      {/* ─── Global Command Palette (Cmd + K) ─── */}
      {commandOpen && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 100,
            background: 'rgba(15, 23, 42, 0.45)',
            backdropFilter: 'blur(6px)',
            display: 'flex',
            alignItems: 'flex-start',
            justifyContent: 'center',
            paddingTop: '120px',
          }}
          onClick={(e) => e.target === e.currentTarget && setCommandOpen(false)}
        >
          <div
            style={{
              width: '100%',
              maxWidth: '540px',
              background: 'var(--bg-surface)',
              borderRadius: '16px',
              border: '1px solid var(--border)',
              boxShadow: 'var(--shadow-modal)',
              overflow: 'hidden',
              animation: 'fadeIn 0.2s cubic-bezier(0.16, 1, 0.3, 1)',
            }}
          >
            <div style={{ padding: '16px 20px', borderBottom: '1px solid var(--border-subtle)', display: 'flex', alignItems: 'center', gap: '10px' }}>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="var(--text-muted)" strokeWidth="2">
                <circle cx="11" cy="11" r="8" />
                <line x1="21" y1="21" x2="16.65" y2="16.65" />
              </svg>
              <input
                type="text"
                autoFocus
                placeholder="Search commands, navigate, or filter videos..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                style={{
                  flex: 1,
                  background: 'none',
                  border: 'none',
                  outline: 'none',
                  fontSize: '15px',
                  color: 'var(--text-primary)',
                  fontFamily: 'var(--font-sans)',
                }}
              />
              <button
                onClick={() => setCommandOpen(false)}
                style={{
                  background: 'none',
                  border: 'none',
                  color: 'var(--text-muted)',
                  fontSize: '12px',
                  cursor: 'pointer',
                  fontFamily: 'var(--font-mono)',
                }}
              >
                ESC
              </button>
            </div>

            <div style={{ padding: '12px', maxHeight: '300px', overflowY: 'auto' }}>
              <div style={{ fontSize: '11px', fontWeight: 600, color: 'var(--text-muted)', padding: '6px 10px', textTransform: 'uppercase' }}>
                Quick Navigation
              </div>
              {[
                { title: 'Video Library', subtitle: 'View all your protected videos', path: '/app/videos' },
                { title: 'Studio', subtitle: 'Upload and protect a video', path: '/app/studio' },
                { title: 'Security Status', subtitle: 'Check protection status and settings', path: '/app/security' },
                { title: 'Allowed Domains', subtitle: 'Manage allowed websites', path: '/app/domains' },
                { title: 'Analytics', subtitle: 'Watch time and view stats', path: '/app/analytics' },
              ]
                .filter((c) => c.title.toLowerCase().includes(searchQuery.toLowerCase()) || c.subtitle.toLowerCase().includes(searchQuery.toLowerCase()))
                .map((cmd, idx) => (
                  <div
                    key={idx}
                    onClick={() => {
                      setCommandOpen(false);
                      navigate(cmd.path);
                    }}
                    style={{
                      padding: '10px 12px',
                      borderRadius: '8px',
                      cursor: 'pointer',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '2px',
                    }}
                    onMouseEnter={(e) => (e.currentTarget.style.background = 'var(--bg-secondary)')}
                    onMouseLeave={(e) => (e.currentTarget.style.background = 'transparent')}
                  >
                    <div style={{ fontSize: '14px', fontWeight: 500, color: 'var(--text-primary)' }}>{cmd.title}</div>
                    <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>{cmd.subtitle}</div>
                  </div>
                ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
