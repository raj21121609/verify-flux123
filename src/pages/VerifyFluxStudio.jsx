// src/pages/VerifyFluxStudio.jsx
import React, { useState, useCallback, useRef, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { processVerifyFluxVideo, generateSmartAsset, cleanupOPFS } from '../utils/verifyFluxEngine';
import { useAuth } from '../context/AuthContext';

const VAULT_URL = (() => {
  const h = typeof window !== 'undefined' ? window.location.hostname : '';
  if (h === 'localhost' || h === '127.0.0.1') {
    return window.location.origin;
  }
  if (import.meta.env.VITE_VAULT_URL) return import.meta.env.VITE_VAULT_URL;
  return typeof window !== 'undefined' ? window.location.origin : '';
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

export default function VerifyFluxStudio() {
  const { user } = useAuth();
  const email = user?.email || '';
  const navigate = useNavigate();

  const [file, setFile] = useState(null);
  const [showUpgradeModal, setShowUpgradeModal] = useState(false);
  const [upgradeModalMsg, setUpgradeModalMsg] = useState('');
  const [whitelist, setWhitelist] = useState('');
  const [phase, setPhase] = useState('idle');   // idle | processing | ready | error
  const [progress, setProgress] = useState({ pct: 0, label: '' });
  const [result, setResult] = useState(null);    // { htmlHandle, binHandle, assetID, fileName, htmlFileName, binFileName, htmlSize, binSize }
  const [history, setHistory] = useState([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [terminalLogs, setTerminalLogs] = useState([]);
  const [copySuccess, setCopySuccess] = useState(false);
  const [downloadComplete, setDownloadComplete] = useState(false);
  const terminalRef = useRef(null);
  const consoleInterceptRef = useRef(null);
  const hasScrolledToResult = useRef(false);

  // Auto-scroll terminal to bottom
  useEffect(() => {
    if (terminalRef.current) {
      terminalRef.current.scrollTop = terminalRef.current.scrollHeight;
    }
  }, [terminalLogs]);

  // Reset scroll flag and download state when leaving the ready state
  useEffect(() => {
    if (phase !== 'ready') {
      hasScrolledToResult.current = false;
      setDownloadComplete(false);
    }
  }, [phase]);

  // Callback ref: fires when the result panel DOM node mounts
  const resultScrollRef = useCallback((node) => {
    if (node && !hasScrolledToResult.current) {
      hasScrolledToResult.current = true;
      requestAnimationFrame(() => {
        node.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    }
  }, []);

  // Filter and classify log messages for terminal display
  const addTerminalLog = useCallback((message, type = 'info') => {
    // Security filter: skip anything containing keys, tokens, secrets
    const lower = message.toLowerCase();
    const sensitivePatterns = [
      'key', 'token', 'secret', 'password', 'auth', 'encrypt temp',
      'transport', 'ingest', 'publickey', 'wrappedkey',
      'cipher', 'hmac', 'rsa', 'aes-gcm', 'aes-ctr'
    ];
    if (sensitivePatterns.some(p => lower.includes(p))) return;

    const timestamp = new Date().toLocaleTimeString('en-US', { hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' });
    setTerminalLogs(prev => [...prev, { message, type, timestamp }]);
  }, []);

  // Start intercepting console.log during processing
  const startConsoleIntercept = useCallback(() => {
    setTerminalLogs([]);
    const originalLog = console.log;
    const originalWarn = console.warn;

    console.log = (...args) => {
      originalLog.apply(console, args);
      const msg = args.map(a => typeof a === 'object' ? JSON.stringify(a) : String(a)).join(' ');
      // Only capture [Engine] and [FFmpeg] prefixed messages
      if (msg.startsWith('[Engine]') || msg.startsWith('[FFmpeg]')) {
        addTerminalLog(msg, msg.startsWith('[FFmpeg]') ? 'ffmpeg' : 'engine');
      }
    };

    console.warn = (...args) => {
      originalWarn.apply(console, args);
      const msg = args.map(a => typeof a === 'object' ? JSON.stringify(a) : String(a)).join(' ');
      addTerminalLog(msg, 'warn');
    };

    consoleInterceptRef.current = { log: originalLog, warn: originalWarn };
  }, [addTerminalLog]);

  // Stop intercepting console
  const stopConsoleIntercept = useCallback(() => {
    if (consoleInterceptRef.current) {
      console.log = consoleInterceptRef.current.log;
      console.warn = consoleInterceptRef.current.warn;
      consoleInterceptRef.current = null;
    }
  }, []);

  const onProgress = useCallback((p) => setProgress({ pct: p.pct ?? 0, label: p.label ?? '' }), []);

  const handleProcess = async () => {
    if (!file) return alert('Select a video file first');
    if (!email) return alert('Please log in');

    setPhase('processing');
    setError('');
    setResult(null);
    startConsoleIntercept();
    addTerminalLog('Protecting: ' + file.name, 'command');
    addTerminalLog('Securing video with encryption...', 'system');
    setBusy(true);

    try {
      setProgress({ pct: 0, label: 'Starting…' });
      addTerminalLog('Encrypting video content on your device...', 'system');
      const data = await processVerifyFluxVideo(file, onProgress);
      addTerminalLog('Video encryption complete.', 'success');
      setProgress({ pct: 90, label: 'Saving security rules…' });
      addTerminalLog('Applying domain restrictions to vault...', 'system');

      // Force-refresh the token so it's never stale after a long encryption
      const idToken = (await user?.getIdToken?.(/* forceRefresh */ true)) || 'dev-session-token';

      // ── Token diagnostics (safe to log — only metadata, no secrets) ──
      try {
        const parts = idToken.split('.');
        if (parts.length === 3) {
          const payload = JSON.parse(atob(parts[1]));
          const now = Math.floor(Date.now() / 1000);
          console.log('[Auth Debug] Token aud:', payload.aud);
          console.log('[Auth Debug] Token iss:', payload.iss);
          console.log('[Auth Debug] Token exp:', payload.exp, '| now:', now, '| remaining:', payload.exp - now, 's');
          console.log('[Auth Debug] Token email:', payload.email);
          console.log('[Auth Debug] VAULT_URL:', VAULT_URL);
        }
      } catch (_) { /* ignore parse errors */ }

      const saveRes = await fetch(`${VAULT_URL}/api/save`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${idToken}` },
        body: JSON.stringify({
          brain: data.brain,
          segmentCount: data.segmentCount,
          whitelist: whitelist.split(',').map(s => s.trim()).filter(Boolean),
          fileName: file.name,
          email: email || user?.email,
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
      addTerminalLog('Security configuration saved.', 'success');

      setProgress({ pct: 95, label: 'Creating protected video files…' });
      addTerminalLog('Generating embed player and encrypted files...', 'system');
      const { htmlHandle, binHandle, htmlFileName, binFileName } = await generateSmartAsset(data, assetID, VAULT_URL, ingestToken);

      // Get file sizes for display
      const htmlFile = await htmlHandle.getFile();
      const binFile = await binHandle.getFile();
      setResult({
        htmlHandle, binHandle, assetID,
        fileName: file.name,
        htmlFileName, binFileName,
        htmlSize: htmlFile.size,
        binSize: binFile.size,
      });
      setPhase('ready');
      setProgress({ pct: 100, label: 'Complete' });
      addTerminalLog('Files ready: ' + htmlFileName + ' + ' + binFileName, 'success');
      addTerminalLog('Protection is active! Download your files below. ✓', 'success');
      stopConsoleIntercept();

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
      addTerminalLog('ERROR: ' + err.message, 'error');
      stopConsoleIntercept();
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
          <span>Studio</span>
        </div>
        <h1 className="ev-studio-title">Protect Your Video</h1>
        <p className="ev-studio-subtitle">
          Upload your video to encrypt it and control where it's allowed to play. Nobody can download, steal, or re-host your original file.
        </p>
      </div>

      {/* 3‑column grid */}
      <div className="ev-studio-grid">
        {/* Step 1 — Upload */}
        <Panel className="ev-step-panel">
          <h3 className="ev-step-title">01 / Select Video</h3>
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
                <div className="ev-dropzone-sub">Select the video you want to protect from piracy</div>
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
          <h3 className="ev-step-title">02 / Allowed Websites</h3>
          <div className="ev-form-group">
            <label className="ev-input-label">Allowed Domains</label>
            <input
              type="text"
              placeholder="yourwebsite.com, members.yoursite.com"
              value={whitelist}
              disabled={busy}
              onChange={(e) => setWhitelist(e.target.value)}
              className="ev-studio-input"
            />
            <p className="ev-input-desc">
              Enter the websites where your video is allowed to play. Playback will be completely blocked everywhere else.
            </p>
          </div>
          <div className="ev-form-group" style={{ marginBottom: '4px' }}>
            <label className="ev-input-label">Your Account</label>
            <div className="ev-owner-badge">{email}</div>
          </div>
        </Panel>

        {/* Step 3 — Terminal Logs */}
        <Panel className="ev-step-panel" style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          <h3 className="ev-step-title">03 / Protection Activity</h3>
          <div className="ev-terminal">
            <div className="ev-terminal-header">
              <div className="ev-terminal-dots">
                <span className="ev-dot red" />
                <span className="ev-dot yellow" />
                <span className="ev-dot green" />
              </div>
              <span className="ev-terminal-title">Activity Status</span>
            </div>
            <div className="ev-terminal-body" ref={terminalRef}>
              {terminalLogs.length === 0 && phase === 'idle' && (
                <div className="ev-terminal-line system">
                  <span className="ev-terminal-prompt">•</span>
                  <span className="ev-terminal-text">Ready. Select a video to begin protection.</span>
                </div>
              )}
              {terminalLogs.map((log, i) => (
                <div key={i} className={`ev-terminal-line ${log.type}`}>
                  <span className="ev-terminal-ts">{log.timestamp}</span>
                  <span className={`ev-terminal-text ${log.type}`}>{log.message}</span>
                </div>
              ))}
              {busy && (
                <div className="ev-terminal-line system">
                  <span className="ev-terminal-cursor">▊</span>
                </div>
              )}
            </div>
          </div>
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
            <span className="ev-flow-icon">🔒</span>
            <div>
              <div className="ev-flow-title">1. Encrypt Video</div>
              <div className="ev-flow-desc">Locks original file</div>
            </div>
          </div>
          <div className="ev-flow-arrow">→</div>
          <div className="ev-flow-step">
            <span className="ev-flow-icon">🌐</span>
            <div>
              <div className="ev-flow-title">2. Whitelist Domains</div>
              <div className="ev-flow-desc">Limits where it plays</div>
            </div>
          </div>
          <div className="ev-flow-arrow">→</div>
          <div className="ev-flow-step">
            <span className="ev-flow-icon">📦</span>
            <div>
              <div className="ev-flow-title">3. Ready to Embed</div>
              <div className="ev-flow-desc">Safe from downloads</div>
            </div>
          </div>
        </div>
        <button 
          onClick={handleProcess} 
          disabled={busy || !file || phase === 'ready'}
          className="ev-execute-btn"
        >
          {phase === 'processing' ? `⏳ ${progress.label || 'Protecting video…'}` :
           phase === 'ready' ? '✓ Video Protected — Download Below' :
           '⚡ Protect My Video'}
        </button>
        <p className="ev-execute-note">
          🔒 Private & Secure · Your video never leaves your device
        </p>
      </Panel>

      {/* Result Panel */}
      {phase === 'ready' && result && (
        <div ref={resultScrollRef}>
        <Panel className="ev-result-panel">
          <div className="ev-result-header">
            <div className="ev-success-circle">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#10b981" strokeWidth="2.5"><polyline points="20 6 9 17 4 12" /></svg>
            </div>
            <div>
              <div className="ev-result-title">Video Protected Successfully!</div>
              <code className="ev-result-id">Video ID: {result.assetID}</code>
            </div>
          </div>
          <div className="ev-result-desc">
            Your protected video is ready as <strong>two files</strong>. Upload both to the <strong>same folder</strong> on your website or hosting server.
          </div>

          {/* File manifest */}
          <div className="ev-file-manifest">
            <div className="ev-file-row">
              <span className="ev-file-icon">📄</span>
              <span className="ev-file-name">{result.htmlFileName}</span>
              <span className="ev-file-size">{result.htmlSize < 1048576 ? (result.htmlSize / 1024).toFixed(0) + ' KB' : (result.htmlSize / 1048576).toFixed(1) + ' MB'}</span>
            </div>
            <div className="ev-file-row">
              <span className="ev-file-icon">📦</span>
              <span className="ev-file-name">{result.binFileName}</span>
              <span className="ev-file-size">{(result.binSize / 1048576).toFixed(1)} MB</span>
            </div>
          </div>

          {/* Same-folder warning */}
          <div className="ev-hosting-warning">
            ⚠️ This produces 2 files. <strong>Both must be uploaded to the same folder</strong> on your host, or the video won't play.
          </div>

          <button
            onClick={async () => {
              try {
                // Chrome/Edge: stream directly to disk via File System Access API
                // Download HTML first (smaller)
                const htmlPicker = await window.showSaveFilePicker({
                  suggestedName: result.htmlFileName,
                  types: [{ description: 'HTML File', accept: { 'text/html': ['.html'] } }]
                });
                const htmlDest = await htmlPicker.createWritable();
                const htmlSrc = await result.htmlHandle.getFile();
                await htmlSrc.stream().pipeTo(htmlDest);

                // Download BIN (larger)
                const binPicker = await window.showSaveFilePicker({
                  suggestedName: result.binFileName,
                  types: [{ description: 'Encrypted Video', accept: { 'application/octet-stream': ['.bin'] } }]
                });
                const binDest = await binPicker.createWritable();
                const binSrc = await result.binHandle.getFile();
                await binSrc.stream().pipeTo(binDest);
              } catch (e) {
                if (e.name === 'AbortError') return; // User cancelled picker
                // Fallback for Firefox/Safari: two sequential <a download> clicks
                const htmlFile = await result.htmlHandle.getFile();
                const htmlUrl = URL.createObjectURL(htmlFile);
                const a1 = document.createElement('a');
                a1.href = htmlUrl;
                a1.download = result.htmlFileName;
                a1.click();

                // Small delay to avoid browser blocking the second auto-download
                await new Promise(r => setTimeout(r, 500));

                const binFile = await result.binHandle.getFile();
                const binUrl = URL.createObjectURL(binFile);
                const a2 = document.createElement('a');
                a2.href = binUrl;
                a2.download = result.binFileName;
                a2.click();

                setTimeout(() => {
                  URL.revokeObjectURL(htmlUrl);
                  URL.revokeObjectURL(binUrl);
                }, 60000);
              } finally {
                setDownloadComplete(true);
                // Clean up OPFS temporary files after download
                await cleanupOPFS();
              }
            }}
            className="ev-download-btn"
          >
            ⬇️ Download Protected Video
          </button>

          {/* Post-download confirmation */}
          {downloadComplete && (
            <div className="ev-download-confirm">
              ✓ Both files downloaded. Remember to upload them together to the <strong>same directory</strong> on your host.
            </div>
          )}

          {/* Integration Code Box */}
          <div className="ev-embed-section">
            <div className="ev-embed-header">
              <div className="ev-embed-title-row">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="var(--accent)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <polyline points="16 18 22 12 16 6" />
                  <polyline points="8 6 2 12 8 18" />
                </svg>
                <span className="ev-embed-title">Embed on Your Website</span>
              </div>
              <button
                className="ev-copy-btn"
                onClick={() => {
                  const code = `<!-- Both ${result.htmlFileName} and ${result.binFileName} must be in the same directory -->\n<iframe\n  src="${result.htmlFileName}"\n  width="800"\n  height="450"\n  style="border: none; border-radius: 8px; box-shadow: 0 4px 20px rgba(0,0,0,0.3);"\n  allow="autoplay; encrypted-media; fullscreen"\n  loading="lazy"\n  referrerpolicy="no-referrer"\n  sandbox="allow-scripts allow-same-origin"\n  allowfullscreen>\n</iframe>`;
                  navigator.clipboard.writeText(code);
                  setCopySuccess(true);
                  setTimeout(() => setCopySuccess(false), 2000);
                }}
              >
                {copySuccess ? (
                  <><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="#10b981" strokeWidth="2.5"><polyline points="20 6 9 17 4 12" /></svg> Copied!</>
                ) : (
                  <><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="9" y="9" width="13" height="13" rx="2" ry="2" /><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" /></svg> Copy Code</>
                )}
              </button>
            </div>
            <pre className="ev-embed-code"><code>{`<!-- Both ${result.htmlFileName} and ${result.binFileName}
     must be in the same directory -->
<iframe
  src="${result.htmlFileName}"
  width="800"
  height="450"
  style="border: none; border-radius: 8px;
         box-shadow: 0 4px 20px rgba(0,0,0,0.3);"
  allow="autoplay; encrypted-media; fullscreen"
  loading="lazy"
  referrerpolicy="no-referrer"
  sandbox="allow-scripts allow-same-origin"
  allowfullscreen>
</iframe>`}</code></pre>
            <p className="ev-embed-note">
              💡 <strong>Tip:</strong> Both <code>{result.htmlFileName}</code> and <code>{result.binFileName}</code> must be in the same directory. Adjust <code>width</code>/<code>height</code> to fit your layout. Use <code>width="100%"</code> for responsive designs.
            </p>
          </div>
        </Panel>
        </div>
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

        /* Terminal */
        .ev-terminal {
          background: #0a0e14;
          border: 1px solid rgba(255,255,255,0.06);
          border-radius: 12px;
          overflow: hidden;
          flex-grow: 1;
          display: flex;
          flex-direction: column;
          min-height: 180px;
          max-height: 260px;
        }

        .ev-terminal-header {
          display: flex;
          align-items: center;
          gap: 10px;
          padding: 10px 14px;
          background: rgba(255,255,255,0.03);
          border-bottom: 1px solid rgba(255,255,255,0.06);
        }

        .ev-terminal-dots {
          display: flex;
          gap: 6px;
        }

        .ev-dot {
          width: 10px;
          height: 10px;
          border-radius: 50%;
        }

        .ev-dot.red { background: #ff5f57; }
        .ev-dot.yellow { background: #febc2e; }
        .ev-dot.green { background: #28c840; }

        .ev-terminal-title {
          font-family: var(--font-mono);
          font-size: 0.65rem;
          color: var(--text-muted);
          letter-spacing: 0.5px;
        }

        .ev-terminal-body {
          padding: 12px 14px;
          overflow-y: auto;
          flex-grow: 1;
          scrollbar-width: thin;
          scrollbar-color: rgba(255,255,255,0.1) transparent;
        }

        .ev-terminal-body::-webkit-scrollbar {
          width: 4px;
        }

        .ev-terminal-body::-webkit-scrollbar-track {
          background: transparent;
        }

        .ev-terminal-body::-webkit-scrollbar-thumb {
          background: rgba(255,255,255,0.1);
          border-radius: 2px;
        }

        .ev-terminal-line {
          display: flex;
          align-items: flex-start;
          gap: 8px;
          padding: 2px 0;
          font-family: var(--font-mono);
          font-size: 0.65rem;
          line-height: 1.6;
          animation: termFadeIn 0.2s ease-out;
        }

        @keyframes termFadeIn {
          from { opacity: 0; transform: translateY(4px); }
          to { opacity: 1; transform: translateY(0); }
        }

        .ev-terminal-ts {
          color: rgba(255,255,255,0.2);
          flex-shrink: 0;
          user-select: none;
        }

        .ev-terminal-prompt {
          color: #28c840;
          flex-shrink: 0;
          user-select: none;
        }

        .ev-terminal-text {
          color: rgba(255,255,255,0.6);
          word-break: break-all;
        }

        .ev-terminal-text.command {
          color: #28c840;
          font-weight: 600;
        }

        .ev-terminal-text.engine {
          color: #60a5fa;
        }

        .ev-terminal-text.ffmpeg {
          color: #a78bfa;
        }

        .ev-terminal-text.success {
          color: #34d399;
        }

        .ev-terminal-text.error {
          color: #f87171;
        }

        .ev-terminal-text.warn {
          color: #fbbf24;
        }

        .ev-terminal-text.system {
          color: rgba(255,255,255,0.4);
        }

        .ev-terminal-cursor {
          color: #28c840;
          animation: blink 1s step-end infinite;
        }

        @keyframes blink {
          50% { opacity: 0; }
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

        /* File Manifest */
        .ev-file-manifest {
          background: var(--bg-primary);
          border: 1px solid var(--border);
          border-radius: 12px;
          padding: 12px 16px;
          margin-bottom: 16px;
        }

        .ev-file-row {
          display: flex;
          align-items: center;
          gap: 10px;
          padding: 6px 0;
        }

        .ev-file-row + .ev-file-row {
          border-top: 1px solid rgba(255,255,255,0.04);
        }

        .ev-file-icon {
          font-size: 1.1rem;
          flex-shrink: 0;
        }

        .ev-file-name {
          font-family: var(--font-mono);
          font-size: 0.78rem;
          font-weight: 600;
          color: var(--text-primary);
          flex: 1;
          word-break: break-all;
        }

        .ev-file-size {
          font-family: var(--font-mono);
          font-size: 0.7rem;
          color: var(--text-muted);
          flex-shrink: 0;
        }

        /* Hosting Warning */
        .ev-hosting-warning {
          background: rgba(251, 191, 36, 0.08);
          border: 1px solid rgba(251, 191, 36, 0.25);
          border-radius: 10px;
          padding: 12px 16px;
          margin-bottom: 20px;
          font-size: 0.78rem;
          color: #fbbf24;
          line-height: 1.5;
        }

        /* Download Confirmation */
        .ev-download-confirm {
          background: rgba(16, 185, 129, 0.08);
          border: 1px solid rgba(16, 185, 129, 0.25);
          border-radius: 10px;
          padding: 12px 16px;
          margin-top: 16px;
          font-size: 0.78rem;
          color: #34d399;
          line-height: 1.5;
          animation: termFadeIn 0.3s ease-out;
        }

        /* Embed Section */
        .ev-embed-section {
          margin-top: 24px;
          border-top: 1px solid var(--border);
          padding-top: 24px;
        }

        .ev-embed-header {
          display: flex;
          align-items: center;
          justify-content: space-between;
          margin-bottom: 14px;
        }

        .ev-embed-title-row {
          display: flex;
          align-items: center;
          gap: 8px;
        }

        .ev-embed-title {
          font-weight: 800;
          font-size: 0.85rem;
          color: var(--text-primary);
        }

        .ev-copy-btn {
          display: flex;
          align-items: center;
          gap: 6px;
          padding: 6px 14px;
          border-radius: 20px;
          background: rgba(255,255,255,0.04);
          border: 1px solid var(--border);
          color: var(--text-secondary);
          font-family: var(--font-mono);
          font-size: 0.7rem;
          font-weight: 600;
          cursor: pointer;
          transition: var(--transition);
        }

        .ev-copy-btn:hover {
          background: rgba(255,255,255,0.08);
          border-color: var(--accent);
          color: var(--text-primary);
        }

        .ev-embed-code {
          background: #0a0e14;
          border: 1px solid rgba(255,255,255,0.06);
          border-radius: 12px;
          padding: 18px;
          overflow-x: auto;
          margin: 0;
          scrollbar-width: thin;
          scrollbar-color: rgba(255,255,255,0.1) transparent;
        }

        .ev-embed-code::-webkit-scrollbar {
          height: 4px;
        }

        .ev-embed-code::-webkit-scrollbar-track {
          background: transparent;
        }

        .ev-embed-code::-webkit-scrollbar-thumb {
          background: rgba(255,255,255,0.1);
          border-radius: 2px;
        }

        .ev-embed-code code {
          font-family: var(--font-mono);
          font-size: 0.72rem;
          color: #60a5fa;
          line-height: 1.7;
          white-space: pre;
        }

        .ev-embed-note {
          margin: 14px 0 0;
          padding: 12px 16px;
          background: rgba(96, 165, 250, 0.06);
          border: 1px solid rgba(96, 165, 250, 0.12);
          border-radius: 10px;
          font-size: 0.73rem;
          color: var(--text-secondary);
          line-height: 1.6;
        }

        .ev-embed-note code {
          background: rgba(255,255,255,0.06);
          padding: 1px 5px;
          border-radius: 4px;
          font-family: var(--font-mono);
          font-size: 0.68rem;
          color: #a78bfa;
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
