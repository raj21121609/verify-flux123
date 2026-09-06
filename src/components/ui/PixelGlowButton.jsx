import React, { useRef, useEffect, useState, useCallback } from 'react';
import { Link } from 'react-router-dom';

/**
 * PixelGlowButton
 * Interactive pill-shaped button featuring a vibrant royal blue mosaic pixel grid.
 * When the cursor moves over the button, a radial spotlight illuminates the tiles
 * directly beneath and surrounding the cursor, matching the reference design.
 */
export default function PixelGlowButton({
  children = 'Get started',
  to,
  onClick,
  className = '',
  style = {},
  size = 'lg', // 'sm' | 'md' | 'lg'
  icon = null,
  iconRight = null,
  ...props
}) {
  const containerRef = useRef(null);
  const canvasRef = useRef(null);
  const stateRef = useRef({
    mouseX: 0,
    mouseY: 0,
    targetMouseX: 0,
    targetMouseY: 0,
    isHovered: false,
    hoverProgress: 0.15, // slight ambient idle glow
    animationFrameId: null,
    tileData: null,
    width: 0,
    height: 0,
  });

  const [isPressed, setIsPressed] = useState(false);

  // Pre-seed pseudo-random variations for tile colors
  const getTileBaseColor = useCallback((col, row) => {
    // Simple deterministic hash based on coordinates
    const hash = Math.sin(col * 12.9898 + row * 78.233) * 43758.5453;
    const rand = hash - Math.floor(hash);

    // Royal / cobalt blue palette variations
    if (rand < 0.22) {
      return { r: 29, g: 78, b: 216 }; // deeper blue #1d4ed8
    } else if (rand < 0.52) {
      return { r: 37, g: 99, b: 235 }; // primary vibrant blue #2563eb
    } else if (rand < 0.78) {
      return { r: 43, g: 114, b: 242 }; // vivid cobalt #2b72f2
    } else if (rand < 0.92) {
      return { r: 59, g: 130, b: 246 }; // light accent #3b82f6
    } else {
      return { r: 26, g: 68, b: 194 }; // darker accent #1a44c2
    }
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    const ctx = canvas.getContext('2d');
    const state = stateRef.current;

    // Handle high DPI display
    const updateSize = () => {
      const rect = container.getBoundingClientRect();
      const dpr = window.devicePixelRatio || 1;
      state.width = rect.width;
      state.height = rect.height;

      canvas.width = rect.width * dpr;
      canvas.height = rect.height * dpr;
      canvas.style.width = `${rect.width}px`;
      canvas.style.height = `${rect.height}px`;

      ctx.resetTransform?.();
      ctx.scale(dpr, dpr);

      // Default mouse position in center if not hovered
      if (!state.isHovered) {
        state.mouseX = rect.width * 0.5;
        state.mouseY = rect.height * 0.45;
        state.targetMouseX = rect.width * 0.5;
        state.targetMouseY = rect.height * 0.45;
      }
    };

    updateSize();
    const resizeObserver = new ResizeObserver(updateSize);
    resizeObserver.observe(container);

    // Animation render loop
    let lastTime = performance.now();
    const render = (time) => {
      const dt = Math.max(0, Math.min((time - lastTime) / 1000, 0.1));
      lastTime = time;

      const { width, height } = state;
      if (width > 0 && height > 0) {
        // Smooth hover transition
        const targetHover = state.isHovered ? 1.0 : 0.0;
        state.hoverProgress += (targetHover - state.hoverProgress) * Math.min(dt * 12, 1);

        // Smooth mouse position tracking with high responsiveness
        state.mouseX += (state.targetMouseX - state.mouseX) * Math.min(dt * 25, 1);
        state.mouseY += (state.targetMouseY - state.mouseY) * Math.min(dt * 25, 1);

        // Clear canvas
        ctx.clearRect(0, 0, width, height);

        // Clip to rounded pill shape
        const radius = height / 2;
        ctx.save();
        ctx.beginPath();
        if (ctx.roundRect) {
          ctx.roundRect(0, 0, width, height, radius);
        } else {
          ctx.arc(radius, radius, radius, Math.PI / 2, (3 * Math.PI) / 2);
          ctx.arc(width - radius, radius, radius, -Math.PI / 2, Math.PI / 2);
          ctx.closePath();
        }
        ctx.clip();

        // Background gap color (deep royal navy)
        ctx.fillStyle = '#1748be';
        ctx.fillRect(0, 0, width, height);

        // Grid parameters
        const tileSize = 7.5;
        const gap = 1.6;
        const pitch = tileSize + gap;
        const cols = Math.ceil(width / pitch) + 1;
        const rows = Math.ceil(height / pitch) + 1;
        const offsetX = (width - ((cols - 1) * pitch + tileSize)) / 2;
        const offsetY = (height - ((rows - 1) * pitch + tileSize)) / 2;

        const glowRadius = 82; // radius of cursor glow illumination

        // Draw individual mosaic tiles
        for (let r = 0; r < rows; r++) {
          for (let c = 0; c < cols; c++) {
            const x = offsetX + c * pitch;
            const y = offsetY + r * pitch;
            const cx = x + tileSize / 2;
            const cy = y + tileSize / 2;

            const baseColor = getTileBaseColor(c, r);

            // Calculate distance to cursor
            const dist = Math.hypot(cx - state.mouseX, cy - state.mouseY);

            let glow = 0;
            if (dist < glowRadius) {
              const normDist = dist / glowRadius;
              // Non-linear falloff: strong core white glow, smooth outer falloff
              glow = Math.pow(1 - normDist, 1.45) * state.hoverProgress;
            }

            // Interpolate color based on glow intensity
            let red = baseColor.r;
            let green = baseColor.g;
            let blue = baseColor.b;

            if (glow > 0) {
              if (glow > 0.65) {
                // Core: pure white / bright diamond cyan
                const t = (glow - 0.65) / 0.35;
                red = Math.round(red + (255 - red) * 0.95 * t);
                green = Math.round(green + (255 - green) * 0.95 * t);
                blue = Math.round(blue + (255 - blue) * 0.95 * t);
              } else if (glow > 0.3) {
                // Mid: light luminous sky blue
                const t = (glow - 0.3) / 0.35;
                red = Math.round(red + (186 - red) * t);
                green = Math.round(green + (230 - green) * t);
                blue = Math.round(blue + (253 - blue) * t);
              } else {
                // Outer fringe: vibrant cyan-blue
                const t = glow / 0.3;
                red = Math.round(red + (96 - red) * t);
                green = Math.round(green + (165 - green) * t);
                blue = Math.round(blue + (250 - blue) * t);
              }
            }

            ctx.fillStyle = `rgb(${red}, ${green}, ${blue})`;

            // Draw tile as slightly rounded rect
            const tr = 1.5;
            if (ctx.roundRect) {
              ctx.beginPath();
              ctx.roundRect(x, y, tileSize, tileSize, tr);
              ctx.fill();
            } else {
              ctx.fillRect(x, y, tileSize, tileSize);
            }
          }
        }

        // Overlay soft radial bloom when hovering for silky lighting diffusion
        if (state.hoverProgress > 0.01) {
          const bloom = ctx.createRadialGradient(
            state.mouseX,
            state.mouseY,
            0,
            state.mouseX,
            state.mouseY,
            glowRadius * 1.1
          );
          bloom.addColorStop(0, `rgba(255, 255, 255, ${0.42 * state.hoverProgress})`);
          bloom.addColorStop(0.3, `rgba(186, 230, 253, ${0.28 * state.hoverProgress})`);
          bloom.addColorStop(0.65, `rgba(96, 165, 250, ${0.12 * state.hoverProgress})`);
          bloom.addColorStop(1, 'rgba(37, 99, 235, 0)');

          ctx.fillStyle = bloom;
          ctx.fillRect(0, 0, width, height);
        }

        // Inner top glass reflection line
        const topGrad = ctx.createLinearGradient(0, 0, 0, height * 0.5);
        topGrad.addColorStop(0, 'rgba(255, 255, 255, 0.28)');
        topGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
        ctx.fillStyle = topGrad;
        ctx.fillRect(0, 0, width, height * 0.5);

        // Subtle border rim
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        if (ctx.roundRect) {
          ctx.roundRect(0.5, 0.5, width - 1, height - 1, radius);
        } else {
          ctx.arc(radius, radius, radius - 0.5, Math.PI / 2, (3 * Math.PI) / 2);
          ctx.arc(width - radius, radius, radius - 0.5, -Math.PI / 2, Math.PI / 2);
          ctx.closePath();
        }
        ctx.stroke();

        ctx.restore();
      }

      state.animationFrameId = requestAnimationFrame(render);
    };

    state.animationFrameId = requestAnimationFrame(render);

    return () => {
      if (state.animationFrameId) {
        cancelAnimationFrame(state.animationFrameId);
      }
      resizeObserver.disconnect();
    };
  }, [getTileBaseColor]);

  // Mouse event handlers
  const handleMouseMove = (e) => {
    if (!containerRef.current) return;
    const rect = containerRef.current.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;

    const state = stateRef.current;
    state.targetMouseX = x;
    state.targetMouseY = y;
    state.mouseX = x;
    state.mouseY = y;
    state.isHovered = true;
  };

  const handleMouseEnter = (e) => {
    if (!containerRef.current) return;
    const rect = containerRef.current.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;

    const state = stateRef.current;
    state.mouseX = x;
    state.mouseY = y;
    state.targetMouseX = x;
    state.targetMouseY = y;
    state.isHovered = true;
  };

  const handleMouseLeave = () => {
    stateRef.current.isHovered = false;
  };

  const handleTouchMove = (e) => {
    if (!containerRef.current || !e.touches[0]) return;
    const rect = containerRef.current.getBoundingClientRect();
    const x = e.touches[0].clientX - rect.left;
    const y = e.touches[0].clientY - rect.top;

    const state = stateRef.current;
    state.targetMouseX = x;
    state.targetMouseY = y;
    state.mouseX = x;
    state.mouseY = y;
    state.isHovered = true;
  };

  const handleTouchStart = (e) => {
    handleTouchMove(e);
  };

  const handleTouchEnd = () => {
    stateRef.current.isHovered = false;
  };

  // Sizing definitions
  const sizeConfig = {
    sm: {
      height: '40px',
      padding: '0 22px',
      fontSize: '13.5px',
      minWidth: '130px',
    },
    md: {
      height: '52px',
      padding: '0 32px',
      fontSize: '16px',
      minWidth: '200px',
    },
    lg: {
      height: '66px',
      padding: '0 48px',
      fontSize: '20px',
      minWidth: '270px',
    },
  }[size] || {
    height: '66px',
    padding: '0 48px',
    fontSize: '20px',
    minWidth: '270px',
  };

  const buttonInner = (
    <div
      ref={containerRef}
      onMouseMove={handleMouseMove}
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
      onMouseDown={() => setIsPressed(true)}
      onMouseUp={() => setIsPressed(false)}
      style={{
        position: 'relative',
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        borderRadius: '9999px',
        height: sizeConfig.height,
        padding: sizeConfig.padding,
        minWidth: sizeConfig.minWidth,
        cursor: 'pointer',
        userSelect: 'none',
        overflow: 'hidden',
        boxShadow: isPressed
          ? '0 6px 18px -4px rgba(37, 99, 235, 0.4), inset 0 2px 4px rgba(0, 0, 0, 0.2)'
          : '0 18px 40px -6px rgba(37, 99, 235, 0.48), 0 8px 16px -4px rgba(37, 99, 235, 0.35), inset 0 1px 1.5px rgba(255, 255, 255, 0.5)',
        transform: isPressed ? 'scale(0.975)' : 'scale(1)',
        transition: 'transform 120ms ease, box-shadow 180ms ease',
        ...style,
      }}
      className={`vf-pixel-glow-btn ${className}`}
      {...props}
    >
      {/* Canvas rendering the pixel mosaic grid & spotlight glow */}
      <canvas
        ref={canvasRef}
        style={{
          position: 'absolute',
          top: 0,
          left: 0,
          width: '100%',
          height: '100%',
          borderRadius: '9999px',
          pointerEvents: 'none',
        }}
      />

      {/* Button content (text & icons) */}
      <span
        style={{
          position: 'relative',
          zIndex: 10,
          display: 'inline-flex',
          alignItems: 'center',
          gap: '10px',
          color: '#FFFFFF',
          fontSize: sizeConfig.fontSize,
          fontWeight: 600,
          letterSpacing: '-0.018em',
          fontFamily: 'var(--font-sans)',
          textShadow: '0 1px 3px rgba(0, 0, 0, 0.35), 0 0 14px rgba(255, 255, 255, 0.2)',
          pointerEvents: 'none',
        }}
      >
        {icon}
        <span>{children}</span>
        {iconRight}
      </span>
    </div>
  );

  if (to) {
    return (
      <Link
        to={to}
        onClick={onClick}
        style={{ textDecoration: 'none', display: 'inline-block' }}
      >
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
