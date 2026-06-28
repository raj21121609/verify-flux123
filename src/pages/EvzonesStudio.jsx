// src/pages/EvzonesStudio.jsx
import React, { useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { processEvzonesVideo, generateSmartAsset } from '../utils/evzonesEngine';
import { useAuth } from '../context/AuthContext';

const VAULT_URL = (() => {
  if (import.meta.env.VITE_VAULT_URL) return import.meta.env.VITE_VAULT_URL;
  const h = window.location.hostname;
  return h === 'localhost' || h === '127.0.0.1' ? 'http://localhost:3001' : window.location.origin;
})();

function Panel({ children, className = "", style = {} }) {
  return (
    <div 
      className={`ev-studio-panel ${className}`} 
      style={{
        position: 'relative',
        borderRadius: '20px',
        background: 'var(--bg-secondary)',
        border: '1px solid var(--border)',
        boxShadow: 'var(--shadow-sm)',
        transition: 'var(--transition)',
        overflow: 'hidden',
        ...style,
      }}
    >
      {children}
    </div>
  );
}

function ProgressBar({ pct, label }) {
  return (
    <div className="ev-studio-progress-container">
      <div className="ev-studio-progress-bg">
        <div 
          className="ev-studio-progress-bar" 
          style={{
            width: `${pct}%`,
            background: 'var(--accent)',
            boxShadow: '0 0 8px var(--accent)',
            transition: 'width 0.3s ease',
          }} 
        />
      </div>
      <span className="ev-studio-progress-label">
        {label} ({pct}%)
      </span>
    </div>
  );
}

export default function EvzonesStudio() {
  const { user } = useAuth();
  const email = user?.email || '';
  const navigate = useNavigate();

  const [file, setFile] = useState(null);
  const [showUpgradeModal, setShowUpgradeModal] = useState(false);
  const [upgradeModalMsg, setUpgradeModalMsg] = useState('');
  const [whitelist, setWhitelist] = useState('');
  const [phase, setPhase] = useState('idle');   // idle | processing | ready | error
  const [progress, setProgress] = useState({ pct: 0, label: '' });
  const [result, setResult] = useState(null);    // { htmlBlob, assetID, fileName }
  const [history, setHistory] = useState([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const onProgress = useCallback((p) => setProgress({ pct: p.pct ?? 0, label: p.label ?? '' }), []);

  const handleProcess = async () => {
    if (!file) return alert('Select a video file first');
    if (!email) return alert('Please log in');

    setPhase('processing');
    setError('');
    setResult(null);
    setBusy(true);

    try {
      setProgress({ pct: 0, label: 'Initializing…' });
      const data = await processEvzonesVideo(file, onProgress);
      setProgress({ pct: 93, label: 'Uploading to vault…' });

      const saveRes = await fetch(`${VAULT_URL}/api/save`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          brain: data.brain,
          segmentCount: data.segmentCount,
          whitelist: whitelist.split(',').map(s => s.trim()).filter(Boolean),
          email,
          fileName: file.name,
        }),
      });

      if (!saveRes.ok) {
        const errBody = await saveRes.json().catch(() => ({}));
        if (errBody.error === 'limit_reached') {
          setUpgradeModalMsg(errBody.message);
          setShowUpgradeModal(true);
          throw new Error(errBody.message);
        }
        throw new Error(`Save failed: ${saveRes.status} — ${errBody.error || errBody.message || saveRes.statusText}`);
      }

      const { assetID, ingestToken } = await saveRes.json();
      if (!assetID || !ingestToken) throw new Error('Vault returned incomplete response');

      setProgress({ pct: 96, label: 'Building smart asset…' });
      const htmlBlob = await generateSmartAsset(data, assetID, VAULT_URL, ingestToken);

      setResult({ htmlBlob, assetID, fileName: file.name });
      setPhase('ready');
      setProgress({ pct: 100, label: 'Complete' });

      setHistory(prev => [{
        name: file.name,
        size: `${(file.size / 1048576).toFixed(1)} MB`,
        assetID,
        time: new Date().toLocaleTimeString(),
      }, ...prev]);

    } catch (err) {
      console.error(err);
      setError(err.message);
      setPhase('error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="ev-studio-root">
      
      {/* Header */}
      <div className="ev-studio-header">
        <div className="ev-studio-breadcrumb">
          <span>Verify Flux</span>
          <span>/</span>
          <span>Studio v4.1</span>
        </div>
        <h1 className="ev-studio-title">Protect Media Assets</h1>
        <p className="ev-studio-subtitle">
          Transform your raw video into a secure, self‑defending smart HTML asset. All video compression, encryption, and partitioning happens client‑side.
        </p>
      </div>

      {/* 3‑column grid */}
      <div className="ev-studio-grid">
        {/* Step 1 — Upload */}
        <Panel className="ev-step-panel">
          <h3 className="ev-step-title">01 / Select Media</h3>
          <div
            onClick={() => !busy && document.getElementById('fi-studio').click()}
            className={`ev-dropzone ${file ? 'has-file' : ''} ${busy ? 'disabled' : ''}`}
          >
            <div className="ev-dropzone-icon">{file ? '📄' : '📤'}</div>
            {file ? (
              <>
                <div className="ev-filename">{file.name}</div>
                <div className="ev-filesize">{(file.size / 1048576).toFixed(1)} MB</div>
              </>
            ) : (
              <>
                <div className="ev-dropzone-text">Click to select video</div>
                <div className="ev-dropzone-sub">Supports MP4 · MOV · MKV — up to 10GB+</div>
              </>
            )}
          </div>
          <input
            id="fi-studio"
            type="file"
            accept="video/*"
            style={{ display: 'none' }}
            onChange={(e) => {
              setFile(e.target.files[0] || null);
              setPhase('idle');
              setResult(null);
              setError('');
            }}
          />
        </Panel>

        {/* Step 2 — Configure */}
        <Panel className="ev-step-panel">
          <h3 className="ev-step-title">02 / Domain Restriction</h3>
          <div className="ev-form-group">
            <label className="ev-input-label">Allowed Domains</label>
            <input
              type="text"
              placeholder="example.com, player.site"
              value={whitelist}
              disabled={busy}
              onChange={(e) => setWhitelist(e.target.value)}
              className="ev-studio-input"
            />
            <p className="ev-input-desc">
              Comma‑separated domains. Access attempts from unauthorized hosts will fail and trigger email alerts.
            </p>
          </div>
          <div className="ev-form-group">
            <label className="ev-input-label">Owner Clearance</label>
            <div className="ev-owner-badge">{email}</div>
          </div>
          {/* Crypto stats */}
          <div className="ev-crypto-grid">
            {[['AES-256', 'Cipher'], ['RSA-2048', 'Handshake'], ['OPFS', 'Storage'], ['SW 206', 'Safari']].map(([v, l]) => (
              <div key={v} className="ev-crypto-card">
                <div className="ev-crypto-val">{v}</div>
                <div className="ev-crypto-lbl">{l}</div>
              </div>
            ))}
          </div>
        </Panel>

        {/* Step 3 — Status */}
        <Panel className="ev-step-panel" style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          <h3 className="ev-step-title">03 / Processing Logs</h3>
          {history.length === 0 && phase === 'idle' && (
            <p className="ev-studio-empty-text">No session logs available.</p>
          )}
          {history.map((h, i) => (
            <div key={i} className="ev-log-item">
              <div className="ev-log-name">{h.name}</div>
              <div className="ev-log-meta">{h.size} · {h.time}</div>
              <code className="ev-log-code">{h.assetID.slice(0, 16)}…</code>
            </div>
          ))}
          {busy && <ProgressBar pct={progress.pct} label={progress.label} />}
          {phase === 'error' && (
            <div className="ev-studio-error">⚠️ {error}</div>
          )}
        </Panel>
      </div>

      {/* Execute Panel */}
      <Panel className="ev-execute-panel">
        <div className="ev-flow-visualization">
          <div className="ev-flow-step">
            <span className="ev-flow-icon">🧠</span>
            <div>
              <div className="ev-flow-title">BRAIN</div>
              <div className="ev-flow-desc">Initialization segment gets vaulted</div>
            </div>
          </div>
          <div className="ev-flow-arrow">→</div>
          <div className="ev-flow-step">
            <span className="ev-flow-icon">📦</span>
            <div>
              <div className="ev-flow-title">BRICK</div>
              <div className="ev-flow-desc">Encrypted body</div>
            </div>
          </div>
        </div>
        <button 
          onClick={handleProcess} 
          disabled={busy || !file || phase === 'ready'}
          className="ev-execute-btn"
        >
          {phase === 'processing' ? `⏳ ${progress.label || 'Processing…'}` :
           phase === 'ready' ? '✓ Asset Ready — Download Below' :
           '⚡ Generate Protected Asset'}
        </button>
        <p className="ev-execute-note">
          FFmpeg runs in‑browser · No video data leaves your device
        </p>
      </Panel>

      {/* Result Panel */}
      {phase === 'ready' && result && (
        <Panel className="ev-result-panel">
          <div className="ev-result-header">
            <div className="ev-success-circle">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#10b981" strokeWidth="2.5"><polyline points="20 6 9 17 4 12" /></svg>
            </div>
            <div>
              <div className="ev-result-title">Asset Secured Successfully</div>
              <code className="ev-result-id">ID: {result.assetID}</code>
            </div>
          </div>
          <div className="ev-result-desc">
            Your protected video is ready as a <strong>single HTML file</strong>. Download it and host anywhere – no extra files needed.
          </div>
          <button
            onClick={async () => {
              const url = URL.createObjectURL(result.htmlBlob);
              const a = document.createElement('a');
              a.href = url;
              a.download = `EVZONES_${result.fileName.replace(/\.[^/.]+$/, '')}.html`;
              a.click();
              setTimeout(() => URL.revokeObjectURL(url), 10000);
            }}
            className="ev-download-btn"
          >
            📄 Download Protected HTML
          </button>
        </Panel>
      )}

      {/* Scoped CSS Styles */}
      <style>{`
        .ev-studio-root {
          padding: 40px 24px 80px;
          max-width: 1100px;
          margin: 0 auto;
          color: var(--text-primary);
        }

        .ev-studio-header {
          margin-bottom: 40px;
          text-align: left;
        }

        .ev-studio-breadcrumb {
          display: flex;
          align-items: center;
          gap: 8px;
          margin-bottom: 10px;
          font-family: var(--font-mono);
          font-size: 0.75rem;
          color: var(--accent);
          letter-spacing: 1.5px;
          text-transform: uppercase;
        }

        .ev-studio-title {
          font-family: var(--font-display);
          font-size: clamp(24px, 5vw, 36px);
          font-weight: 800;
          letter-spacing: -1px;
          margin: 0;
        }

        .ev-studio-subtitle {
          color: var(--text-secondary);
          margin: 8px 0 0;
          font-size: 0.95rem;
          max-width: 620px;
          line-height: 1.6;
        }

        .ev-studio-grid {
          display: grid;
          grid-template-columns: repeat(auto-fit, minmax(300px, 1fr));
          gap: 28px;
          margin-bottom: 28px;
        }

        .ev-step-panel {
          padding: 28px;
          display: flex;
          flex-direction: column;
        }

        .ev-step-title {
          font-family: var(--font-sans);
          font-size: 0.8rem;
          font-weight: 800;
          text-transform: uppercase;
          letter-spacing: 1px;
          color: var(--accent);
          margin: 0 0 20px;
          text-align: left;
        }

        /* Dropzone Upload */
        .ev-dropzone {
          border: 1px dashed var(--border);
          border-radius: 16px;
          padding: 48px 20px;
          text-align: center;
          cursor: pointer;
          background: var(--bg-primary);
          transition: var(--transition);
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          flex-grow: 1;
        }

        .ev-dropzone:hover:not(.disabled) {
          border-color: var(--accent);
          background: var(--bg-surface);
        }

        .ev-dropzone.disabled {
          cursor: default;
          opacity: 0.6;
        }

        .ev-dropzone-icon {
          font-size: 2.8rem;
          margin-bottom: 14px;
        }

        .ev-filename {
          font-weight: 700;
          color: var(--text-primary);
          word-break: break-all;
          font-size: 0.9rem;
          margin-bottom: 4px;
        }

        .ev-filesize {
          font-family: var(--font-mono);
          font-size: 0.75rem;
          color: var(--text-secondary);
        }

        .ev-dropzone-text {
          color: var(--text-primary);
          font-weight: 700;
          font-size: 0.9rem;
          margin-bottom: 6px;
        }

        .ev-dropzone-sub {
          font-size: 0.7rem;
          color: var(--text-muted);
        }

        /* Form Group */
        .ev-form-group {
          margin-bottom: 20px;
          text-align: left;
        }

        .ev-input-label {
          font-size: 0.7rem;
          font-weight: 700;
          color: var(--text-secondary);
          display: block;
          margin-bottom: 6px;
          text-transform: uppercase;
          letter-spacing: 0.5px;
        }

        .ev-studio-input {
          width: 100%;
          background: var(--bg-primary);
          border: 1px solid var(--border);
          border-radius: 30px;
          padding: 11px 18px;
          color: var(--text-primary);
          font-family: var(--font-sans);
          font-size: 0.9rem;
          outline: none;
          transition: var(--transition);
          box-sizing: border-box;
        }

        .ev-studio-input:focus {
          border-color: var(--accent);
        }

        .ev-input-desc {
          font-size: 0.7rem;
          color: var(--text-muted);
          margin: 6px 0 0;
          line-height: 1.4;
        }

        .ev-owner-badge {
          background: var(--bg-primary);
          border: 1px solid var(--border);
          border-radius: 30px;
          padding: 11px 18px;
          font-size: 0.85rem;
          font-weight: 600;
          color: var(--text-primary);
          overflow: hidden;
          text-overflow: ellipsis;
          white-space: nowrap;
          text-align: left;
        }

        /* Cryptographic items grid */
        .ev-crypto-grid {
          display: grid;
          grid-template-columns: repeat(4, 1fr);
          gap: 8px;
          margin-top: auto;
        }

        .ev-crypto-card {
          background: var(--bg-primary);
          border: 1px solid var(--border);
          border-radius: 8px;
          padding: 8px 4px;
          text-align: center;
        }

        .ev-crypto-val {
          font-weight: 700;
          font-size: 0.7rem;
          color: var(--accent);
        }

        .ev-crypto-lbl {
          font-size: 0.58rem;
          color: var(--text-muted);
          margin-top: 2px;
        }

        /* Logs */
        .ev-studio-empty-text {
          font-size: 0.85rem;
          color: var(--text-muted);
          text-align: center;
          margin-top: 30px;
        }

        .ev-log-item {
          background: var(--bg-primary);
          border: 1px solid var(--border);
          border-radius: 12px;
          padding: 12px 14px;
          text-align: left;
        }

        .ev-log-name {
          font-weight: 700;
          color: var(--text-primary);
          font-size: 0.85rem;
          word-break: break-all;
        }

        .ev-log-meta {
          font-size: 0.7rem;
          color: var(--text-muted);
          font-family: var(--font-mono);
          margin-top: 4px;
        }

        .ev-log-code {
          font-size: 0.65rem;
          color: var(--accent);
          font-family: var(--font-mono);
          display: block;
          margin-top: 2px;
        }

        /* Progress Bar */
        .ev-studio-progress-container {
          margin-top: 16px;
          text-align: left;
        }

        .ev-studio-progress-bg {
          height: 6px;
          background: var(--bg-surface);
          border-radius: 3px;
          overflow: hidden;
          margin-bottom: 8px;
        }

        .ev-studio-progress-bar {
          height: 100%;
          border-radius: 3px;
        }

        .ev-studio-progress-label {
          font-family: var(--font-mono);
          font-size: 0.7rem;
          color: var(--text-secondary);
        }

        .ev-studio-error {
          background: rgba(239, 68, 68, 0.08);
          border: 1px solid rgba(239, 68, 68, 0.25);
          border-radius: 12px;
          padding: 12px;
          font-size: 0.75rem;
          color: #ef4444;
          line-height: 1.5;
          text-align: left;
        }

        /* Execute Panel */
        .ev-execute-panel {
          padding: 28px;
          margin-bottom: 28px;
          text-align: center;
        }

        .ev-flow-visualization {
          display: flex;
          align-items: center;
          justify-content: center;
          gap: 20px;
          margin-bottom: 24px;
          flex-wrap: wrap;
        }

        .ev-flow-step {
          display: flex;
          align-items: center;
          gap: 12px;
          text-align: left;
        }

        .ev-flow-icon {
          font-size: 1.8rem;
        }

        .ev-flow-title {
          font-weight: 800;
          font-size: 0.75rem;
          color: var(--accent);
          letter-spacing: 0.5px;
        }

        .ev-flow-desc {
          font-size: 0.7rem;
          color: var(--text-secondary);
        }

        .ev-flow-arrow {
          color: var(--border);
          font-size: 20px;
        }

        .ev-execute-btn {
          width: 100%;
          padding: 15px 24px;
          border-radius: 30px;
          cursor: pointer;
          background: var(--accent);
          border: none;
          color: white;
          font-family: var(--font-sans);
          font-weight: 700;
          font-size: 0.85rem;
          transition: var(--transition);
          box-shadow: 0 4px 14px var(--accent-soft);
        }

        .ev-execute-btn:hover:not(:disabled) {
          background: var(--accent-hover);
        }

        .ev-execute-btn:disabled {
          cursor: not-allowed;
          background: var(--bg-surface);
          color: var(--text-muted);
          box-shadow: none;
          border: 1px solid var(--border);
        }

        .ev-execute-btn:hover:disabled {
          background: var(--bg-surface);
          color: var(--text-muted);
        }

        .ev-execute-note {
          font-size: 0.7rem;
          color: var(--text-muted);
          margin: 12px 0 0;
        }

        /* Result Panel */
        .ev-result-panel {
          padding: 28px;
          border: 1px solid #10b981;
          background: rgba(16, 185, 129, 0.03);
          text-align: left;
        }

        .ev-result-header {
          display: flex;
          align-items: center;
          gap: 12px;
          margin-bottom: 16px;
        }

        .ev-success-circle {
          width: 36px;
          height: 36px;
          border-radius: 50%;
          background: rgba(16, 185, 129, 0.1);
          border: 1px solid rgba(16, 185, 129, 0.3);
          display: flex;
          align-items: center;
          justify-content: center;
        }

        .ev-result-title {
          font-weight: 800;
          color: var(--text-primary);
          font-size: 1rem;
        }

        .ev-result-id {
          font-size: 0.7rem;
          color: #10b981;
          font-family: var(--font-mono);
        }

        .ev-result-desc {
          background: var(--bg-primary);
          border: 1px solid var(--border);
          border-radius: 12px;
          padding: 16px;
          margin-bottom: 20px;
          font-size: 0.85rem;
          color: var(--text-secondary);
          line-height: 1.6;
        }

        .ev-download-btn {
          width: 100%;
          padding: 15px 24px;
          border-radius: 30px;
          background: #10b981;
          border: none;
          color: white;
          font-family: var(--font-sans);
          font-weight: 700;
          font-size: 0.85rem;
          cursor: pointer;
          transition: var(--transition);
          box-shadow: 0 4px 14px rgba(16, 185, 129, 0.2);
        }

        .ev-download-btn:hover {
          background: #059669;
        }

        /* Upgrade Modal specifically */
        .ev-upgrade-modal-card {
          background: var(--bg-secondary);
          border: 1px solid var(--border);
          border-radius: 24px;
          width: 100%;
          max-width: 440px;
          padding: 32px;
          box-shadow: var(--shadow-lg);
          animation: modalSlideUp 0.3s cubic-bezier(0.16, 1, 0.3, 1) forwards;
          text-align: center;
        }

        .ev-upgrade-modal-content {
          display: flex;
          flex-direction: column;
          align-items: center;
          gap: 16px;
        }

        .ev-upgrade-modal-icon {
          font-size: 3.5rem;
          margin-bottom: 8px;
        }

        .ev-upgrade-modal-title {
          font-family: var(--font-display);
          font-size: 1.75rem;
          font-weight: 800;
          margin: 0;
        }

        .ev-upgrade-modal-text {
          font-size: 0.95rem;
          color: var(--text-secondary);
          line-height: 1.6;
          margin: 0 0 12px;
        }

        .ev-upgrade-modal-actions {
          display: flex;
          gap: 12px;
          width: 100%;
        }

        .ev-upgrade-modal-btn {
          flex: 1;
          padding: 12px 20px;
          border-radius: 30px;
          font-family: var(--font-sans);
          font-weight: 700;
          font-size: 0.85rem;
          cursor: pointer;
          transition: var(--transition);
        }

        .ev-upgrade-modal-btn.cancel {
          background: transparent;
          border: 1px solid var(--border);
          color: var(--text-secondary);
        }

        .ev-upgrade-modal-btn.cancel:hover {
          background: var(--bg-surface);
          color: var(--text-primary);
        }

        .ev-upgrade-modal-btn.upgrade {
          background: var(--accent);
          border: none;
          color: white;
          box-shadow: 0 4px 12px var(--accent-soft);
        }

        .ev-upgrade-modal-btn.upgrade:hover {
          background: var(--accent-hover);
        }
      `}</style>

      {/* Upgrade Modal */}
      {showUpgradeModal && (
        <div className="ev-modal-overlay" onClick={() => setShowUpgradeModal(false)}>
          <div className="ev-upgrade-modal-card" onClick={e => e.stopPropagation()}>
            <div style={{ textAlign: 'right' }}>
              <button className="ev-modal-close-btn" onClick={() => setShowUpgradeModal(false)}>✕</button>
            </div>
            <div className="ev-upgrade-modal-content">
              <span className="ev-upgrade-modal-icon">🔒</span>
              <h2 className="ev-upgrade-modal-title">Limit Reached</h2>
              <p className="ev-upgrade-modal-text">
                {upgradeModalMsg || 'You have used your 1 free video conversion. Upgrade to Pro Creator to secure unlimited videos.'}
              </p>
              <div className="ev-upgrade-modal-actions">
                <button 
                  className="ev-upgrade-modal-btn cancel" 
                  onClick={() => setShowUpgradeModal(false)}
                >
                  Maybe Later
                </button>
                <button 
                  className="ev-upgrade-modal-btn upgrade" 
                  onClick={() => {
                    setShowUpgradeModal(false);
                    window.location.href = '/app/upgrade';
                  }}
                >
                  Upgrade Now ✨
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
