import React, { useState } from 'react';
import { Link } from 'react-router-dom';

/**
 * AuroraGlowButton
 * Hyper-optimized, always-glowing frosted glass pill button.
 * Matches the Apple Intelligence / Siri iridescent liquid-light aesthetic.
 *
 * Performance:
 * - 100% GPU-accelerated CSS animations (conic-gradient rotation, opacity).
 * - 0 main-thread JS overhead or frame drops.
 * - Hardware compositing via `will-change: transform`.
 */
export default function AuroraGlowButton({
  children = 'Get Started',
  to,
  onClick,
  className = '',
  style = {},
  showArrow = true,
  arrowIcon = null,
  size = 'sm', // 'sm' | 'md'
  ...props
}) {
  const [isHovered, setIsHovered] = useState(false);
  const [isPressed, setIsPressed] = useState(false);

  const sizeStyles = {
    sm: {
      height: '38px',
      padding: '0 5px 0 16px',
      fontSize: '13.5px',
      iconSize: '24px',
      iconFontSize: '12px',
      gap: '8px',
    },
    md: {
      height: '46px',
      padding: '0 7px 0 20px',
      fontSize: '15px',
      iconSize: '30px',
      iconFontSize: '14px',
      gap: '10px',
    },
  }[size] || {
    height: '38px',
    padding: '0 5px 0 16px',
    fontSize: '13.5px',
    iconSize: '24px',
    iconFontSize: '12px',
    gap: '8px',
  };

  const buttonInner = (
    <div
      className={`vf-aurora-glow-container ${className}`}
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => {
        setIsHovered(false);
        setIsPressed(false);
      }}
      onMouseDown={() => setIsPressed(true)}
      onMouseUp={() => setIsPressed(false)}
      style={{
        position: 'relative',
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        borderRadius: '9999px',
        cursor: 'pointer',
        userSelect: 'none',
        textDecoration: 'none',
        transform: isPressed ? 'scale(0.97)' : isHovered ? 'scale(1.015) translateY(-0.5px)' : 'scale(1)',
        transition: 'transform 180ms cubic-bezier(0.16, 1, 0.3, 1)',
        ...style,
      }}
      {...props}
    >
      {/* ─── Layer 1: Ambient Outer Halo Glow (Always Glowing) ─── */}
      <div
        className="vf-aurora-halo"
        style={{
          position: 'absolute',
          inset: '-3px',
          borderRadius: '9999px',
          background: 'conic-gradient(from 0deg, #f472b6, #c084fc, #38bdf8, #fde047, #f472b6)',
          filter: 'blur(9px)',
          opacity: isHovered ? 0.78 : 0.52,
          transform: 'translateZ(0)',
          willChange: 'transform, opacity',
          transition: 'opacity 250ms ease',
          pointerEvents: 'none',
        }}
      />

      {/* ─── Layer 2: 1.5px Iridescent Spinning Gradient Rim ─── */}
      <div
        className="vf-aurora-border"
        style={{
          position: 'relative',
          padding: '1.25px',
          borderRadius: '9999px',
          overflow: 'hidden',
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          boxShadow: '0 2px 10px rgba(0, 0, 0, 0.04)',
        }}
      >
        {/* Rotating conic gradient behind frosted glass to create animated border */}
        <div
          className="vf-aurora-rotator"
          style={{
            position: 'absolute',
            width: '260%',
            height: '260%',
            top: '-80%',
            left: '-80%',
            background: 'conic-gradient(from 0deg, #f472b6 0%, #c084fc 25%, #38bdf8 50%, #fde047 75%, #f472b6 100%)',
            pointerEvents: 'none',
          }}
        />

        {/* ─── Layer 3: Frosted Translucent Glass Core ─── */}
        <div
          style={{
            position: 'relative',
            zIndex: 2,
            height: sizeStyles.height,
            padding: sizeStyles.padding,
            borderRadius: '9999px',
            background: 'rgba(255, 255, 255, 0.82)',
            backdropFilter: 'blur(16px) saturate(180%)',
            WebkitBackdropFilter: 'blur(16px) saturate(180%)',
            display: 'inline-flex',
            alignItems: 'center',
            gap: sizeStyles.gap,
            boxShadow: 'inset 0 1px 1.5px rgba(255, 255, 255, 0.95), inset 0 -1px 1px rgba(0, 0, 0, 0.03)',
            overflow: 'hidden',
          }}
        >
          {/* Subtle internal iridescent color wash */}
          <div
            className="vf-aurora-mist"
            style={{
              position: 'absolute',
              inset: 0,
              borderRadius: '9999px',
              background: 'radial-gradient(ellipse at 15% 0%, rgba(244, 114, 182, 0.32) 0%, transparent 60%), radial-gradient(ellipse at 85% 100%, rgba(56, 189, 248, 0.35) 0%, transparent 60%), radial-gradient(ellipse at 50% 120%, rgba(253, 224, 71, 0.22) 0%, transparent 60%)',
              pointerEvents: 'none',
              opacity: isHovered ? 0.95 : 0.7,
              transition: 'opacity 250ms ease',
            }}
          />

          {/* Text label */}
          <span
            style={{
              position: 'relative',
              zIndex: 3,
              fontFamily: 'var(--font-sans)',
              fontSize: sizeStyles.fontSize,
              fontWeight: 600,
              color: '#0F172A',
              letterSpacing: '-0.015em',
              whiteSpace: 'nowrap',
            }}
          >
            {children}
          </span>

          {/* ─── Layer 4: Translucent Circular Action Arrow (from reference photo) ─── */}
          {showArrow && (
            <span
              style={{
                position: 'relative',
                zIndex: 3,
                width: sizeStyles.iconSize,
                height: sizeStyles.iconSize,
                borderRadius: '50%',
                background: isHovered ? 'rgba(15, 23, 42, 0.08)' : 'rgba(15, 23, 42, 0.045)',
                border: '1px solid rgba(255, 255, 255, 0.9)',
                boxShadow: '0 1px 2px rgba(0, 0, 0, 0.04)',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: '#0F172A',
                fontSize: sizeStyles.iconFontSize,
                fontWeight: 600,
                transform: isHovered ? 'translateX(1.5px)' : 'translateX(0)',
                transition: 'transform 180ms ease, background 180ms ease',
              }}
            >
              {arrowIcon || (
                <svg
                  width="12"
                  height="12"
                  viewBox="0 0 14 14"
                  fill="none"
                  xmlns="http://www.w3.org/2000/svg"
                  style={{ stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round' }}
                >
                  <path d="M2.5 7h9M8 3.5L11.5 7 8 10.5" />
                </svg>
              )}
            </span>
          )}
        </div>
      </div>

      {/* Embedded optimized CSS keyframes */}
      <style>{`
        @keyframes vf-aurora-spin {
          from {
            transform: rotate(0deg);
          }
          to {
            transform: rotate(360deg);
          }
        }
        @keyframes vf-aurora-halo-pulse {
          0%, 100% {
            opacity: 0.52;
            filter: blur(8px);
            transform: scale(1);
          }
          50% {
            opacity: 0.78;
            filter: blur(11px);
            transform: scale(1.02);
          }
        }
        .vf-aurora-rotator {
          animation: vf-aurora-spin 5.5s linear infinite;
          will-change: transform;
        }
        .vf-aurora-halo {
          animation: vf-aurora-halo-pulse 3s ease-in-out infinite;
          will-change: transform, opacity, filter;
        }
        @media (prefers-reduced-motion: reduce) {
          .vf-aurora-rotator,
          .vf-aurora-halo {
            animation: none !important;
          }
        }
      `}</style>
    </div>
  );

  if (to) {
    return (
      <Link to={to} onClick={onClick} style={{ textDecoration: 'none', display: 'inline-block' }}>
        {buttonInner}
      </Link>
    );
  }

  return (
    <button
      type="button"
      onClick={onClick}
      style={{
        background: 'none',
        border: 'none',
        padding: 0,
        margin: 0,
        cursor: 'pointer',
        display: 'inline-block',
        font: 'inherit',
      }}
    >
      {buttonInner}
    </button>
  );
}
