// src/pages/Dashboard.jsx — Redesigned with premium light/dark theme and full geotracking functionality
import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import worldMapUrl from '../assets/World_map.svg';

const VAULT_URL = (() => {
  if (import.meta.env.VITE_VAULT_URL) return import.meta.env.VITE_VAULT_URL;
  const h = window.location.hostname;
  return h === 'localhost' || h === '127.0.0.1' ? 'http://localhost:3001' : window.location.origin;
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

const isLive = (ts) => ts && Date.now() - new Date(ts) < 30000;

const hashHue = (id) => {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) & 0xffffffff;
  return Math.abs(h) % 360;
};
const viewerColor = (id) => `hsl(${hashHue(id)}, 75%, 60%)`;

// Geo IP cache
const geoCache = {};
async function geoIP(ip) {
  if (!ip || ip === 'unknown' || ip.startsWith('127.') || ip.startsWith('192.168')) return null;
  if (geoCache[ip]) return geoCache[ip];
  try {
    const r = await fetch(`https://ipapi.co/${ip}/json/`);
    const d = await r.json();
    if (d.latitude && d.longitude) {
      geoCache[ip] = { lat: d.latitude, lon: d.longitude, city: d.city, country: d.country_name };
      return geoCache[ip];
    }
  } catch { }
  return null;
}

function StatBox({ val, label, live = false }) {
  return (
    <div className="ev-stat-box">
      <div className="ev-stat-header">
        {live && val > 0 && <span className="ev-live-dot" />}
        <span className={`ev-stat-val ${live && val > 0 ? 'ev-live-val' : ''}`}>
          {val}
        </span>
      </div>
      <div className="ev-stat-label">{label}</div>
    </div>
  );
}

function AssetCard({ asset, onTrack, onKill }) {
  const live = (asset.sessions || []).filter((s) => isLive(s.last_seen)).length;

  return (
    <div className={`ev-asset-card ${asset.killed ? 'killed' : live > 0 ? 'live' : ''}`}>
      <div className="ev-card-top">
        <span className="ev-card-icon">
          {asset.killed ? '💀' : live > 0 ? '📡' : '🔒'}
        </span>
        <span className={`ev-card-badge ${asset.killed ? 'badge-killed' : live > 0 ? 'badge-live' : 'badge-active'}`}>
          {asset.killed ? 'KILLED' : live > 0 ? 'LIVE' : 'ACTIVE'}
        </span>
      </div>

      <h4 className="ev-card-title">{asset.file_name}</h4>
      <code className="ev-card-id">{asset.id.slice(0, 16)}…</code>

      <div className="ev-card-stats-grid">
        <div className="ev-card-stat">
          <span className="ev-card-stat-num">{live}</span>
          <span className="ev-card-stat-label">LIVE</span>
        </div>
        <div className="ev-card-stat">
          <span className="ev-card-stat-num">{(asset.sessions || []).length}</span>
          <span className="ev-card-stat-label">SESSIONS</span>
        </div>
        <div className="ev-card-stat">
          <span className="ev-card-stat-num">{asset.segment_count || 0}</span>
          <span className="ev-card-stat-label">SEGMENTS</span>
        </div>
      </div>

      <div className="ev-card-actions">
        <button className="ev-card-btn" onClick={() => onTrack(asset)}>
          {live > 0 ? '📡 Live Track' : '📊 View Stats'}
        </button>
        {!asset.killed && (
          <button className="ev-card-kill-btn" onClick={() => onKill(asset.id)} title="Kill Asset">
            💀
          </button>
        )}
      </div>
    </div>
  );
}

function WorldMap({ sessions }) {
  const [geo, setGeo] = useState({});
  useEffect(() => {
    sessions.filter((s) => isLive(s.last_seen)).forEach(async (s) => {
      if (s.viewer_ip && !geo[s.viewer_ip]) {
        const g = await geoIP(s.viewer_ip);
        if (g) setGeo((prev) => ({ ...prev, [s.viewer_ip]: g }));
      }
    });
  }, [sessions]);

  const toXY = (lat, lon) => ({ x: ((lon + 180) / 360) * 1000, y: ((90 - lat) / 180) * 500 });

  return (
    <div className="ev-worldmap-container">
      <svg viewBox="0 0 1000 500" className="ev-worldmap-svg">
        <image href={worldMapUrl} width="1000" height="500" preserveAspectRatio="xMidYMid slice" />
        {sessions
          .filter((s) => isLive(s.last_seen))
          .map((s) => {
            const g = geo[s.viewer_ip];
            if (!g) return null;
            const { x, y } = toXY(g.lat, g.lon);
            const col = viewerColor(s.id);
            return (
              <g key={s.id}>
                <circle cx={x} cy={y} r="10" fill="none" stroke={col} strokeWidth="1.5" opacity="0.6">
                  <animate attributeName="r" values="4;18;4" dur="2.2s" repeatCount="indefinite" />
                  <animate attributeName="opacity" values="0.7;0;0.7" dur="2.2s" repeatCount="indefinite" />
                </circle>
                <circle cx={x} cy={y} r="5" fill={col} opacity="0.95">
                  <title>
                    {g.city}, {g.country} — {s.viewer_ip}
                  </title>
                </circle>
              </g>
            );
          })}
      </svg>
    </div>
  );
}

function TrackingModal({ asset, onClose, onKill }) {
  const [data, setData] = useState(asset);
  const refresh = useCallback(async () => {
    try {
      const r = await fetch(`${VAULT_URL}/api/dashboard/asset?id=${asset.id}`);
      if (r.ok) setData(await r.json());
    } catch { }
  }, [asset.id]);

  useEffect(() => {
    const id = setInterval(refresh, 5000);
    return () => clearInterval(id);
  }, [refresh]);

  const active = (data.sessions || []).filter((s) => isLive(s.last_seen));
  const duration = data.duration || Math.max(300, ...(data.sessions || []).map((s) => (s.checkpoint || 0) * 1.1));

  return (
    <div className="ev-modal-overlay" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="ev-modal-card">
        {/* Header */}
        <div className="ev-modal-header">
          <div className="ev-modal-header-left">
            <span className="ev-modal-icon">{active.length > 0 ? '📡' : '🔒'}</span>
            <div className="ev-modal-header-text">
              <h3 className="ev-modal-title">{data.file_name}</h3>
              <code className="ev-modal-id">{data.id}</code>
            </div>
          </div>
          <button className="ev-modal-close-btn" onClick={onClose}>✕</button>
        </div>

        {/* Body */}
        <div className="ev-modal-body">
          <div className="ev-modal-section">
            <h4 className="ev-modal-section-title">Viewer Locations ({active.length} active)</h4>
            <WorldMap sessions={data.sessions || []} />
          </div>

          <div className="ev-modal-section">
            <h4 className="ev-modal-section-title">Live Playheads (pings every 5s)</h4>
            {active.length === 0 ? (
              <p className="ev-modal-empty-text">No active playheads</p>
            ) : (
              <div className="ev-playheads-list">
                {active.map((s) => {
                  const col = viewerColor(s.id);
                  const pct = Math.min(((s.checkpoint || 0) / duration) * 100, 100);
                  return (
                    <div key={s.id} className="ev-playhead-row">
                      <div className="ev-playhead-info">
                        <div className="ev-playhead-viewer-details">
                          <span className="ev-playhead-ip">{s.viewer_ip || 'viewer'}</span>
                          {s.forensic_fingerprint && (
                            <span className="ev-playhead-fingerprint" title={`Full fingerprint: ${s.forensic_fingerprint}`}>
                              🔬 FW:{s.forensic_fingerprint.slice(0, 8)}
                            </span>
                          )}
                        </div>
                        <span className="ev-playhead-time" style={{ color: col }}>{fmt(s.checkpoint)}</span>
                      </div>
                      <div className="ev-playhead-progress-bg">
                        <div
                          className="ev-playhead-progress-bar"
                          style={{
                            width: `${pct}%`,
                            background: col,
                            boxShadow: `0 0 6px ${col}`
                          }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Kill Action */}
          <div className="ev-modal-footer">
            <button
              onClick={() => {
                if (confirm(`Kill "${data.file_name}"?`)) onKill(data.id);
              }}
              className="ev-modal-kill-btn"
            >
              💀 Kill Asset — Revoke All Playback Globally
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function Dashboard() {
  const { user } = useAuth();
  const [assets, setAssets] = useState([]);
  const [loading, setLoad] = useState(true);
  const [error, setError] = useState('');
  const [tracking, setTrack] = useState(null);
  const pollRef = useRef(null);

  const load = useCallback(async () => {
    if (!user?.email) return;
    try {
      const r = await fetch(`${VAULT_URL}/api/dashboard?email=${encodeURIComponent(user.email)}`);
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const d = await r.json();
      setAssets(d.assets || []);
    } catch (e) {
      setError(e.message);
    } finally {
      setLoad(false);
    }
  }, [user?.email]);

  useEffect(() => {
    load();
    pollRef.current = setInterval(load, 8000);
    return () => clearInterval(pollRef.current);
  }, [load]);

  const handleKill = async (assetID) => {
    try {
      await fetch(`${VAULT_URL}/api/kill`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ assetID, ownerEmail: user.email }),
      });
      await load();
      if (tracking?.id === assetID) setTrack(null);
    } catch (e) {
      alert('Kill failed: ' + e.message);
    }
  };

  const totalLive = assets.reduce((s, a) => s + (a.sessions || []).filter((x) => isLive(x.last_seen)).length, 0);
  const sorted = [...assets].sort((a, b) => {
    const al = (a.sessions || []).filter((s) => isLive(s.last_seen)).length;
    const bl = (b.sessions || []).filter((s) => isLive(s.last_seen)).length;
    return bl - al || new Date(b.created_at) - new Date(a.created_at);
  });

  return (
    <div className="ev-dashboard-root">
      {/* Header */}
      <div className="ev-dashboard-header">
        <div>
          <span className="ev-dashboard-breadcrumb">Cockpit / Console</span>
          <h1 className="ev-dashboard-title">Secure Video Cockpit</h1>
          <p className="ev-dashboard-subtitle">Manage and track your protected media assets in real‑time</p>
        </div>
        <Link to="/app/studio" className="ev-dashboard-add-btn">
          + Protect New Video
        </Link>
      </div>

      {/* Stats Panel */}
      <div className="ev-stats-panel">
        <StatBox val={totalLive} label="Live Viewers" live />
        <div className="ev-stat-divider" />
        <StatBox val={assets.filter((a) => !a.killed).length} label="Active Assets" />
        <div className="ev-stat-divider" />
        <StatBox val={assets.filter((a) => a.killed).length} label="Killed Assets" />
        <div className="ev-stat-divider" />
        <StatBox val={assets.reduce((s, a) => s + (a.sessions || []).length, 0)} label="Total Sessions" />
      </div>

      {/* Error Message */}
      {error && <div className="ev-dashboard-error">⚠️ {error}</div>}

      {/* Loading Indicator */}
      {loading && (
        <div className="ev-dashboard-loading">
          <div className="ev-spinner" />
        </div>
      )}

      {/* Empty State */}
      {!loading && assets.length === 0 && !error && (
        <div className="ev-empty-panel">
          <div className="ev-empty-icon">🎬</div>
          <h3 className="ev-empty-title">No protected assets yet</h3>
          <p className="ev-empty-desc">Upload, segment, and encrypt your first video to see it here.</p>
          <Link to="/app/studio" className="ev-empty-btn">Protect Your First Video →</Link>
        </div>
      )}

      {/* Assets Grid */}
      <div className="ev-assets-grid">
        {sorted.map((asset) => (
          <AssetCard key={asset.id} asset={asset} onTrack={setTrack} onKill={handleKill} />
        ))}
      </div>

      {/* Tracking Modal */}
      {tracking && (
        <TrackingModal asset={tracking} onClose={() => setTrack(null)} onKill={handleKill} />
      )}

      {/* Scoped styles matching the premium Landing aesthetics */}
      <style>{`
        .ev-dashboard-root {
          padding: 40px 24px 80px;
          max-width: 1100px;
          margin: 0 auto;
          color: var(--text-primary);
        }

        .ev-dashboard-header {
          display: flex;
          justify-content: space-between;
          align-items: center;
          flex-wrap: wrap;
          gap: 20px;
          margin-bottom: 40px;
        }

        .ev-dashboard-breadcrumb {
          font-family: var(--font-mono);
          font-size: 0.75rem;
          color: var(--accent);
          text-transform: uppercase;
          letter-spacing: 1.5px;
          display: block;
          margin-bottom: 6px;
        }

        .ev-dashboard-title {
          font-family: var(--font-display);
          font-size: clamp(1.8rem, 4vw, 2.5rem);
          font-weight: 800;
          letter-spacing: -1px;
          margin: 0;
        }

        .ev-dashboard-subtitle {
          font-size: 0.95rem;
          color: var(--text-secondary);
          margin: 8px 0 0;
        }

        .ev-dashboard-add-btn {
          background: var(--text-primary);
          color: var(--bg-primary);
          padding: 12px 24px;
          border-radius: 30px;
          font-family: var(--font-sans);
          font-size: 0.85rem;
          font-weight: 700;
          text-decoration: none;
          transition: var(--transition);
          box-shadow: var(--shadow-sm);
        }

        .ev-dashboard-add-btn:hover {
          transform: scale(1.02);
          box-shadow: var(--shadow-md);
        }

        /* Stats Panel */
        .ev-stats-panel {
          display: grid;
          grid-template-columns: repeat(4, 1fr);
          background: var(--bg-secondary);
          border: 1px solid var(--border);
          border-radius: 20px;
          padding: 28px;
          margin-bottom: 40px;
          gap: 16px;
          box-shadow: var(--shadow-sm);
        }

        @media (max-width: 768px) {
          .ev-stats-panel {
            grid-template-columns: 1fr;
            gap: 24px;
          }
          .ev-stat-divider {
            display: none;
          }
        }

        .ev-stat-box {
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          text-align: center;
        }

        .ev-stat-header {
          display: flex;
          align-items: center;
          justify-content: center;
          gap: 8px;
        }

        .ev-live-dot {
          width: 8px;
          height: 8px;
          border-radius: 50%;
          background: var(--accent);
          box-shadow: 0 0 8px var(--accent);
          animation: pulse 1.4s infinite;
        }

        .ev-stat-val {
          font-family: var(--font-sans);
          font-size: 2rem;
          font-weight: 800;
          color: var(--text-primary);
          line-height: 1.1;
        }

        .ev-stat-val.ev-live-val {
          color: var(--accent);
        }

        .ev-stat-label {
          font-family: var(--font-sans);
          font-size: 0.75rem;
          font-weight: 700;
          color: var(--text-muted);
          text-transform: uppercase;
          letter-spacing: 1px;
          margin-top: 6px;
        }

        .ev-stat-divider {
          width: 1px;
          background: var(--border);
          align-self: stretch;
        }

        /* Asset Grid */
        .ev-assets-grid {
          display: grid;
          grid-template-columns: repeat(auto-fill, minmax(310px, 1fr));
          gap: 28px;
        }

        .ev-asset-card {
          background: var(--bg-secondary);
          border: 1px solid var(--border);
          border-radius: 20px;
          padding: 24px;
          display: flex;
          flex-direction: column;
          transition: var(--transition);
        }

        .ev-asset-card:hover {
          transform: translateY(-4px);
          box-shadow: var(--shadow-md);
        }

        .ev-asset-card.live {
          border-color: rgba(0, 98, 255, 0.25);
        }

        .ev-asset-card.killed {
          border-color: rgba(239, 68, 68, 0.2);
        }

        .ev-card-top {
          display: flex;
          justify-content: space-between;
          align-items: center;
          margin-bottom: 16px;
        }

        .ev-card-icon {
          font-size: 1.6rem;
        }

        .ev-card-badge {
          font-size: 0.7rem;
          font-weight: 700;
          padding: 4px 10px;
          border-radius: 20px;
          letter-spacing: 0.5px;
          text-transform: uppercase;
        }

        .badge-active {
          background: var(--bg-surface);
          color: var(--text-secondary);
          border: 1px solid var(--border);
        }

        .badge-live {
          background: var(--accent-soft);
          color: var(--accent);
          border: 1px solid rgba(0, 98, 255, 0.2);
        }

        .badge-killed {
          background: rgba(239, 68, 68, 0.08);
          color: #ef4444;
          border: 1px solid rgba(239, 68, 68, 0.2);
        }

        .ev-card-title {
          font-family: var(--font-display);
          font-size: 1.15rem;
          font-weight: 700;
          color: var(--text-primary);
          margin: 0 0 4px;
          word-break: break-all;
        }

        .ev-card-id {
          font-family: var(--font-mono);
          font-size: 0.7rem;
          color: var(--text-muted);
          margin-bottom: 20px;
          display: block;
        }

        .ev-card-stats-grid {
          display: grid;
          grid-template-columns: repeat(3, 1fr);
          gap: 8px;
          padding: 16px 0;
          border-top: 1px solid var(--border);
          border-bottom: 1px solid var(--border);
          margin-bottom: 20px;
          text-align: left;
        }

        .ev-card-stat {
          display: flex;
          flex-direction: column;
          gap: 2px;
        }

        .ev-card-stat-num {
          font-size: 1rem;
          font-weight: 800;
          color: var(--text-primary);
        }

        .ev-card-stat-label {
          font-family: var(--font-mono);
          font-size: 0.6rem;
          color: var(--text-muted);
          letter-spacing: 0.5px;
        }

        .ev-card-actions {
          display: flex;
          gap: 10px;
          margin-top: auto;
        }

        .ev-card-btn {
          flex: 1;
          background: var(--accent);
          color: white;
          border: none;
          padding: 10px 18px;
          border-radius: 30px;
          font-family: var(--font-sans);
          font-weight: 700;
          font-size: 0.8rem;
          cursor: pointer;
          transition: var(--transition);
          box-shadow: 0 4px 10px var(--accent-soft);
        }

        .ev-card-btn:hover {
          background: var(--accent-hover);
        }

        .ev-card-kill-btn {
          background: rgba(239, 68, 68, 0.08);
          border: 1px solid rgba(239, 68, 68, 0.2);
          color: #ef4444;
          padding: 10px 14px;
          border-radius: 30px;
          font-size: 0.8rem;
          cursor: pointer;
          transition: var(--transition);
        }

        .ev-card-kill-btn:hover {
          background: #ef4444;
          color: white;
        }

        /* World Map visual */
        .ev-worldmap-container {
          background: var(--bg-primary);
          border: 1px solid var(--border);
          border-radius: 16px;
          overflow: hidden;
          position: relative;
          box-shadow: var(--shadow-sm);
        }

        .ev-worldmap-svg {
          display: block;
          width: 100%;
          height: auto;
          opacity: 0.9;
        }
        [data-theme="dark"] .ev-worldmap-svg {
          filter: invert(0.9) hue-rotate(180deg);
          opacity: 0.75;
        }

        /* Modal styling */
        .ev-modal-overlay {
          position: fixed;
          inset: 0;
          z-index: 2000;
          background: rgba(15, 18, 29, 0.4);
          backdrop-filter: blur(12px);
          -webkit-backdrop-filter: blur(12px);
          display: flex;
          align-items: center;
          justify-content: center;
          padding: 20px;
        }

        .ev-modal-card {
          background: var(--bg-secondary);
          border: 1px solid var(--border);
          border-radius: 24px;
          width: 100%;
          max-width: 820px;
          max-height: 90vh;
          display: flex;
          flex-direction: column;
          box-shadow: var(--shadow-lg);
          overflow: hidden;
          animation: modalSlideUp 0.3s cubic-bezier(0.16, 1, 0.3, 1) forwards;
        }

        @keyframes modalSlideUp {
          from { opacity: 0; transform: translateY(20px) scale(0.98); }
          to { opacity: 1; transform: translateY(0) scale(1); }
        }

        .ev-modal-header {
          display: flex;
          justify-content: space-between;
          align-items: center;
          padding: 24px 28px;
          border-bottom: 1px solid var(--border);
        }

        .ev-modal-header-left {
          display: flex;
          align-items: center;
          gap: 16px;
          min-width: 0;
        }

        .ev-modal-icon {
          font-size: 1.8rem;
          flex-shrink: 0;
        }

        .ev-modal-header-text {
          min-width: 0;
          text-align: left;
        }

        .ev-modal-title {
          font-family: var(--font-display);
          font-size: 1.25rem;
          font-weight: 800;
          margin: 0 0 2px;
          word-break: break-all;
        }

        .ev-modal-id {
          font-family: var(--font-mono);
          font-size: 0.7rem;
          color: var(--text-muted);
        }

        .ev-modal-close-btn {
          background: var(--bg-surface);
          border: 1px solid var(--border);
          color: var(--text-secondary);
          width: 32px;
          height: 32px;
          border-radius: 50%;
          cursor: pointer;
          display: flex;
          align-items: center;
          justify-content: center;
          transition: var(--transition);
        }

        .ev-modal-close-btn:hover {
          background: var(--border);
          color: var(--text-primary);
        }

        .ev-modal-body {
          overflow-y: auto;
          padding: 28px;
          display: flex;
          flex-direction: column;
          gap: 28px;
        }

        .ev-modal-section {
          text-align: left;
        }

        .ev-modal-section-title {
          font-family: var(--font-sans);
          font-size: 0.8rem;
          font-weight: 800;
          color: var(--text-secondary);
          text-transform: uppercase;
          letter-spacing: 0.5px;
          margin: 0 0 16px;
        }

        .ev-modal-empty-text {
          font-size: 0.9rem;
          color: var(--text-muted);
          margin: 0;
        }

        .ev-playheads-list {
          display: flex;
          flex-direction: column;
          gap: 14px;
        }

        .ev-playhead-row {
          background: var(--bg-primary);
          border: 1px solid var(--border);
          border-radius: 12px;
          padding: 12px 16px;
        }

        .ev-playhead-info {
          display: flex;
          justify-content: space-between;
          align-items: center;
          margin-bottom: 8px;
          font-size: 0.85rem;
        }

        .ev-playhead-viewer-details {
          display: flex;
          align-items: center;
          gap: 12px;
        }

        .ev-playhead-fingerprint {
          font-family: var(--font-mono);
          font-size: 0.7rem;
          color: rgba(0, 255, 136, 0.7);
          background: rgba(0, 255, 136, 0.1);
          padding: 2px 6px;
          border-radius: 4px;
          border: 1px solid rgba(0, 255, 136, 0.2);
          letter-spacing: 0.5px;
        }

        .ev-playhead-ip {
          font-weight: 700;
          color: var(--text-primary);
        }

        .ev-playhead-time {
          font-family: var(--font-mono);
          font-weight: 700;
        }

        .ev-playhead-progress-bg {
          height: 6px;
          background: var(--bg-surface);
          border-radius: 3px;
          overflow: hidden;
        }

        .ev-playhead-progress-bar {
          height: 100%;
          border-radius: 3px;
          transition: width 0.5s cubic-bezier(0.4, 0, 0.2, 1);
        }

        .ev-modal-footer {
          border-top: 1px solid var(--border);
          padding-top: 24px;
        }

        .ev-modal-kill-btn {
          width: 100%;
          background: rgba(239, 68, 68, 0.08);
          border: 1px solid rgba(239, 68, 68, 0.2);
          color: #ef4444;
          padding: 14px;
          border-radius: 30px;
          font-family: var(--font-sans);
          font-weight: 700;
          font-size: 0.85rem;
          cursor: pointer;
          transition: var(--transition);
        }

        .ev-modal-kill-btn:hover {
          background: #ef4444;
          color: white;
          box-shadow: 0 4px 12px rgba(239, 68, 68, 0.2);
        }

        /* Helpers */
        .ev-dashboard-error {
          background: rgba(239, 68, 68, 0.08);
          border: 1px solid rgba(239, 68, 68, 0.25);
          color: #ef4444;
          padding: 14px 20px;
          border-radius: 12px;
          font-size: 0.88rem;
          text-align: left;
          margin-bottom: 32px;
        }

        .ev-dashboard-loading {
          display: flex;
          justify-content: center;
          padding: 60px 0;
        }

        .ev-spinner {
          width: 28px;
          height: 28px;
          border: 2px solid var(--border);
          border-top-color: var(--accent);
          border-radius: 50%;
          animation: spin 0.8s linear infinite;
        }

        .ev-empty-panel {
          text-align: center;
          padding: 80px 24px;
          background: var(--bg-secondary);
          border: 1px solid var(--border);
          border-radius: 24px;
        }

        .ev-empty-icon {
          font-size: 3.2rem;
          margin-bottom: 16px;
        }

        .ev-empty-title {
          font-family: var(--font-display);
          font-size: 1.4rem;
          font-weight: 800;
          margin: 0 0 8px;
        }

        .ev-empty-desc {
          font-size: 0.95rem;
          color: var(--text-muted);
          margin: 0 0 24px;
        }

        .ev-empty-btn {
          display: inline-block;
          background: var(--accent);
          color: white;
          padding: 12px 24px;
          border-radius: 30px;
          font-family: var(--font-sans);
          font-size: 0.85rem;
          font-weight: 700;
          text-decoration: none;
          box-shadow: 0 4px 10px var(--accent-soft);
          transition: var(--transition);
        }

        .ev-empty-btn:hover {
          background: var(--accent-hover);
        }

        @keyframes pulse {
          0%, 100% { transform: scale(1); opacity: 1; }
          50% { transform: scale(1.25); opacity: 0.5; }
        }

        @keyframes spin {
          to { transform: rotate(360deg); }
        }
      `}</style>
    </div>
  );
}
