// src/pages/Landing.jsx — Apple-Caliber Visual Design & DRM Telemetry Showcase
import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import Button from '../components/ui/Button';
import Badge from '../components/ui/Badge';
import Modal from '../components/ui/Modal';

export default function Landing() {
  const navigate = useNavigate();

  const [activeFaq, setActiveFaq] = useState(null);
  const [billingCycle, setBillingCycle] = useState('monthly');
  const [resourcesOpen, setResourcesOpen] = useState(false);
  const [securityModalOpen, setSecurityModalOpen] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);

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
              Capabilities
            </button>
            <button
              onClick={() => scrollToSection('architecture')}
              style={{ background: 'none', border: 'none', color: '#4B5563', fontSize: '14px', fontWeight: 500, cursor: 'pointer', transition: 'color 0.15s' }}
              onMouseEnter={(e) => (e.currentTarget.style.color = '#0B0D12')}
              onMouseLeave={(e) => (e.currentTarget.style.color = '#4B5563')}
            >
              Architecture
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
          Protect every frame.<br />
          <span style={{ color: '#2563EB' }}>Control every viewer.</span>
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
          Verify Flux is a next-generation video DRM platform that secures your content with military-grade encryption, dynamic access control, and real-time threat mitigation.
        </p>

        {/* CTA Buttons */}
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
          <Link to="/login" style={{ textDecoration: 'none' }}>
            <button
              style={{
                background: '#0B0D12',
                color: '#FFFFFF',
                border: 'none',
                borderRadius: '10px',
                padding: '13px 26px',
                fontSize: '15px',
                fontWeight: 600,
                cursor: 'pointer',
                letterSpacing: '-0.015em',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '8px',
                boxShadow: '0 4px 12px rgba(11, 13, 18, 0.12)',
                transition: 'opacity 0.15s ease',
              }}
              onMouseEnter={(e) => (e.currentTarget.style.opacity = '0.9')}
              onMouseLeave={(e) => (e.currentTarget.style.opacity = '1')}
            >
              <span>Get Started Free</span>
              <span style={{ fontSize: '16px' }}>→</span>
            </button>
          </Link>

          <button
            onClick={() => scrollToSection('mockup-centerpiece')}
            style={{
              background: '#FFFFFF',
              color: '#0B0D12',
              border: '1px solid #E2E8F0',
              borderRadius: '10px',
              padding: '13px 24px',
              fontSize: '15px',
              fontWeight: 500,
              cursor: 'pointer',
              letterSpacing: '-0.015em',
              boxShadow: '0 1px 3px rgba(0, 0, 0, 0.04)',
              transition: 'background-color 0.15s ease',
            }}
            onMouseEnter={(e) => (e.currentTarget.style.background = '#F9FAFB')}
            onMouseLeave={(e) => (e.currentTarget.style.background = '#FFFFFF')}
          >
            Explore Live Security Demo
          </button>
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
            'Military-grade encryption',
            'Real-time threat blocking',
            'No raw downloads',
            'Global edge network',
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

        {/* ─── Centerpiece Hero Mockup Card (Identical to Screenshot) ─── */}
        <div
          id="mockup-centerpiece"
          style={{
            maxWidth: '1040px',
            margin: '0 auto',
            background: '#FFFFFF',
            borderRadius: '20px',
            border: '1px solid #E5E7EB',
            boxShadow: '0 24px 60px -15px rgba(0, 0, 0, 0.08), 0 0 0 1px rgba(0, 0, 0, 0.02)',
            padding: '16px',
            display: 'grid',
            gridTemplateColumns: '1.5fr 1fr',
            gap: '16px',
            textAlign: 'left',
          }}
          className="vf-mockup-grid"
        >
          {/* Left: Cinematic Mountain Video Player */}
          <div
            style={{
              borderRadius: '14px',
              overflow: 'hidden',
              position: 'relative',
              aspectRatio: '16/10',
              backgroundImage: 'url(/assets/mountain_preview.jpg)',
              backgroundSize: 'cover',
              backgroundPosition: 'center',
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'space-between',
              padding: '16px',
              boxShadow: 'inset 0 0 0 1px rgba(255, 255, 255, 0.1)',
            }}
          >
            {/* Top-Left: DRM Protected Badge */}
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <div
                style={{
                  background: 'rgba(15, 23, 42, 0.65)',
                  backdropFilter: 'blur(8px)',
                  WebkitBackdropFilter: 'blur(8px)',
                  border: '1px solid rgba(255, 255, 255, 0.18)',
                  borderRadius: '6px',
                  padding: '4px 10px',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px',
                  fontSize: '11px',
                  fontWeight: 600,
                  color: '#FFFFFF',
                  fontFamily: 'var(--font-mono)',
                  letterSpacing: '0.02em',
                }}
              >
                <span>🛡️</span>
                <span>DRM PROTECTED</span>
              </div>
            </div>

            {/* Center: Translucent Play Button */}
            <div
              onClick={() => setIsPlaying(!isPlaying)}
              style={{
                alignSelf: 'center',
                width: '52px',
                height: '52px',
                borderRadius: '50%',
                background: 'rgba(15, 23, 42, 0.65)',
                backdropFilter: 'blur(8px)',
                WebkitBackdropFilter: 'blur(8px)',
                border: '1px solid rgba(255, 255, 255, 0.25)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer',
                transition: 'transform 0.15s ease, background-color 0.15s ease',
              }}
              onMouseEnter={(e) => (e.currentTarget.style.transform = 'scale(1.08)')}
              onMouseLeave={(e) => (e.currentTarget.style.transform = 'scale(1)')}
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="#FFFFFF">
                {isPlaying ? (
                  <path d="M6 4h4v16H6V4zm8 0h4v16h-4V4z" />
                ) : (
                  <path d="M8 5v14l11-7z" />
                )}
              </svg>
            </div>

            {/* Bottom Controls Bar Overlay */}
            <div>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  marginBottom: '8px',
                }}
              >
                <div
                  style={{
                    background: 'rgba(15, 23, 42, 0.65)',
                    backdropFilter: 'blur(6px)',
                    color: '#FFFFFF',
                    fontSize: '11px',
                    fontFamily: 'var(--font-mono)',
                    fontWeight: 500,
                    padding: '2px 8px',
                    borderRadius: '4px',
                  }}
                >
                  1080p
                </div>
                <div
                  style={{
                    color: 'rgba(255, 255, 255, 0.9)',
                    fontSize: '11px',
                    fontFamily: 'var(--font-mono)',
                    fontWeight: 500,
                  }}
                >
                  02:48 / 10:35
                </div>
              </div>

              {/* Progress Line */}
              <div
                style={{
                  width: '100%',
                  height: '3px',
                  borderRadius: '2px',
                  background: 'rgba(255, 255, 255, 0.25)',
                  overflow: 'hidden',
                }}
              >
                <div
                  style={{
                    width: isPlaying ? '55%' : '27%',
                    height: '100%',
                    background: '#2563EB',
                    transition: 'width 0.3s ease',
                  }}
                />
              </div>
            </div>
          </div>

          {/* Right: Real-Time Telemetry & Active Protections Panel */}
          <div
            style={{
              background: '#FFFFFF',
              borderRadius: '14px',
              border: '1px solid #F1F5F9',
              padding: '20px',
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'space-between',
            }}
          >
            {/* Top Status Card */}
            <div
              style={{
                background: '#FAFAF9',
                borderRadius: '10px',
                border: '1px solid #E5E7EB',
                padding: '14px 16px',
                marginBottom: '16px',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '6px' }}>
                <span style={{ width: '8px', height: '8px', borderRadius: '50%', background: '#10B981', display: 'inline-block' }} />
                <span style={{ fontSize: '13px', fontWeight: 600, color: '#059669' }}>
                  Playback Authorized
                </span>
              </div>
              <div style={{ fontSize: '11px', color: '#64748B', fontFamily: 'var(--font-mono)', marginBottom: '4px' }}>
                Session ID: usr_9942 • 192.0.2.148
              </div>
              <div style={{ fontSize: '12px', color: '#4B5563' }}>
                Access expires in <strong style={{ color: '#2563EB', fontFamily: 'var(--font-mono)' }}>02:47:19</strong>
              </div>
            </div>

            {/* Active Protections List */}
            <div>
              <div
                style={{
                  fontSize: '12px',
                  fontWeight: 700,
                  color: '#0B0D12',
                  marginBottom: '12px',
                }}
              >
                Active Protections
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                {[
                  { icon: '🛡️', label: 'Encrypted Playback', badge: 'ON', badgeColor: '#059669', badgeBg: '#ECFDF5' },
                  { icon: '🌐', label: 'Domain Restriction', badge: 'ON', badgeColor: '#059669', badgeBg: '#ECFDF5' },
                  { icon: '⬇️', label: 'Download Prevention', badge: 'ON', badgeColor: '#059669', badgeBg: '#ECFDF5' },
                  { icon: '📷', label: 'Screen Capture Block', badge: 'ON', badgeColor: '#059669', badgeBg: '#ECFDF5' },
                  { icon: '👥', label: 'Concurrent Session Limit', badge: '3', badgeColor: '#059669', badgeBg: '#ECFDF5' },
                ].map((row, idx) => (
                  <div
                    key={idx}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      fontSize: '13px',
                      color: '#374151',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <span style={{ fontSize: '13px' }}>{row.icon}</span>
                      <span>{row.label}</span>
                    </div>
                    <span
                      style={{
                        fontSize: '10px',
                        fontWeight: 700,
                        padding: '2px 8px',
                        borderRadius: '4px',
                        background: row.badgeBg,
                        color: row.badgeColor,
                        fontFamily: 'var(--font-mono)',
                      }}
                    >
                      {row.badge}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            {/* Bottom Link to Security Details */}
            <div style={{ marginTop: '16px', paddingTop: '12px', borderTop: '1px solid #F1F5F9' }}>
              <button
                type="button"
                onClick={() => setSecurityModalOpen(true)}
                style={{
                  background: 'none',
                  border: 'none',
                  color: '#64748B',
                  fontSize: '12px',
                  fontWeight: 500,
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  width: '100%',
                  padding: 0,
                  transition: 'color 0.15s ease',
                }}
                onMouseEnter={(e) => (e.currentTarget.style.color = '#2563EB')}
                onMouseLeave={(e) => (e.currentTarget.style.color = '#64748B')}
              >
                <span>View Full Security Details</span>
                <span>›</span>
              </button>
            </div>
          </div>
        </div>

        {/* ─── Social Proof: Trusted by Creators and Enterprises Worldwide ─── */}
        <div style={{ marginTop: '64px', marginBottom: '64px' }}>
          <div
            style={{
              fontSize: '12px',
              fontWeight: 500,
              color: '#64748B',
              marginBottom: '24px',
            }}
          >
            Trusted by creators and enterprises worldwide
          </div>

          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '48px',
              flexWrap: 'wrap',
              opacity: 0.75,
            }}
          >
            {/* MetaLab */}
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', color: '#64748B', fontWeight: 700, fontSize: '17px', letterSpacing: '-0.02em' }}>
              <span>❄</span>
              <span>Metalab</span>
            </div>

            {/* Figma */}
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', color: '#64748B', fontWeight: 700, fontSize: '17px', letterSpacing: '-0.02em' }}>
              <span>⧉</span>
              <span>Figma</span>
            </div>

            {/* Pentagram */}
            <div style={{ color: '#64748B', fontWeight: 800, fontSize: '18px', letterSpacing: '-0.03em', fontFamily: 'serif' }}>
              Pentagram
            </div>

            {/* Google */}
            <div style={{ color: '#64748B', fontWeight: 700, fontSize: '18px', letterSpacing: '-0.02em' }}>
              Google
            </div>

            {/* Spotify */}
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', color: '#64748B', fontWeight: 700, fontSize: '17px', letterSpacing: '-0.02em' }}>
              <span>●</span>
              <span>Spotify</span>
            </div>

            {/* Webflow */}
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', color: '#64748B', fontWeight: 800, fontSize: '17px', letterSpacing: '-0.02em' }}>
              <span>W</span>
              <span>Webflow</span>
            </div>
          </div>
        </div>

        {/* ─── 4 Feature Cards Row (Exact Match from Screenshot) ─── */}
        <div
          id="capabilities"
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))',
            gap: '20px',
            textAlign: 'left',
          }}
        >
          {/* Card 1: Unbreakable Protection */}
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
              Unbreakable Protection
            </h3>
            <p style={{ fontSize: '13px', color: '#4B5563', lineHeight: 1.55 }}>
              AES-256 encryption and secure key rotation keep your content completely locked down.
            </p>
          </div>

          {/* Card 2: Granular Access Control */}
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
              👥
            </div>
            <h3 style={{ fontSize: '15px', fontWeight: 700, color: '#0B0D12', marginBottom: '8px' }}>
              Granular Access Control
            </h3>
            <p style={{ fontSize: '13px', color: '#4B5563', lineHeight: 1.55 }}>
              Define exactly who can watch, where they can watch, and for how long.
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
              Real-Time Threat Response
            </h3>
            <p style={{ fontSize: '13px', color: '#4B5563', lineHeight: 1.55 }}>
              Detect and block unauthorized access, leaks, and suspicious activity instantly.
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
              Deep Analytics
            </h3>
            <p style={{ fontSize: '13px', color: '#4B5563', lineHeight: 1.55 }}>
              Understand your audience and content performance with advanced analytics.
            </p>
          </div>
        </div>
      </section>

      {/* ─── Architecture & 4-Step Lifecycle ─── */}
      <section
        id="architecture"
        style={{
          padding: '80px 24px',
          maxWidth: '1240px',
          margin: '0 auto',
          borderTop: '1px solid #F1F3F5',
        }}
      >
        <div style={{ textAlign: 'center', marginBottom: '56px' }}>
          <span style={{ fontSize: '12px', fontWeight: 600, color: '#2563EB', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
            The 4-Step Lifecycle
          </span>
          <h2 style={{ fontSize: '32px', fontWeight: 700, letterSpacing: '-0.025em', color: '#0B0D12', margin: '12px 0 10px' }}>
            How Verify Flux DRM Works
          </h2>
          <p style={{ fontSize: '15px', color: '#4B5563', maxWidth: '600px', margin: '0 auto' }}>
            Zero server re-encoding costs. High performance WebAssembly client-side segmentation directly in volatile memory.
          </p>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '20px' }}>
          {[
            { step: '01', title: 'Local Ingest & Split', desc: 'Your master MP4 is processed locally via ffmpeg.wasm into discrete micro-segments inside browser OPFS.' },
            { step: '02', title: 'AES-CTR Key Wrapping', desc: 'Each segment receives a unique cryptographic key wrapped with an asymmetric vault transport secret.' },
            { step: '03', title: 'Origin & Session Lock', desc: 'Specify whitelisted domains, IP geo-fences, and active viewer limits for the asset.' },
            { step: '04', title: 'Protected Stream Delivery', desc: 'Self-assembling encrypted player decodes segments in volatile memory only while authorized.' },
          ].map((card, i) => (
            <div
              key={i}
              style={{
                padding: '28px',
                borderRadius: '16px',
                background: '#FFFFFF',
                border: '1px solid #E5E7EB',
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
            </div>
          ))}
        </div>
      </section>

      {/* ─── Security Telemetry Overview ─── */}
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
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))',
            gap: '40px',
            alignItems: 'center',
          }}
        >
          <div>
            <span style={{ fontSize: '12px', fontWeight: 600, color: '#2563EB', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
              CROSS-PLATFORM DEPLOYMENT
            </span>
            <h2 style={{ fontSize: '28px', fontWeight: 700, letterSpacing: '-0.025em', color: '#0B0D12', margin: '14px 0 12px' }}>
              Runs natively on all modern browsers and devices
            </h2>
            <p style={{ fontSize: '14px', color: '#4B5563', lineHeight: 1.6, marginBottom: '24px' }}>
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

          <div
            style={{
              background: '#FFFFFF',
              borderRadius: '16px',
              border: '1px solid #E5E7EB',
              padding: '28px',
              boxShadow: '0 4px 12px rgba(0, 0, 0, 0.03)',
            }}
          >
            <h4 style={{ fontSize: '15px', fontWeight: 700, color: '#0B0D12', marginBottom: '18px' }}>
              Live DRM Vault Telemetry
            </h4>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '13px' }}>
                <span style={{ color: '#4B5563' }}>DRM Vault Status</span>
                <span style={{ color: '#059669', fontWeight: 600 }}>● 100.0% Operational</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '13px' }}>
                <span style={{ color: '#4B5563' }}>Active Transport Handshakes</span>
                <span style={{ fontFamily: 'var(--font-mono)', fontWeight: 600, color: '#0B0D12' }}>1,482 / sec</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '13px' }}>
                <span style={{ color: '#4B5563' }}>Blocked Piracy Attempts</span>
                <span style={{ color: '#D97706', fontWeight: 600 }}>3,249 requests</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '13px' }}>
                <span style={{ color: '#4B5563' }}>Decryption Latency</span>
                <span style={{ fontFamily: 'var(--font-mono)', color: '#2563EB', fontWeight: 600 }}>0.8ms / frame</span>
              </div>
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
            Ready to secure your video content?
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
            Join the creators and organizations who trust Verify Flux to protect their revenue and intellectual property.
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
              onClick={() => scrollToSection('architecture')}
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
              Read Architecture Docs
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
          <span style={{ color: '#059669', display: 'flex', alignItems: 'center', gap: '4px' }}>
            <span style={{ width: '6px', height: '6px', borderRadius: '50%', background: 'currentColor' }} />
            Vault Operational
          </span>
          <Link to="/login" style={{ color: '#64748B', textDecoration: 'none' }}>Console</Link>
          <a href="#privacy" onClick={(e) => e.preventDefault()} style={{ color: '#64748B', textDecoration: 'none' }}>Privacy</a>
          <a href="#terms" onClick={(e) => e.preventDefault()} style={{ color: '#64748B', textDecoration: 'none' }}>Security Terms</a>
        </div>
      </footer>

      {/* ─── Security Details Modal ─── */}
      {securityModalOpen && (
        <Modal
          isOpen={securityModalOpen}
          onClose={() => setSecurityModalOpen(false)}
          title="Active DRM Cryptographic Telemetry"
          subtitle="Real-time security parameters enforced on asset_9f81a3d0"
          maxWidth="620px"
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: '16px', fontSize: '13px' }}>
            <div style={{ padding: '12px 14px', borderRadius: '8px', background: '#F8FAFC', border: '1px solid #E2E8F0' }}>
              <div style={{ fontWeight: 600, color: '#0B0D12', marginBottom: '4px' }}>AES-CTR 128-bit Per-Segment Key Derivation</div>
              <div style={{ color: '#64748B' }}>Every 2-second video segment is encrypted with unique ephemeral keys generated in volatile RAM.</div>
            </div>
            <div style={{ padding: '12px 14px', borderRadius: '8px', background: '#F8FAFC', border: '1px solid #E2E8F0' }}>
              <div style={{ fontWeight: 600, color: '#0B0D12', marginBottom: '4px' }}>Dynamic Viewer Forensic Watermark</div>
              <div style={{ color: '#64748B' }}>Viewer IP (192.0.2.148) and Session ID (usr_9942) burned dynamically across media frames.</div>
            </div>
            <div style={{ padding: '12px 14px', borderRadius: '8px', background: '#F8FAFC', border: '1px solid #E2E8F0' }}>
              <div style={{ fontWeight: 600, color: '#0B0D12', marginBottom: '4px' }}>Hardware Screen Scraper Defense</div>
              <div style={{ color: '#64748B' }}>Direct canvas isolation prevents unauthorized screen recording extensions from grabbing raw buffers.</div>
            </div>
            <Button variant="primary" size="md" onClick={() => setSecurityModalOpen(false)} style={{ alignSelf: 'flex-end', marginTop: '8px' }}>
              Close Telemetry
            </Button>
          </div>
        </Modal>
      )}

      {/* Responsive adjustments */}
      <style>{`
        @media (max-width: 860px) {
          .vf-mockup-grid {
            grid-template-columns: 1fr !important;
          }
          .vf-nav-desktop {
            display: none !important;
          }
        }
      `}</style>
    </div>
  );
}
