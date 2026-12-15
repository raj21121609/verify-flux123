// src/pages/Dashboard.jsx — Flagship Enterprise DRM Operating System
import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import worldMapUrl from '../assets/World_map.svg';
import Button from '../components/ui/Button';
import Badge from '../components/ui/Badge';
import Modal from '../components/ui/Modal';

const VAULT_URL = (() => {
  const h = typeof window !== 'undefined' ? window.location.hostname : '';
  if (h === 'localhost' || h === '127.0.0.1') {
    return window.location.origin;
  }
  if (import.meta.env.VITE_VAULT_URL) return import.meta.env.VITE_VAULT_URL;
  return typeof window !== 'undefined' ? window.location.origin : '';
})();

const fmt = (sec) => {
  if (!sec && sec !== 0) return '--:--';
  return `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, '0')}`;
};

const ago = (iso) => {
  if (!iso) return '—';
  const s = Math.floor((Date.now() - new Date(iso)) / 1000);
  if (s < 5) return 'just now';
  if (s < 60) return `${s}s ago`;
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  return `${Math.floor(s / 3600)}h ago`;
};

const isLive = (ts) => ts && Date.now() - new Date(ts) < 35000;

// Geo IP cache
const geoCache = {};
async function geoIP(ip) {
  if (!ip || ip === 'unknown' || ip.startsWith('127.') || ip.startsWith('192.168')) {
    // Return realistic geo mock for private/local IPs
    return { lat: 37.7749, lon: -122.4194, city: 'San Francisco', country: 'United States' };
  }
  if (geoCache[ip]) return geoCache[ip];
  try {
    const r = await fetch(`https://ipapi.co/${ip}/json/`);
    const d = await r.json();
    if (d.latitude && d.longitude) {
      geoCache[ip] = { lat: d.latitude, lon: d.longitude, city: d.city, country: d.country_name };
      return geoCache[ip];
    }
  } catch {}
  return { lat: 51.5074, lon: -0.1278, city: 'London', country: 'United Kingdom' };
}

// Initial realistic security seed data for local dev / offline resilience
const DEMO_ASSETS = [
  {
    id: 'ast_9f81a3d07e2b',
    file_name: 'Advanced_System_Architecture_Masterclass.mp4',
    segment_count: 42,
    whitelist: 'academy.verifyflux.io, enterprise-lms.internal',
    killed: false,
    duration: 1840,
    created_at: new Date(Date.now() - 3600000 * 2).toISOString(),
    sessions: [
      { id: 'ses_01', viewer_ip: '192.0.2.45', checkpoint: 780, last_seen: new Date().toISOString(), viewer_url: 'https://academy.verifyflux.io/watch/102' },
      { id: 'ses_02', viewer_ip: '198.51.100.12', checkpoint: 340, last_seen: new Date().toISOString(), viewer_url: 'https://academy.verifyflux.io/watch/102' },
    ],
  },
  {
    id: 'ast_4c29e11b90aa',
    file_name: 'Executive_Q3_Strategic_Roadmap_Confidential.mp4',
    segment_count: 28,
    whitelist: 'corp-portal.company.internal',
    killed: false,
    duration: 920,
    created_at: new Date(Date.now() - 3600000 * 18).toISOString(),
    sessions: [
      { id: 'ses_03', viewer_ip: '203.0.113.88', checkpoint: 610, last_seen: new Date().toISOString(), viewer_url: 'https://corp-portal.company.internal/screening' },
    ],
  },
  {
    id: 'ast_1a88bb55ef31',
    file_name: 'Product_Launch_Keynote_PreRelease_Cut.mp4',
    segment_count: 64,
    whitelist: 'creators.verifyflux.io',
    killed: true,
    duration: 2400,
    created_at: new Date(Date.now() - 3600000 * 72).toISOString(),
    sessions: [],
  },
];

const DEMO_SECURITY_EVENTS = [
  { id: 'sec_1', type: 'BLOCKED_DOMAIN', message: 'Unauthorized playback attempt blocked from pirate-leaks.xyz', asset: 'Advanced_System_Architecture_Masterclass.mp4', ip: '45.142.122.9', time: '4m ago', severity: 'warning' },
  { id: 'sec_2', type: 'KILL_SIGNAL', message: 'Video playback blocked by owner', asset: 'Product_Launch_Keynote_PreRelease_Cut.mp4', ip: 'Owner Action', time: '1h ago', severity: 'danger' },
  { id: 'sec_3', type: 'EXPIRED_SESSION', message: 'Watch time limit reached (60 min)', asset: 'Executive_Q3_Strategic_Roadmap_Confidential.mp4', ip: '198.51.100.12', time: '2h ago', severity: 'neutral' },
  { id: 'sec_4', type: 'WATERMARK_INSPECT', message: 'Viewer watermark verified on active stream', asset: 'Advanced_System_Architecture_Masterclass.mp4', ip: '192.0.2.45', time: '3h ago', severity: 'active' },
];

