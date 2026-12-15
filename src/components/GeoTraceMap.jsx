import React, { useMemo, useState } from 'react';
import worldMapUrl from '../assets/World_map.svg';
import Badge from './ui/Badge';
import Button from './ui/Button';

const isLive = (ts) => ts && Date.now() - new Date(ts).getTime() < 35000;

const ago = (iso) => {
  if (!iso) return '—';
  const s = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (s < 5) return 'just now';
  if (s < 60) return `${s}s ago`;
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return `${Math.floor(s / 86400)}d ago`;
};

function isPrivateOrLocalIP(ip) {
  if (!ip || ip === 'unknown') return true;
  const clean = ip.replace(/^::ffff:/, '').trim();
  if (clean === '::1' || clean === '::' || clean.startsWith('fe80:') || clean.startsWith('fc') || clean.startsWith('fd')) {
    return true;
  }
  const parts = clean.split('.').map(Number);
  if (parts.length === 4 && parts.every((n) => Number.isInteger(n) && n >= 0 && n <= 255)) {
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
  }
  return false;
}

function projectToSvg(lat, lon) {
  const x = ((lon + 180) / 360) * 1000;
  const y = ((90 - lat) / 180) * 500;
  return {
    x: Math.max(12, Math.min(988, x)),
    y: Math.max(12, Math.min(488, y)),
  };
}

function formatLocation(session) {
  const parts = [session.city, session.region, session.country].filter(Boolean);
  if (parts.length > 0) return parts.join(', ');
  if (isPrivateOrLocalIP(session.viewer_ip)) return 'Unavailable (Private / Local IP)';
  return 'Geolocation unavailable';
}

