import React from 'react';

export default function Button({
  children,
  variant = 'primary', // 'primary' | 'secondary' | 'ghost' | 'danger' | 'subtle'
  size = 'md',        // 'sm' | 'md' | 'lg'
  icon = null,
  iconRight = null,
  loading = false,
  disabled = false,
  className = '',
  style = {},
  onClick,
  type = 'button',
  ...props
}) {
  const baseStyle = {
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: size === 'sm' ? '6px' : '8px',
    fontFamily: 'var(--font-sans)',
    fontWeight: 500,
    borderRadius: size === 'sm' ? '8px' : '10px',
    border: '1px solid transparent',
    cursor: disabled || loading ? 'not-allowed' : 'pointer',
    opacity: disabled ? 0.5 : 1,
    transition: 'all 180ms cubic-bezier(0.16, 1, 0.3, 1)',
    textDecoration: 'none',
    whiteSpace: 'nowrap',
    userSelect: 'none',
    position: 'relative',
    ...style,
  };

  const sizeStyles = {
    sm: { height: '32px', padding: '0 12px', fontSize: '13px', letterSpacing: '-0.01em' },
    md: { height: '40px', padding: '0 16px', fontSize: '14px', letterSpacing: '-0.015em' },
    lg: { height: '48px', padding: '0 24px', fontSize: '15px', letterSpacing: '-0.02em', borderRadius: '12px' },
  }[size];

  const variantStyles = {
    primary: {
      background: 'var(--text-primary)',
      color: 'var(--bg-primary)',
      borderColor: 'var(--text-primary)',
      boxShadow: 'var(--shadow-xs)',
    },
    secondary: {
      background: 'var(--bg-surface)',
      color: 'var(--text-primary)',
      borderColor: 'var(--border)',
      boxShadow: 'var(--shadow-xs)',
    },
    ghost: {
      background: 'transparent',
      color: 'var(--text-secondary)',
      borderColor: 'transparent',
    },
    danger: {
      background: 'var(--status-danger-bg)',
      color: 'var(--status-danger)',
      borderColor: 'var(--status-danger-border)',
    },
    subtle: {
      background: 'var(--bg-secondary)',
      color: 'var(--text-secondary)',
      borderColor: 'transparent',
    },
    accent: {
      background: 'var(--accent)',
      color: '#FFFFFF',
      borderColor: 'var(--accent)',
      boxShadow: '0 2px 8px rgba(0, 98, 255, 0.25)',
    },
  }[variant];

  return (
    <button
      type={type}
      disabled={disabled || loading}
      onClick={onClick}
      className={`vf-btn vf-btn-${variant} ${className}`}
      style={{ ...baseStyle, ...sizeStyles, ...variantStyles }}
      onMouseEnter={(e) => {
        if (disabled || loading) return;
        if (variant === 'primary') e.currentTarget.style.opacity = '0.9';
        if (variant === 'secondary') e.currentTarget.style.background = 'var(--bg-surface-hover)';
        if (variant === 'ghost') e.currentTarget.style.background = 'var(--bg-secondary)';
        if (variant === 'accent') e.currentTarget.style.background = 'var(--accent-hover)';
        if (variant === 'danger') e.currentTarget.style.background = 'rgba(225, 29, 72, 0.14)';
      }}
      onMouseLeave={(e) => {
        if (disabled || loading) return;
        if (variant === 'primary') e.currentTarget.style.opacity = '1';
        if (variant === 'secondary') e.currentTarget.style.background = 'var(--bg-surface)';
        if (variant === 'ghost') e.currentTarget.style.background = 'transparent';
        if (variant === 'accent') e.currentTarget.style.background = 'var(--accent)';
        if (variant === 'danger') e.currentTarget.style.background = 'var(--status-danger-bg)';
      }}
      {...props}
    >
      {loading ? (
        <span
          style={{
            width: '14px',
            height: '14px',
            border: '2px solid currentColor',
            borderRightColor: 'transparent',
            borderRadius: '50%',
            animation: 'spin 0.75s linear infinite',
            display: 'inline-block',
          }}
        />
      ) : (
        icon
      )}
      <span>{children}</span>
      {!loading && iconRight}
    </button>
  );
}
