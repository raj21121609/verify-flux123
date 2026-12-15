import React, { useMemo, useState } from 'react';
import worldMapUrl from '../assets/World_map.svg';
import Badge from './ui/Badge';

const isLiveSession = (ts) => Boolean(ts) && Date.now() - new Date(ts).getTime() < 35000;

const formatAgo = (iso) => {
  if (!iso) return '—';
  const s = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (s < 5) return 'just now';
  if (s < 60) return `${s}s ago`;
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return `${Math.floor(s / 86400)}d ago`;
};

const formatCheckpoint = (sec) => {
  if (!sec && sec !== 0) return '--:--';
  return `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, '0')}`;
};

function projectToMap(lat, lon, indexOffset = 0) {
  const baseX = ((Number(lon) + 180) / 360) * 1000;
  const baseY = ((90 - Number(lat)) / 180) * 500;
  // Tiny deterministic spiral offset if multiple sessions share identical coordinates
  const angle = indexOffset * 2.4;
  const radius = indexOffset === 0 ? 0 : Math.min(10, 3 + indexOffset * 1.5);
  return {
    x: Math.max(12, Math.min(988, baseX + Math.cos(angle) * radius)),
    y: Math.max(12, Math.min(488, baseY + Math.sin(angle) * radius)),
  };
}

function formatLocation(session) {
  const parts = [session.city, session.region, session.country].filter(Boolean);
  if (parts.length > 0) return parts.join(', ');
  if (session.viewer_ip && (session.viewer_ip === 'unknown' || session.viewer_ip.startsWith('127.') || session.viewer_ip.startsWith('192.168.') || session.viewer_ip.startsWith('10.') || session.viewer_ip === '::1')) {
    return 'Private / Local Network (Not Mapped)';
  }
  return 'Location unavailable';
}

