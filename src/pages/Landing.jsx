// src/pages/Landing.jsx — Verify Flux DRM Landing Page
import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import Button from '../components/ui/Button';
import Badge from '../components/ui/Badge';
import Modal from '../components/ui/Modal';
import PixelGlowButton from '../components/ui/PixelGlowButton';

export default function Landing() {
  const navigate = useNavigate();

  const [activeFaq, setActiveFaq] = useState(null);
  const [billingCycle, setBillingCycle] = useState('monthly');
  const [resourcesOpen, setResourcesOpen] = useState(false);

  const scrollToSection = (id) => {
    const el = document.getElementById(id);
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <div style={{ background: 'var(--bg-canvas)', minHeight: '100vh', color: 'var(--text-primary)', fontFamily: 'var(--font-sans)' }}>
      {/* ─── Apple Glass Floating Navbar ─── */}
      <div
        style={{
          position: 'sticky',
          top: '16px',
          zIndex: 90,
          padding: '0 20px',
          pointerEvents: 'none',
        }}
      >
        <header
          className="vf-apple-glass-nav"
          style={{
            maxWidth: '1160px',
            margin: '0 auto',
            height: '58px',
            padding: '0 20px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            borderRadius: '9999px',
            pointerEvents: 'auto',
          }}
        >
          {/* Brand Logo & DRM Badge */}
          <Link
            to="/"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '10px',
              textDecoration: 'none',
            }}
          >
            <div
              style={{
                width: '32px',
                height: '32px',
                borderRadius: '8px',
                border: '1.5px solid #0B0D12',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                background: '#FFFFFF',
              }}
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#0B0D12" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
                <path d="m9 12 2 2 4-4" />
              </svg>
            </div>
            <span
              style={{
                fontSize: '18px',
                fontWeight: 700,
                color: '#0B0D12',
                letterSpacing: '-0.03em',
              }}
            >
              Verify Flux
            </span>
            <span
              style={{
                fontSize: '11px',
                fontWeight: 600,
                letterSpacing: '0.04em',
                padding: '2px 7px',
                borderRadius: '6px',
                background: '#EFF6FF',
                color: '#2563EB',
                textTransform: 'uppercase',
              }}
            >
              DRM
            </span>
          </Link>

          {/* Center Navigation Links */}
          <nav
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '32px',
            }}
            className="vf-nav-desktop"
          >
            <button
              onClick={() => scrollToSection('capabilities')}
              style={{ background: 'none', border: 'none', color: '#4B5563', fontSize: '14px', fontWeight: 500, cursor: 'pointer', transition: 'color 0.15s' }}
              onMouseEnter={(e) => (e.currentTarget.style.color = '#0B0D12')}
              onMouseLeave={(e) => (e.currentTarget.style.color = '#4B5563')}
            >
              Features
            </button>
            <button
              onClick={() => scrollToSection('how-it-works')}
              style={{ background: 'none', border: 'none', color: '#4B5563', fontSize: '14px', fontWeight: 500, cursor: 'pointer', transition: 'color 0.15s' }}
              onMouseEnter={(e) => (e.currentTarget.style.color = '#0B0D12')}
              onMouseLeave={(e) => (e.currentTarget.style.color = '#4B5563')}
            >
              How It Works
            </button>
            <button
              onClick={() => scrollToSection('security')}
              style={{ background: 'none', border: 'none', color: '#4B5563', fontSize: '14px', fontWeight: 500, cursor: 'pointer', transition: 'color 0.15s' }}
              onMouseEnter={(e) => (e.currentTarget.style.color = '#0B0D12')}
              onMouseLeave={(e) => (e.currentTarget.style.color = '#4B5563')}
            >
              Security
            </button>
            <button
              onClick={() => scrollToSection('pricing')}
              style={{ background: 'none', border: 'none', color: '#4B5563', fontSize: '14px', fontWeight: 500, cursor: 'pointer', transition: 'color 0.15s' }}
              onMouseEnter={(e) => (e.currentTarget.style.color = '#0B0D12')}
              onMouseLeave={(e) => (e.currentTarget.style.color = '#4B5563')}
            >
              Pricing
            </button>

            {/* Resources Dropdown */}
            <div style={{ position: 'relative' }}>
              <button
                onClick={() => setResourcesOpen(!resourcesOpen)}
                style={{
                  background: 'none',
                  border: 'none',
                  color: '#4B5563',
                  fontSize: '14px',
                  fontWeight: 500,
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '4px',
                }}
              >
                <span>Resources</span>
                <span style={{ fontSize: '10px', color: '#9CA3AF' }}>⌵</span>
              </button>

              {resourcesOpen && (
                <div
                  style={{
                    position: 'absolute',
                    top: 'calc(100% + 12px)',
                    left: 0,
                    width: '200px',
                    background: '#FFFFFF',
                    borderRadius: '12px',
                    border: '1px solid #E5E7EB',
                    boxShadow: '0 12px 30px -8px rgba(0,0,0,0.1)',
                    padding: '8px',
                    zIndex: 60,
                  }}
                >
                  <Link
                    to="/app/docs"
                    onClick={() => setResourcesOpen(false)}
                    style={{ display: 'block', padding: '8px 12px', fontSize: '13px', color: '#374151', textDecoration: 'none', borderRadius: '6px' }}
                    onMouseEnter={(e) => (e.currentTarget.style.background = '#F3F4F6')}
                    onMouseLeave={(e) => (e.currentTarget.style.background = 'transparent')}
                  >
                    API Documentation
                  </Link>
                  <Link
                    to="/app/whitepaper"
                    onClick={() => setResourcesOpen(false)}
                    style={{ display: 'block', padding: '8px 12px', fontSize: '13px', color: '#374151', textDecoration: 'none', borderRadius: '6px' }}
                    onMouseEnter={(e) => (e.currentTarget.style.background = '#F3F4F6')}
                    onMouseLeave={(e) => (e.currentTarget.style.background = 'transparent')}
                  >
                    Cryptography Spec
                  </Link>
                  <Link
                    to="/login"
                    onClick={() => setResourcesOpen(false)}
                    style={{ display: 'block', padding: '8px 12px', fontSize: '13px', color: '#374151', textDecoration: 'none', borderRadius: '6px' }}
                    onMouseEnter={(e) => (e.currentTarget.style.background = '#F3F4F6')}
                    onMouseLeave={(e) => (e.currentTarget.style.background = 'transparent')}
                  >
                    SDK Downloads
                  </Link>
                </div>
              )}
            </div>
          </nav>

          {/* Right Action Buttons */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            {/* Sign In Link */}
            <Link
              to="/login"
              style={{
                fontSize: '14px',
                fontWeight: 500,
                color: '#374151',
                textDecoration: 'none',
                padding: '8px 12px',
                transition: 'color 0.15s',
              }}
              onMouseEnter={(e) => (e.currentTarget.style.color = '#0B0D12')}
              onMouseLeave={(e) => (e.currentTarget.style.color = '#374151')}
            >
              Sign In
            </Link>

            {/* Get Started Dark Pill Button */}
            <Link to="/login" style={{ textDecoration: 'none' }}>
              <button
                style={{
                  background: '#0B0D12',
                  color: '#FFFFFF',
                  border: 'none',
                  borderRadius: '8px',
                  padding: '9px 18px',
                  fontSize: '14px',
                  fontWeight: 500,
                  cursor: 'pointer',
                  letterSpacing: '-0.01em',
                  transition: 'opacity 0.15s ease',
                }}
                onMouseEnter={(e) => (e.currentTarget.style.opacity = '0.9')}
                onMouseLeave={(e) => (e.currentTarget.style.opacity = '1')}
              >
                Get Started
              </button>
            </Link>
          </div>
        </header>
      </div>

      {/* ─── Hero Section ─── */}
      <section
        style={{
          padding: '80px 24px 48px',
          maxWidth: '1240px',
          margin: '0 auto',
          textAlign: 'center',
        }}
      >
        {/* Main Display Headline */}
        <h1
          style={{
            fontSize: 'clamp(2.75rem, 5.5vw, 4.25rem)',
            fontWeight: 800,
            lineHeight: 1.1,
            letterSpacing: '-0.035em',
            color: '#0B0D12',
            maxWidth: '920px',
            margin: '0 auto 20px',
          }}
        >
          Protect your videos.<br />
          <span style={{ color: '#2563EB' }}>Control where they play.</span>
        </h1>

        {/* Subtitle */}
        <p
          style={{
            fontSize: 'clamp(1rem, 1.8vw, 1.125rem)',
            lineHeight: 1.55,
            color: '#4B5563',
            maxWidth: '680px',
            margin: '0 auto 36px',
          }}
        >
          Upload your video, get a protected embed, and whitelist the exact domains where it's allowed to play. No downloads, no unauthorized re-hosting.
        </p>

        {/* CTA Button */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '14px',
            flexWrap: 'wrap',
            marginBottom: '40px',
          }}
        >
          <PixelGlowButton to="/login" size="lg">
            Get started
          </PixelGlowButton>
        </div>

        {/* 4 Value Proposition Checks */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '28px',
            flexWrap: 'wrap',
            marginBottom: '48px',
            fontSize: '13px',
            color: '#4B5563',
            fontWeight: 500,
          }}
        >
          {[
            'End-to-end encryption',
            'Domain whitelisting',
            'No raw downloads',
            'Works on every browser',
          ].map((item, i) => (
            <div key={i} style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <div
                style={{
                  width: '16px',
                  height: '16px',
                  borderRadius: '50%',
                  border: '1px solid #94A3B8',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: '10px',
                  color: '#475569',
                }}
              >
                ✓
              </div>
              <span>{item}</span>
            </div>
          ))}
        </div>

        {/* ─── Hero Demo Panel: Upload → Embed → Whitelist Visual ─── */}
        <div
          id="mockup-centerpiece"
          style={{
            maxWidth: '1040px',
            margin: '0 auto',
            background: '#FFFFFF',
            borderRadius: '20px',
            border: '1px solid #E5E7EB',
            boxShadow: '0 24px 60px -15px rgba(0, 0, 0, 0.08), 0 0 0 1px rgba(0, 0, 0, 0.02)',
            padding: '36px 32px',
            textAlign: 'left',
          }}
        >
          {/* 3-Step Flow */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: '1fr auto 1fr auto 1.4fr',
              gap: '0',
              alignItems: 'stretch',
            }}
            className="vf-hero-flow-grid"
          >
            {/* Step 1: Upload */}
            <div
              style={{
                background: '#FAFAF9',
                borderRadius: '14px',
                border: '1px solid #E5E7EB',
                padding: '24px 20px',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: '14px',
              }}
            >
              <div
                style={{
                  width: '48px',
                  height: '48px',
                  borderRadius: '12px',
                  background: '#EFF6FF',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#2563EB" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                  <polyline points="17 8 12 3 7 8" />
                  <line x1="12" y1="3" x2="12" y2="15" />
                </svg>
              </div>
              <div style={{ textAlign: 'center' }}>
                <div style={{ fontSize: '13px', fontWeight: 700, color: '#0B0D12', marginBottom: '4px' }}>Upload Video</div>
                <div style={{ fontSize: '12px', color: '#64748B', lineHeight: 1.45 }}>Drop your MP4 file — it's processed locally in your browser</div>
              </div>
              {/* Mini file icon */}
              <div
                style={{
                  width: '100%',
                  padding: '10px 12px',
                  borderRadius: '8px',
                  border: '1px dashed #CBD5E1',
                  background: '#FFFFFF',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px',
                  fontSize: '12px',
                  color: '#64748B',
                }}
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#94A3B8" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <polygon points="23 7 16 12 23 17 23 7" />
                  <rect x="1" y="5" width="15" height="14" rx="2" ry="2" />
                </svg>
                <span style={{ fontFamily: 'var(--font-mono)', fontWeight: 500 }}>course_lesson_3.mp4</span>
              </div>
            </div>

            {/* Arrow 1→2 */}
            <div style={{ display: 'flex', alignItems: 'center', padding: '0 8px' }}>
              <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="#CBD5E1" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <line x1="5" y1="12" x2="19" y2="12" />
                <polyline points="12 5 19 12 12 19" />
              </svg>
            </div>

            {/* Step 2: Embed Code Generated */}
            <div
              style={{
                background: '#FAFAF9',
                borderRadius: '14px',
                border: '1px solid #E5E7EB',
                padding: '24px 20px',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: '14px',
              }}
            >
              <div
                style={{
                  width: '48px',
                  height: '48px',
                  borderRadius: '12px',
                  background: '#EFF6FF',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#2563EB" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <polyline points="16 18 22 12 16 6" />
                  <polyline points="8 6 2 12 8 18" />
                </svg>
              </div>
              <div style={{ textAlign: 'center' }}>
                <div style={{ fontSize: '13px', fontWeight: 700, color: '#0B0D12', marginBottom: '4px' }}>Get Embed Code</div>
                <div style={{ fontSize: '12px', color: '#64748B', lineHeight: 1.45 }}>We encrypt it and give you a protected embed snippet</div>
              </div>
              {/* Mini code snippet */}
              <div
                style={{
                  width: '100%',
                  padding: '10px 12px',
                  borderRadius: '8px',
                  background: '#0B0D12',
                  fontFamily: 'var(--font-mono)',
                  fontSize: '10.5px',
                  lineHeight: 1.5,
                  color: '#94A3B8',
                  overflow: 'hidden',
                }}
              >
                <span style={{ color: '#64748B' }}>&lt;</span>
                <span style={{ color: '#7DD3FC' }}>iframe</span>
                <span style={{ color: '#64748B' }}> src=</span>
                <span style={{ color: '#86EFAC' }}>"https://vf.io/e/x9f2"</span>
                <span style={{ color: '#64748B' }}>&gt;</span>
              </div>
            </div>

            {/* Arrow 2→3 */}
            <div style={{ display: 'flex', alignItems: 'center', padding: '0 8px' }}>
              <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="#CBD5E1" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <line x1="5" y1="12" x2="19" y2="12" />
                <polyline points="12 5 19 12 12 19" />
              </svg>
            </div>

            {/* Step 3: Whitelisted vs Blocked */}
            <div
              style={{
                background: '#FAFAF9',
                borderRadius: '14px',
                border: '1px solid #E5E7EB',
                padding: '24px 20px',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: '14px',
              }}
            >
              <div
                style={{
                  width: '48px',
                  height: '48px',
                  borderRadius: '12px',
                  background: '#EFF6FF',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#2563EB" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
                  <path d="m9 12 2 2 4-4" />
                </svg>
              </div>
              <div style={{ textAlign: 'center' }}>
                <div style={{ fontSize: '13px', fontWeight: 700, color: '#0B0D12', marginBottom: '4px' }}>Whitelist Domains</div>
                <div style={{ fontSize: '12px', color: '#64748B', lineHeight: 1.45 }}>Your video only plays on domains you approve</div>
              </div>

              {/* Two mini browser mockups side by side */}
              <div style={{ display: 'flex', gap: '10px', width: '100%' }}>
                {/* Whitelisted domain - plays ✓ */}
                <div
                  style={{
                    flex: 1,
                    borderRadius: '8px',
                    border: '1.5px solid #BBF7D0',
                    background: '#F0FDF4',
                    overflow: 'hidden',
                  }}
                >
                  {/* Browser chrome */}
                  <div
                    style={{
                      background: '#DCFCE7',
                      padding: '5px 8px',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '4px',
                      borderBottom: '1px solid #BBF7D0',
                    }}
                  >
                    <div style={{ display: 'flex', gap: '3px' }}>
                      <span style={{ width: '5px', height: '5px', borderRadius: '50%', background: '#86EFAC' }} />
                      <span style={{ width: '5px', height: '5px', borderRadius: '50%', background: '#86EFAC' }} />
                      <span style={{ width: '5px', height: '5px', borderRadius: '50%', background: '#86EFAC' }} />
                    </div>
                    <div style={{ flex: 1, fontSize: '8px', fontFamily: 'var(--font-mono)', color: '#166534', textAlign: 'center' }}>
                      mysite.com
                    </div>
                  </div>
                  <div style={{ padding: '10px 8px', textAlign: 'center' }}>
                    {/* Play icon + check */}
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '4px', marginBottom: '4px' }}>
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="#059669">
                        <path d="M8 5v14l11-7z" />
                      </svg>
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#059669" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
                        <polyline points="20 6 9 17 4 12" />
                      </svg>
                    </div>
                    <div style={{ fontSize: '9px', fontWeight: 600, color: '#166534' }}>Playing</div>
                  </div>
                </div>

                {/* Non-whitelisted domain - blocked ✗ */}
                <div
                  style={{
                    flex: 1,
                    borderRadius: '8px',
                    border: '1.5px solid #FECACA',
                    background: '#FEF2F2',
                    overflow: 'hidden',
                  }}
                >
                  {/* Browser chrome */}
                  <div
                    style={{
                      background: '#FEE2E2',
                      padding: '5px 8px',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '4px',
                      borderBottom: '1px solid #FECACA',
                    }}
                  >
                    <div style={{ display: 'flex', gap: '3px' }}>
                      <span style={{ width: '5px', height: '5px', borderRadius: '50%', background: '#FCA5A5' }} />
                      <span style={{ width: '5px', height: '5px', borderRadius: '50%', background: '#FCA5A5' }} />
                      <span style={{ width: '5px', height: '5px', borderRadius: '50%', background: '#FCA5A5' }} />
                    </div>
                    <div style={{ flex: 1, fontSize: '8px', fontFamily: 'var(--font-mono)', color: '#991B1B', textAlign: 'center' }}>
                      pirate-site.io
                    </div>
                  </div>
                  <div style={{ padding: '10px 8px', textAlign: 'center' }}>
                    {/* Shield + X */}
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '4px', marginBottom: '4px' }}>
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#DC2626" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
                      </svg>
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#DC2626" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
                        <line x1="18" y1="6" x2="6" y2="18" />
                        <line x1="6" y1="6" x2="18" y2="18" />
                      </svg>
                    </div>
                    <div style={{ fontSize: '9px', fontWeight: 600, color: '#991B1B' }}>Blocked</div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* ─── 4 Feature Cards ─── */}
        <div
          id="capabilities"
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))',
            gap: '20px',
            textAlign: 'left',
            marginTop: '64px',
          }}
        >
          {/* Card 1: Encrypted Video Delivery */}
          <div
            style={{
              background: '#FFFFFF',
              borderRadius: '16px',
              border: '1px solid #E5E7EB',
              padding: '24px',
              boxShadow: '0 1px 3px rgba(0, 0, 0, 0.02)',
              transition: 'box-shadow 0.2s ease, transform 0.2s ease',
            }}
          >
            <div
              style={{
                width: '36px',
                height: '36px',
                borderRadius: '8px',
                background: '#EFF6FF',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: '#2563EB',
                fontSize: '18px',
                marginBottom: '16px',
              }}
            >
              🔒
            </div>
            <h3 style={{ fontSize: '15px', fontWeight: 700, color: '#0B0D12', marginBottom: '8px' }}>
              Encrypted Video Delivery
            </h3>
            <p style={{ fontSize: '13px', color: '#4B5563', lineHeight: 1.55 }}>
              Your video is encrypted end-to-end. There's no raw file for viewers to download or extract.
            </p>
          </div>

          {/* Card 2: Domain Whitelisting */}
          <div
            style={{
              background: '#FFFFFF',
              borderRadius: '16px',
              border: '1px solid #E5E7EB',
              padding: '24px',
              boxShadow: '0 1px 3px rgba(0, 0, 0, 0.02)',
              transition: 'box-shadow 0.2s ease, transform 0.2s ease',
            }}
          >
            <div
              style={{
                width: '36px',
                height: '36px',
                borderRadius: '8px',
                background: '#EFF6FF',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: '#2563EB',
                fontSize: '18px',
                marginBottom: '16px',
              }}
            >
              🌐
            </div>
            <h3 style={{ fontSize: '15px', fontWeight: 700, color: '#0B0D12', marginBottom: '8px' }}>
              Domain Whitelisting
            </h3>
            <p style={{ fontSize: '13px', color: '#4B5563', lineHeight: 1.55 }}>
              Choose exactly which websites can embed and play your video. Anywhere else, it won't load.
            </p>
          </div>

          {/* Card 3: Real-Time Threat Response */}
          <div
            style={{
              background: '#FFFFFF',
              borderRadius: '16px',
              border: '1px solid #E5E7EB',
              padding: '24px',
              boxShadow: '0 1px 3px rgba(0, 0, 0, 0.02)',
              transition: 'box-shadow 0.2s ease, transform 0.2s ease',
            }}
          >
            <div
              style={{
                width: '36px',
                height: '36px',
                borderRadius: '8px',
                background: '#EFF6FF',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: '#2563EB',
                fontSize: '18px',
                marginBottom: '16px',
              }}
            >
              🛡️
            </div>
            <h3 style={{ fontSize: '15px', fontWeight: 700, color: '#0B0D12', marginBottom: '8px' }}>
              Instant Threat Blocking
            </h3>
            <p style={{ fontSize: '13px', color: '#4B5563', lineHeight: 1.55 }}>
              If someone tries to play your video on an unauthorized site, it's blocked immediately — no delay.
            </p>
          </div>

          {/* Card 4: Deep Analytics */}
          <div
            style={{
              background: '#FFFFFF',
              borderRadius: '16px',
              border: '1px solid #E5E7EB',
              padding: '24px',
              boxShadow: '0 1px 3px rgba(0, 0, 0, 0.02)',
              transition: 'box-shadow 0.2s ease, transform 0.2s ease',
            }}
          >
            <div
              style={{
                width: '36px',
                height: '36px',
                borderRadius: '8px',
                background: '#EFF6FF',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: '#2563EB',
                fontSize: '18px',
                marginBottom: '16px',
              }}
            >
              📊
            </div>
            <h3 style={{ fontSize: '15px', fontWeight: 700, color: '#0B0D12', marginBottom: '8px' }}>
              Viewer Analytics
            </h3>
            <p style={{ fontSize: '13px', color: '#4B5563', lineHeight: 1.55 }}>
              See who's watching, where they're watching from, and how much of your video they've seen.
            </p>
          </div>
        </div>
      </section>

      {/* ─── How It Works — 4 Steps ─── */}
      <section
        id="how-it-works"
        style={{
          padding: '80px 24px',
          maxWidth: '1240px',
          margin: '0 auto',
          borderTop: '1px solid #F1F3F5',
        }}
      >
        <div style={{ textAlign: 'center', marginBottom: '56px' }}>
          <span style={{ fontSize: '12px', fontWeight: 600, color: '#2563EB', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
            How It Works
          </span>
          <h2 style={{ fontSize: '32px', fontWeight: 700, letterSpacing: '-0.025em', color: '#0B0D12', margin: '12px 0 10px' }}>
            Four steps. Full protection.
          </h2>
          <p style={{ fontSize: '15px', color: '#4B5563', maxWidth: '600px', margin: '0 auto' }}>
            Upload, encrypt, whitelist, done. Your video plays only where you want it to.
          </p>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '20px' }}>
          {[
            { step: '01', title: 'You upload your video', desc: 'Drop your MP4 into Verify Flux. The file is processed locally in your browser — it never leaves your machine unencrypted.' },
            { step: '02', title: 'We encrypt it automatically', desc: 'Your video is split into encrypted segments. There\'s no raw file anyone can grab — just protected fragments.' },
            { step: '03', title: 'You whitelist your domain(s)', desc: 'Tell us which websites are allowed to play your video. Only those exact domains will work — every other site is automatically blocked.', highlight: true },
            { step: '04', title: 'Your video plays only where you allow it', desc: 'Embed it on your whitelisted sites and it plays perfectly. Try loading it anywhere else and it simply won\'t work.' },
          ].map((card, i) => (
            <div
              key={i}
              style={{
                padding: '28px',
                borderRadius: '16px',
                background: card.highlight ? '#EFF6FF' : '#FFFFFF',
                border: card.highlight ? '2px solid #2563EB' : '1px solid #E5E7EB',
                position: 'relative',
              }}
            >
              <div style={{ fontFamily: 'var(--font-mono)', fontSize: '12px', fontWeight: 700, color: '#2563EB', marginBottom: '12px' }}>
                STEP {card.step}
              </div>
              <h3 style={{ fontSize: '16px', fontWeight: 700, color: '#0B0D12', marginBottom: '8px' }}>
                {card.title}
              </h3>
              <p style={{ fontSize: '13px', color: '#4B5563', lineHeight: 1.55 }}>
                {card.desc}
              </p>
              {card.highlight && (
                <div
                  style={{
                    position: 'absolute',
                    top: '-10px',
                    right: '16px',
                    background: '#2563EB',
                    color: '#FFFFFF',
                    fontSize: '10px',
                    fontWeight: 700,
                    padding: '2px 10px',
                    borderRadius: '999px',
                    letterSpacing: '0.03em',
                    textTransform: 'uppercase',
                  }}
                >
                  Core mechanic
                </div>
              )}
            </div>
          ))}
        </div>
      </section>

      {/* ─── Cross-Platform Deployment ─── */}
      <section
        id="security"
        style={{
          padding: '80px 24px',
          maxWidth: '1240px',
          margin: '0 auto',
          borderTop: '1px solid #F1F3F5',
        }}
      >
        <div
          style={{
            background: '#F6F7F9',
            borderRadius: '24px',
            border: '1px solid #E5E7EB',
            padding: '48px',
          }}
        >
          <div>
            <span style={{ fontSize: '12px', fontWeight: 600, color: '#2563EB', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
              CROSS-PLATFORM DEPLOYMENT
            </span>
            <h2 style={{ fontSize: '28px', fontWeight: 700, letterSpacing: '-0.025em', color: '#0B0D12', margin: '14px 0 12px' }}>
              Runs natively on all modern browsers and devices
            </h2>
            <p style={{ fontSize: '14px', color: '#4B5563', lineHeight: 1.6, marginBottom: '24px', maxWidth: '700px' }}>
              No third-party desktop apps or player plugins required. Verify Flux runs directly in HTML5 and WebAssembly on Apple Safari, Google Chrome, Mozilla Firefox, Microsoft Edge, iOS, and Android.
            </p>
            <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
              {['macOS / Safari', 'iOS / Mobile Safari', 'Windows / Edge', 'Android / Chrome', 'Linux / Firefox'].map((p, i) => (
                <span
                  key={i}
                  style={{
                    fontSize: '12px',
                    fontWeight: 500,
                    padding: '6px 12px',
                    borderRadius: '6px',
                    background: '#FFFFFF',
                    border: '1px solid #E5E7EB',
                    color: '#0B0D12',
                  }}
                >
                  {p}
                </span>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* ─── Transparent Pricing Section ─── */}
      <section
        id="pricing"
        style={{
          padding: '96px 24px',
          maxWidth: '1240px',
          margin: '0 auto',
          borderTop: '1px solid #F1F3F5',
          textAlign: 'center',
        }}
      >
        <span style={{ fontSize: '12px', fontWeight: 600, color: '#2563EB', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
          Transparent Investment
        </span>
        <h2 style={{ fontSize: '36px', fontWeight: 700, letterSpacing: '-0.025em', color: '#0B0D12', margin: '14px 0 10px' }}>
          Simple, Predictable Pricing
        </h2>
        <p style={{ fontSize: '15px', color: '#4B5563', maxWidth: '520px', margin: '0 auto 36px' }}>
          Protect your high-value video assets. Upgrade whenever your library expands.
        </p>

        {/* Monthly / Annual Toggle */}
        <div
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            background: '#F3F4F6',
            padding: '4px',
            borderRadius: '10px',
            border: '1px solid #E5E7EB',
            marginBottom: '48px',
          }}
        >
          <button
            onClick={() => setBillingCycle('monthly')}
            style={{
              padding: '6px 16px',
              borderRadius: '7px',
              border: 'none',
              background: billingCycle === 'monthly' ? '#FFFFFF' : 'transparent',
              color: billingCycle === 'monthly' ? '#0B0D12' : '#6B7280',
              fontSize: '13px',
              fontWeight: 500,
              cursor: 'pointer',
              boxShadow: billingCycle === 'monthly' ? '0 1px 3px rgba(0,0,0,0.08)' : 'none',
            }}
          >
            Monthly
          </button>
          <button
            onClick={() => setBillingCycle('annual')}
            style={{
              padding: '6px 16px',
              borderRadius: '7px',
              border: 'none',
              background: billingCycle === 'annual' ? '#FFFFFF' : 'transparent',
              color: billingCycle === 'annual' ? '#0B0D12' : '#6B7280',
              fontSize: '13px',
              fontWeight: 500,
              cursor: 'pointer',
              boxShadow: billingCycle === 'annual' ? '0 1px 3px rgba(0,0,0,0.08)' : 'none',
            }}
          >
            Annual (Save 20%)
          </button>
        </div>

        {/* Pricing Cards Grid */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))',
            gap: '24px',
            textAlign: 'left',
          }}
        >
          {[
            {
              name: 'Starter',
              price: '$0',
              period: 'forever',
              desc: 'For testing client-side cryptographic segmentation on your first video.',
              features: ['1 Protected Master Video', 'Domain Whitelisting', 'Heartbeat Playhead Tracking', 'Standard AES-CTR Protection'],
              cta: 'Get Started Free',
              featured: false,
            },
            {
              name: 'Pro Creator',
              price: billingCycle === 'annual' ? '$16' : '$20',
              period: '/ month',
              desc: 'For creators, studios, and agencies needing unlimited video protection.',
              features: ['Unlimited Video Encryptions', 'Dynamic Forensics Watermarking', 'Live Geo-Tracking SVG Map', 'Sub-5s Global Remote Kill Switch', 'Priority Transport Keys'],
              cta: 'Start with Pro',
              featured: true,
            },
            {
              name: 'Enterprise',
              price: '$99',
              period: '/ month',
              desc: 'Dedicated vault infrastructure, custom key derivation, and dedicated SLAs.',
              features: ['Custom Vault Host', 'Unlimited Concurrent Viewers', 'Custom Watermark Profiles', 'SSO & Multi-Seat Team', '24/7 Cybersecurity Support'],
              cta: 'Contact Sales',
              featured: false,
            },
          ].map((plan, i) => (
            <div
              key={i}
              style={{
                padding: '36px 28px',
                borderRadius: '20px',
                background: '#FFFFFF',
                border: plan.featured ? '2px solid #2563EB' : '1px solid #E5E7EB',
                boxShadow: plan.featured ? '0 20px 48px -12px rgba(37, 99, 235, 0.16)' : '0 1px 3px rgba(0,0,0,0.02)',
                position: 'relative',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
              }}
            >
              {plan.featured && (
                <div
                  style={{
                    position: 'absolute',
                    top: '-12px',
                    left: '50%',
                    transform: 'translateX(-50%)',
                    background: '#2563EB',
                    color: '#FFFFFF',
                    padding: '3px 12px',
                    borderRadius: '999px',
                    fontSize: '11px',
                    fontWeight: 600,
                    letterSpacing: '0.04em',
                    textTransform: 'uppercase',
                  }}
                >
                  Most Popular
                </div>
              )}

              <div>
                <h3 style={{ fontSize: '18px', fontWeight: 700, color: '#0B0D12', marginBottom: '6px' }}>
                  {plan.name}
                </h3>
                <p style={{ fontSize: '13px', color: '#4B5563', minHeight: '38px', marginBottom: '20px' }}>
                  {plan.desc}
                </p>

                <div style={{ display: 'flex', alignItems: 'baseline', gap: '4px', marginBottom: '24px' }}>
                  <span style={{ fontSize: '38px', fontWeight: 800, color: '#0B0D12', letterSpacing: '-0.02em' }}>{plan.price}</span>
                  <span style={{ fontSize: '13px', color: '#6B7280' }}>{plan.period}</span>
                </div>

                <div style={{ height: '1px', background: '#F3F4F6', marginBottom: '24px' }} />

                <ul style={{ listStyle: 'none', display: 'flex', flexDirection: 'column', gap: '12px', marginBottom: '32px' }}>
                  {plan.features.map((f, fi) => (
                    <li key={fi} style={{ display: 'flex', alignItems: 'center', gap: '10px', fontSize: '13px', color: '#111827' }}>
                      <span style={{ color: '#2563EB', fontWeight: 700 }}>✓</span>
                      <span>{f}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <Link to="/login" style={{ textDecoration: 'none' }}>
                <button
                  style={{
                    width: '100%',
                    padding: '11px 16px',
                    borderRadius: '10px',
                    fontSize: '14px',
                    fontWeight: 600,
                    cursor: 'pointer',
                    background: plan.featured ? '#2563EB' : '#FFFFFF',
                    color: plan.featured ? '#FFFFFF' : '#0B0D12',
                    border: plan.featured ? 'none' : '1px solid #E5E7EB',
                    boxShadow: plan.featured ? '0 2px 8px rgba(37, 99, 235, 0.25)' : 'none',
                    transition: 'opacity 0.15s ease',
                  }}
                  onMouseEnter={(e) => (e.currentTarget.style.opacity = '0.9')}
                  onMouseLeave={(e) => (e.currentTarget.style.opacity = '1')}
                >
                  {plan.cta}
                </button>
              </Link>
            </div>
          ))}
        </div>
      </section>

      {/* ─── Frequently Asked Questions ─── */}
      <section
        id="faq"
        style={{
          padding: '80px 24px',
          maxWidth: '820px',
          margin: '0 auto',
          borderTop: '1px solid #F1F3F5',
        }}
      >
        <div style={{ textAlign: 'center', marginBottom: '48px' }}>
          <span style={{ fontSize: '12px', fontWeight: 600, color: '#2563EB', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
            Got Questions?
          </span>
          <h2 style={{ fontSize: '32px', fontWeight: 700, color: '#0B0D12', margin: '12px 0 10px' }}>
            Frequently Asked Questions
          </h2>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          {[
            {
              q: 'Does Verify Flux require uploading full raw videos to a central server?',
              a: 'No. Verify Flux processes and segments your master video locally in your browser using ffmpeg.wasm and WebAssembly OPFS. Only cryptographic transport secrets and lightweight init headers are coordinated with the DRM vault.',
            },
            {
              q: 'Can browser extensions like Video DownloadHelper steal the videos?',
              a: 'No. Those tools listen for standard MP4/HLS requests. Verify Flux videos are assembled in volatile memory from encrypted binary chunks using per-segment AES-CTR keys. There is no raw video stream to intercept.',
            },
            {
              q: 'What happens when an asset is killed?',
              a: 'When you trigger the kill switch in your dashboard, the DRM vault invalidates the asset transport key. Active players polling checkpoints will immediately halt playback within seconds and purge decrypted buffers from RAM.',
            },
            {
              q: 'Can I embed Verify Flux videos inside my custom Webflow, WordPress, or React app?',
              a: 'Yes. Verify Flux provides a single-file protected HTML package or an iframe embed snippet. You simply add your production domain to the asset whitelist.',
            },
          ].map((item, i) => (
            <div
              key={i}
              style={{
                borderRadius: '12px',
                background: '#FFFFFF',
                border: '1px solid #E5E7EB',
                overflow: 'hidden',
              }}
            >
              <button
                type="button"
                onClick={() => setActiveFaq(activeFaq === i ? null : i)}
                style={{
                  width: '100%',
                  padding: '18px 24px',
                  background: 'none',
                  border: 'none',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  cursor: 'pointer',
                  textAlign: 'left',
                  fontSize: '15px',
                  fontWeight: 600,
                  color: '#0B0D12',
                }}
              >
                <span>{item.q}</span>
                <span style={{ fontSize: '18px', color: '#9CA3AF' }}>
                  {activeFaq === i ? '−' : '+'}
                </span>
              </button>
              {activeFaq === i && (
                <div
                  style={{
                    padding: '0 24px 18px',
                    fontSize: '14px',
                    color: '#4B5563',
                    lineHeight: 1.6,
                  }}
                >
                  {item.a}
                </div>
              )}
            </div>
          ))}
        </div>
      </section>

      {/* ─── Final CTA Section ─── */}
      <section
        style={{
          padding: '80px 24px 110px',
          maxWidth: '1240px',
          margin: '0 auto',
          textAlign: 'center',
        }}
      >
        <div
          style={{
            background: '#0B0D12',
            color: '#FFFFFF',
            borderRadius: '24px',
            padding: '64px 32px',
            boxShadow: '0 24px 60px -15px rgba(0,0,0,0.25)',
          }}
        >
          <h2
            style={{
              fontSize: 'clamp(2rem, 4vw, 3rem)',
              fontWeight: 800,
              letterSpacing: '-0.03em',
              marginBottom: '16px',
            }}
          >
            Ready to protect your video content?
          </h2>
          <p
            style={{
              fontSize: '16px',
              color: '#9CA3AF',
              maxWidth: '540px',
              margin: '0 auto 36px',
              lineHeight: 1.5,
            }}
          >
            Upload your first video, whitelist your domain, and see Verify Flux in action — it takes less than two minutes.
          </p>

          <div style={{ display: 'flex', justifyContent: 'center', gap: '14px', flexWrap: 'wrap' }}>
            <Link to="/login" style={{ textDecoration: 'none' }}>
              <button
                style={{
                  background: '#FFFFFF',
                  color: '#0B0D12',
                  border: 'none',
                  borderRadius: '10px',
                  padding: '13px 26px',
                  fontSize: '15px',
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                Protect Your First Video
              </button>
            </Link>
            <button
              onClick={() => scrollToSection('how-it-works')}
              style={{
                background: 'transparent',
                color: '#FFFFFF',
                border: '1px solid rgba(255, 255, 255, 0.25)',
                borderRadius: '10px',
                padding: '13px 24px',
                fontSize: '15px',
                fontWeight: 500,
                cursor: 'pointer',
              }}
            >
              See How It Works
            </button>
          </div>
        </div>
      </section>

      {/* ─── Footer ─── */}
      <footer
        style={{
          borderTop: '1px solid #F1F3F5',
          padding: '36px 32px',
          maxWidth: '1240px',
          margin: '0 auto',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '16px',
          fontSize: '13px',
          color: '#64748B',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <span style={{ fontWeight: 700, color: '#0B0D12' }}>Verify Flux</span>
          <span>© {new Date().getFullYear()} Verify Flux DRM Inc. All rights reserved.</span>
        </div>

        <div style={{ display: 'flex', gap: '20px' }}>
          <Link to="/login" style={{ color: '#64748B', textDecoration: 'none' }}>Console</Link>
          <a href="#privacy" onClick={(e) => e.preventDefault()} style={{ color: '#64748B', textDecoration: 'none' }}>Privacy</a>
          <a href="#terms" onClick={(e) => e.preventDefault()} style={{ color: '#64748B', textDecoration: 'none' }}>Terms</a>
        </div>
      </footer>

      {/* Responsive adjustments */}
      <style>{`
        @media (max-width: 860px) {
          .vf-hero-flow-grid {
            grid-template-columns: 1fr !important;
          }
          .vf-hero-flow-grid > div:nth-child(2),
          .vf-hero-flow-grid > div:nth-child(4) {
            display: flex;
            justify-content: center;
            transform: rotate(90deg);
            padding: 4px 0 !important;
          }
          .vf-nav-desktop {
            display: none !important;
          }
        }
      `}</style>
    </div>
  );
}
