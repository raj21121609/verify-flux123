import React, { useCallback, useEffect, useState } from 'react';
import Badge from './ui/Badge';
import Button from './ui/Button';

export default function DeveloperPortal({ user, vaultUrl }) {
  const [tab, setTab] = useState('keys'); // keys | guide | webhooks | logs | usage
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [org, setOrg] = useState(null);
  const [keys, setKeys] = useState([]);
  const [revealedSecret, setRevealedSecret] = useState(null);
  const [newKeyEnv, setNewKeyEnv] = useState('test');
  const [newKeyType, setNewKeyType] = useState('secret');
  const [newKeyName, setNewKeyName] = useState('Backend Integration Key');

  const [webhooks, setWebhooks] = useState([]);
  const [deliveries, setDeliveries] = useState([]);
  const [newWebhookUrl, setNewWebhookUrl] = useState('');
  const [revealedWebhookSecret, setRevealedWebhookSecret] = useState(null);

  const [logs, setLogs] = useState([]);
  const [usage, setUsage] = useState(null);

  const getHeaders = useCallback(async () => {
    const idToken = (await user?.getIdToken?.(true)) || 'dev-session-token';
    return {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    };
  }, [user]);

  const loadAll = useCallback(async () => {
    if (!user?.email) return;
    setLoading(true);
    setError('');
    try {
      const headers = await getHeaders();
      const q = `?email=${encodeURIComponent(user.email)}`;
      const [keysRes, whRes, delRes, logsRes, usageRes] = await Promise.all([
        fetch(`${vaultUrl}/api/v1/keys${q}`, { headers }),
        fetch(`${vaultUrl}/api/v1/webhooks${q}`, { headers }),
        fetch(`${vaultUrl}/api/v1/webhooks/deliveries${q}`, { headers }),
        fetch(`${vaultUrl}/api/v1/logs${q}`, { headers }),
        fetch(`${vaultUrl}/api/v1/usage${q}`, { headers }),
      ]);

      if (keysRes.ok) {
        const d = await keysRes.json();
        setOrg(d.organization || null);
        setKeys(d.keys || []);
      } else {
        const d = await keysRes.json().catch(() => ({}));
        setError(d?.error?.message || `Failed to load developer data (${keysRes.status})`);
      }
      if (whRes.ok) setWebhooks((await whRes.json()).webhooks || []);
      if (delRes.ok) setDeliveries((await delRes.json()).deliveries || []);
      if (logsRes.ok) setLogs((await logsRes.json()).logs || []);
      if (usageRes.ok) setUsage((await usageRes.json()).usage || null);
    } catch (err) {
      setError(err?.message || 'Unable to reach VerifyFlux Developer API.');
    } finally {
      setLoading(false);
    }
  }, [user, vaultUrl, getHeaders]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleCreateKey = async () => {
    setError('');
    setRevealedSecret(null);
    try {
      const headers = await getHeaders();
      const r = await fetch(`${vaultUrl}/api/v1/keys?email=${encodeURIComponent(user?.email || '')}`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ name: newKeyName, environment: newKeyEnv, keyType: newKeyType }),
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d?.error?.message || 'Key creation failed');
      if (d.plaintextKey) setRevealedSecret(d.plaintextKey);
      await loadAll();
    } catch (err) {
      setError(err.message);
    }
  };

  const handleRotateKey = async (id) => {
    if (!confirm('Rotate this API key? The previous key will be revoked immediately.')) return;
    setRevealedSecret(null);
    try {
      const headers = await getHeaders();
      const r = await fetch(`${vaultUrl}/api/v1/keys/${id}/rotate?email=${encodeURIComponent(user?.email || '')}`, {
        method: 'POST',
        headers,
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d?.error?.message || 'Key rotation failed');
      if (d.plaintextKey) setRevealedSecret(d.plaintextKey);
      await loadAll();
    } catch (err) {
      setError(err.message);
    }
  };

  const handleRevokeKey = async (id) => {
    if (!confirm('Revoke this API key? Any integration using it will fail immediately.')) return;
    try {
      const headers = await getHeaders();
      await fetch(`${vaultUrl}/api/v1/keys/${id}/revoke?email=${encodeURIComponent(user?.email || '')}`, {
        method: 'POST',
        headers,
      });
      await loadAll();
    } catch (err) {
      setError(err.message);
    }
  };

  const handleCreateWebhook = async () => {
    if (!newWebhookUrl.trim()) return;
    setRevealedWebhookSecret(null);
    try {
      const headers = await getHeaders();
      const r = await fetch(`${vaultUrl}/api/v1/webhooks?email=${encodeURIComponent(user?.email || '')}`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ url: newWebhookUrl.trim() }),
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d?.error?.message || 'Webhook registration failed');
      setNewWebhookUrl('');
      if (d.signingSecret) setRevealedWebhookSecret(d.signingSecret);
      await loadAll();
    } catch (err) {
      setError(err.message);
    }
  };

  const handleTestWebhook = async (id) => {
    try {
      const headers = await getHeaders();
      await fetch(`${vaultUrl}/api/v1/webhooks/${id}/test?email=${encodeURIComponent(user?.email || '')}`, {
        method: 'POST',
        headers,
      });
      await loadAll();
    } catch (err) {
      setError(err.message);
    }
  };

  const handleDeleteWebhook = async (id) => {
    try {
      const headers = await getHeaders();
      await fetch(`${vaultUrl}/api/v1/webhooks/${id}?email=${encodeURIComponent(user?.email || '')}`, {
        method: 'DELETE',
        headers,
      });
      await loadAll();
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '12px', marginBottom: '22px' }}>
        <div>
          <h1 style={{ fontSize: '24px', fontWeight: 700, color: 'var(--text-primary)', marginBottom: '6px' }}>
            Developers &amp; SDK
          </h1>
          <p style={{ fontSize: '14px', color: 'var(--text-secondary)', margin: 0 }}>
            {org ? `Organization: ${org.name} (${org.slug})` : 'Manage API keys, playback authorizations, webhooks, and usage.'}
          </p>
        </div>
        <Button variant="secondary" size="sm" onClick={loadAll} disabled={loading}>
          {loading ? 'Refreshing…' : 'Refresh'}
        </Button>
      </div>

      {error && (
        <div style={{ padding: '12px 16px', borderRadius: '10px', background: 'rgba(220,38,38,0.08)', border: '1px solid rgba(220,38,38,0.3)', color: '#dc2626', fontSize: '13px', marginBottom: '18px' }}>
          {error}
        </div>
      )}

      {/* Sub-navigation tabs */}
      <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginBottom: '22px' }}>
        {[
          ['keys', 'API Keys'],
          ['guide', 'Integration Guide'],
          ['webhooks', 'Webhooks'],
          ['logs', 'API Logs'],
          ['usage', 'Usage'],
        ].map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            style={{
              padding: '8px 16px',
              borderRadius: '8px',
              border: '1px solid var(--border)',
              background: tab === id ? 'var(--text-primary)' : 'var(--bg-surface)',
              color: tab === id ? 'var(--bg-surface)' : 'var(--text-secondary)',
              fontSize: '13px',
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            {label}
          </button>
        ))}
      </div>

      {/* ─── TAB 1: API KEYS ─── */}
      {tab === 'keys' && (
        <div style={{ display: 'grid', gap: '20px' }}>
          {revealedSecret && (
            <div style={{ padding: '14px 16px', borderRadius: '12px', background: 'rgba(22,163,74,0.08)', border: '1px solid rgba(22,163,74,0.35)' }}>
              <div style={{ fontSize: '12px', fontWeight: 700, color: '#15803d', marginBottom: '4px' }}>
                ONE-TIME SECRET KEY REVEAL — COPY NOW (IT WILL NOT BE SHOWN AGAIN)
              </div>
              <code style={{ fontSize: '13px', wordBreak: 'break-all', color: 'var(--text-primary)' }}>{revealedSecret}</code>
            </div>
          )}

          <div style={{ background: 'var(--bg-surface)', borderRadius: '16px', border: '1px solid var(--border)', padding: '20px' }}>
            <h3 style={{ fontSize: '15px', fontWeight: 600, color: 'var(--text-primary)', marginBottom: '12px' }}>
              Create API Key
            </h3>
            <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'center' }}>
              <input
                value={newKeyName}
                onChange={(e) => setNewKeyName(e.target.value)}
                placeholder="Key name"
                style={{ padding: '8px 12px', borderRadius: '8px', border: '1px solid var(--border)', background: 'var(--bg-secondary)', color: 'var(--text-primary)', fontSize: '13px', minWidth: '200px' }}
              />
              <select value={newKeyEnv} onChange={(e) => setNewKeyEnv(e.target.value)} style={{ padding: '8px 12px', borderRadius: '8px', border: '1px solid var(--border)', background: 'var(--bg-secondary)', color: 'var(--text-primary)', fontSize: '13px' }}>
                <option value="test">Test (vf_test_ / vf_sk_test_)</option>
                <option value="live">Live (vf_live_ / vf_sk_live_)</option>
              </select>
              <select value={newKeyType} onChange={(e) => setNewKeyType(e.target.value)} style={{ padding: '8px 12px', borderRadius: '8px', border: '1px solid var(--border)', background: 'var(--bg-secondary)', color: 'var(--text-primary)', fontSize: '13px' }}>
                <option value="publishable">Publishable Key (Frontend SDK)</option>
                <option value="secret">Secret Key (Backend Only)</option>
              </select>
              <Button variant="primary" size="sm" onClick={handleCreateKey}>Generate Key</Button>
            </div>
          </div>

          <div style={{ background: 'var(--bg-surface)', borderRadius: '16px', border: '1px solid var(--border)', padding: '20px' }}>
            <h3 style={{ fontSize: '15px', fontWeight: 600, color: 'var(--text-primary)', marginBottom: '12px' }}>
              Active &amp; Revoked Keys ({keys.length})
            </h3>
            {keys.length === 0 ? (
              <p style={{ fontSize: '13px', color: 'var(--text-secondary)' }}>No API keys yet. Generate a publishable or secret key above.</p>
            ) : (
              <div style={{ display: 'grid', gap: '10px' }}>
                {keys.map((k) => (
                  <div key={k.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px', padding: '12px', borderRadius: '10px', background: 'var(--bg-secondary)', border: '1px solid var(--border-subtle)' }}>
                    <div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <strong style={{ fontSize: '13px', color: 'var(--text-primary)' }}>{k.name}</strong>
                        <Badge variant={k.environment === 'live' ? 'live' : 'neutral'} size="sm">{k.environment}</Badge>
                        <Badge variant={k.key_type === 'secret' ? 'killed' : 'neutral'} size="sm">{k.key_type}</Badge>
                        {k.revoked_at && <Badge variant="killed" size="sm">Revoked</Badge>}
                      </div>
                      <div style={{ fontFamily: 'monospace', fontSize: '12px', color: 'var(--text-secondary)', marginTop: '4px' }}>
                        {k.key_prefix}
                      </div>
                    </div>
                    {!k.revoked_at && (
                      <div style={{ display: 'flex', gap: '8px' }}>
                        <Button variant="secondary" size="sm" onClick={() => handleRotateKey(k.id)}>Rotate</Button>
                        <Button variant="danger" size="sm" onClick={() => handleRevokeKey(k.id)}>Revoke</Button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ─── TAB 2: INTEGRATION GUIDE ─── */}
      {tab === 'guide' && (
        <div style={{ background: 'var(--bg-surface)', borderRadius: '16px', border: '1px solid var(--border)', padding: '22px', display: 'grid', gap: '18px' }}>
          <div>
            <h3 style={{ fontSize: '15px', fontWeight: 600, color: 'var(--text-primary)', marginBottom: '6px' }}>1. Backend: Authorize Your User</h3>
            <pre style={{ margin: 0, padding: '12px', borderRadius: '10px', background: '#0f172a', color: '#e2e8f0', fontSize: '12px', overflowX: 'auto' }}>{`const res = await fetch('${vaultUrl}/api/v1/playback/authorize', {
  method: 'POST',
  headers: {
    'Content-Type': 'application/json',
    'Authorization': 'Bearer ' + process.env.VERIFYFLUX_SECRET_KEY
  },
  body: JSON.stringify({
    assetId: 'YOUR_ASSET_UUID',
    externalUserId: currentUser.id,
    ttlSeconds: 300
  })
});
const { authorizationToken } = await res.json();`}</pre>
          </div>
          <div>
            <h3 style={{ fontSize: '15px', fontWeight: 600, color: 'var(--text-primary)', marginBottom: '6px' }}>2. Frontend: JavaScript SDK</h3>
            <pre style={{ margin: 0, padding: '12px', borderRadius: '10px', background: '#0f172a', color: '#e2e8f0', fontSize: '12px', overflowX: 'auto' }}>{`import VerifyFlux from '@verifyflux/sdk';

const vf = new VerifyFlux({
  publishableKey: 'vf_live_xxxxx',
  apiBaseUrl: '${vaultUrl}/api'
});
await vf.initialize();

const player = await vf.createPlayer({
  assetId: 'YOUR_ASSET_UUID',
  authorization: authorizationToken,
  container: '#video-player'
});
player.play();`}</pre>
          </div>
          <div>
            <h3 style={{ fontSize: '15px', fontWeight: 600, color: 'var(--text-primary)', marginBottom: '6px' }}>3. React Integration &amp; Iframe Embed</h3>
            <pre style={{ margin: 0, padding: '12px', borderRadius: '10px', background: '#0f172a', color: '#e2e8f0', fontSize: '12px', overflowX: 'auto' }}>{`<VerifyFluxPlayer
  publishableKey="vf_live_xxxxx"
  assetId="YOUR_ASSET_UUID"
  authorization={authorizationToken}
  apiBaseUrl="${vaultUrl}/api"
  onReady={() => console.log('Ready')}
/>

<!-- Or Iframe -->
<iframe src="${vaultUrl}/embed/YOUR_ASSET_UUID?auth=vf_auth_..." allow="autoplay; fullscreen" allowfullscreen></iframe>`}</pre>
          </div>
        </div>
      )}

      {/* ─── TAB 3: WEBHOOKS ─── */}
      {tab === 'webhooks' && (
        <div style={{ display: 'grid', gap: '20px' }}>
          {revealedWebhookSecret && (
            <div style={{ padding: '14px 16px', borderRadius: '12px', background: 'rgba(22,163,74,0.08)', border: '1px solid rgba(22,163,74,0.35)' }}>
              <div style={{ fontSize: '12px', fontWeight: 700, color: '#15803d', marginBottom: '4px' }}>
                WEBHOOK SIGNING SECRET (X-VerifyFlux-Signature HMAC-SHA256)
              </div>
              <code style={{ fontSize: '13px', wordBreak: 'break-all' }}>{revealedWebhookSecret}</code>
            </div>
          )}

          <div style={{ background: 'var(--bg-surface)', borderRadius: '16px', border: '1px solid var(--border)', padding: '20px' }}>
            <h3 style={{ fontSize: '15px', fontWeight: 600, marginBottom: '12px' }}>Register Webhook Endpoint</h3>
            <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
              <input
                value={newWebhookUrl}
                onChange={(e) => setNewWebhookUrl(e.target.value)}
                placeholder="https://your-platform.com/webhooks/verifyflux"
                style={{ flex: 1, minWidth: '260px', padding: '8px 12px', borderRadius: '8px', border: '1px solid var(--border)', background: 'var(--bg-secondary)', color: 'var(--text-primary)', fontSize: '13px' }}
              />
              <Button variant="primary" size="sm" onClick={handleCreateWebhook}>Add Endpoint</Button>
            </div>
          </div>

          <div style={{ background: 'var(--bg-surface)', borderRadius: '16px', border: '1px solid var(--border)', padding: '20px' }}>
            <h3 style={{ fontSize: '15px', fontWeight: 600, marginBottom: '12px' }}>Registered Endpoints ({webhooks.length})</h3>
            {webhooks.length === 0 ? (
              <p style={{ fontSize: '13px', color: 'var(--text-secondary)' }}>No webhook endpoints configured.</p>
            ) : (
              <div style={{ display: 'grid', gap: '10px' }}>
                {webhooks.map((w) => (
                  <div key={w.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px', padding: '12px', borderRadius: '10px', background: 'var(--bg-secondary)', border: '1px solid var(--border-subtle)' }}>
                    <div>
                      <div style={{ fontSize: '13px', fontWeight: 600 }}>{w.url}</div>
                      <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '2px' }}>{(w.events || []).join(', ')}</div>
                    </div>
                    <div style={{ display: 'flex', gap: '8px' }}>
                      <Button variant="secondary" size="sm" onClick={() => handleTestWebhook(w.id)}>Send Test</Button>
                      <Button variant="danger" size="sm" onClick={() => handleDeleteWebhook(w.id)}>Delete</Button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div style={{ background: 'var(--bg-surface)', borderRadius: '16px', border: '1px solid var(--border)', padding: '20px' }}>
            <h3 style={{ fontSize: '15px', fontWeight: 600, marginBottom: '12px' }}>Recent Deliveries ({deliveries.length})</h3>
            {deliveries.length === 0 ? (
              <p style={{ fontSize: '13px', color: 'var(--text-secondary)' }}>No webhook deliveries yet.</p>
            ) : (
              <div style={{ display: 'grid', gap: '8px' }}>
                {deliveries.map((d) => (
                  <div key={d.id} style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12px', padding: '8px 10px', borderRadius: '8px', background: 'var(--bg-secondary)' }}>
                    <span><strong>{d.event_type}</strong> • {d.event_id}</span>
                    <span>{d.status} ({d.http_status || d.last_error || '—'})</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ─── TAB 4: API LOGS ─── */}
      {tab === 'logs' && (
        <div style={{ background: 'var(--bg-surface)', borderRadius: '16px', border: '1px solid var(--border)', padding: '20px' }}>
          <h3 style={{ fontSize: '15px', fontWeight: 600, marginBottom: '12px' }}>Recent API Requests ({logs.length})</h3>
          {logs.length === 0 ? (
            <p style={{ fontSize: '13px', color: 'var(--text-secondary)' }}>No API requests logged yet.</p>
          ) : (
            <div style={{ display: 'grid', gap: '8px' }}>
              {logs.map((l) => (
                <div key={l.id} style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px', fontSize: '12px', padding: '10px', borderRadius: '8px', background: 'var(--bg-secondary)', fontFamily: 'monospace' }}>
                  <span>{l.method} {l.path}</span>
                  <span>HTTP {l.status_code} • {l.duration_ms}ms • Rem {l.rate_limit_remaining ?? '—'} • {l.request_id}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ─── TAB 5: USAGE ─── */}
      {tab === 'usage' && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '16px' }}>
          {[
            ['Authorized Sessions', usage?.authorizedSessions ?? 0],
            ['Active Concurrent', usage?.activeConcurrentSessions ?? 0],
            ['API Requests (Month)', usage?.apiRequests ?? 0],
            ['Forensic Verifications', usage?.forensicVerifications ?? 0],
          ].map(([label, val]) => (
            <div key={label} style={{ background: 'var(--bg-surface)', borderRadius: '14px', border: '1px solid var(--border)', padding: '18px' }}>
              <div style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>{label}</div>
              <div style={{ fontSize: '26px', fontWeight: 700, color: 'var(--text-primary)', marginTop: '4px' }}>{val}</div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