export default function GeoTracePanel({ assets = [], geoAnomalies = [], onOpenAsset }) {
  const [filterMode, setFilterMode] = useState('all'); // 'all' | 'live'
  const [selectedSessionId, setSelectedSessionId] = useState(null);

  const allSessions = useMemo(() => {
    const rows = [];
    for (const asset of assets) {
      for (const s of asset.sessions || []) {
        rows.push({
          ...s,
          asset_id: asset.id,
          asset_name: asset.file_name,
          asset_killed: Boolean(asset.killed),
          isLive: isLiveSession(s.last_seen),
        });
      }
    }
    return rows.sort((a, b) => new Date(b.last_seen || 0) - new Date(a.last_seen || 0));
  }, [assets]);

  const visibleSessions = useMemo(() => {
    if (filterMode === 'live') return allSessions.filter((s) => s.isLive);
    return allSessions;
  }, [allSessions, filterMode]);

  const mappableMarkers = useMemo(() => {
    const coordCounts = new Map();
    const markers = [];
    for (const s of visibleSessions) {
      if (!Number.isFinite(s.latitude) || !Number.isFinite(s.longitude)) continue;
      const key = `${s.latitude.toFixed(2)},${s.longitude.toFixed(2)}`;
      const count = coordCounts.get(key) || 0;
      coordCounts.set(key, count + 1);
      const { x, y } = projectToMap(s.latitude, s.longitude, count);
      markers.push({ ...s, x, y });
    }
    return markers;
  }, [visibleSessions]);

  const stats = useMemo(() => {
    const liveSessions = allSessions.filter((s) => s.isLive);
    const countries = new Set(allSessions.map((s) => s.country).filter(Boolean));
    return {
      liveCount: liveSessions.length,
      totalSessions: allSessions.length,
      uniqueCountries: countries.size,
      anomalyCount: geoAnomalies.length,
    };
  }, [allSessions, geoAnomalies]);

  const selectedSession = useMemo(() => {
    if (!selectedSessionId) return visibleSessions[0] || null;
    return visibleSessions.find((s) => s.id === selectedSessionId) || visibleSessions[0] || null;
  }, [visibleSessions, selectedSessionId]);

  return (
    <div>
      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '16px', marginBottom: '24px' }}>
        <div>
          <h1 style={{ fontSize: '24px', fontWeight: 700, color: 'var(--text-primary)', marginBottom: '6px' }}>
            GeoTrace – Viewer Intelligence
          </h1>
          <p style={{ fontSize: '14px', color: 'var(--text-secondary)' }}>
            Approximate IP-based viewer geolocation, active session tracking, and geographical anomaly signals.
          </p>
        </div>
        <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
          <button
            type="button"
            onClick={() => setFilterMode('all')}
            style={{
              padding: '7px 14px',
              borderRadius: '8px',
              fontSize: '13px',
              fontWeight: 600,
              cursor: 'pointer',
              border: '1px solid var(--border)',
              background: filterMode === 'all' ? 'var(--accent)' : 'var(--bg-surface)',
              color: filterMode === 'all' ? '#fff' : 'var(--text-secondary)',
            }}
          >
            All Sessions ({stats.totalSessions})
          </button>
          <button
            type="button"
            onClick={() => setFilterMode('live')}
            style={{
              padding: '7px 14px',
              borderRadius: '8px',
              fontSize: '13px',
              fontWeight: 600,
              cursor: 'pointer',
              border: '1px solid var(--border)',
              background: filterMode === 'live' ? 'var(--accent)' : 'var(--bg-surface)',
              color: filterMode === 'live' ? '#fff' : 'var(--text-secondary)',
            }}
          >
            Live Only ({stats.liveCount})
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '16px', marginBottom: '24px' }}>
        {[
          { label: 'Active Viewers', value: stats.liveCount, sub: 'Heartbeat within last 35s', accent: 'var(--status-active)' },
          { label: 'Unique Countries', value: stats.uniqueCountries, sub: 'Resolved from public IPs', accent: 'var(--accent)' },
          { label: 'Tracked Sessions', value: stats.totalSessions, sub: `${mappableMarkers.length} mapped on globe`, accent: 'var(--text-primary)' },
          { label: 'Geo Anomaly Signals', value: stats.anomalyCount, sub: 'For owner review only', accent: stats.anomalyCount > 0 ? '#f59e0b' : 'var(--text-secondary)' },
        ].map((card) => (
          <div
            key={card.label}
            style={{
              background: 'var(--bg-surface)',
              borderRadius: '14px',
              border: '1px solid var(--border)',
              padding: '18px 20px',
              boxShadow: 'var(--shadow-xs)',
            }}
          >
            <div style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '6px' }}>{card.label}</div>
            <div style={{ fontSize: '26px', fontWeight: 700, color: card.accent }}>{card.value}</div>
            <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '4px' }}>{card.sub}</div>
          </div>
        ))}
      </div>

      {/* Interactive Map + Detail Panel */}
      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 2fr) minmax(300px, 1fr)', gap: '20px', marginBottom: '24px' }}>
        <div
          style={{
            background: 'var(--bg-surface)',
            borderRadius: '18px',
            border: '1px solid var(--border)',
            padding: '20px',
            boxShadow: 'var(--shadow-xs)',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px', flexWrap: 'wrap', gap: '8px' }}>
            <span style={{ fontSize: '14px', fontWeight: 600, color: 'var(--text-primary)' }}>
              Viewer Intelligence Map ({mappableMarkers.length} mapped)
            </span>
            <Badge variant="live" dot>HEARTBEAT SYNC ACTIVE</Badge>
          </div>

          <div style={{ width: '100%', height: '380px', borderRadius: '12px', overflow: 'hidden', background: '#0D1117', position: 'relative' }}>
            <svg viewBox="0 0 1000 500" style={{ width: '100%', height: '100%', display: 'block' }}>
              <image href={worldMapUrl} width="1000" height="500" preserveAspectRatio="xMidYMid slice" opacity="0.42" />
              {mappableMarkers.map((marker) => {
                const isSelected = selectedSession?.id === marker.id;
                const fill = marker.isLive ? '#22c55e' : '#3b82f6';
                return (
                  <g
                    key={marker.id}
                    onClick={() => setSelectedSessionId(marker.id)}
                    style={{ cursor: 'pointer' }}
                  >
                    {marker.isLive && (
                      <circle cx={marker.x} cy={marker.y} r="10" fill="none" stroke={fill} strokeWidth="1.5">
                        <animate attributeName="r" values="5;20;5" dur="2.2s" repeatCount="indefinite" />
                        <animate attributeName="opacity" values="0.85;0;0.85" dur="2.2s" repeatCount="indefinite" />
                      </circle>
                    )}
                    {isSelected && (
                      <circle cx={marker.x} cy={marker.y} r="11" fill="none" stroke="#ffffff" strokeWidth="2" />
                    )}
                    <circle cx={marker.x} cy={marker.y} r={isSelected ? 7 : 5.5} fill={fill} stroke="#0D1117" strokeWidth="1.5">
                      <title>{`${formatLocation(marker)} • ${marker.viewer_ip || 'Unknown IP'} • ${marker.asset_name}`}</title>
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
                  padding: '24px',
                  textAlign: 'center',
                }}
              >
                <div style={{ background: 'rgba(13, 17, 23, 0.85)', border: '1px solid rgba(255,255,255,0.12)', borderRadius: '12px', padding: '14px 20px', color: '#e2e8f0', fontSize: '13px', maxWidth: '420px' }}>
                  No public IP coordinates to plot yet. Private/local IPs (such as <code>127.0.0.1</code>) and unavailable lookups are listed below without fake map pins.
                </div>
              </div>
            )}
          </div>

          <div style={{ marginTop: '10px', fontSize: '12px', color: 'var(--text-muted)' }}>
            Locations are approximate IP-based estimates (city/region level) and do not represent a viewer&apos;s exact physical address.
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
              <span style={{ fontSize: '14px', fontWeight: 700, color: 'var(--text-primary)' }}>
                Viewer Session Details
              </span>
              {selectedSession && (
                <Badge variant={selectedSession.isLive ? 'live' : 'neutral'} dot={selectedSession.isLive}>
                  {selectedSession.isLive ? 'LIVE' : 'IDLE'}
                </Badge>
              )}
            </div>

            {!selectedSession ? (
              <div style={{ fontSize: '13px', color: 'var(--text-secondary)', padding: '24px 0' }}>
                Select a map marker or a session row below to inspect viewer geolocation and forensic details.
              </div>
            ) : (
              <div style={{ display: 'grid', gap: '10px', fontSize: '13px' }}>
                {[
                  ['Protected Video', selectedSession.asset_name || '—'],
                  ['Viewer IP', selectedSession.viewer_ip || 'Unavailable'],
                  ['City', selectedSession.city || 'Unavailable'],
                  ['Region / State', selectedSession.region || 'Unavailable'],
                  ['Country', selectedSession.country || 'Unavailable'],
                  [
                    'Approx. Coordinates',
                    Number.isFinite(selectedSession.latitude) && Number.isFinite(selectedSession.longitude)
                      ? `${selectedSession.latitude.toFixed(4)}, ${selectedSession.longitude.toFixed(4)}`
                      : 'Unavailable',
                  ],
                  ['Session ID', selectedSession.id],
                  ['Copy ID', selectedSession.copy_id || 'Unavailable'],
                  ['Playhead / Last Active', `${formatCheckpoint(selectedSession.checkpoint)} • ${formatAgo(selectedSession.last_seen)}`],
                ].map(([label, val]) => (
                  <div key={label} style={{ display: 'flex', justifyContent: 'space-between', gap: '12px', borderBottom: '1px solid var(--border)', paddingBottom: '6px' }}>
                    <span style={{ color: 'var(--text-muted)', flexShrink: 0 }}>{label}</span>
                    <span style={{ color: 'var(--text-primary)', fontWeight: 500, textAlign: 'right', wordBreak: 'break-all' }}>{val}</span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {selectedSession && onOpenAsset && (
            <button
              type="button"
              onClick={() => {
                const target = assets.find((a) => a.id === selectedSession.asset_id);
                if (target) onOpenAsset(target);
              }}
              style={{
                marginTop: '16px',
                width: '100%',
                padding: '9px 14px',
                borderRadius: '10px',
                border: '1px solid var(--border)',
                background: 'var(--bg-secondary)',
                color: 'var(--text-primary)',
                fontSize: '13px',
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              Open Asset & Forensic Controls
            </button>
          )}
        </div>
      </div>

      {/* Viewer Location List & Geographical Anomaly Events */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))', gap: '20px' }}>
        {/* Viewer Location List */}
        <div
          style={{
            background: 'var(--bg-surface)',
            borderRadius: '16px',
            border: '1px solid var(--border)',
            padding: '20px',
            boxShadow: 'var(--shadow-xs)',
          }}
        >
          <h3 style={{ fontSize: '15px', fontWeight: 700, color: 'var(--text-primary)', marginBottom: '12px' }}>
            Viewer Locations ({visibleSessions.length})
          </h3>
          {visibleSessions.length === 0 ? (
            <div style={{ fontSize: '13px', color: 'var(--text-secondary)', padding: '16px 0' }}>
              No viewer sessions recorded yet.
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', maxHeight: '320px', overflowY: 'auto' }}>
              {visibleSessions.map((s) => {
                const isSelected = selectedSession?.id === s.id;
                return (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => setSelectedSessionId(s.id)}
                    style={{
                      textAlign: 'left',
                      padding: '10px 12px',
                      borderRadius: '10px',
                      border: isSelected ? '1px solid var(--accent)' : '1px solid var(--border)',
                      background: isSelected ? 'var(--bg-secondary)' : 'transparent',
                      cursor: 'pointer',
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: '12px',
                    }}
                  >
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontSize: '13px', fontWeight: 600, color: 'var(--text-primary)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                        {formatLocation(s)}
                      </div>
                      <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                        {s.viewer_ip || 'Unknown IP'} • {s.asset_name}
                      </div>
                    </div>
                    <div style={{ textAlign: 'right', flexShrink: 0 }}>
                      <div style={{ fontSize: '11px', fontWeight: 600, color: s.isLive ? 'var(--status-active)' : 'var(--text-muted)' }}>
                        {s.isLive ? 'LIVE' : formatAgo(s.last_seen)}
                      </div>
                      <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                        {s.copy_id || s.id.slice(0, 8)}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Recent Geographical Anomaly Events */}
        <div
          style={{
            background: 'var(--bg-surface)',
            borderRadius: '16px',
            border: '1px solid var(--border)',
            padding: '20px',
            boxShadow: 'var(--shadow-xs)',
          }}
        >
          <h3 style={{ fontSize: '15px', fontWeight: 700, color: 'var(--text-primary)', marginBottom: '12px' }}>
            Recent Geographical Anomaly Signals ({geoAnomalies.length})
          </h3>
          {geoAnomalies.length === 0 ? (
            <div style={{ fontSize: '13px', color: 'var(--text-secondary)', padding: '16px 0' }}>
              No unusual geographical access patterns detected.
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', maxHeight: '320px', overflowY: 'auto' }}>
              {geoAnomalies.map((evt) => {
                const meta = evt.metadata_json || {};
                const asset = assets.find((a) => a.id === evt.asset_id);
                const loc = [meta.city, meta.region, meta.country].filter(Boolean).join(', ') || 'Unknown location';
                return (
                  <div
                    key={evt.id}
                    style={{
                      padding: '12px',
                      borderRadius: '10px',
                      border: '1px solid var(--border)',
                      background: 'var(--bg-secondary)',
                      fontSize: '12px',
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '4px', gap: '8px' }}>
                      <span style={{ fontWeight: 700, color: '#f59e0b' }}>
                        Risk {evt.risk_score ?? meta.riskScore ?? 50}/100 • {meta.rule || 'geographically_unusual_session'}
                      </span>
                      <span style={{ color: 'var(--text-muted)' }}>{formatAgo(evt.event_time)}</span>
                    </div>
                    <div style={{ color: 'var(--text-primary)', marginBottom: '4px' }}>
                      {meta.explanation || 'Distant geographical access detected within a short interval.'}
                    </div>
                    <div style={{ color: 'var(--text-muted)' }}>
                      {asset?.file_name || evt.asset_id} • {loc} • IP {meta.viewer_ip || 'unknown'} • Copy {evt.copy_id || '—'}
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
}