const GeoTraceMap = React.memo(function GeoTraceMap({
  assets = [],
  geoAnomalies = [],
  onSelectAsset,
}) {
  const [selectedSessionId, setSelectedSessionId] = useState(null);
  const [filterMode, setFilterMode] = useState('all'); // 'all' | 'live'

  const allSessions = useMemo(() => {
    const flaggedSessionIds = new Set(
      (geoAnomalies || []).map((ev) => ev.session_id).filter(Boolean)
    );
    const list = [];
    for (const asset of assets) {
      for (const s of asset.sessions || []) {
        const live = isLive(s.last_seen);
        const hasCoords =
          Number.isFinite(Number(s.latitude)) &&
          Number.isFinite(Number(s.longitude)) &&
          s.latitude !== null &&
          s.longitude !== null &&
          !isPrivateOrLocalIP(s.viewer_ip);
        list.push({
          ...s,
          asset_id: asset.id,
          asset_name: asset.file_name,
          asset,
          isLive: live,
          hasCoords,
          isFlagged: flaggedSessionIds.has(s.id),
          locationLabel: formatLocation(s),
        });
      }
    }
    return list.sort((a, b) => new Date(b.last_seen || 0) - new Date(a.last_seen || 0));
  }, [assets, geoAnomalies]);

  const visibleSessions = useMemo(
    () => (filterMode === 'live' ? allSessions.filter((s) => s.isLive) : allSessions),
    [allSessions, filterMode]
  );

  const mappableMarkers = useMemo(() => {
    const coordCounts = new Map();
    return visibleSessions
      .filter((s) => s.hasCoords)
      .map((s) => {
        const lat = Number(s.latitude);
        const lon = Number(s.longitude);
        const base = projectToSvg(lat, lon);
        const key = `${lat.toFixed(2)},${lon.toFixed(2)}`;
        const count = coordCounts.get(key) || 0;
        coordCounts.set(key, count + 1);
        const angle = count * 1.1;
        const radius = count === 0 ? 0 : Math.min(18, 6 + count * 3);
        return {
          ...s,
          x: Math.max(12, Math.min(988, base.x + Math.cos(angle) * radius)),
          y: Math.max(12, Math.min(488, base.y + Math.sin(angle) * radius)),
        };
      });
  }, [visibleSessions]);

  const selectedSession = useMemo(
    () => allSessions.find((s) => s.id === selectedSessionId) || visibleSessions[0] || null,
    [allSessions, visibleSessions, selectedSessionId]
  );

  const liveCount = useMemo(() => allSessions.filter((s) => s.isLive).length, [allSessions]);
  const uniqueCountries = useMemo(() => {
    const set = new Set(allSessions.map((s) => s.country).filter(Boolean));
    return set.size;
  }, [allSessions]);

  const assetNameMap = useMemo(() => {
    const map = new Map();
    for (const a of assets) map.set(a.id, a.file_name);
    return map;
  }, [assets]);

  return (
    <div>
      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '12px', marginBottom: '20px' }}>
        <div>
          <h1 style={{ fontSize: '24px', fontWeight: 700, color: 'var(--text-primary)', marginBottom: '6px' }}>
            GeoTrace – Viewer Intelligence
          </h1>
          <p style={{ fontSize: '13px', color: 'var(--text-secondary)', margin: 0 }}>
            Approximate IP-based viewer geolocation and geographical anomaly signals. Locations are approximate and do not identify a viewer&apos;s exact physical address.
          </p>
        </div>
        <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
          <button
            type="button"
            onClick={() => setFilterMode('all')}
            style={{
              padding: '7px 14px',
              borderRadius: '8px',
              border: '1px solid var(--border)',
              background: filterMode === 'all' ? 'var(--text-primary)' : 'var(--bg-surface)',
              color: filterMode === 'all' ? 'var(--bg-surface)' : 'var(--text-secondary)',
              fontSize: '12px',
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            All Sessions ({allSessions.length})
          </button>
          <button
            type="button"
            onClick={() => setFilterMode('live')}
            style={{
              padding: '7px 14px',
              borderRadius: '8px',
              border: '1px solid var(--border)',
              background: filterMode === 'live' ? 'var(--accent)' : 'var(--bg-surface)',
              color: filterMode === 'live' ? '#fff' : 'var(--text-secondary)',
              fontSize: '12px',
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            Live Only ({liveCount})
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: '16px', marginBottom: '22px' }}>
        {[
          { label: 'Active Viewers', val: liveCount, sub: 'Heartbeat < 35s', dot: true },
          { label: 'Unique Countries', val: uniqueCountries, sub: 'Resolved public IPs' },
          { label: 'Tracked Sessions', val: allSessions.length, sub: 'Across protected videos' },
          { label: 'Geo Anomalies', val: geoAnomalies.length, sub: 'Review signals only', warn: geoAnomalies.length > 0 },
        ].map((kpi, idx) => (
          <div
            key={idx}
            style={{
              background: 'var(--bg-surface)',
              borderRadius: '14px',
              border: '1px solid var(--border)',
              padding: '16px 18px',
              boxShadow: 'var(--shadow-xs)',
            }}
          >
            <div style={{ fontSize: '12px', color: 'var(--text-secondary)', fontWeight: 500, display: 'flex', alignItems: 'center', gap: '6px' }}>
              {kpi.dot && <span style={{ width: '7px', height: '7px', borderRadius: '50%', background: 'var(--status-active)' }} />}
              {kpi.label}
            </div>
            <div style={{ fontSize: '24px', fontWeight: 700, color: kpi.warn ? '#d97706' : 'var(--text-primary)', marginTop: '4px' }}>
              {kpi.val}
            </div>
            <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '2px' }}>{kpi.sub}</div>
          </div>
        ))}
      </div>

      {/* Map + Detail Panel */}
      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1.7fr) minmax(300px, 1fr)', gap: '20px', marginBottom: '24px' }}>
        <div
          style={{
            background: 'var(--bg-surface)',
            borderRadius: '18px',
            border: '1px solid var(--border)',
            padding: '20px',
            boxShadow: 'var(--shadow-xs)',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px' }}>
            <span style={{ fontSize: '14px', fontWeight: 600, color: 'var(--text-primary)' }}>
              Viewer Locations ({mappableMarkers.length} mapped)
            </span>
            <Badge variant="live" dot>15s HEARTBEAT SYNC</Badge>
          </div>

          <div style={{ width: '100%', height: '360px', borderRadius: '12px', overflow: 'hidden', background: '#0D1117', position: 'relative' }}>
            <svg viewBox="0 0 1000 500" preserveAspectRatio="none" style={{ width: '100%', height: '100%', display: 'block' }}>
              <image href={worldMapUrl} width="1000" height="500" preserveAspectRatio="none" opacity="0.45" />
              {mappableMarkers.map((m) => {
                const isSelected = selectedSession?.id === m.id;
                const fill = m.isFlagged ? '#f59e0b' : m.isLive ? '#3b82f6' : '#94a3b8';
                return (
                  <g
                    key={m.id}
                    onClick={() => setSelectedSessionId(m.id)}
                    style={{ cursor: 'pointer' }}
                  >
                    {m.isLive && (
                      <circle cx={m.x} cy={m.y} r="10" fill="none" stroke={fill} strokeWidth="1.5">
                        <animate attributeName="r" values="5;18;5" dur="2.2s" repeatCount="indefinite" />
                        <animate attributeName="opacity" values="0.85;0;0.85" dur="2.2s" repeatCount="indefinite" />
                      </circle>
                    )}
                    {isSelected && (
                      <circle cx={m.x} cy={m.y} r="11" fill="none" stroke="#ffffff" strokeWidth="2" />
                    )}
                    <circle cx={m.x} cy={m.y} r={isSelected ? 7 : 5.5} fill={fill} stroke="#0D1117" strokeWidth="1.5">
                      <title>{`${m.locationLabel} • ${m.viewer_ip} • ${m.asset_name}`}</title>
                    </circle>
                  </g>
                );
              })}
            </svg>

            {mappableMarkers.length === 0 && (
              <div
                style={{
                  position: 'absolute',
                  inset: 0,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  pointerEvents: 'none',
                  padding: '20px',
                  textAlign: 'center',
                }}
              >
                <div style={{ background: 'rgba(13, 17, 23, 0.85)', border: '1px solid rgba(255,255,255,0.12)', borderRadius: '10px', padding: '12px 16px', color: '#cbd5e1', fontSize: '12px', maxWidth: '360px' }}>
                  No public-IP coordinates mapped yet. Private/local IPs and unavailable lookups are listed below without fake map coordinates.
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Viewer Detail Panel */}
        <div
          style={{
            background: 'var(--bg-surface)',
            borderRadius: '18px',
            border: '1px solid var(--border)',
            padding: '20px',
            boxShadow: 'var(--shadow-xs)',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
          }}
        >
          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px' }}>
              <span style={{ fontSize: '14px', fontWeight: 600, color: 'var(--text-primary)' }}>
                Viewer Session Details
              </span>
              {selectedSession && (
                <Badge variant={selectedSession.isLive ? 'live' : 'neutral'} dot={selectedSession.isLive}>
                  {selectedSession.isLive ? 'ACTIVE' : 'ENDED'}
                </Badge>
              )}
            </div>

            {!selectedSession ? (
              <p style={{ fontSize: '13px', color: 'var(--text-secondary)', marginTop: '24px' }}>
                Select a map marker or viewer session to inspect approximate geolocation and attribution details.
              </p>
            ) : (
              <div style={{ display: 'grid', gap: '10px', fontSize: '13px' }}>
                {[
                  ['Protected Video', selectedSession.asset_name || '—'],
                  ['Viewer IP', selectedSession.viewer_ip || 'unknown'],
                  ['City', selectedSession.city || 'Unavailable'],
                  ['Region / State', selectedSession.region || 'Unavailable'],
                  ['Country', selectedSession.country || 'Unavailable'],
                  [
                    'Approx. Coordinates',
                    selectedSession.hasCoords
                      ? `${Number(selectedSession.latitude).toFixed(4)}, ${Number(selectedSession.longitude).toFixed(4)} (approx.)`
                      : 'Unavailable',
                  ],
                  ['Session ID', selectedSession.id],
                  ['Copy ID', selectedSession.copy_id || '—'],
                  ['Last Active', `${ago(selectedSession.last_seen)} (${selectedSession.last_seen ? new Date(selectedSession.last_seen).toLocaleTimeString() : '—'})`],
                ].map(([label, value]) => (
                  <div key={label} style={{ display: 'flex', justifyContent: 'space-between', gap: '12px', borderBottom: '1px solid var(--border)', paddingBottom: '6px' }}>
                    <span style={{ color: 'var(--text-muted)', fontSize: '12px', flexShrink: 0 }}>{label}</span>
                    <span style={{ color: 'var(--text-primary)', fontWeight: 500, textAlign: 'right', wordBreak: 'break-all', fontSize: '12px' }}>
                      {value}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {selectedSession && onSelectAsset && (
            <div style={{ marginTop: '14px' }}>
              <Button variant="secondary" size="sm" onClick={() => onSelectAsset(selectedSession.asset)} style={{ width: '100%' }}>
                Manage Video &amp; Forensics
              </Button>
            </div>
          )}
        </div>
      </div>

      {/* Viewer Location List & Geographical Anomalies */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: '20px' }}>
        {/* Viewer Location List */}
        <div
          style={{
            background: 'var(--bg-surface)',
            borderRadius: '16px',
            border: '1px solid var(--border)',
            padding: '20px',
          }}
        >
          <h3 style={{ fontSize: '15px', fontWeight: 600, color: 'var(--text-primary)', marginBottom: '14px' }}>
            Viewer Locations ({visibleSessions.length})
          </h3>
          {visibleSessions.length === 0 ? (
            <p style={{ fontSize: '13px', color: 'var(--text-secondary)' }}>No viewer sessions recorded yet.</p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', maxHeight: '300px', overflowY: 'auto' }}>
              {visibleSessions.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setSelectedSessionId(s.id)}
                  style={{
                    textAlign: 'left',
                    padding: '10px 12px',
                    borderRadius: '10px',
                    border: selectedSession?.id === s.id ? '1px solid var(--accent)' : '1px solid var(--border)',
                    background: selectedSession?.id === s.id ? 'rgba(59,130,246,0.06)' : 'var(--bg-secondary)',
                    cursor: 'pointer',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: '10px',
                  }}
                >
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: '13px', fontWeight: 600, color: 'var(--text-primary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {s.locationLabel}
                    </div>
                    <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '2px' }}>
                      {s.viewer_ip} • {s.asset_name} • Copy {s.copy_id || '—'}
                    </div>
                  </div>
                  <div style={{ textAlign: 'right', flexShrink: 0 }}>
                    <div style={{ fontSize: '11px', fontWeight: 600, color: s.isLive ? 'var(--status-active)' : 'var(--text-muted)' }}>
                      {s.isLive ? 'Live' : 'Ended'}
                    </div>
                    <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>{ago(s.last_seen)}</div>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Geographical Anomaly Events */}
        <div
          style={{
            background: 'var(--bg-surface)',
            borderRadius: '16px',
            border: '1px solid var(--border)',
            padding: '20px',
          }}
        >
          <h3 style={{ fontSize: '15px', fontWeight: 600, color: 'var(--text-primary)', marginBottom: '14px' }}>
            Geographical Anomaly Signals ({geoAnomalies.length})
          </h3>
          {geoAnomalies.length === 0 ? (
            <p style={{ fontSize: '13px', color: 'var(--text-secondary)' }}>
              No geographically unusual access patterns detected. Signals are advisory only (VPNs, proxies, or mobile NAT can trigger variance).
            </p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', maxHeight: '300px', overflowY: 'auto' }}>
              {geoAnomalies.map((ev) => {
                const m = ev.metadata_json || {};
                const loc = [m.city, m.region, m.country].filter(Boolean).join(', ') || 'Unknown location';
                return (
                  <div
                    key={ev.id}
                    style={{
                      padding: '12px',
                      borderRadius: '10px',
                      border: '1px solid rgba(245, 158, 11, 0.35)',
                      background: 'rgba(245, 158, 11, 0.06)',
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '4px' }}>
                      <span style={{ fontSize: '12px', fontWeight: 700, color: '#b45309' }}>
                        geographically_unusual_session • Risk {ev.risk_score ?? m.riskScore ?? '—'}/100
                      </span>
                      <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>{ago(ev.event_time)}</span>
                    </div>
                    <div style={{ fontSize: '12px', color: 'var(--text-primary)', marginBottom: '4px' }}>
                      {m.explanation || 'Distant geographical access detected within a short time window.'}
                    </div>
                    <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                      Video: {assetNameMap.get(ev.asset_id) || ev.asset_id} • IP: {m.viewer_ip || '—'} • Loc: {loc} • Copy: {ev.copy_id || '—'}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
});

export default GeoTraceMap;
