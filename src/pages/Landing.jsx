import React, { useState, useEffect, useRef } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useTheme } from '../context/ThemeContext';

export default function Landing() {
  const { theme, toggleTheme } = useTheme();
  const navigate = useNavigate();
  const [waitlistCount, setWaitlistCount] = useState(361);
  const [emailInput, setEmailInput] = useState("");
  const [activeFaq, setActiveFaq] = useState(null);
  
  // Interactive features states
  const [importing, setImporting] = useState(false);
  const [importedFiles, setImportedFiles] = useState([]);
  const [invoiceAmount, setInvoiceAmount] = useState(20);
  const [invoiceCreated, setInvoiceCreated] = useState(false);

  useEffect(() => {
    const id = setInterval(() => {
      setWaitlistCount(c => c + (Math.random() > 0.7 ? 1 : 0));
    }, 4000);
    return () => clearInterval(id);
  }, []);

  const handleJoinWaitlist = (e) => {
    e.preventDefault();
    if (!emailInput) return;
    navigate(`/login?tab=signup&email=${encodeURIComponent(emailInput)}`);
  };

  const handleImportMock = () => {
    setImporting(true);
    setTimeout(() => {
      setImporting(false);
      setImportedFiles(prev => ["Feature_Film_Final.mp4", ...prev]);
    }, 1500);
  };

  const toggleFaq = (idx) => {
    setActiveFaq(activeFaq === idx ? null : idx);
  };

  const FAQS = [
    { q: "How does the waitlist work?", a: "Joining the waitlist secures your early clearance node. As spots open up weekly, you'll receive a secure cryptographic handshake invite to create your client credentials." },
    { q: "How does Verify Flux secure videos without CDNs?", a: "Verify Flux splits your media into two parts: an initialization segment (the Brain) stored in our key vault, and an encrypted payload (the Brick) embedded in the standalone HTML. Playback is impossible without a validated, real-time key handshake." },
    { q: "Does range-request streaming work on Safari and iOS?", a: "Yes. Verify Flux uses a custom Service Worker that intercepts fetch events from local memory and serves them to Safari using partial content HTTP 206, bypassing iOS constraints without leaking decryption keys to the network tab." },
    { q: "How fast can I deactivate a leaked video?", a: "Instantly. The global kill switch updates the vault state in real-time. Any player currently streaming the asset will verify the handshake within 30 seconds, terminate playback, and wipe the private file buffers." },
    { q: "Can I customize the domain restriction whitelists?", a: "Absolutely. You can specify precise whitelists (e.g., example.com, secure.site). If an asset is loaded on an unauthorized domain, the vault blocks key delivery and instantly emails the owner." },
    { q: "Is the video decryption process secure from DevTools inspectors?", a: "Yes. Key exchange uses RSA-OAEP and AES-CTR. Decrypted video segments are loaded directly into the browser's MediaSource engine or Origin Private File System (OPFS), leaving no trace in the network request logs." }
  ];

  return (
    <div className="landing-root">
      {/* Decorative Floating Glowing Blobs */}
      <div className="glow-backdrop" />
      <div className="glow-backdrop secondary-glow" />

      {/* ── HERO SECTION ── */}
      <header className="hero-section">
        <div className="container hero-container">
          <div className="badge-wrapper">
            <span className="capsule-badge">For video creators, broadcasters, and agencies &gt;</span>
          </div>

          <h1 className="hero-title">
            Secure Your Video,<br />
            Control the Rights.
          </h1>

          <p className="hero-description">
            Verify Flux connects your media assets, licensing keys, domain whitelists, and live playheads. It shows you who's watching, who's unauthorized, and what's actually secure. No more leaks.
          </p>

          <div className="hero-actions">
            <Link to="/login?tab=signup" className="waitlist-btn" style={{ textDecoration: 'none', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', height: '48px', padding: '0 32px', borderRadius: '30px' }}>
              Get Started &gt;
            </Link>
            <button className="who-is-btn" onClick={() => document.getElementById('how-it-works')?.scrollIntoView({ behavior: 'smooth' })}>
              Who is it for &gt;
            </button>
          </div>

          <div className="waitlist-counter">
            <span className="counter-dot" />
            <span className="counter-num">{waitlistCount.toLocaleString()}</span> secure nodes protected
          </div>

          {/* Floating Interactive Cockpit Preview */}
          <div className="cockpit-preview-wrapper">
            <div className="cockpit-glow" />
            <div className="cockpit-mock">
              <div className="mock-header">
                <div className="mock-dots"><span/><span/><span/></div>
                <div className="mock-title">Verify Flux Cockpit</div>
              </div>
              <div className="mock-body">
                <div className="mock-sidebar">
                  <div className="sidebar-item active">📊 Cockpit</div>
                  <div className="sidebar-item">🔑 Key Ring</div>
                  <div className="sidebar-item">🎬 Video Vault</div>
                  <div className="sidebar-item">🌐 Whitelists</div>
                  <div className="sidebar-item">🚨 Security Alerts</div>
                </div>
                <div className="mock-content">
                  <div className="content-stats">
                    <div className="stat-card">
                      <span className="stat-label">Active Viewers</span>
                      <span className="stat-value">1,248 <span className="stat-trend">+18%</span></span>
                    </div>
                    <div className="stat-card">
                      <span className="stat-label">Secure Transports</span>
                      <span className="stat-value">99.98%</span>
                    </div>
                    <div className="stat-card">
                      <span className="stat-label">Blocked Attempts</span>
                      <span className="stat-value" style={{ color: '#ef4444' }}>42</span>
                    </div>
                  </div>
                  <div className="mock-chart-container">
                    <div className="chart-bar" style={{height: '40%'}}/>
                    <div className="chart-bar" style={{height: '65%'}}/>
                    <div className="chart-bar" style={{height: '50%'}}/>
                    <div className="chart-bar" style={{height: '85%'}}/>
                    <div className="chart-bar" style={{height: '70%'}}/>
                    <div className="chart-bar" style={{height: '95%'}}/>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </header>

      {/* ── HOW IT WORKS SECTION ── */}
      <section id="how-it-works" className="how-it-works-section">
        <div className="container">
          <div className="badge-wrapper" style={{ justifyContent: 'center' }}>
            <span className="capsule-badge blue-badge">Getting started</span>
          </div>

          <h2 className="section-title">
            Your first secure link is<br />five minutes away.
          </h2>
          <p className="section-subtitle">
            Verify Flux is built to get you up and running fast. No long onboarding, no complicated setup.
          </p>

          <div className="features-grid-custom">
            {/* Card 1: Interactive Import */}
            <div className="feature-card-custom">
              <div className="card-visual card-import">
                <div className="import-box">
                  <div className="import-header">
                    <span>Video Catalog</span>
                    <button className="import-action-btn" onClick={handleImportMock} disabled={importing}>
                      {importing ? "Processing..." : "+ Import"}
                    </button>
                  </div>
                  <div className="import-list">
                    {importedFiles.length === 0 && <span className="import-placeholder">No files imported yet. Click Import.</span>}
                    {importedFiles.map((f, i) => (
                      <div key={i} className="import-item">✓ {f}</div>
                    ))}
                    <div className="import-item dummy">Promo_Teaser_V2.mp4</div>
                    <div className="import-item dummy">Interviews_Raw_Cut.mov</div>
                  </div>
                </div>
              </div>
              <h3 className="card-title">Bring your catalog with you</h3>
              <p className="card-desc">Import your existing video catalog in one click. Drop in raw media files, segment them, and encrypt them locally in your browser instantly.</p>
            </div>

            {/* Card 2: Interactive Invoice/Token Generator */}
            <div className="feature-card-custom">
              <div className="card-visual card-invoice">
                <div className="invoice-box">
                  <div className="invoice-header">
                    <span>Generate DRM Token</span>
                    <span className="invoice-badge">2 min</span>
                  </div>
                  <div className="invoice-slider">
                    <label>Payload size limit: <strong>{invoiceAmount} GB</strong></label>
                    <input 
                      type="range" 
                      min="1" 
                      max="100" 
                      value={invoiceAmount} 
                      onChange={e => setInvoiceAmount(e.target.value)} 
                    />
                  </div>
                  <button className="invoice-btn" onClick={() => setInvoiceCreated(true)}>
                    {invoiceCreated ? "DRM Token Issued ✓" : "Create Token"}
                  </button>
                </div>
              </div>
              <h3 className="card-title">Configure your vault rules</h3>
              <p className="card-desc">Create beautiful secured tokens in under 2 minutes. Pick domain restrictions, add playhead pings, and set segment ciphers. No complex setup.</p>
            </div>

            {/* Card 3: Cockpit Chart mockup */}
            <div className="feature-card-custom">
              <div className="card-visual card-cockpit-alive">
                <div className="cockpit-box">
                  <div className="mini-chart">
                    <svg viewBox="0 0 100 40" width="100%" height="100%">
                      <path d="M 0 35 Q 20 20 40 28 T 80 10 T 100 5" fill="none" stroke="var(--accent)" strokeWidth="2" />
                      <circle cx="80" cy="10" r="3" fill="var(--accent)" />
                    </svg>
                    <div className="mini-tooltip">
                      <span className="tooltip-title">Unpaid Leaks</span>
                      <span className="tooltip-val">0 / Blocked</span>
                    </div>
                  </div>
                </div>
              </div>
              <h3 className="card-title">See your cockpit come alive</h3>
              <p className="card-desc">Watch your analytics dashboard fill in from day one. Every handshake attempt, payment check, and geo-ip log updates instantly. Clarity from action one.</p>
            </div>
          </div>
        </div>
      </section>

      {/* ── SMART INSIGHTS SECTION ── */}
      <section className="smart-insights-section">
        <div className="container">
          <div className="insights-panel-box">
            <div className="insights-text">
              <span className="capsule-badge blue-badge mini-badge">Coming soon</span>
              <h2 className="insights-title">Smart Insights.<br />Know what's playing.</h2>
              <p className="insights-desc">
                The patterns hiding in your video distribution, surfaced weekly. Which domains attempt bypass whitelists. Which sessions show suspicious headless browser activity. What's actually secure. The intelligence layer only a connected system can deliver.
              </p>
              <button className="insights-waitlist-btn" onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}>Get Started &gt;</button>
            </div>
            <div className="insights-graphics">
              <div className="insights-card-stack">
                <div className="insight-card focus-card">
                  <div className="insight-header">
                    <span className="insight-alert-badge">Needs attention</span>
                    <span className="insight-icon">ℹ️</span>
                  </div>
                  <h4 className="insight-card-title">Acme's film preview logged 47 hours</h4>
                  <p className="insight-card-desc">
                    47 hours played. At the current whitelisted parameters, that's 60% above normal viewer consumption logs, indicating potential key sharing.
                  </p>
                  <div className="insight-tags">
                    <span className="insight-tag">Acme</span>
                    <span className="insight-tag">Whitelists</span>
                    <span className="insight-tag">5h ago</span>
                  </div>
                  <button className="insight-action-link" onClick={() => alert("Drafting domain limit rule update...")}>Draft a revised domain limit rule</button>
                </div>
                <div className="insight-card shadow-card-1" />
                <div className="insight-card shadow-card-2" />
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ── PRIVACY SECTOR ── */}
      <section className="privacy-section" id="about">
        <div className="container">
          <div className="badge-wrapper" style={{ justifyContent: 'center' }}>
            <span className="capsule-badge blue-badge">Privacy First</span>
          </div>
          <h2 className="section-title">Cryptographic Privacy.<br />By Design.</h2>
          <p className="section-subtitle">
            We believe your media should remain yours. Verify Flux is built on decentralized cryptographic handshakes that guarantee absolute visibility control without tracking content.
          </p>
          <div className="privacy-grid">
            <div className="privacy-card">
              <span className="privacy-icon">🛡️</span>
              <h3 className="privacy-card-title">Zero Server Video Storage</h3>
              <p className="privacy-card-desc">
                We never store or stream your video file. The encrypted media body (the Brick) is hosted on your servers or distributed as a local file. Only the tiny 4KB metadata envelope (the Brain) lives in the vault.
              </p>
            </div>
            <div className="privacy-card">
              <span className="privacy-icon">💻</span>
              <h3 className="privacy-card-title">100% In-Browser Ingestion</h3>
              <p className="privacy-card-desc">
                Slicing, segmenting, and AES-256 key generation happen entirely client-side using WebAssembly and FFmpeg.wasm. Your raw, unencrypted video data never touches our network.
              </p>
            </div>
            <div className="privacy-card">
              <span className="privacy-icon">🔒</span>
              <h3 className="privacy-card-title">OPFS Sandbox Playback</h3>
              <p className="privacy-card-desc">
                Decrypted chunks are streamed directly into the browser's sandboxed Origin Private File System (OPFS). This isolates media bytes in a secure partition, invisible to DevTools inspectors.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* ── PRICING SECTION ── */}
      <section className="pricing-section" id="pricing">
        <div className="container">
          <div className="badge-wrapper" style={{ justifyContent: 'center' }}>
            <span className="capsule-badge">Pricing Plans</span>
          </div>
          <h2 className="section-title">Simple. Transparent.</h2>
          <p className="section-subtitle">Select the clearance level that matches your media catalog scale:</p>

          <div className="pricing-grid-custom">
            {/* Free Plan */}
            <div className="price-card">
              <span className="plan-name">Free</span>
              <div className="plan-price">
                <span className="price-amount">$0</span>
                <span className="price-period">/forever</span>
              </div>
              <p className="plan-desc">For indie creators protecting standalone files.</p>
              <ul className="plan-features-list">
                <li>✓ Max 500MB video file size</li>
                <li>✓ Store up to 5 secure assets</li>
                <li>✓ Single domain whitelist lock</li>
                <li>✓ Standalone HTML compilation</li>
                <li>✓ Manual global kill switch</li>
              </ul>
              <Link to="/login?tab=signup" className="plan-cta-btn">Get Started</Link>
            </div>

            {/* Pro Plan */}
            <div className="price-card popular">
              <div className="popular-badge">Most Popular</div>
              <span className="plan-name">Pro</span>
              <div className="plan-price">
                <span className="price-amount">$20</span>
                <span className="price-period">/month</span>
              </div>
              <p className="plan-desc">For professional studios distributing high-definition assets.</p>
              <ul className="plan-features-list">
                <li>✓ Max 10GB video file size (OPFS)</li>
                <li>✓ Unlimited secured assets</li>
                <li>✓ Multiple allowed domain whitelists</li>
                <li>✓ Real-time playhead heartbeats</li>
                <li>✓ Sentinel email alerts (Resend API)</li>
                <li>✓ Live World Map geo pings</li>
              </ul>
              <Link to="/login?tab=signup" className="plan-cta-btn highlight">Get Started</Link>
            </div>

            {/* Enterprise Plan */}
            <div className="price-card">
              <span className="plan-name">Enterprise</span>
              <div className="plan-price">
                <span className="price-amount">Custom</span>
                <span className="price-period">/bespoke</span>
              </div>
              <p className="plan-desc">For broadcasters requiring custom vault infrastructure.</p>
              <ul className="plan-features-list">
                <li>✓ Unlimited file sizes</li>
                <li>✓ Dedicated vault instances</li>
                <li>✓ Custom domain unlock API endpoints</li>
                <li>✓ SSO & SAML access controls</li>
                <li>✓ 24/7 dedicated support & SLA contract</li>
              </ul>
              <Link to="/login?tab=signup" className="plan-cta-btn">Get Started</Link>
            </div>
          </div>
        </div>
      </section>

      {/* ── INTERACTIVE FAQ SECTION ── */}
      <section className="faq-section">
        <div className="container faq-container">
          <div className="badge-wrapper" style={{ justifyContent: 'center' }}>
            <span className="capsule-badge">FAQs</span>
          </div>
          <h2 className="section-title">Totally fair to ask.</h2>
          <p className="section-subtitle">Answers to common questions on our upcoming launch:</p>

          <div className="faq-accordion-wrapper">
            {FAQS.map((faq, idx) => {
              const isOpen = activeFaq === idx;
              return (
                <div key={idx} className={`faq-item ${isOpen ? 'open' : ''}`}>
                  <button className="faq-header" onClick={() => toggleFaq(idx)}>
                    <span className="faq-question">{faq.q}</span>
                    <span className="faq-toggle-icon">{isOpen ? "−" : "+"}</span>
                  </button>
                  <div className={`faq-body ${isOpen ? 'show' : ''}`}>
                    <p className="faq-answer">{faq.a}</p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* ── CONTACT SECTION ── */}
      <section className="contact-section" id="contact">
        <div className="container">
          <div className="badge-wrapper" style={{ justifyContent: 'center' }}>
            <span className="capsule-badge">Get In Touch</span>
          </div>
          <h2 className="section-title">Connect with Our Vault Team.</h2>
          <p className="section-subtitle">
            Need custom endpoints, high-volume key handshakes, or enterprise licensing? Let's secure your catalogue.
          </p>
          <div style={{ maxWidth: '500px', margin: '0 auto', background: 'var(--bg-secondary)', border: '1px solid var(--border)', borderRadius: '24px', padding: '32px', textAlign: 'left' }}>
            <form onSubmit={e => { e.preventDefault(); alert("Secure signal sent! Our vault operators will respond within 4 hours."); }}>
              <div style={{ marginBottom: '16px' }}>
                <label style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-secondary)', display: 'block', marginBottom: '6px', textTransform: 'uppercase' }}>Your Email</label>
                <input required type="email" placeholder="email@domain.com" style={{ width: '100%', background: 'var(--bg-primary)', border: '1px solid var(--border)', borderRadius: '30px', padding: '11px 18px', color: 'var(--text-primary)', outline: 'none' }} />
              </div>
              <div style={{ marginBottom: '20px' }}>
                <label style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-secondary)', display: 'block', marginBottom: '6px', textTransform: 'uppercase' }}>Message</label>
                <textarea required rows="4" placeholder="Describe your vault infrastructure needs..." style={{ width: '100%', background: 'var(--bg-primary)', border: '1px solid var(--border)', borderRadius: '16px', padding: '12px 18px', color: 'var(--text-primary)', outline: 'none', resize: 'none', fontFamily: 'inherit' }} />
              </div>
              <button type="submit" style={{ width: '100%', padding: '14px', borderRadius: '30px', border: 'none', background: 'var(--accent)', color: 'white', fontWeight: 700, cursor: 'pointer', boxShadow: '0 4px 12px var(--accent-soft)' }}>
                Send Secure Message
              </button>
            </form>
          </div>
        </div>
      </section>

      {/* ── FOOTER ── */}
      <footer className="footer-landing">
        <div className="container footer-inner-landing">
          <div className="footer-logo-landing">
            <svg width="24" height="18" viewBox="0 0 28 20" fill="none">
              <rect x="0" y="4" width="16" height="12" rx="6" fill="var(--text-muted)" opacity="0.6"/>
              <rect x="10" y="2" width="18" height="14" rx="7" fill="var(--text-muted)"/>
            </svg>
            <span>Verify Flux Protocol</span>
          </div>
          <div className="footer-links-landing">
            <a href="#about" onClick={() => scrollTo('about')}>About</a>
            <a href="#how-it-works" onClick={() => scrollTo('how-it-works')}>How it works</a>
            <a href="#pricing" onClick={() => scrollTo('pricing')}>Pricing</a>
            <a href="#contact" onClick={() => scrollTo('contact')}>Contact</a>
            <Link to="/login">Console Login</Link>
          </div>
          <p className="footer-copy-landing">© {new Date().getFullYear()} Verify Flux. All rights reserved.</p>
        </div>
      </footer>

      {/* Scoped CSS styling for Landing Page Visual Makeover */}
      <style>{`
        .landing-root {
          background: var(--bg-primary);
          color: var(--text-primary);
          position: relative;
          overflow: hidden;
        }

        .glow-backdrop {
          position: absolute;
          top: -250px;
          left: 50%;
          transform: translateX(-50%);
          width: 850px;
          height: 550px;
          background: radial-gradient(circle, var(--glow-color) 0%, transparent 70%);
          filter: blur(120px);
          pointer-events: none;
          z-index: 0;
        }
        .secondary-glow {
          top: 1500px;
          left: 10%;
          width: 600px;
          height: 600px;
          opacity: 0.5;
        }

        .container {
          max-width: 1000px;
          margin: 0 auto;
          padding: 0 24px;
        }

        /* ── Hero ── */
        .hero-section {
          padding: 160px 0 100px;
          text-align: center;
          position: relative;
          z-index: 1;
        }
        .badge-wrapper {
          display: flex;
          justify-content: center;
          margin-bottom: 24px;
        }
        .capsule-badge {
          background: var(--bg-secondary);
          border: 1px solid var(--border);
          color: var(--text-secondary);
          padding: 6px 16px;
          border-radius: 20px;
          font-size: 0.8rem;
          font-weight: 700;
        }
        .blue-badge {
          background: var(--accent-soft);
          border-color: rgba(0, 98, 255, 0.2);
          color: var(--accent);
        }
        .hero-title {
          font-family: var(--font-display);
          font-size: clamp(3rem, 7vw, 5.5rem);
          font-weight: 800;
          line-height: 1.05;
          letter-spacing: -2px;
          color: var(--text-primary);
          margin-bottom: 24px;
        }
        .hero-description {
          font-size: clamp(1rem, 2.5vw, 1.25rem);
          line-height: 1.7;
          color: var(--text-secondary);
          max-width: 680px;
          margin: 0 auto 40px;
          font-weight: 500;
        }
        .hero-actions {
          display: flex;
          justify-content: center;
          align-items: center;
          gap: 16px;
          flex-wrap: wrap;
          margin-bottom: 32px;
        }
        .waitlist-form {
          display: flex;
          gap: 8px;
          background: var(--bg-elevated);
          padding: 6px;
          border-radius: 40px;
          border: 1px solid var(--border);
          box-shadow: var(--shadow-sm);
        }
        .waitlist-input {
          border: none;
          outline: none;
          background: transparent;
          color: var(--text-primary);
          font-family: var(--font-sans);
          padding: 10px 20px;
          font-size: 0.95rem;
          min-width: 200px;
        }
        .waitlist-btn {
          background: var(--accent);
          color: #fff;
          border: none;
          outline: none;
          padding: 12px 24px;
          border-radius: 30px;
          font-weight: 700;
          cursor: pointer;
          transition: var(--transition);
          font-family: var(--font-sans);
        }
        .waitlist-btn:hover {
          background: var(--accent-hover);
          box-shadow: 0 4px 15px var(--accent-soft);
        }
        .who-is-btn {
          background: var(--bg-primary);
          border: 1px solid var(--border);
          color: var(--text-primary);
          padding: 18px 28px;
          border-radius: 40px;
          font-weight: 700;
          font-size: 0.95rem;
          cursor: pointer;
          transition: var(--transition);
          font-family: var(--font-sans);
        }
        .who-is-btn:hover {
          background: var(--bg-secondary);
        }
        .waitlist-counter {
          display: inline-flex;
          align-items: center;
          gap: 8px;
          font-family: var(--font-sans);
          font-size: 0.85rem;
          color: var(--text-secondary);
          margin-top: 12px;
        }
        .counter-dot {
          width: 8px; height: 8px;
          border-radius: 50%;
          background: var(--accent);
          box-shadow: 0 0 8px var(--accent);
          animation: pulse 1.5s infinite;
        }
        .counter-num {
          font-weight: 800;
          color: var(--text-primary);
        }

        /* Cockpit Mockup Preview */
        .cockpit-preview-wrapper {
          margin-top: 80px;
          position: relative;
          max-width: 880px;
          margin-left: auto;
          margin-right: auto;
          perspective: 1200px;
        }
        .cockpit-glow {
          position: absolute;
          inset: 0;
          background: radial-gradient(circle, var(--accent-soft) 0%, transparent 80%);
          filter: blur(40px);
          z-index: 0;
        }
        .cockpit-mock {
          background: var(--bg-secondary);
          border: 1px solid var(--border);
          border-radius: 16px;
          box-shadow: var(--shadow-lg);
          overflow: hidden;
          z-index: 1;
          position: relative;
          text-align: left;
        }
        .mock-header {
          background: var(--bg-primary);
          border-bottom: 1px solid var(--border);
          padding: 12px 20px;
          display: flex;
          align-items: center;
          gap: 16px;
        }
        .mock-dots {
          display: flex;
          gap: 6px;
        }
        .mock-dots span {
          width: 10px; height: 10px;
          border-radius: 50%;
          background: var(--border);
        }
        .mock-title {
          font-family: var(--font-mono);
          font-size: 0.75rem;
          color: var(--text-muted);
        }
        .mock-body {
          display: flex;
          height: 320px;
        }
        .mock-sidebar {
          width: 160px;
          border-right: 1px solid var(--border);
          background: var(--bg-primary);
          padding: 16px;
          display: flex;
          flex-direction: column;
          gap: 10px;
        }
        .sidebar-item {
          font-size: 0.8rem;
          color: var(--text-secondary);
          padding: 6px 10px;
          border-radius: 6px;
          cursor: pointer;
        }
        .sidebar-item.active {
          background: var(--bg-surface);
          color: var(--text-primary);
          font-weight: 700;
        }
        .mock-content {
          flex: 1;
          padding: 24px;
          display: flex;
          flex-direction: column;
          justify-content: space-between;
        }
        .content-stats {
          display: grid;
          grid-template-columns: repeat(3, 1fr);
          gap: 16px;
        }
        .stat-card {
          background: var(--bg-primary);
          border: 1px solid var(--border);
          padding: 12px;
          border-radius: 8px;
          display: flex;
          flex-direction: column;
          gap: 4px;
        }
        .stat-label {
          font-size: 0.7rem;
          color: var(--text-muted);
          text-transform: uppercase;
        }
        .stat-value {
          font-size: 1.1rem;
          font-weight: 800;
          color: var(--text-primary);
        }
        .stat-trend {
          font-size: 0.7rem;
          color: #10b981;
          font-weight: 700;
        }
        .mock-chart-container {
          height: 120px;
          border-top: 1px solid var(--border);
          display: flex;
          align-items: flex-end;
          justify-content: space-between;
          padding-top: 20px;
          gap: 12px;
        }
        .chart-bar {
          flex: 1;
          background: var(--accent-soft);
          border-top: 2px solid var(--accent);
          border-radius: 4px 4px 0 0;
          min-height: 20px;
        }

        /* ── Sections Common ── */
        .how-it-works-section, .faq-section {
          padding: 100px 0;
          border-top: 1px solid var(--border);
        }
        .section-title {
          font-family: var(--font-display);
          font-size: clamp(2rem, 5vw, 3.2rem);
          font-weight: 800;
          line-height: 1.15;
          letter-spacing: -1px;
          text-align: center;
          margin: 24px 0 16px;
          color: var(--text-primary);
        }
        .section-subtitle {
          font-size: 1.1rem;
          color: var(--text-secondary);
          text-align: center;
          max-width: 580px;
          margin: 0 auto 60px;
        }

        /* Features grid */
        .features-grid-custom {
          display: grid;
          grid-template-columns: repeat(auto-fit, minmax(280px, 1fr));
          gap: 32px;
        }
        .feature-card-custom {
          background: var(--bg-secondary);
          border: 1px solid var(--border);
          border-radius: 20px;
          padding: 28px;
          display: flex;
          flex-direction: column;
          transition: var(--transition);
        }
        .feature-card-custom:hover {
          transform: translateY(-4px);
          box-shadow: var(--shadow-lg);
          border-color: rgba(0, 98, 255, 0.2);
        }
        .card-visual {
          height: 160px;
          background: linear-gradient(to bottom, var(--bg-primary) 0%, var(--bg-surface) 100%);
          border: 1px solid var(--border);
          border-radius: 12px;
          margin-bottom: 24px;
          display: flex;
          align-items: center;
          justify-content: center;
          overflow: hidden;
          padding: 16px;
        }
        .card-title {
          font-family: var(--font-display);
          font-size: 1.3rem;
          font-weight: 700;
          color: var(--text-primary);
          margin-bottom: 12px;
        }
        .card-desc {
          font-size: 0.9rem;
          color: var(--text-secondary);
          line-height: 1.6;
        }

        /* Visual Box layouts */
        .import-box, .invoice-box, .cockpit-box {
          background: var(--bg-primary);
          border: 1px solid var(--border);
          border-radius: 8px;
          width: 100%;
          height: 100%;
          padding: 12px;
          display: flex;
          flex-direction: column;
          justify-content: space-between;
          box-shadow: var(--shadow-sm);
        }
        .import-header, .invoice-header {
          display: flex;
          justify-content: space-between;
          align-items: center;
          font-size: 0.75rem;
          font-weight: 700;
          font-family: var(--font-mono);
          color: var(--text-muted);
        }
        .import-action-btn {
          background: var(--accent);
          color: white;
          border: none;
          padding: 4px 10px;
          border-radius: 10px;
          font-size: 0.65rem;
          font-weight: 700;
          cursor: pointer;
        }
        .import-list {
          display: flex;
          flex-direction: column;
          gap: 4px;
          margin-top: 8px;
          text-align: left;
        }
        .import-placeholder {
          font-size: 0.65rem;
          color: var(--text-muted);
        }
        .import-item {
          font-size: 0.65rem;
          color: #10b981;
          font-weight: 600;
        }
        .import-item.dummy {
          color: var(--text-muted);
          opacity: 0.5;
        }
        .invoice-badge {
          background: var(--accent-soft);
          color: var(--accent);
          padding: 2px 6px;
          border-radius: 10px;
          font-size: 0.6rem;
        }
        .invoice-slider {
          display: flex;
          flex-direction: column;
          gap: 4px;
          margin: 8px 0;
          font-size: 0.7rem;
        }
        .invoice-slider input {
          width: 100%;
        }
        .invoice-btn {
          background: var(--accent);
          color: white;
          border: none;
          padding: 8px;
          border-radius: 20px;
          font-size: 0.7rem;
          font-weight: 700;
          cursor: pointer;
        }
        .mini-chart {
          position: relative;
          width: 100%;
          height: 100%;
        }
        .mini-tooltip {
          position: absolute;
          top: 10px; left: 10px;
          background: var(--accent);
          color: white;
          padding: 6px 10px;
          border-radius: 8px;
          display: flex;
          flex-direction: column;
          box-shadow: var(--shadow-sm);
        }
        .tooltip-title {
          font-size: 0.55rem;
          opacity: 0.8;
          text-transform: uppercase;
        }
        .tooltip-val {
          font-size: 0.75rem;
          font-weight: 800;
        }

        /* ── Smart Insights ── */
        .smart-insights-section {
          padding: 100px 0;
          border-top: 1px solid var(--border);
        }
        .insights-panel-box {
          background: var(--bg-secondary);
          border: 1px solid var(--border);
          border-radius: 24px;
          padding: 60px;
          display: grid;
          grid-template-columns: 1.2fr 1fr;
          gap: 60px;
          align-items: center;
          box-shadow: var(--shadow-sm);
        }
        .insights-text {
          text-align: left;
        }
        .mini-badge {
          display: inline-block;
          margin-bottom: 16px;
        }
        .insights-title {
          font-family: var(--font-display);
          font-size: clamp(2rem, 4vw, 3rem);
          font-weight: 800;
          line-height: 1.15;
          letter-spacing: -1.5px;
          color: var(--text-primary);
          margin-bottom: 20px;
        }
        .insights-desc {
          font-size: 1rem;
          line-height: 1.7;
          color: var(--text-secondary);
          margin-bottom: 32px;
        }
        .insights-waitlist-btn {
          background: var(--accent);
          color: white;
          border: none;
          padding: 14px 28px;
          border-radius: 30px;
          font-weight: 700;
          font-size: 0.9rem;
          cursor: pointer;
          box-shadow: var(--shadow-sm);
        }
        .insights-waitlist-btn:hover {
          background: var(--accent-hover);
        }
        .insights-graphics {
          display: flex;
          justify-content: center;
          position: relative;
        }
        .insights-card-stack {
          position: relative;
          width: 320px;
          height: 240px;
        }
        .insight-card {
          position: absolute;
          border-radius: 16px;
          border: 1px solid var(--border);
          box-shadow: var(--shadow-md);
        }
        .focus-card {
          top: 0; left: 0;
          width: 100%;
          background: var(--bg-primary);
          padding: 24px;
          z-index: 3;
          display: flex;
          flex-direction: column;
          gap: 12px;
        }
        .insight-header {
          display: flex;
          justify-content: space-between;
          align-items: center;
        }
        .insight-alert-badge {
          background: rgba(239, 68, 68, 0.08);
          border: 1px solid rgba(239, 68, 68, 0.2);
          color: #ef4444;
          padding: 2px 10px;
          border-radius: 12px;
          font-size: 0.65rem;
          font-weight: 700;
          text-transform: uppercase;
        }
        .insight-card-title {
          font-size: 1rem;
          font-weight: 700;
          color: var(--text-primary);
        }
        .insight-card-desc {
          font-size: 0.8rem;
          color: var(--text-secondary);
          line-height: 1.6;
        }
        .insight-tags {
          display: flex;
          gap: 6px;
        }
        .insight-tag {
          background: var(--bg-surface);
          border: 1px solid var(--border);
          color: var(--text-secondary);
          padding: 2px 8px;
          border-radius: 6px;
          font-size: 0.65rem;
          font-weight: 600;
        }
        .insight-action-link {
          background: none;
          border: none;
          color: var(--accent);
          font-family: var(--font-sans);
          font-weight: 700;
          font-size: 0.8rem;
          text-align: left;
          cursor: pointer;
          padding: 0;
        }
        .shadow-card-1 {
          top: 10px; left: 10px;
          width: 100%; height: 95%;
          background: var(--bg-primary);
          opacity: 0.6;
          z-index: 2;
        }
        .shadow-card-2 {
          top: 20px; left: 20px;
          width: 100%; height: 90%;
          background: var(--bg-primary);
          opacity: 0.3;
          z-index: 1;
        }

        /* ── Accordion FAQ ── */
        .faq-accordion-wrapper {
          max-width: 640px;
          margin: 40px auto 0;
          display: flex;
          flex-direction: column;
          gap: 12px;
        }
        .faq-item {
          background: var(--bg-secondary);
          border: 1px solid var(--border);
          border-radius: 12px;
          overflow: hidden;
          transition: var(--transition);
        }
        .faq-item.open {
          border-color: var(--accent);
        }
        .faq-header {
          width: 100%;
          background: none;
          border: none;
          outline: none;
          display: flex;
          justify-content: space-between;
          align-items: center;
          padding: 20px 24px;
          cursor: pointer;
          text-align: left;
        }
        .faq-question {
          font-family: var(--font-sans);
          font-size: 1rem;
          font-weight: 700;
          color: var(--text-primary);
        }
        .faq-toggle-icon {
          color: var(--accent);
          font-size: 1.4rem;
          font-weight: 400;
          margin-left: 12px;
        }
        .faq-body {
          max-height: 0;
          overflow: hidden;
          transition: max-height 0.3s ease-out;
        }
        .faq-body.show {
          max-height: 200px;
        }
        .faq-answer {
          padding: 0 24px 24px;
          font-size: 0.95rem;
          line-height: 1.7;
          color: var(--text-secondary);
        }

        /* ── Footer ── */
        .footer-landing {
          border-top: 1px solid var(--border);
          padding: 60px 0 40px;
          background: var(--bg-secondary);
          text-align: center;
        }
        .footer-inner-landing {
          display: flex;
          flex-direction: column;
          align-items: center;
          gap: 20px;
        }
        .footer-logo-landing {
          display: flex;
          align-items: center;
          gap: 8px;
          font-size: 0.95rem;
          font-weight: 800;
          color: var(--text-primary);
        }
        .footer-links-landing {
          display: flex;
          gap: 24px;
          flex-wrap: wrap;
          justify-content: center;
        }
        .footer-links-landing a {
          color: var(--text-secondary);
          text-decoration: none;
          font-size: 0.9rem;
          font-weight: 600;
        }
        .footer-links-landing a:hover {
          color: var(--text-primary);
        }
        .footer-copy-landing {
          font-size: 0.8rem;
          color: var(--text-muted);
        }

        /* ── Contact Section ── */
        .contact-section {
          padding: 100px 0;
          border-top: 1px solid var(--border);
          text-align: center;
        }

        /* ── Privacy Section ── */
        .privacy-section {
          padding: 100px 0;
          border-top: 1px solid var(--border);
          text-align: center;
        }
        .privacy-grid {
          display: grid;
          grid-template-columns: repeat(auto-fit, minmax(280px, 1fr));
          gap: 32px;
          margin-top: 48px;
        }
        .privacy-card {
          background: var(--bg-secondary);
          border: 1px solid var(--border);
          border-radius: 20px;
          padding: 32px 24px;
          transition: var(--transition);
          display: flex;
          flex-direction: column;
          align-items: center;
          gap: 12px;
        }
        .privacy-card:hover {
          transform: translateY(-4px);
          box-shadow: var(--shadow-lg);
          border-color: rgba(0, 98, 255, 0.2);
        }
        .privacy-icon {
          font-size: 2.2rem;
        }
        .privacy-card-title {
          font-family: var(--font-display);
          font-size: 1.2rem;
          font-weight: 700;
          color: var(--text-primary);
        }
        .privacy-card-desc {
          font-size: 0.9rem;
          color: var(--text-secondary);
          line-height: 1.6;
        }

        /* ── Pricing Section ── */
        .pricing-section {
          padding: 100px 0;
          border-top: 1px solid var(--border);
          text-align: center;
        }
        .pricing-grid-custom {
          display: grid;
          grid-template-columns: repeat(auto-fit, minmax(280px, 1fr));
          gap: 32px;
          margin-top: 48px;
          align-items: stretch;
        }
        .price-card {
          background: var(--bg-secondary);
          border: 1px solid var(--border);
          border-radius: 24px;
          padding: 40px 28px;
          position: relative;
          display: flex;
          flex-direction: column;
          transition: var(--transition);
          text-align: left;
        }
        .price-card:hover {
          transform: translateY(-4px);
          box-shadow: var(--shadow-lg);
        }
        .price-card.popular {
          border-color: var(--accent);
          background: var(--bg-primary);
          box-shadow: var(--shadow-md);
        }
        .popular-badge {
          position: absolute;
          top: -12px;
          left: 50%;
          transform: translateX(-50%);
          background: var(--accent);
          color: white;
          font-size: 0.7rem;
          font-weight: 800;
          text-transform: uppercase;
          letter-spacing: 1px;
          padding: 4px 12px;
          border-radius: 20px;
        }
        .plan-name {
          font-family: var(--font-mono);
          font-size: 0.75rem;
          font-weight: 700;
          color: var(--text-muted);
          text-transform: uppercase;
          letter-spacing: 1.5px;
          margin-bottom: 16px;
          display: block;
        }
        .plan-price {
          display: flex;
          align-items: baseline;
          gap: 4px;
          margin-bottom: 16px;
        }
        .price-amount {
          font-family: var(--font-display);
          font-size: 3rem;
          font-weight: 800;
          color: var(--text-primary);
        }
        .price-period {
          font-size: 0.9rem;
          color: var(--text-muted);
          font-weight: 600;
        }
        .plan-desc {
          font-size: 0.9rem;
          color: var(--text-secondary);
          line-height: 1.5;
          margin-bottom: 28px;
          min-height: 42px;
        }
        .plan-features-list {
          list-style: none;
          padding: 0;
          margin: 0 0 36px;
          display: flex;
          flex-direction: column;
          gap: 12px;
          flex-grow: 1;
        }
        .plan-features-list li {
          font-size: 0.88rem;
          color: var(--text-secondary);
          font-weight: 500;
        }
        .plan-cta-btn {
          display: block;
          text-align: center;
          background: var(--bg-surface);
          border: 1px solid var(--border);
          color: var(--text-primary);
          padding: 12px;
          border-radius: 30px;
          font-size: 0.88rem;
          font-weight: 700;
          text-decoration: none;
          transition: var(--transition);
        }
        .plan-cta-btn:hover {
          background: var(--border);
        }
        .plan-cta-btn.highlight {
          background: var(--accent);
          color: white;
          border: none;
          box-shadow: 0 4px 12px var(--accent-soft);
        }
        .plan-cta-btn.highlight:hover {
          background: var(--accent-hover);
        }

        @media (max-width: 900px) {
          .insights-panel-box {
            grid-template-columns: 1fr;
            padding: 32px;
            gap: 40px;
          }
          .insights-graphics {
            justify-content: center;
          }
        }
      `}</style>
    </div>
  );
}
