// src/pages/LoginPage.jsx — Modern Clean Card Authentication (Matches Reference Design)
import React, { useState, useEffect } from 'react';
import { useNavigate, useLocation, Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

/* ─── Cloud Animation Styles (injected once) ─── */
const CLOUD_KEYFRAMES_ID = 'vf-cloud-anims';
const cloudAnimCSS = `
@keyframes vfCloudDriftBg {
  0%   { transform: translate(0, 0) scale(1); }
  25%  { transform: translate(12px, -6px) scale(1.015); }
  50%  { transform: translate(-8px, 8px) scale(1.005); }
  75%  { transform: translate(15px, 4px) scale(1.01); }
  100% { transform: translate(0, 0) scale(1); }
}
@keyframes vfWaveDrift1 {
  0%   { transform: translateX(0) translateY(0); }
  33%  { transform: translateX(30px) translateY(-8px); }
  66%  { transform: translateX(-20px) translateY(5px); }
  100% { transform: translateX(0) translateY(0); }
}
@keyframes vfWaveDrift2 {
  0%   { transform: translateX(0) translateY(0); }
  33%  { transform: translateX(-25px) translateY(6px); }
  66%  { transform: translateX(18px) translateY(-10px); }
  100% { transform: translateX(0) translateY(0); }
}
@keyframes vfDotCloudFloat {
  0%   { transform: translate(-42%, -50%) rotate(0deg); }
  25%  { transform: translate(-44%, -48%) rotate(0.5deg); }
  50%  { transform: translate(-40%, -52%) rotate(-0.3deg); }
  75%  { transform: translate(-43%, -49%) rotate(0.2deg); }
  100% { transform: translate(-42%, -50%) rotate(0deg); }
}
@keyframes vfAmbientPulse {
  0%   { transform: scale(1); opacity: 0.85; }
  50%  { transform: scale(1.15); opacity: 1; }
  100% { transform: scale(1); opacity: 0.85; }
}
@keyframes vfDotTwinkle {
  0%, 100% { opacity: var(--dot-base-op, 0.7); }
  50%      { opacity: calc(var(--dot-base-op, 0.7) * 0.5); }
}
`;

export default function LoginPage() {
  const { signIn, signUp, resetPwd } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const [mode, setMode] = useState('signin'); // 'signin' | 'signup' | 'reset'
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [successMessage, setSuccessMessage] = useState('');

  const from = location.state?.from?.pathname || '/app/studio';

  // Inject cloud animation keyframes once
  useEffect(() => {
    if (!document.getElementById(CLOUD_KEYFRAMES_ID)) {
      const style = document.createElement('style');
      style.id = CLOUD_KEYFRAMES_ID;
      style.textContent = cloudAnimCSS;
      document.head.appendChild(style);
    }
    return () => {
      const el = document.getElementById(CLOUD_KEYFRAMES_ID);
      if (el) el.remove();
    };
  }, []);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSuccessMessage('');
    setLoading(true);

    try {
      if (mode === 'reset') {
        if (!email) throw new Error('Please enter your email address');
        await resetPwd(email);
        setSuccessMessage('Password reset link sent! Check your inbox.');
        setLoading(false);
        return;
      }

      if (mode === 'signup') {
        if (!email || !password) throw new Error('Please provide email and password');
        if (password.length < 6) throw new Error('Password must be at least 6 characters');
        await signUp(email, password, name.trim());
        navigate(from, { replace: true });
      } else {
        if (!email || !password) throw new Error('Please provide email and password');
        await signIn(email, password);
        navigate(from, { replace: true });
      }
    } catch (err) {
      let msg = err.message || 'Authentication failed';
      if (err.code === 'auth/invalid-credential' || err.code === 'auth/wrong-password') {
        msg = 'Incorrect email or password.';
      } else if (err.code === 'auth/email-already-in-use') {
        msg = 'This email is already registered. Please sign in instead.';
      } else if (err.code === 'auth/user-not-found') {
        msg = 'No account found with this email.';
      }
      setError(msg);
    } finally {
      setLoading(false);
    }
  };

  const handleQuickDemo = async () => {
    setLoading(true);
    try {
      try {
        await signIn('alex.chen@verifyflux.io', 'DemoSecurity2026!');
      } catch (err) {
        if (err.code === 'auth/user-not-found' || err.code === 'auth/invalid-credential') {
          try {
            await signUp('alex.chen@verifyflux.io', 'DemoSecurity2026!', 'Alex Chen');
          } catch {
            // Already created or dev fallback
          }
        }
      }
      navigate('/app/studio', { replace: true });
    } catch {
      navigate('/app/studio', { replace: true });
    } finally {
      setLoading(false);
    }
  };


  return (
    <div
      style={{
        minHeight: '100vh',
        width: '100%',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '28px 16px',
        boxSizing: 'border-box',
        position: 'relative',
        overflow: 'hidden',
        background: '#070D18',
      }}
    >
      {/* ─── Azure Ribbon Wave Wallpaper Background (animated drift) ─── */}
      <div
        style={{
          position: 'absolute',
          inset: '-30px',
          pointerEvents: 'none',
          zIndex: 0,
          background: `
            radial-gradient(ellipse 90% 70% at 85% 15%, rgba(56, 189, 248, 0.85) 0%, rgba(37, 99, 235, 0.7) 45%, transparent 75%),
            radial-gradient(ellipse 80% 60% at 15% 85%, rgba(99, 102, 241, 0.75) 0%, rgba(30, 64, 175, 0.6) 50%, transparent 75%),
            radial-gradient(circle 600px at 50% 50%, rgba(14, 165, 233, 0.45) 0%, transparent 70%),
            linear-gradient(135deg, #0A192F 0%, #0F2D54 35%, #1E3A8A 70%, #0B132B 100%)
          `,
          animation: 'vfCloudDriftBg 20s ease-in-out infinite',
          willChange: 'transform',
        }}
      />

      {/* Decorative Wave Overlays — each path drifts like a cloud */}
      <svg
        viewBox="0 0 1440 900"
        fill="none"
        preserveAspectRatio="xMidYMid slice"
        style={{
          position: 'absolute',
          inset: '-40px',
          width: 'calc(100% + 80px)',
          height: 'calc(100% + 80px)',
          opacity: 0.65,
          pointerEvents: 'none',
          zIndex: 0,
        }}
      >
        <path
          d="M-100,500 C300,300 600,750 1100,400 C1300,250 1500,450 1600,350 L1600,1000 L-100,1000 Z"
          fill="url(#waveGrad1)"
          style={{
            animation: 'vfWaveDrift1 18s ease-in-out infinite',
            willChange: 'transform',
            transformOrigin: 'center center',
          }}
        />
        <path
          d="M-50,200 C400,100 700,550 1200,250 C1400,150 1550,300 1650,200 L1650,1000 L-50,1000 Z"
          fill="url(#waveGrad2)"
          opacity="0.5"
          style={{
            animation: 'vfWaveDrift2 22s ease-in-out infinite',
            willChange: 'transform',
            transformOrigin: 'center center',
          }}
        />
        {/* Third subtle wave for extra depth */}
        <path
          d="M-200,650 C200,500 500,800 900,550 C1100,420 1400,600 1700,480 L1700,1000 L-200,1000 Z"
          fill="url(#waveGrad1)"
          opacity="0.3"
          style={{
            animation: 'vfWaveDrift1 26s ease-in-out infinite reverse',
            willChange: 'transform',
            transformOrigin: 'center center',
          }}
        />
        <defs>
          <linearGradient id="waveGrad1" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#38BDF8" stopOpacity="0.4" />
            <stop offset="50%" stopColor="#2563EB" stopOpacity="0.25" />
            <stop offset="100%" stopColor="#1E3A8A" stopOpacity="0.6" />
          </linearGradient>
          <linearGradient id="waveGrad2" x1="100%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#60A5FA" stopOpacity="0.35" />
            <stop offset="100%" stopColor="#0284C7" stopOpacity="0.1" />
          </linearGradient>
        </defs>
      </svg>

      {/* ─── Main White Floating Card ─── */}
      <div
        style={{
          position: 'relative',
          zIndex: 10,
          width: '100%',
          maxWidth: '1040px',
          minHeight: '620px',
          background: '#FFFFFF',
          borderRadius: '24px',
          boxShadow: '0 30px 90px -15px rgba(2, 20, 55, 0.42), 0 0 0 1px rgba(255, 255, 255, 0.65)',
          display: 'grid',
          gridTemplateColumns: 'minmax(320px, 44%) 1fr',
          overflow: 'hidden',
          animation: 'fadeIn 0.25s cubic-bezier(0.16, 1, 0.3, 1)',
        }}
        className="vf-login-card"
      >
        {/* ─── Left Column: Brand & Stippled Cloud Visual ─── */}
        <div
          style={{
            padding: '40px 42px',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            position: 'relative',
            borderRight: '1px solid #F1F5F9',
            overflow: 'hidden',
            background: '#FFFFFF',
          }}
        >
          {/* Top Brand Logo */}
          <Link
            to="/"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '12px',
              textDecoration: 'none',
              zIndex: 2,
            }}
          >
            {/* Luminous Torus / Ring Logo matching reference */}
            <div
              style={{
                width: '26px',
                height: '26px',
                borderRadius: '50%',
                border: '4.5px solid transparent',
                backgroundImage: 'linear-gradient(#FFFFFF, #FFFFFF), linear-gradient(135deg, #3B82F6 0%, #06B6D4 100%)',
                backgroundOrigin: 'border-box',
                backgroundClip: 'content-box, border-box',
                boxShadow: '0 2px 8px rgba(37, 99, 235, 0.25)',
              }}
            />
            <span
              style={{
                fontSize: '17px',
                fontWeight: 600,
                color: '#0F172A',
                letterSpacing: '-0.02em',
                fontFamily: 'var(--font-sans)',
              }}
            >
              Verify Flux
            </span>
          </Link>

          {/* Center: Halftone Cloud Visual — floating animation */}
          <div
            style={{
              position: 'absolute',
              top: '50%',
              left: '50%',
              transform: 'translate(-42%, -50%)',
              width: '500px',
              height: '520px',
              pointerEvents: 'none',
              zIndex: 1,
              animation: 'vfDotCloudFloat 16s ease-in-out infinite',
              willChange: 'transform',
            }}
          >
            <img
              src="/assets/halftone-cloud.png"
              alt=""
              style={{
                width: '100%',
                height: '100%',
                objectFit: 'contain',
                opacity: 0.9,
                filter: 'drop-shadow(0 8px 32px rgba(56, 189, 248, 0.15))',
              }}
            />
          </div>


        </div>


        {/* ─── Right Column: Authentication Form ─── */}
        <div
          style={{
            padding: '36px 48px',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            background: '#FFFFFF',
          }}
        >
          {/* Top Bar inside Right Column */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              marginBottom: '20px',
            }}
          >
            {/* Step / Status Header */}
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <span
                style={{
                  fontSize: '14px',
                  fontWeight: 500,
                  color: '#1E293B',
                  letterSpacing: '-0.01em',
                }}
              >
                {mode === 'signin' && 'Sign in to Verify Flux'}
                {mode === 'signup' && "Let's create your account"}
                {mode === 'reset' && 'Reset your password'}
              </span>
            </div>

            {/* Top Right Action Button */}
            <Link
              to="/"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '5px',
                fontSize: '12px',
                fontWeight: 500,
                color: '#64748B',
                background: '#F8FAFC',
                border: '1px solid #E2E8F0',
                padding: '5px 12px',
                borderRadius: '8px',
                textDecoration: 'none',
                transition: 'all 0.15s ease',
              }}
              onMouseEnter={(e) => (e.currentTarget.style.background = '#F1F5F9')}
              onMouseLeave={(e) => (e.currentTarget.style.background = '#F8FAFC')}
            >
              <span>Back home</span>
              <span style={{ fontSize: '10px' }}>↗</span>
            </Link>
          </div>

          {/* Form Centered Container */}
          <div style={{ width: '100%', maxWidth: '350px', margin: 'auto' }}>
            {/* Feedback Alerts */}
            {error && (
              <div
                style={{
                  background: '#FEF2F2',
                  border: '1px solid #FEE2E2',
                  borderRadius: '10px',
                  padding: '10px 14px',
                  color: '#DC2626',
                  fontSize: '12.5px',
                  marginBottom: '18px',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px',
                }}
              >
                <span>⚠️</span>
                <span>{error}</span>
              </div>
            )}

            {successMessage && (
              <div
                style={{
                  background: '#F0FDF4',
                  border: '1px solid #DCFCE7',
                  borderRadius: '10px',
                  padding: '10px 14px',
                  color: '#16A34A',
                  fontSize: '12.5px',
                  marginBottom: '18px',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px',
                }}
              >
                <span>✓</span>
                <span>{successMessage}</span>
              </div>
            )}

            <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              {/* Full Name field if in signup mode */}
              {mode === 'signup' && (
                <div>
                  <label
                    style={{
                      display: 'block',
                      fontSize: '12.5px',
                      fontWeight: 500,
                      color: '#475569',
                      marginBottom: '6px',
                    }}
                  >
                    Your name
                  </label>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Alex Chen"
                    style={{
                      width: '100%',
                      height: '42px',
                      padding: '0 14px',
                      borderRadius: '9px',
                      border: '1px solid #E2E8F0',
                      background: '#FFFFFF',
                      fontSize: '13.5px',
                      color: '#0F172A',
                      outline: 'none',
                      boxSizing: 'border-box',
                      transition: 'border-color 0.15s ease, box-shadow 0.15s ease',
                    }}
                    onFocus={(e) => {
                      e.target.style.borderColor = '#38BDF8';
                      e.target.style.boxShadow = '0 0 0 3px rgba(56, 189, 248, 0.2)';
                    }}
                    onBlur={(e) => {
                      e.target.style.borderColor = '#E2E8F0';
                      e.target.style.boxShadow = 'none';
                    }}
                  />
                </div>
              )}

              {/* Email Address */}
              <div>
                <label
                  style={{
                    display: 'block',
                    fontSize: '12.5px',
                    fontWeight: 500,
                    color: '#475569',
                    marginBottom: '6px',
                  }}
                >
                  Email address
                </label>
                <div style={{ position: 'relative' }}>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="alex@company.com"
                    autoFocus
                    style={{
                      width: '100%',
                      height: '42px',
                      padding: '0 14px',
                      borderRadius: '9px',
                      border: '1px solid #38BDF8',
                      boxShadow: '0 0 0 3px rgba(56, 189, 248, 0.2)',
                      background: '#FFFFFF',
                      fontSize: '13.5px',
                      color: '#0F172A',
                      outline: 'none',
                      boxSizing: 'border-box',
                      transition: 'border-color 0.15s ease, box-shadow 0.15s ease',
                    }}
                    onFocus={(e) => {
                      e.target.style.borderColor = '#38BDF8';
                      e.target.style.boxShadow = '0 0 0 3px rgba(56, 189, 248, 0.2)';
                    }}
                    onBlur={(e) => {
                      e.target.style.borderColor = '#E2E8F0';
                      e.target.style.boxShadow = 'none';
                    }}
                  />
                </div>
              </div>

              {/* Password */}
              {mode !== 'reset' && (
                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
                    <label
                      style={{
                        fontSize: '12.5px',
                        fontWeight: 500,
                        color: '#475569',
                      }}
                    >
                      Password
                    </label>
                    {mode === 'signin' && (
                      <button
                        type="button"
                        onClick={() => { setMode('reset'); setError(''); }}
                        style={{
                          background: 'none',
                          border: 'none',
                          color: '#6366F1',
                          fontSize: '12px',
                          cursor: 'pointer',
                          padding: 0,
                          fontWeight: 500,
                        }}
                      >
                        Forgot?
                      </button>
                    )}
                  </div>
                  <div style={{ position: 'relative' }}>
                    <input
                      type={showPassword ? 'text' : 'password'}
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••••••"
                      style={{
                        width: '100%',
                        height: '42px',
                        padding: '0 40px 0 14px',
                        borderRadius: '9px',
                        border: '1px solid #E2E8F0',
                        background: '#FFFFFF',
                        fontSize: '13.5px',
                        color: '#0F172A',
                        outline: 'none',
                        boxSizing: 'border-box',
                        transition: 'border-color 0.15s ease, box-shadow 0.15s ease',
                      }}
                      onFocus={(e) => {
                        e.target.style.borderColor = '#38BDF8';
                        e.target.style.boxShadow = '0 0 0 3px rgba(56, 189, 248, 0.2)';
                      }}
                      onBlur={(e) => {
                        e.target.style.borderColor = '#E2E8F0';
                        e.target.style.boxShadow = 'none';
                      }}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      style={{
                        position: 'absolute',
                        right: '12px',
                        top: '50%',
                        transform: 'translateY(-50%)',
                        background: 'none',
                        border: 'none',
                        color: '#94A3B8',
                        cursor: 'pointer',
                        fontSize: '12px',
                        padding: '4px',
                      }}
                    >
                      {showPassword ? 'Hide' : 'Show'}
                    </button>
                  </div>
                </div>
              )}

              {/* Helper Subtext matching reference */}
              <p
                style={{
                  fontSize: '11.5px',
                  color: '#94A3B8',
                  lineHeight: 1.45,
                  margin: '0',
                }}
              >
                Videos are protected client-side with AES encryption. You can customize allowed domains anytime later.
              </p>

              {/* Primary Lavender/Periwinkle Pill Button with "Enter" badge */}
              <button
                type="submit"
                disabled={loading}
                style={{
                  width: '100%',
                  height: '42px',
                  borderRadius: '9px',
                  border: 'none',
                  background: '#8B9CFE',
                  color: '#FFFFFF',
                  fontSize: '13.5px',
                  fontWeight: 500,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '8px',
                  cursor: loading ? 'not-allowed' : 'pointer',
                  boxShadow: '0 4px 14px rgba(139, 156, 254, 0.38)',
                  transition: 'background-color 0.15s ease, transform 0.15s ease, box-shadow 0.15s ease',
                  marginTop: '4px',
                }}
                onMouseEnter={(e) => {
                  if (!loading) {
                    e.currentTarget.style.background = '#7A8DFD';
                    e.currentTarget.style.boxShadow = '0 6px 18px rgba(139, 156, 254, 0.48)';
                  }
                }}
                onMouseLeave={(e) => {
                  if (!loading) {
                    e.currentTarget.style.background = '#8B9CFE';
                    e.currentTarget.style.boxShadow = '0 4px 14px rgba(139, 156, 254, 0.38)';
                  }
                }}
              >
                <span>
                  {loading
                    ? 'Please wait...'
                    : mode === 'signin'
                    ? 'Continue'
                    : mode === 'signup'
                    ? 'Create Account'
                    : 'Send Reset Link'}
                </span>
                {!loading && (
                  <span
                    style={{
                      fontSize: '10.5px',
                      fontWeight: 500,
                      background: 'rgba(255, 255, 255, 0.28)',
                      padding: '2px 6px',
                      borderRadius: '4px',
                      lineHeight: 1.2,
                    }}
                  >
                    Enter
                  </span>
                )}
              </button>

              {mode === 'reset' && (
                <button
                  type="button"
                  onClick={() => { setMode('signin'); setError(''); }}
                  style={{
                    background: 'none',
                    border: 'none',
                    color: '#64748B',
                    fontSize: '13px',
                    cursor: 'pointer',
                    padding: '6px',
                    textAlign: 'center',
                  }}
                >
                  ← Back to Sign in
                </button>
              )}
            </form>

            {/* Instant Demo Access Button */}
            <div style={{ marginTop: '20px', paddingTop: '16px', borderTop: '1px solid #F1F5F9' }}>
              <button
                type="button"
                onClick={handleQuickDemo}
                disabled={loading}
                style={{
                  width: '100%',
                  padding: '9px 12px',
                  borderRadius: '9px',
                  border: '1px dashed #CBD5E1',
                  background: '#F8FAFC',
                  color: '#475569',
                  fontSize: '12.5px',
                  fontWeight: 500,
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '6px',
                  transition: 'all 0.15s ease',
                }}
                onMouseEnter={(e) => {
                  e.currentTarget.style.borderColor = '#8B9CFE';
                  e.currentTarget.style.background = '#F1F5F9';
                  e.currentTarget.style.color = '#334155';
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.borderColor = '#CBD5E1';
                  e.currentTarget.style.background = '#F8FAFC';
                  e.currentTarget.style.color = '#475569';
                }}
              >
                <span>⚡</span>
                <span>One-Click Demo Access (Alex Chen)</span>
              </button>
            </div>
          </div>

          {/* Bottom Switcher: Sign in / Sign up */}
          <div
            style={{
              textAlign: 'center',
              fontSize: '12.5px',
              color: '#64748B',
              marginTop: '16px',
            }}
          >
            {mode === 'signin' ? (
              <span>
                Don't have an account?{' '}
                <button
                  type="button"
                  onClick={() => { setMode('signup'); setError(''); }}
                  style={{
                    background: 'none',
                    border: 'none',
                    color: '#6366F1',
                    fontWeight: 600,
                    cursor: 'pointer',
                    padding: 0,
                    fontSize: '12.5px',
                  }}
                >
                  Create one free
                </button>
              </span>
            ) : mode === 'signup' ? (
              <span>
                Already have an account?{' '}
                <button
                  type="button"
                  onClick={() => { setMode('signin'); setError(''); }}
                  style={{
                    background: 'none',
                    border: 'none',
                    color: '#6366F1',
                    fontWeight: 600,
                    cursor: 'pointer',
                    padding: 0,
                    fontSize: '12.5px',
                  }}
                >
                  Sign in
                </button>
              </span>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
}