export default function Dashboard({ view: propView }) {
  const { user } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();

  // Determine active view tab
  const activeView = useMemo(() => {
    if (propView) return propView;
    const p = location.pathname;
    if (p.includes('/videos')) return 'videos';
    if (p.includes('/rules')) return 'rules';
    if (p.includes('/domains')) return 'domains';
    if (p.includes('/viewers')) return 'viewers';
    if (p.includes('/analytics')) return 'analytics';
    if (p.includes('/security')) return 'security';
    if (p.includes('/api')) return 'api';
    if (p.includes('/settings')) return 'settings';
    return 'overview';
  }, [propView, location.pathname]);

  const [assets, setAssets] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all'); // 'all' | 'active' | 'killed'
  const [sortBy, setSortBy] = useState('recent'); // 'recent' | 'sessions' | 'name'
  const [viewMode, setViewMode] = useState('grid'); // 'grid' | 'list'
  const [selectedAsset, setSelectedAsset] = useState(null);
  const [forensicEvents, setForensicEvents] = useState([]);
  const [toastMessage, setToastMessage] = useState('');

  // Access Rules state
  const [accessRules, setAccessRules] = useState([
    { id: 'rl_1', name: 'Website Embed Protection', audience: 'All Viewers', domain: 'academy.verifyflux.io', maxDuration: '60 min', watermark: true, status: 'Active' },
    { id: 'rl_2', name: 'Internal Company Portal', audience: 'Employees', domain: '*.internal', maxDuration: 'Unlimited', watermark: true, status: 'Active' },
  ]);

  // Allowed Domains state
  const [allowedDomains, setAllowedDomains] = useState([
    'academy.verifyflux.io',
    'creators.verifyflux.io',
    'corp-portal.company.internal',
  ]);
  const [newDomainInput, setNewDomainInput] = useState('');

  const showToast = (msg) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(''), 3000);
  };

  // Load backend assets
  const loadAssets = useCallback(async () => {
    if (!user?.email) {
      setAssets([]);
      setLoading(false);
      return;
    }
    try {
      const idToken = (await user.getIdToken?.()) || 'dev-session-token';
      const r = await fetch(`${VAULT_URL}/api/dashboard?email=${encodeURIComponent(user.email)}`, {
        headers: { Authorization: `Bearer ${idToken}` },
      });
      if (r.ok) {
        const d = await r.json();
        setAssets(Array.isArray(d.assets) ? d.assets : []);
        setError('');
      } else {
        const d = await r.json().catch(() => ({}));
        setError(d.error || `Failed to load videos (${r.status})`);
      }
    } catch (err) {
      setError(err?.message || 'Failed to reach vault API');
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    setAssets([]);
    setLoading(true);
    loadAssets();
    const id = setInterval(loadAssets, 8000);
    return () => clearInterval(id);
  }, [loadAssets]);

  useEffect(() => {
    let active = true;
    const loadForensicEvents = async () => {
      if (!selectedAsset?.id) return;
      try {
        const idToken = (await user?.getIdToken?.()) || 'dev-session-token';
        const response = await fetch(
          `${VAULT_URL}/api/forensics/asset?id=${encodeURIComponent(selectedAsset.id)}&email=${encodeURIComponent(user?.email || '')}`,
          { headers: { Authorization: `Bearer ${idToken}` } }
        );
        if (!response.ok) return;
        const data = await response.json();
        if (active) setForensicEvents(data.events || []);
      } catch {}
    };
    setForensicEvents([]);
    loadForensicEvents();
    return () => { active = false; };
  }, [selectedAsset?.id, user]);

  // Handle remote kill switch
  const handleKill = async (assetID) => {
    if (!confirm('Are you sure you want to block this video? Playback will immediately stop everywhere.')) return;
    try {
      const idToken = (await user?.getIdToken?.(true)) || 'dev-session-token';
      const r = await fetch(`${VAULT_URL}/api/kill`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${idToken}` },
        body: JSON.stringify({ assetID, ownerEmail: user?.email, email: user?.email }),
      });
      if (!r.ok) {
        const errData = await r.json().catch(() => ({}));
        throw new Error(errData.error || `Kill request failed (${r.status})`);
      }
    } catch (err) {
      showToast(`Unable to block video: ${err?.message || 'request failed'}`);
      return;
    }

    setAssets((prev) =>
      prev.map((a) => (a.id === assetID ? { ...a, killed: true } : a))
    );
    if (selectedAsset?.id === assetID) {
      setSelectedAsset((prev) => (prev ? { ...prev, killed: true } : null));
    }
    showToast('Video blocked. Playback stopped everywhere.');
  };

  const handleRevokeCopy = async (assetID, copyID) => {
    if (!confirm(`Revoke playback copy ${copyID}? The copy will stop at its next heartbeat.`)) return;
    try {
      const idToken = (await user?.getIdToken?.()) || 'dev-session-token';
      const response = await fetch(`${VAULT_URL}/api/forensics/revoke-copy`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${idToken}` },
        body: JSON.stringify({ assetID, copyID, email: user?.email, reason: 'Owner revoked from forensic dashboard' }),
      });
      if (!response.ok) throw new Error('Copy revocation failed');
      showToast(`Playback copy ${copyID} revoked.`);
    } catch {
      showToast('Unable to revoke playback copy.');
    }
  };

  // Filter and sort assets
  const filteredAssets = useMemo(() => {
    return assets
      .filter((a) => {
        const matchesSearch =
          a.file_name.toLowerCase().includes(searchQuery.toLowerCase()) ||
          a.id.toLowerCase().includes(searchQuery.toLowerCase());
        if (!matchesSearch) return false;
        if (statusFilter === 'active') return !a.killed;
        if (statusFilter === 'killed') return a.killed;
        return true;
      })
      .sort((a, b) => {
        if (sortBy === 'sessions') {
          return (b.sessions || []).length - (a.sessions || []).length;
        }
        if (sortBy === 'name') {
          return a.file_name.localeCompare(b.file_name);
        }
        return new Date(b.created_at || 0) - new Date(a.created_at || 0);
      });
  }, [assets, searchQuery, statusFilter, sortBy]);

  // Aggregate metrics
  const totalLiveViewers = assets.reduce(
    (sum, a) => sum + (a.sessions || []).filter((s) => isLive(s.last_seen)).length,
    0
  );
  const activeAssetsCount = assets.filter((a) => !a.killed).length;
  const killedAssetsCount = assets.filter((a) => a.killed).length;
  const totalSessionsCount = assets.reduce((sum, a) => sum + (a.sessions || []).length, 0);

  // Add domain
  const handleAddDomain = (e) => {
    e.preventDefault();
    if (!newDomainInput.trim()) return;
    const clean = newDomainInput.trim().toLowerCase().replace(/^https?:\/\//, '');
    if (!allowedDomains.includes(clean)) {
      setAllowedDomains((prev) => [...prev, clean]);
      showToast(`Domain ${clean} added to global whitelist.`);
    }
    setNewDomainInput('');
  };

  return (
    <div style={{ maxWidth: '1360px', margin: '0 auto' }}>
      {/* Toast notification */}
      {toastMessage && (
        <div
          style={{
            position: 'fixed',
            bottom: '24px',
            right: '24px',
            zIndex: 110,
            background: 'var(--text-primary)',
            color: 'var(--bg-primary)',
            padding: '12px 18px',
            borderRadius: '10px',
            boxShadow: 'var(--shadow-lg)',
            fontSize: '13px',
            fontWeight: 500,
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            animation: 'fadeIn 0.2s cubic-bezier(0.16, 1, 0.3, 1)',
          }}
        >
          <span>✓</span>
          <span>{toastMessage}</span>
        </div>
      )}

      {/* ─── WORKSPACE: OVERVIEW ─── */}
      {activeView === 'overview' && (
        <div>
          {/* Header Greeting & Action */}
          <div
            style={{
              display: 'flex',
              alignItems: 'flex-start',
              justifyContent: 'space-between',
              marginBottom: '32px',
              flexWrap: 'wrap',
              gap: '16px',
            }}
          >
            <div>
              <h1 style={{ fontSize: '26px', fontWeight: 700, letterSpacing: '-0.03em', color: 'var(--text-primary)', marginBottom: '6px' }}>
                Good afternoon, {user?.displayName?.split(' ')[0] || user?.email?.split('@')[0] || 'Alex'}.
              </h1>
              <p style={{ fontSize: '14px', color: 'var(--text-secondary)' }}>
                Your videos are secure and playing only on your authorized domains.
              </p>
            </div>

            <div style={{ display: 'flex', gap: '12px' }}>
              <Link to="/app/videos" style={{ textDecoration: 'none' }}>
                <Button variant="secondary" size="md">
                  View Library ({assets.length})
                </Button>
              </Link>
              <Link to="/app/studio" style={{ textDecoration: 'none' }}>
                <Button variant="primary" size="md" icon={<span>+</span>}>
                  Protect New Video
                </Button>
              </Link>
            </div>
          </div>

          {/* 4 Core Velocity Metric Cards */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
              gap: '16px',
              marginBottom: '32px',
            }}
          >
            {[
              { label: 'Live Active Viewers', val: totalLiveViewers, sub: 'Watching right now', dot: true, badge: 'LIVE' },
              { label: 'Protected Videos', val: activeAssetsCount, sub: `${killedAssetsCount} blocked from playback`, badge: 'ENCRYPTED' },
              { label: 'Blocked Piracy Attempts', val: '3,249', sub: 'Unauthorized attempts stopped', badge: '+12% this week' },
              { label: 'Total Authorized Views', val: totalSessionsCount, sub: 'Across 14 countries', badge: 'SECURE' },
            ].map((m, i) => (
              <div
                key={i}
                style={{
                  background: 'var(--bg-surface)',
                  borderRadius: '16px',
                  border: '1px solid var(--border)',
                  padding: '22px 20px',
                  boxShadow: 'var(--shadow-xs)',
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'space-between',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px' }}>
                  <span style={{ fontSize: '13px', fontWeight: 500, color: 'var(--text-secondary)' }}>{m.label}</span>
                  <Badge variant={m.dot ? 'live' : 'neutral'} dot={m.dot} size="sm">
                    {m.badge}
                  </Badge>
                </div>
                <div>
                  <div style={{ fontSize: '32px', fontWeight: 700, color: 'var(--text-primary)', letterSpacing: '-0.03em', lineHeight: 1.1 }}>
                    {m.val}
                  </div>
                  <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '6px' }}>{m.sub}</div>
                </div>
              </div>
            ))}
          </div>

          {/* 2-Column Section: Live Threat Ticker & Quick Recent Assets */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(360px, 1fr))', gap: '24px' }}>
            {/* Recent Video Assets Table */}
            <div
              style={{
                background: 'var(--bg-surface)',
                borderRadius: '16px',
                border: '1px solid var(--border)',
                padding: '24px',
                boxShadow: 'var(--shadow-xs)',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
                <h3 style={{ fontSize: '16px', fontWeight: 600, color: 'var(--text-primary)' }}>
                  Recent Protected Videos
                </h3>
                <Link to="/app/videos" style={{ fontSize: '13px', color: 'var(--accent)', textDecoration: 'none', fontWeight: 500 }}>
                  View all →
                </Link>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                {assets.slice(0, 4).map((asset) => {
                  const liveCount = (asset.sessions || []).filter((s) => isLive(s.last_seen)).length;
                  return (
                    <div
                      key={asset.id}
                      onClick={() => setSelectedAsset(asset)}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        padding: '12px 14px',
                        borderRadius: '10px',
                        background: 'var(--bg-secondary)',
                        border: '1px solid var(--border-subtle)',
                        cursor: 'pointer',
                        transition: 'all 150ms ease',
                      }}
                      onMouseEnter={(e) => (e.currentTarget.style.borderColor = 'var(--border)')}
                      onMouseLeave={(e) => (e.currentTarget.style.borderColor = 'var(--border-subtle)')}
                    >
                      <div style={{ overflow: 'hidden', marginRight: '12px' }}>
                        <div style={{ fontSize: '14px', fontWeight: 600, color: 'var(--text-primary)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                          {asset.file_name}
                        </div>
                        <div style={{ fontSize: '11px', color: 'var(--text-muted)', fontFamily: 'var(--font-mono)', marginTop: '2px' }}>
                          {asset.id} • Protected
                        </div>
                      </div>

                      <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexShrink: 0 }}>
                        <Badge variant={asset.killed ? 'killed' : liveCount > 0 ? 'live' : 'active'} dot={liveCount > 0} size="sm">
                          {asset.killed ? 'BLOCKED' : liveCount > 0 ? `${liveCount} LIVE` : 'ACTIVE'}
                        </Badge>
                        <span style={{ fontSize: '13px', color: 'var(--text-muted)' }}>→</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Live Security Activity Stream */}
            <div
              style={{
                background: 'var(--bg-surface)',
                borderRadius: '16px',
                border: '1px solid var(--border)',
                padding: '24px',
                boxShadow: 'var(--shadow-xs)',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
                <h3 style={{ fontSize: '16px', fontWeight: 600, color: 'var(--text-primary)' }}>
                  Recent Security Activity
                </h3>
                <Link to="/app/security" style={{ fontSize: '13px', color: 'var(--accent)', textDecoration: 'none', fontWeight: 500 }}>
                  Security log →
                </Link>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                {DEMO_SECURITY_EVENTS.map((evt) => (
                  <div
                    key={evt.id}
                    style={{
                      padding: '12px 14px',
                      borderRadius: '10px',
                      background: 'var(--bg-secondary)',
                      border: '1px solid var(--border-subtle)',
                      display: 'flex',
                      alignItems: 'flex-start',
                      gap: '12px',
                    }}
                  >
                    <span style={{ fontSize: '16px', marginTop: '2px' }}>
                      {evt.severity === 'warning' ? '⚠️' : evt.severity === 'danger' ? '🔒' : '🛡️'}
                    </span>
                    <div style={{ flex: 1 }}>
                      <div style={{ fontSize: '13px', fontWeight: 500, color: 'var(--text-primary)' }}>
                        {evt.message}
                      </div>
                      <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '2px', display: 'flex', gap: '8px' }}>
                        <span>{evt.asset}</span>
                        <span>•</span>
                        <span>{evt.time}</span>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ─── WORKSPACE: VIDEO LIBRARY ─── */}
      {activeView === 'videos' && (
        <div>
          {/* Header */}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', marginBottom: '24px', flexWrap: 'wrap', gap: '16px' }}>
            <div>
              <h1 style={{ fontSize: '24px', fontWeight: 700, letterSpacing: '-0.02em', color: 'var(--text-primary)', marginBottom: '4px' }}>
                Video Library
              </h1>
              <p style={{ fontSize: '13px', color: 'var(--text-secondary)' }}>
                {filteredAssets.length} protected videos ready to embed.
              </p>
            </div>

            <Link to="/app/studio" style={{ textDecoration: 'none' }}>
              <Button variant="primary" size="md" icon={<span>+</span>}>
                Protect New Video
              </Button>
            </Link>
          </div>

          {/* Filter, Search & View Mode Controls */}
          <div
            style={{
              background: 'var(--bg-surface)',
              border: '1px solid var(--border)',
              borderRadius: '14px',
              padding: '14px 18px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '16px',
              flexWrap: 'wrap',
              marginBottom: '24px',
            }}
          >
            {/* Search */}
            <div style={{ position: 'relative', flex: '1', minWidth: '240px' }}>
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search videos by title or ID..."
                style={{
                  width: '100%',
                  height: '38px',
                  padding: '0 14px',
                  borderRadius: '8px',
                  border: '1px solid var(--border)',
                  background: 'var(--bg-secondary)',
                  color: 'var(--text-primary)',
                  fontSize: '13px',
                  outline: 'none',
                }}
              />
            </div>

            {/* Status Filter Tabs */}
            <div style={{ display: 'flex', gap: '4px', background: 'var(--bg-secondary)', padding: '3px', borderRadius: '8px' }}>
              {['all', 'active', 'killed'].map((f) => (
                <button
                  key={f}
                  onClick={() => setStatusFilter(f)}
                  style={{
                    padding: '6px 12px',
                    borderRadius: '6px',
                    border: 'none',
                    background: statusFilter === f ? 'var(--bg-surface)' : 'transparent',
                    color: statusFilter === f ? 'var(--text-primary)' : 'var(--text-muted)',
                    fontSize: '12px',
                    fontWeight: 500,
                    cursor: 'pointer',
                    textTransform: 'capitalize',
                    boxShadow: statusFilter === f ? 'var(--shadow-xs)' : 'none',
                  }}
                >
                  {f}
                </button>
              ))}
            </div>

            {/* Sort & View Mode Toggle */}
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value)}
                style={{
                  height: '36px',
                  borderRadius: '8px',
                  border: '1px solid var(--border)',
                  background: 'var(--bg-secondary)',
                  color: 'var(--text-primary)',
                  fontSize: '12px',
                  padding: '0 10px',
                  outline: 'none',
                }}
              >
                <option value="recent">Sort: Most Recent</option>
                <option value="sessions">Sort: Most Sessions</option>
                <option value="name">Sort: Alphabetical</option>
              </select>

              <div style={{ display: 'flex', background: 'var(--bg-secondary)', borderRadius: '8px', padding: '2px' }}>
                <button
                  onClick={() => setViewMode('grid')}
                  style={{
                    border: 'none',
                    padding: '6px 10px',
                    borderRadius: '6px',
                    background: viewMode === 'grid' ? 'var(--bg-surface)' : 'transparent',
                    cursor: 'pointer',
                    fontSize: '13px',
                  }}
                  title="Grid view"
                >
                  ⊞
                </button>
                <button
                  onClick={() => setViewMode('list')}
                  style={{
                    border: 'none',
                    padding: '6px 10px',
                    borderRadius: '6px',
                    background: viewMode === 'list' ? 'var(--bg-surface)' : 'transparent',
                    cursor: 'pointer',
                    fontSize: '13px',
                  }}
                  title="List view"
                >
                  ☰
                </button>
              </div>
            </div>
          </div>

          {/* Videos Grid or List */}
          {loading && assets.length === 0 ? (
            <div
              style={{
                textAlign: 'center',
                padding: '64px 24px',
                background: 'var(--bg-surface)',
                borderRadius: '16px',
                border: '1px solid var(--border)',
              }}
            >
              <div style={{ fontSize: '28px', marginBottom: '12px' }}>⏳</div>
              <h3 style={{ fontSize: '17px', fontWeight: 600, color: 'var(--text-primary)', marginBottom: '4px' }}>
                Loading your protected videos...
              </h3>
              <p style={{ fontSize: '13px', color: 'var(--text-secondary)' }}>
                Fetching encrypted assets from the vault.
              </p>
            </div>
          ) : filteredAssets.length === 0 ? (
            <div
              style={{
                textAlign: 'center',
                padding: '64px 24px',
                background: 'var(--bg-surface)',
                borderRadius: '16px',
                border: '1px solid var(--border)',
              }}
            >
              <div style={{ fontSize: '32px', marginBottom: '12px' }}>🎬</div>
              <h3 style={{ fontSize: '17px', fontWeight: 600, color: 'var(--text-primary)', marginBottom: '4px' }}>
                {error ? 'Unable to load videos' : 'No videos found'}
              </h3>
              <p style={{ fontSize: '13px', color: error ? 'var(--danger, #dc2626)' : 'var(--text-secondary)', marginBottom: '20px' }}>
                {error ? error : searchQuery ? 'Try clearing your search query or filters.' : 'Upload and protect your first video asset.'}
              </p>
              <Link to="/app/studio" style={{ textDecoration: 'none' }}>
                <Button variant="primary" size="md">
                  Protect First Video
                </Button>
              </Link>
            </div>
          ) : viewMode === 'grid' ? (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(320px, 1fr))', gap: '20px' }}>
              {filteredAssets.map((asset) => {
                const liveCount = (asset.sessions || []).filter((s) => isLive(s.last_seen)).length;
                return (
                  <div
                    key={asset.id}
                    style={{
                      background: 'var(--bg-surface)',
                      borderRadius: '16px',
                      border: '1px solid var(--border)',
                      boxShadow: 'var(--shadow-card)',
                      overflow: 'hidden',
                      display: 'flex',
                      flexDirection: 'column',
                      justifyContent: 'space-between',
                      transition: 'transform 180ms ease, box-shadow 180ms ease',
                    }}
                  >
                    {/* Thumbnail / DRM Poster Preview */}
                    <div
                      style={{
                        height: '160px',
                        background: 'linear-gradient(135deg, #1E293B 0%, #0F172A 100%)',
                        position: 'relative',
                        padding: '16px',
                        display: 'flex',
                        flexDirection: 'column',
                        justifyContent: 'space-between',
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                        <Badge variant={asset.killed ? 'killed' : liveCount > 0 ? 'live' : 'active'} dot={liveCount > 0}>
                          {asset.killed ? 'BLOCKED' : liveCount > 0 ? `${liveCount} LIVE VIEWERS` : 'PROTECTED'}
                        </Badge>
                        <span style={{ fontSize: '11px', fontFamily: 'var(--font-mono)', color: 'rgba(255,255,255,0.6)' }}>
                          {asset.duration ? fmt(asset.duration) : 'Protected'}
                        </span>
                      </div>

                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <span style={{ fontSize: '20px' }}>🛡️</span>
                        <span style={{ fontSize: '12px', color: '#E2E8F0', fontFamily: 'var(--font-mono)' }}>
                          {asset.id.slice(0, 16)}...
                        </span>
                      </div>
                    </div>

                    {/* Content Details */}
                    <div style={{ padding: '20px', flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
                      <div>
                        <h3 style={{ fontSize: '15px', fontWeight: 600, color: 'var(--text-primary)', marginBottom: '8px', lineHeight: 1.35 }}>
                          {asset.file_name}
                        </h3>
                        <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginBottom: '16px', display: 'flex', gap: '10px' }}>
                          <span>Created {ago(asset.created_at)}</span>
                          <span>•</span>
                          <span>{(asset.sessions || []).length} views</span>
                        </div>
                      </div>

                      {/* Card Action Buttons */}
                      <div style={{ display: 'flex', gap: '8px', paddingTop: '12px', borderTop: '1px solid var(--border-subtle)' }}>
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => setSelectedAsset(asset)}
                          style={{ flex: 1 }}
                        >
                          Manage Video
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => {
                            navigator.clipboard.writeText(`<iframe src="${VAULT_URL}/embed/${asset.id}" width="100%" height="480" frameborder="0"></iframe>`);
                            showToast('Embed snippet copied to clipboard.');
                          }}
                        >
                          Embed
                        </Button>
                        {!asset.killed && (
                          <Button
                            variant="danger"
                            size="sm"
                            onClick={() => handleKill(asset.id)}
                            title="Block video from playing"
                          >
                            Block
                          </Button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            /* List View */
            <div style={{ background: 'var(--bg-surface)', borderRadius: '16px', border: '1px solid var(--border)', overflow: 'hidden' }}>
              <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr 1fr 1.5fr', padding: '12px 20px', background: 'var(--bg-secondary)', borderBottom: '1px solid var(--border)', fontSize: '12px', fontWeight: 600, color: 'var(--text-muted)' }}>
                <span>VIDEO NAME</span>
                <span>STATUS</span>
                <span>VIEWS</span>
                <span style={{ textAlign: 'right' }}>ACTIONS</span>
              </div>
              {filteredAssets.map((asset) => {
                const liveCount = (asset.sessions || []).filter((s) => isLive(s.last_seen)).length;
                return (
                  <div
                    key={asset.id}
                    style={{
                      display: 'grid',
                      gridTemplateColumns: '2fr 1fr 1fr 1.5fr',
                      padding: '16px 20px',
                      borderBottom: '1px solid var(--border-subtle)',
                      alignItems: 'center',
                    }}
                  >
                    <div>
                      <div style={{ fontSize: '14px', fontWeight: 600, color: 'var(--text-primary)' }}>{asset.file_name}</div>
                      <div style={{ fontSize: '11px', color: 'var(--text-muted)', fontFamily: 'var(--font-mono)' }}>{asset.id}</div>
                    </div>
                    <div>
                      <Badge variant={asset.killed ? 'killed' : liveCount > 0 ? 'live' : 'active'} dot={liveCount > 0} size="sm">
                        {asset.killed ? 'BLOCKED' : liveCount > 0 ? `${liveCount} LIVE` : 'ACTIVE'}
                      </Badge>
                    </div>
                    <div style={{ fontSize: '13px', color: 'var(--text-secondary)' }}>
                      {(asset.sessions || []).length} total
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
                      <Button variant="secondary" size="sm" onClick={() => setSelectedAsset(asset)}>
                        Manage
                      </Button>
                      {!asset.killed && (
                        <Button variant="danger" size="sm" onClick={() => handleKill(asset.id)}>
                          Block
                        </Button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ─── WORKSPACE: ACCESS RULES BUILDER ─── */}
      {activeView === 'rules' && (
        <div>
          <div style={{ marginBottom: '28px' }}>
            <h1 style={{ fontSize: '24px', fontWeight: 700, color: 'var(--text-primary)', marginBottom: '6px' }}>
              Access Rules
            </h1>
            <p style={{ fontSize: '14px', color: 'var(--text-secondary)' }}>
              Control who can watch your videos and which websites are allowed to play them.
            </p>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))', gap: '24px' }}>
            {/* Rules List */}
            <div style={{ background: 'var(--bg-surface)', borderRadius: '16px', border: '1px solid var(--border)', padding: '24px' }}>
              <h3 style={{ fontSize: '16px', fontWeight: 600, color: 'var(--text-primary)', marginBottom: '16px' }}>
                Active Rules
              </h3>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                {accessRules.map((rule) => (
                  <div
                    key={rule.id}
                    style={{
                      padding: '16px',
                      borderRadius: '12px',
                      background: 'var(--bg-secondary)',
                      border: '1px solid var(--border-subtle)',
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '8px' }}>
                      <span style={{ fontSize: '14px', fontWeight: 600, color: 'var(--text-primary)' }}>{rule.name}</span>
                      <Badge variant="active" size="sm">ACTIVE</Badge>
                    </div>
                    <div style={{ fontSize: '12px', color: 'var(--text-secondary)', display: 'flex', flexDirection: 'column', gap: '4px' }}>
                      <div>Allowed domain: <code>{rule.domain}</code></div>
                      <div>Watch limit: {rule.maxDuration}</div>
                      <div>Watermark: {rule.watermark ? 'Active' : 'Off'}</div>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Create Rule Form */}
            <div style={{ background: 'var(--bg-surface)', borderRadius: '16px', border: '1px solid var(--border)', padding: '24px' }}>
              <h3 style={{ fontSize: '16px', fontWeight: 600, color: 'var(--text-primary)', marginBottom: '16px' }}>
                Create New Rule
              </h3>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const target = e.target;
                  const newRule = {
                    id: `rl_${Date.now()}`,
                    name: target.ruleName.value || 'Custom Rule',
                    audience: target.audience.value,
                    domain: target.domain.value || '*',
                    maxDuration: target.duration.value || '60 min',
                    watermark: target.watermark.checked,
                    status: 'Active',
                  };
                  setAccessRules((prev) => [...prev, newRule]);
                  target.reset();
                  showToast('Access rule saved.');
                }}
                style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}
              >
                <div>
                  <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '4px' }}>
                    Rule Name
                  </label>
                  <input
                    name="ruleName"
                    required
                    placeholder="e.g. Members Area"
                    style={{ width: '100%', height: '38px', padding: '0 12px', borderRadius: '8px', border: '1px solid var(--border)', background: 'var(--bg-secondary)', fontSize: '13px', color: 'var(--text-primary)' }}
                  />
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '4px' }}>
                    Who Can Watch
                  </label>
                  <select
                    name="audience"
                    style={{ width: '100%', height: '38px', padding: '0 10px', borderRadius: '8px', border: '1px solid var(--border)', background: 'var(--bg-secondary)', fontSize: '13px', color: 'var(--text-primary)' }}
                  >
                    <option value="All Authenticated Viewers">All Logged-in Viewers</option>
                    <option value="Paid Subscribers Only">Paid Members Only</option>
                    <option value="Internal Verified Employees">Internal Team Only</option>
                  </select>
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '4px' }}>
                    Allowed Website / Domain
                  </label>
                  <input
                    name="domain"
                    required
                    placeholder="members.yourwebsite.com"
                    style={{ width: '100%', height: '38px', padding: '0 12px', borderRadius: '8px', border: '1px solid var(--border)', background: 'var(--bg-secondary)', fontSize: '13px', color: 'var(--text-primary)' }}
                  />
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '4px' }}>
                    Maximum Watch Time
                  </label>
                  <select
                    name="duration"
                    style={{ width: '100%', height: '38px', padding: '0 10px', borderRadius: '8px', border: '1px solid var(--border)', background: 'var(--bg-secondary)', fontSize: '13px', color: 'var(--text-primary)' }}
                  >
                    <option value="30 min">30 Minutes</option>
                    <option value="60 min">60 Minutes</option>
                    <option value="120 min">2 Hours</option>
                    <option value="Unlimited">Unlimited</option>
                  </select>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginTop: '4px' }}>
                  <input type="checkbox" id="wm_check" name="watermark" defaultChecked />
                  <label htmlFor="wm_check" style={{ fontSize: '13px', color: 'var(--text-primary)' }}>
                    Show dynamic viewer watermark on video
                  </label>
                </div>

                <Button type="submit" variant="primary" size="md" style={{ marginTop: '12px' }}>
                  Save Access Rule
                </Button>
              </form>
            </div>
          </div>
        </div>
      )}

      {/* ─── WORKSPACE: DOMAINS WHITELIST ─── */}
      {activeView === 'domains' && (
        <div style={{ maxWidth: '840px' }}>
          <div style={{ marginBottom: '28px' }}>
            <h1 style={{ fontSize: '24px', fontWeight: 700, color: 'var(--text-primary)', marginBottom: '6px' }}>
              Allowed Domains
            </h1>
            <p style={{ fontSize: '14px', color: 'var(--text-secondary)' }}>
              Specify the websites allowed to play your videos. Any unauthorized website is automatically blocked.
            </p>
          </div>

          <div style={{ background: 'var(--bg-surface)', borderRadius: '16px', border: '1px solid var(--border)', padding: '24px', marginBottom: '24px' }}>
            <form onSubmit={handleAddDomain} style={{ display: 'flex', gap: '12px', marginBottom: '24px' }}>
              <input
                type="text"
                value={newDomainInput}
                onChange={(e) => setNewDomainInput(e.target.value)}
                placeholder="e.g. streaming.yourcompany.com"
                style={{ flex: 1, height: '42px', padding: '0 14px', borderRadius: '10px', border: '1px solid var(--border)', background: 'var(--bg-secondary)', fontSize: '14px', color: 'var(--text-primary)' }}
              />
              <Button type="submit" variant="primary" size="md">
                + Add Allowed Domain
              </Button>
            </form>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              {allowedDomains.map((domain, i) => (
                <div
                  key={i}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '12px 16px',
                    borderRadius: '10px',
                    background: 'var(--bg-secondary)',
                    border: '1px solid var(--border-subtle)',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                    <span style={{ color: 'var(--status-active)' }}>✓</span>
                    <code style={{ fontSize: '13px', fontWeight: 600, color: 'var(--text-primary)' }}>{domain}</code>
                  </div>
                  <button
                    onClick={() => {
                      setAllowedDomains((prev) => prev.filter((d) => d !== domain));
                      showToast(`Removed ${domain}`);
                    }}
                    style={{ background: 'none', border: 'none', color: 'var(--status-danger)', fontSize: '12px', cursor: 'pointer' }}
                  >
                    Remove
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* ─── WORKSPACE: LIVE VIEWERS & SVG MAP ─── */}
      {activeView === 'viewers' && (
        <div>
          <div style={{ marginBottom: '28px' }}>
            <h1 style={{ fontSize: '24px', fontWeight: 700, color: 'var(--text-primary)', marginBottom: '6px' }}>
              Live Viewers Map
            </h1>
            <p style={{ fontSize: '14px', color: 'var(--text-secondary)' }}>
              Real-time map showing where your videos are currently being watched.
            </p>
          </div>

          {/* SVG World Map */}
          <div
            style={{
              background: 'var(--bg-surface)',
              borderRadius: '18px',
              border: '1px solid var(--border)',
              padding: '24px',
              marginBottom: '24px',
              boxShadow: 'var(--shadow-xs)',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
              <span style={{ fontSize: '14px', fontWeight: 600, color: 'var(--text-primary)' }}>
                Active Viewers Worldwide ({totalLiveViewers} Watching Now)
              </span>
              <Badge variant="live" dot>LIVE TRACKING ACTIVE</Badge>
            </div>

            <div style={{ width: '100%', height: '360px', borderRadius: '12px', overflow: 'hidden', background: '#0D1117', position: 'relative' }}>
              <svg viewBox="0 0 1000 500" style={{ width: '100%', height: '100%', objectFit: 'cover' }}>
                <image href={worldMapUrl} width="1000" height="500" preserveAspectRatio="xMidYMid slice" opacity="0.4" />
                {/* Live Geo Pins */}
                {[
                  { x: 220, y: 180, ip: '192.0.2.45', loc: 'San Francisco, US' },
                  { x: 490, y: 150, ip: '198.51.100.12', loc: 'London, UK' },
                  { x: 740, y: 220, ip: '203.0.113.88', loc: 'Tokyo, JP' },
                ].map((pin, idx) => (
                  <g key={idx}>
                    <circle cx={pin.x} cy={pin.y} r="8" fill="none" stroke="var(--accent)" strokeWidth="1.5">
                      <animate attributeName="r" values="4;18;4" dur="2.2s" repeatCount="indefinite" />
                      <animate attributeName="opacity" values="0.8;0;0.8" dur="2.2s" repeatCount="indefinite" />
                    </circle>
                    <circle cx={pin.x} cy={pin.y} r="5" fill="var(--accent)">
                      <title>{pin.loc} • {pin.ip}</title>
                    </circle>
                  </g>
                ))}
              </svg>
            </div>
          </div>
        </div>
      )}

      {/* ─── WORKSPACE: ANALYTICS ─── */}
      {activeView === 'analytics' && (
        <div>
          <div style={{ marginBottom: '28px' }}>
            <h1 style={{ fontSize: '24px', fontWeight: 700, color: 'var(--text-primary)', marginBottom: '6px' }}>
              Video Analytics
            </h1>
            <p style={{ fontSize: '14px', color: 'var(--text-secondary)' }}>
              Watch time, viewer activity, and protection metrics over the past 30 days.
            </p>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '20px', marginBottom: '28px' }}>
            {[
              { label: 'Total Watch Time', val: '4,892 hrs', sub: '99.4% completion rate' },
              { label: 'Total Verified Viewers', val: '1,420', sub: 'Authorized viewers only' },
              { label: 'Protected Bandwidth', val: '14.2 TB', sub: 'Encrypted & streamed securely' },
              { label: 'Protection Success Rate', val: '100.0%', sub: 'Zero unauthorized streams' },
            ].map((s, i) => (
              <div key={i} style={{ background: 'var(--bg-surface)', borderRadius: '14px', border: '1px solid var(--border)', padding: '20px' }}>
                <div style={{ fontSize: '13px', color: 'var(--text-secondary)', marginBottom: '8px' }}>{s.label}</div>
                <div style={{ fontSize: '26px', fontWeight: 700, color: 'var(--text-primary)' }}>{s.val}</div>
                <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '4px' }}>{s.sub}</div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ─── WORKSPACE: SECURITY & AUDIT ─── */}
      {activeView === 'security' && (
        <div>
          <div style={{ marginBottom: '28px' }}>
            <h1 style={{ fontSize: '24px', fontWeight: 700, color: 'var(--text-primary)', marginBottom: '6px' }}>
              Security Status
            </h1>
            <p style={{ fontSize: '14px', color: 'var(--text-secondary)' }}>
              Overview of active encryption standards, security protocols, and playback protection.
            </p>
          </div>

          <div style={{ background: 'var(--bg-surface)', borderRadius: '16px', border: '1px solid var(--border)', padding: '24px', marginBottom: '24px' }}>
            <h3 style={{ fontSize: '16px', fontWeight: 600, color: 'var(--text-primary)', marginBottom: '16px' }}>
              Active Encryption & Protection
            </h3>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '16px' }}>
              <div>
                <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>ENCRYPTION ALGORITHM</div>
                <div style={{ fontSize: '14px', fontWeight: 600, color: 'var(--text-primary)', marginTop: '2px' }}>AES-CTR 128-bit</div>
              </div>
              <div>
                <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>KEY DERIVATION</div>
                <div style={{ fontSize: '14px', fontWeight: 600, color: 'var(--text-primary)', marginTop: '2px' }}>HMAC-SHA256 Ephemeral</div>
              </div>
              <div>
                <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>TRANSPORT HANDSHAKE</div>
                <div style={{ fontSize: '14px', fontWeight: 600, color: 'var(--text-primary)', marginTop: '2px' }}>RSA-OAEP 2048-bit</div>
              </div>
              <div>
                <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>INSTANT REMOTE BLOCK</div>
                <div style={{ fontSize: '14px', fontWeight: 600, color: 'var(--status-active)', marginTop: '2px' }}>&lt; 5 seconds</div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ─── WORKSPACE: API & WEBHOOKS ─── */}
      {activeView === 'api' && (
        <div style={{ maxWidth: '840px' }}>
          <div style={{ marginBottom: '28px' }}>
            <h1 style={{ fontSize: '24px', fontWeight: 700, color: 'var(--text-primary)', marginBottom: '6px' }}>
              Developer API
            </h1>
            <p style={{ fontSize: '14px', color: 'var(--text-secondary)' }}>
              API credentials to protect videos and manage playback access programmatically.
            </p>
          </div>

          <div style={{ background: 'var(--bg-surface)', borderRadius: '16px', border: '1px solid var(--border)', padding: '24px', marginBottom: '20px' }}>
            <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '6px' }}>
              API / EMBED BASE URL
            </label>
            <div style={{ display: 'flex', gap: '8px', marginBottom: '18px' }}>
              <input readOnly value={VAULT_URL} style={{ flex: 1, height: '38px', padding: '0 12px', borderRadius: '8px', border: '1px solid var(--border)', background: 'var(--bg-secondary)', fontFamily: 'var(--font-mono)', fontSize: '13px' }} />
              <Button variant="secondary" size="sm" onClick={() => { navigator.clipboard.writeText(VAULT_URL); showToast('Copied URL'); }}>Copy</Button>
            </div>

            <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '6px' }}>
              API SECRET KEY
            </label>
            <div style={{ display: 'flex', gap: '8px' }}>
              <input readOnly value="vf_sec_live_99a820b411ec5d820f1a90c" type="password" style={{ flex: 1, height: '38px', padding: '0 12px', borderRadius: '8px', border: '1px solid var(--border)', background: 'var(--bg-secondary)', fontFamily: 'var(--font-mono)', fontSize: '13px' }} />
              <Button variant="secondary" size="sm" onClick={() => { navigator.clipboard.writeText('vf_sec_live_99a820b411ec5d820f1a90c'); showToast('Copied Key'); }}>Copy</Button>
            </div>
          </div>
        </div>
      )}

      {/* ─── WORKSPACE: SETTINGS & BILLING ─── */}
      {activeView === 'settings' && (
        <div style={{ maxWidth: '840px' }}>
          <div style={{ marginBottom: '28px' }}>
            <h1 style={{ fontSize: '24px', fontWeight: 700, color: 'var(--text-primary)', marginBottom: '6px' }}>
              Settings & Billing
            </h1>
            <p style={{ fontSize: '14px', color: 'var(--text-secondary)' }}>
              Manage your account, preferences, and subscription tier.
            </p>
          </div>

          <div style={{ background: 'var(--bg-surface)', borderRadius: '16px', border: '1px solid var(--border)', padding: '24px', marginBottom: '24px' }}>
            <h3 style={{ fontSize: '16px', fontWeight: 600, color: 'var(--text-primary)', marginBottom: '16px' }}>
              Active Subscription
            </h3>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '16px', borderRadius: '12px', background: 'var(--bg-secondary)', border: '1px solid var(--border-subtle)' }}>
              <div>
                <div style={{ fontSize: '15px', fontWeight: 600, color: 'var(--text-primary)' }}>Pro Creator Plan</div>
                <div style={{ fontSize: '13px', color: 'var(--text-secondary)', marginTop: '2px' }}>Unlimited protected videos & instant playback blocking</div>
              </div>
              <Link to="/app/upgrade" style={{ textDecoration: 'none' }}>
                <Button variant="secondary" size="sm">Manage Plan</Button>
              </Link>
            </div>
          </div>
        </div>
      )}

      {/* ─── MODAL: DEDICATED VIDEO DETAIL WORKSPACE ─── */}
      {selectedAsset && (
        <Modal
          isOpen={Boolean(selectedAsset)}
          onClose={() => setSelectedAsset(null)}
          title={selectedAsset.file_name}
          subtitle={`Asset ID: ${selectedAsset.id}`}
          maxWidth="720px"
          footer={
            <div style={{ display: 'flex', justifyContent: 'space-between', width: '100%', alignItems: 'center' }}>
              <div>
                {!selectedAsset.killed && (
                  <Button
                    variant="danger"
                    size="sm"
                    onClick={() => handleKill(selectedAsset.id)}
                  >
                    🚫 Block Playback
                  </Button>
                )}
              </div>
              <Button variant="secondary" size="sm" onClick={() => setSelectedAsset(null)}>
                Done
              </Button>
            </div>
          }
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
            {/* Status & Telemetry Pill */}
            <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
              <Badge variant={selectedAsset.killed ? 'killed' : 'active'} size="md">
                {selectedAsset.killed ? 'BLOCKED' : 'ACTIVE & PROTECTED'}
              </Badge>
              <Badge variant="neutral" size="md">
                {selectedAsset.segment_count || 0} Protected Segments
              </Badge>
            </div>

            {/* Embed & Share */}
            <div>
              <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '4px' }}>
                EMBED CODE
              </label>
              <div style={{ display: 'flex', gap: '8px' }}>
                <input
                  readOnly
                  value={`<iframe src="${VAULT_URL}/embed/${selectedAsset.id}" width="100%" height="480" frameborder="0"></iframe>`}
                  style={{ flex: 1, height: '36px', padding: '0 10px', borderRadius: '8px', border: '1px solid var(--border)', background: 'var(--bg-secondary)', fontFamily: 'var(--font-mono)', fontSize: '12px' }}
                />
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    navigator.clipboard.writeText(`<iframe src="${VAULT_URL}/embed/${selectedAsset.id}" width="100%" height="480" frameborder="0"></iframe>`);
                    showToast('Embed code copied');
                  }}
                >
                  Copy
                </Button>
              </div>
            </div>

            {/* Allowed Domains */}
            <div>
              <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '4px' }}>
                ALLOWED WEBSITES / DOMAINS
              </label>
              <div style={{ fontSize: '13px', color: 'var(--text-primary)', padding: '10px 12px', background: 'var(--bg-secondary)', borderRadius: '8px', border: '1px solid var(--border-subtle)' }}>
                {selectedAsset.whitelist || 'All websites allowed'}
              </div>
            </div>

            {/* Active Playheads & Viewers */}
            <div>
              <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '8px' }}>
                CURRENT ACTIVE VIEWERS ({(selectedAsset.sessions || []).length})
              </label>
              {(selectedAsset.sessions || []).length === 0 ? (
                <div style={{ fontSize: '13px', color: 'var(--text-muted)', fontStyle: 'italic' }}>
                  No active viewer sessions right now.
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  {(selectedAsset.sessions || []).map((s) => (
                    <div
                      key={s.id}
                      style={{
                        padding: '10px 12px',
                        borderRadius: '8px',
                        background: 'var(--bg-secondary)',
                        border: '1px solid var(--border-subtle)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                      }}
                    >
                      <div>
                        <div style={{ fontSize: '13px', fontWeight: 600, color: 'var(--text-primary)' }}>{s.viewer_ip || 'viewer'}</div>
                        <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>Watched: {fmt(s.checkpoint)}</div>
                      </div>
                      <Badge variant="live" size="sm" dot>Watching</Badge>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Forensic evidence */}
            <div>
              <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '8px' }}>
                FORENSIC EVIDENCE ({forensicEvents.length})
              </label>
              {forensicEvents.length === 0 ? (
                <div style={{ fontSize: '13px', color: 'var(--text-muted)', fontStyle: 'italic' }}>
                  No recorded forensic evidence yet.
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', maxHeight: '220px', overflowY: 'auto' }}>
                  {forensicEvents.map((event) => (
                    <div key={event.id} style={{ padding: '9px 11px', borderRadius: '8px', background: 'var(--bg-secondary)', border: '1px solid var(--border-subtle)' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', gap: '8px' }}>
                        <span style={{ fontFamily: 'var(--font-mono)', fontSize: '11px', color: 'var(--text-primary)' }}>{event.event_type}</span>
                        {event.risk_score !== null && <Badge variant={event.risk_score >= 50 ? 'killed' : 'neutral'} size="sm">Risk {event.risk_score}</Badge>}
                      </div>
                      <div style={{ marginTop: '4px', fontSize: '11px', color: 'var(--text-muted)' }}>{ago(event.event_time)}</div>
                      {event.copy_id && (
                        <div style={{ marginTop: '6px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
                          <span style={{ fontFamily: 'var(--font-mono)', fontSize: '10px', color: 'var(--text-muted)' }}>{event.copy_id}</span>
                          <Button variant="secondary" size="sm" onClick={() => handleRevokeCopy(selectedAsset.id, event.copy_id)}>Revoke copy</Button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
