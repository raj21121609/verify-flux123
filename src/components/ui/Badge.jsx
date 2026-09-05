import React from 'react';

export default function Badge({
  children,
  variant = 'neutral', // 'active' | 'live' | 'killed' | 'warning' | 'neutral' | 'accent'
  dot = false,
  size = 'md',        // 'sm' | 'md'
  icon = null,
  className = '',
  style = {},
}) {
  const variantStyles = {
    active: {
      bg: 'var(--status-active-bg)',
      color: 'var(--status-active)',
      border: 'var(--status-active-border)',
      dotColor: 'var(--status-active)',
    },
    live: {
      bg: 'rgba(0, 98, 255, 0.08)',
      color: 'var(--accent)',
      border: 'rgba(0, 98, 255, 0.25)',
      dotColor: 'var(--accent)',
    },
    killed: {
      bg: 'var(--status-danger-bg)',
      color: 'var(--status-danger)',
      border: 'var(--status-danger-border)',
      dotColor: 'var(--status-danger)',
    },
    warning: {
      bg: 'var(--status-warning-bg)',
      color: 'var(--status-warning)',
      border: 'var(--status-warning-border)',
      dotColor: 'var(--status-warning)',
    },
    neutral: {
      bg: 'var(--bg-subtle)',
      color: 'var(--text-secondary)',
      border: 'var(--border)',
      dotColor: 'var(--text-muted)',
    },
    accent: {
      bg: 'var(--accent-soft)',
      color: 'var(--accent)',
      border: 'var(--accent-subtle)',
      dotColor: 'var(--accent)',
    },
  }[variant] || {
    bg: 'var(--bg-subtle)',
    color: 'var(--text-secondary)',
    border: 'var(--border)',
    dotColor: 'var(--text-muted)',
  };

  const isSmall = size === 'sm';

  return (
    <span
      className={`vf-badge vf-badge-${variant} ${className}`}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: isSmall ? '4px' : '6px',
        padding: isSmall ? '2px 8px' : '3px 10px',
        borderRadius: '999px',
        fontSize: isSmall ? '11px' : '12px',
        fontWeight: 500,
        fontFamily: 'var(--font-sans)',
        letterSpacing: '-0.01em',
        background: variantStyles.bg,
        color: variantStyles.color,
        border: `1px solid ${variantStyles.border}`,
        lineHeight: 1.3,
        whiteSpace: 'nowrap',
        userSelect: 'none',
        ...style,
      }}
    >
      {dot && (
        <span
          style={{
            width: isSmall ? '5px' : '6px',
            height: isSmall ? '5px' : '6px',
            borderRadius: '50%',
            background: variantStyles.dotColor,
            display: 'inline-block',
            position: 'relative',
          }}
        >
          {variant === 'live' && (
            <span
              style={{
                position: 'absolute',
                inset: '-2px',
                borderRadius: '50%',
                background: variantStyles.dotColor,
                opacity: 0.5,
                animation: 'pulseLive 1.8s infinite',
              }}
            />
          )}
        </span>
      )}
      {icon}
      <span>{children}</span>
    </span>
  );
}
