import React, { useState, useEffect, useRef } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useTheme } from '../context/ThemeContext';

export default function Landing() {
  const { theme, toggleTheme } = useTheme();
  const navigate = useNavigate();
  const [waitlistCount, setWaitlistCount] = useState(361);
  const [emailInput, setEmailInput] = useState("");
  const [activeFaq, setActiveFaq] = useState(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const scrollTo = (id) => {
    const el = document.getElementById(id);
    if (el) el.scrollIntoView({ behavior: 'smooth' });
  };
  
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
    { q: "How does Verify Flux protect my videos?", a: "When you select a video, Verify Flux locks the file on your device and generates a secure passkey. Only viewers visiting your approved web addresses can unlock and play the video." },
    { q: "Can viewers watch smoothly on mobile devices?", a: "Yes! Protected videos play smoothly across modern web browsers on laptops, iPhones, iPads, and Android devices without needing any special plugins or app downloads." },
    { q: "Can I revoke access to a video after I share it?", a: "Instantly. If you ever want to stop sharing a video, just click the kill switch in your dashboard. Access is blocked immediately for all current and future viewers." },
    { q: "Can I restrict my video to only play on my website?", a: "Absolutely. You can enter the exact website addresses where you want your video allowed. If anyone tries to embed or open your video anywhere else, playback is blocked." },
    { q: "Do I need any technical knowledge to use Verify Flux?", a: "None at all. If you know how to select a file and click a button, you can secure your video. We handle all the background security work for you automatically." }
  ];

  return (
    <div className="landing-root">
      {/* Decorative Floating Glowing Blobs */}
      <div className="glow-backdrop" />
      <div className="glow-backdrop secondary-glow" />

      {/* ── TOP NAVIGATION BAR ── */}
      <nav className="landing-top-nav">
        <div className="container landing-top-nav-inner">
          <Link to="/" className="landing-top-logo">
            <svg width="22" height="16" viewBox="0 0 28 20" fill="none">
              <rect x="0" y="4" width="16" height="12" rx="6" fill="var(--accent)" opacity="0.8"/>
              <rect x="10" y="2" width="18" height="14" rx="7" fill="var(--accent)"/>
            </svg>
            <span>Verify Flux</span>
          </Link>

          <div className="landing-top-links">
            <button onClick={() => scrollTo('how-it-works')}>How it works</button>
            <button onClick={() => scrollTo('about')}>Privacy</button>
            <button onClick={() => scrollTo('contact')}>Contact</button>
          </div>

          <div className="landing-top-actions">
            <Link to="/login" className="landing-nav-signin">Sign In</Link>
            <Link to="/login?tab=signup" className="landing-nav-signup">Get Started</Link>
          </div>

          <button className="landing-hamburger" onClick={() => setMobileMenuOpen(!mobileMenuOpen)} aria-label="Toggle Navigation">
            <span className={mobileMenuOpen ? 'open' : ''} />
            <span className={mobileMenuOpen ? 'open' : ''} />
            <span className={mobileMenuOpen ? 'open' : ''} />
          </button>
        </div>

        {mobileMenuOpen && (
          <div className="landing-mobile-dropdown">
            <button onClick={() => { scrollTo('how-it-works'); setMobileMenuOpen(false); }}>How it works</button>
            <button onClick={() => { scrollTo('about'); setMobileMenuOpen(false); }}>Privacy</button>
            <button onClick={() => { scrollTo('contact'); setMobileMenuOpen(false); }}>Contact</button>
            <Link to="/login" onClick={() => setMobileMenuOpen(false)}>Sign In</Link>
            <Link to="/login?tab=signup" className="mobile-nav-cta" onClick={() => setMobileMenuOpen(false)}>Get Started &rarr;</Link>
          </div>
        )}
      </nav>

      {/* ── HERO SECTION ── */}
      <header className="hero-section">
        <div className="container hero-container">
          <div className="badge-wrapper">
            <span className="capsule-badge">Simple video protection for creators & teams ✨</span>
          </div>

          <h1 className="hero-title">
            Share Your Videos Safely.<br />
            Control Who Watches.
          </h1>

          <p className="hero-description">
            Keep your exclusive videos safe from leaks and unauthorized downloads. Set rules on who can watch, restrict playback to specific websites, and lock or unlock your content anytime—all in a few clicks.
          </p>

          <div className="hero-actions">
            <Link to="/login?tab=signup" className="waitlist-btn" style={{ textDecoration: 'none', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', height: '48px', padding: '0 32px', borderRadius: '30px' }}>
              Get Started &gt;
            </Link>
            <button className="who-is-btn" onClick={() => document.getElementById('how-it-works')?.scrollIntoView({ behavior: 'smooth' })}>
              Who is it for &gt;
            </button>
          </div>

          {/* Floating Interactive Cockpit Preview */}
          <div className="cockpit-preview-wrapper">
            <div className="cockpit-glow" />
            <div className="cockpit-mock">
              <div className="mock-header">
                <div className="mock-dots"><span/><span/><span/></div>
                <div className="mock-title">Verify Flux Dashboard</div>
              </div>
              <div className="mock-body">
                <div className="mock-sidebar">
                  <div className="sidebar-item active">📊 Overview</div>
                  <div className="sidebar-item">🔑 Access Rules</div>
                  <div className="sidebar-item">🎬 Video Library</div>
                  <div className="sidebar-item">🌐 Allowed Websites</div>
                  <div className="sidebar-item">🚨 Security Alerts</div>
                </div>
                <div className="mock-content">
                  <div className="content-stats">
                    <div className="stat-card">
                      <span className="stat-label">Protected Videos</span>
                      <span className="stat-value">24 <span className="stat-trend">Active</span></span>
                    </div>
                    <div className="stat-card">
                      <span className="stat-label">Verified Streams</span>
                      <span className="stat-value">99.9%</span>
                    </div>
                    <div className="stat-card">
                      <span className="stat-label">Blocked Downloads</span>
                      <span className="stat-value" style={{ color: '#ef4444' }}>12</span>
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
            Protect your first video<br />in just a few clicks.
          </h2>
          <p className="section-subtitle">
            No technical setup required. Select your file, set your viewing rules, and share securely.
          </p>

          <div className="features-grid-custom">
            {/* Card 1: Interactive Import */}
            <div className="feature-card-custom">
              <div className="card-visual card-import">
                <div className="import-box">
                  <div className="import-header">
                    <span>Video Library</span>
                    <button className="import-action-btn" onClick={handleImportMock} disabled={importing}>
                      {importing ? "Processing..." : "+ Select File"}
                    </button>
                  </div>
                  <div className="import-list">
                    {importedFiles.length === 0 && <span className="import-placeholder">No files selected yet. Click Select File.</span>}
                    {importedFiles.map((f, i) => (
                      <div key={i} className="import-item">✓ {f}</div>
                    ))}
                    <div className="import-item dummy">Promo_Teaser_V2.mp4</div>
                    <div className="import-item dummy">Interviews_Raw_Cut.mov</div>
                  </div>
                </div>
              </div>
              <h3 className="card-title">Select your video files</h3>
              <p className="card-desc">Choose any video right from your computer. Our system locks and prepares your file securely inside your browser.</p>
            </div>

            {/* Card 2: Interactive Invoice/Token Generator */}
            <div className="feature-card-custom">
              <div className="card-visual card-invoice">
                <div className="invoice-box">
                  <div className="invoice-header">
                    <span>Create Secure Link</span>
                    <span className="invoice-badge">Instant</span>
                  </div>
                  <div className="invoice-slider">
                    <label>File size limit: <strong>{invoiceAmount} GB</strong></label>
                    <input 
                      type="range" 
                      min="1" 
                      max="100" 
                      value={invoiceAmount} 
                      onChange={e => setInvoiceAmount(e.target.value)} 
                    />
                  </div>
                  <button className="invoice-btn" onClick={() => setInvoiceCreated(true)}>
                    {invoiceCreated ? "Protected Link Created ✓" : "Create Link"}
                  </button>
                </div>
              </div>
              <h3 className="card-title">Set where it can be watched</h3>
              <p className="card-desc">Decide exactly which websites are allowed to embed your video. Prevent unwanted sharing with custom rules.</p>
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
                      <span className="tooltip-title">Unauthorized Shares</span>
                      <span className="tooltip-val">Blocked ✓</span>
                    </div>
                  </div>
                </div>
              </div>
              <h3 className="card-title">Stay in complete control</h3>
              <p className="card-desc">Monitor where your videos are being viewed. Instantly lock or revoke access anytime if your content ends up in the wrong hands.</p>
            </div>
          </div>
        </div>
      </section>

      {/* ── SMART INSIGHTS SECTION ── */}
      <section className="smart-insights-section">
        <div className="container">
          <div className="insights-panel-box">
            <div className="insights-text">
              <span className="capsule-badge blue-badge mini-badge">Why Verify Flux</span>
              <h2 className="insights-title">Total Visibility.<br />Complete Peace of Mind.</h2>
              <p className="insights-desc">
                Always know where your videos are being watched. Get simple, intuitive alerts if someone tries to embed your video on an unapproved website, so your valuable content always stays protected.
              </p>
              <button className="insights-waitlist-btn" onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}>Get Started &gt;</button>
            </div>
            <div className="insights-graphics">
              <div className="insights-card-stack">
                <div className="insight-card focus-card">
                  <div className="insight-header">
                    <span className="insight-alert-badge">Protection Alert</span>
                    <span className="insight-icon">🛡️</span>
                  </div>
                  <h4 className="insight-card-title">Preview watched on an unapproved site</h4>
                  <p className="insight-card-desc">
                    Someone attempted to open your video on an unlisted website. Playback was automatically blocked to protect your content.
                  </p>
                  <div className="insight-tags">
                    <span className="insight-tag">Blocked</span>
                    <span className="insight-tag">Website Guard</span>
                    <span className="insight-tag">Just now</span>
                  </div>
                  <button className="insight-action-link" onClick={() => alert("Opening website access rules...")}>Review website access settings</button>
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
          <h2 className="section-title">Your Videos Stay Yours.<br />By Design.</h2>
          <p className="section-subtitle">
            We designed Verify Flux so that you never have to give up ownership or privacy. Your files remain under your complete control at all times.
          </p>
          <div className="privacy-grid">
            <div className="privacy-card">
              <span className="privacy-icon">🛡️</span>
              <h3 className="privacy-card-title">You Keep Your Files</h3>
              <p className="privacy-card-desc">
                We don't hold your large video files on third-party cloud servers. You keep your files wherever you prefer, while our system handles the secure lock and passkey.
              </p>
            </div>
            <div className="privacy-card">
              <span className="privacy-icon">💻</span>
              <h3 className="privacy-card-title">Processed Locally</h3>
              <p className="privacy-card-desc">
                When you secure a video, all the preparation happens right inside your web browser. Your raw, uncompressed video is never uploaded across our network.
              </p>
            </div>
            <div className="privacy-card">
              <span className="privacy-icon">🔒</span>
              <h3 className="privacy-card-title">Shielded Playback</h3>
              <p className="privacy-card-desc">
                When your audience watches a video, it plays inside a protected browser viewer that stops direct file downloads and unauthorized copying.
              </p>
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
          <h2 className="section-title">Common Questions.</h2>
          <p className="section-subtitle">Everything you need to know about protecting your videos:</p>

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
          <h2 className="section-title">Have Questions? Connect With Us.</h2>
          <p className="section-subtitle">
            Whether you're an independent creator or protecting a large content library, we'd love to help.
          </p>
          <div style={{ maxWidth: '500px', margin: '0 auto', background: 'var(--bg-secondary)', border: '1px solid var(--border)', borderRadius: '24px', padding: '32px', textAlign: 'left' }}>
            <form onSubmit={e => { e.preventDefault(); alert("Message sent! Our team will get back to you soon."); }}>
              <div style={{ marginBottom: '16px' }}>
                <label style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-secondary)', display: 'block', marginBottom: '6px', textTransform: 'uppercase' }}>Your Email</label>
                <input required type="email" placeholder="email@domain.com" style={{ width: '100%', background: 'var(--bg-primary)', border: '1px solid var(--border)', borderRadius: '30px', padding: '11px 18px', color: 'var(--text-primary)', outline: 'none' }} />
              </div>
              <div style={{ marginBottom: '20px' }}>
                <label style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-secondary)', display: 'block', marginBottom: '6px', textTransform: 'uppercase' }}>Message</label>
                <textarea required rows="4" placeholder="How can we help you protect your content?..." style={{ width: '100%', background: 'var(--bg-primary)', border: '1px solid var(--border)', borderRadius: '16px', padding: '12px 18px', color: 'var(--text-primary)', outline: 'none', resize: 'none', fontFamily: 'inherit' }} />
              </div>
              <button type="submit" style={{ width: '100%', padding: '14px', borderRadius: '30px', border: 'none', background: 'var(--accent)', color: 'white', fontWeight: 700, cursor: 'pointer', boxShadow: '0 4px 12px var(--accent-soft)' }}>
                Send Message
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
            <Link to="/login">Pricing</Link>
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

        /* ── Top Navigation Bar Styles ── */
        .landing-top-nav {
          position: fixed;
          top: 0; left: 0; right: 0;
          z-index: 1000;
          background: rgba(255, 255, 255, 0.88);
          backdrop-filter: blur(16px);
          -webkit-backdrop-filter: blur(16px);
          border-bottom: 1px solid var(--border);
          transition: var(--transition);
        }
        [data-theme="dark"] .landing-top-nav {
          background: rgba(9, 11, 17, 0.9);
        }
        .landing-top-nav-inner {
          display: flex;
          align-items: center;
          justify-content: space-between;
          height: 68px;
        }
        .landing-top-logo {
          display: flex;
          align-items: center;
          gap: 10px;
          text-decoration: none;
          color: var(--text-primary);
          font-weight: 800;
          font-size: 1.15rem;
          letter-spacing: -0.5px;
        }
        .landing-top-links {
          display: flex;
          align-items: center;
          gap: 24px;
        }
        .landing-top-links button {
          background: none;
          border: none;
          font-family: var(--font-sans);
          font-size: 0.92rem;
          font-weight: 600;
          color: var(--text-secondary);
          cursor: pointer;
          transition: var(--transition);
        }
        .landing-top-links button:hover {
          color: var(--text-primary);
        }
        .landing-top-actions {
          display: flex;
          align-items: center;
          gap: 12px;
        }
        .landing-nav-signin {
          text-decoration: none;
          color: var(--text-secondary);
          font-weight: 700;
          font-size: 0.92rem;
          padding: 8px 16px;
          border-radius: 20px;
          transition: var(--transition);
        }
        .landing-nav-signin:hover {
          color: var(--text-primary);
          background: var(--bg-surface);
        }
        .landing-nav-signup {
          text-decoration: none;
          background: var(--accent);
          color: #fff;
          font-weight: 700;
          font-size: 0.9rem;
          padding: 10px 22px;
          border-radius: 30px;
          box-shadow: 0 2px 8px var(--accent-soft);
          transition: var(--transition);
        }
        .landing-nav-signup:hover {
          background: var(--accent-hover);
        }
        .landing-hamburger {
          display: none;
          flex-direction: column;
          gap: 5px;
          background: none;
          border: none;
          cursor: pointer;
          padding: 6px;
        }
        .landing-hamburger span {
          display: block;
          width: 22px;
          height: 2px;
          background: var(--text-primary);
          border-radius: 2px;
          transition: var(--transition);
        }
        .landing-hamburger span.open:nth-child(1) { transform: rotate(45deg) translate(5px, 5px); }
        .landing-hamburger span.open:nth-child(2) { opacity: 0; }
        .landing-hamburger span.open:nth-child(3) { transform: rotate(-45deg) translate(5px, -5px); }

        .landing-mobile-dropdown {
          background: var(--bg-elevated);
          border-bottom: 1px solid var(--border);
          padding: 16px 24px 24px;
          display: flex;
          flex-direction: column;
          gap: 8px;
          box-shadow: var(--shadow-md);
        }
        .landing-mobile-dropdown button,
        .landing-mobile-dropdown a {
          background: none;
          border: none;
          color: var(--text-secondary);
          font-family: var(--font-sans);
          font-size: 1rem;
          font-weight: 600;
          padding: 12px 0;
          text-align: left;
          text-decoration: none;
          border-bottom: 1px solid var(--border-light);
          cursor: pointer;
        }
        .landing-mobile-dropdown .mobile-nav-cta {
          background: var(--accent);
          color: #fff;
          text-align: center;
          padding: 14px;
          border-radius: 30px;
          border: none;
          margin-top: 10px;
        }

        @media (max-width: 900px) {
          .insights-panel-box {
            grid-template-columns: 1fr;
            padding: 36px 24px;
            gap: 36px;
          }
          .insights-graphics {
            justify-content: center;
          }
        }

        @media (max-width: 768px) {
          .landing-top-links, .landing-top-actions {
            display: none;
          }
          .landing-hamburger {
            display: flex;
          }
          .container {
            padding: 0 16px;
          }
          .hero-section {
            padding: 110px 0 50px;
          }
          .badge-wrapper {
            margin-bottom: 16px;
          }
          .capsule-badge {
            font-size: 0.75rem;
            padding: 6px 14px;
            max-width: 100%;
            text-align: center;
          }
          .hero-title {
            font-size: clamp(2.1rem, 8.5vw, 3.2rem);
            letter-spacing: -1px;
            margin-bottom: 18px;
          }
          .hero-description {
            font-size: 0.98rem;
            margin-bottom: 30px;
            padding: 0 8px;
          }
          .hero-actions {
            flex-direction: column;
            width: 100%;
            max-width: 320px;
            margin: 0 auto 32px;
            gap: 12px;
          }
          .hero-actions .waitlist-btn,
          .hero-actions .who-is-btn {
            width: 100%;
            text-align: center;
          }
          .cockpit-preview-wrapper {
            margin-top: 40px;
          }
          .mock-body {
            flex-direction: column;
            height: auto;
          }
          .mock-sidebar {
            width: 100%;
            border-right: none;
            border-bottom: 1px solid var(--border);
            flex-direction: row;
            overflow-x: auto;
            padding: 10px 12px;
            gap: 8px;
            -webkit-overflow-scrolling: touch;
          }
          .sidebar-item {
            white-space: nowrap;
            flex-shrink: 0;
            padding: 6px 12px;
          }
          .mock-content {
            padding: 16px;
            gap: 20px;
          }
          .content-stats {
            grid-template-columns: 1fr;
            gap: 12px;
          }
          .mock-chart-container {
            height: 100px;
            padding-top: 12px;
          }
          .section-title {
            font-size: clamp(1.75rem, 6.5vw, 2.4rem);
          }
          .section-subtitle {
            font-size: 0.95rem;
            margin-bottom: 36px;
          }
          .how-it-works-section, .faq-section, .smart-insights-section, .privacy-section, .contact-section {
            padding: 60px 0;
          }
          .features-grid-custom, .privacy-grid {
            grid-template-columns: 1fr;
            gap: 20px;
          }
          .feature-card-custom, .privacy-card {
            padding: 22px 18px;
          }
          .insights-card-stack {
            width: 100%;
            max-width: 300px;
            height: 220px;
          }
          .focus-card {
            padding: 18px;
          }
          .faq-header {
            padding: 16px;
          }
          .faq-question {
            font-size: 0.92rem;
          }
          .faq-answer {
            padding: 0 16px 16px;
            font-size: 0.88rem;
          }
          .footer-links-landing {
            gap: 16px;
          }
        }
      `}</style>
    </div>
  );
}
