import React, { useRef, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';

/**
 * PixelGlowButton
 * Hyper-optimized interactive button featuring a vibrant royal blue mosaic pixel grid.
 *
 * Optimizations:
 * 1. Precomputes tile coordinates and stable base colors into a cached array on resize (0 trig/hash calls in render loop).
 * 2. Pauses requestAnimationFrame loop completely when idle (0% CPU/GPU usage when not interacting).
 * 3. Wakes up instantly on mousemove/mouseenter/touchmove.
 * 4. Uses IntersectionObserver to disable rendering entirely when scrolled out of viewport.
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
    hoverProgress: 0,
    animationFrameId: null,
    isRunning: false,
    isVisible: true,
    width: 0,
    height: 0,
    tiles: [], // cached precalculated tiles
    cols: 0,
    rows: 0,
    offsetX: 0,
    offsetY: 0,
  });

  const [isPressed, setIsPressed] = useState(false);

  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    const ctx = canvas.getContext('2d', { alpha: false });
    const state = stateRef.current;

    // Pre-calculate tiles on size update
    const updateSize = () => {
      const rect = container.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2); // cap at 2 for performance
      state.width = rect.width;
      state.height = rect.height;

      canvas.width = Math.round(rect.width * dpr);
      canvas.height = Math.round(rect.height * dpr);
      canvas.style.width = `${rect.width}px`;
      canvas.style.height = `${rect.height}px`;

      ctx.resetTransform?.();
      ctx.scale(dpr, dpr);

      // Grid parameters
      const tileSize = 7.5;
      const gap = 1.6;
      const pitch = tileSize + gap;
      const cols = Math.ceil(rect.width / pitch) + 1;
      const rows = Math.ceil(rect.height / pitch) + 1;
      const offsetX = (rect.width - ((cols - 1) * pitch + tileSize)) / 2;
      const offsetY = (rect.height - ((rows - 1) * pitch + tileSize)) / 2;

      state.cols = cols;
      state.rows = rows;
      state.offsetX = offsetX;
      state.offsetY = offsetY;

      // Precompute all tile objects once
      const tiles = [];
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const x = offsetX + c * pitch;
          const y = offsetY + r * pitch;
          const cx = x + tileSize / 2;
          const cy = y + tileSize / 2;

          // Stable deterministic color hash
          const hash = Math.sin(c * 12.9898 + r * 78.233) * 43758.5453;
          const rand = hash - Math.floor(hash);

          let baseR = 37, baseG = 99, baseB = 235; // #2563eb
          if (rand < 0.22) {
            baseR = 29; baseG = 78; baseB = 216; // #1d4ed8
          } else if (rand < 0.52) {
            baseR = 37; baseG = 99; baseB = 235; // #2563eb
          } else if (rand < 0.78) {
            baseR = 43; baseG = 114; baseB = 242; // #2b72f2
          } else if (rand < 0.92) {
            baseR = 59; baseG = 130; baseB = 246; // #3b82f6
          } else {
            baseR = 26; baseG = 68; baseB = 194; // #1a44c2
          }

          tiles.push({ x, y, cx, cy, baseR, baseG, baseB });
        }
      }
      state.tiles = tiles;

      if (!state.isHovered) {
        state.mouseX = rect.width * 0.5;
        state.mouseY = rect.height * 0.5;
        state.targetMouseX = rect.width * 0.5;
        state.targetMouseY = rect.height * 0.5;
      }

      // Draw initial frame
      drawFrame(0);
    };

    const drawFrame = (dt) => {
      const { width, height, tiles } = state;
      if (width <= 0 || height <= 0 || tiles.length === 0) return;

      // Update hover progress and mouse coordinates
      if (dt > 0) {
        const targetHover = state.isHovered ? 1.0 : 0.0;
        state.hoverProgress += (targetHover - state.hoverProgress) * Math.min(dt * 14, 1);
        state.mouseX += (state.targetMouseX - state.mouseX) * Math.min(dt * 26, 1);
        state.mouseY += (state.targetMouseY - state.mouseY) * Math.min(dt * 26, 1);

        if (!state.isHovered && state.hoverProgress < 0.005) {
          state.hoverProgress = 0;
        }
      }

      const hoverProgress = state.hoverProgress;
      const mouseX = state.mouseX;
      const mouseY = state.mouseY;

      // Clear
      ctx.clearRect(0, 0, width, height);

      // Pill clipping mask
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

      // Base background color
      ctx.fillStyle = '#1748be';
      ctx.fillRect(0, 0, width, height);

      const tileSize = 7.5;
      const glowRadius = 82;
      const glowRadiusSq = glowRadius * glowRadius;

      // Draw cached tiles with zero allocation
      for (let i = 0; i < tiles.length; i++) {
        const tile = tiles[i];
        let r = tile.baseR;
        let g = tile.baseG;
        let b = tile.baseB;

        if (hoverProgress > 0) {
          const dx = tile.cx - mouseX;
          const dy = tile.cy - mouseY;
          const distSq = dx * dx + dy * dy;

          if (distSq < glowRadiusSq) {
            const dist = Math.sqrt(distSq);
            const normDist = dist / glowRadius;
            const glow = Math.pow(1 - normDist, 1.45) * hoverProgress;

            if (glow > 0.65) {
              const t = (glow - 0.65) / 0.35;
              r = Math.round(r + (255 - r) * 0.95 * t);
              g = Math.round(g + (255 - g) * 0.95 * t);
              b = Math.round(b + (255 - b) * 0.95 * t);
            } else if (glow > 0.3) {
              const t = (glow - 0.3) / 0.35;
              r = Math.round(r + (186 - r) * t);
              g = Math.round(g + (230 - g) * t);
              b = Math.round(b + (253 - blueShade(b)) * t);
            } else {
              const t = glow / 0.3;
              r = Math.round(r + (96 - r) * t);
              g = Math.round(g + (165 - g) * t);
              b = Math.round(b + (250 - b) * t);
            }
          }
        }

        ctx.fillStyle = `rgb(${r},${g},${b})`;
        if (ctx.roundRect) {
          ctx.beginPath();
          ctx.roundRect(tile.x, tile.y, tileSize, tileSize, 1.5);
          ctx.fill();
        } else {
          ctx.fillRect(tile.x, tile.y, tileSize, tileSize);
        }
      }

      function blueShade(val) { return val; }

      // Overlay silky smooth radial bloom when glowing
      if (hoverProgress > 0.01) {
        const bloom = ctx.createRadialGradient(mouseX, mouseY, 0, mouseX, mouseY, glowRadius * 1.1);
        bloom.addColorStop(0, `rgba(255, 255, 255, ${0.42 * hoverProgress})`);
        bloom.addColorStop(0.3, `rgba(186, 230, 253, ${0.28 * hoverProgress})`);
        bloom.addColorStop(0.65, `rgba(96, 165, 250, ${0.12 * hoverProgress})`);
        bloom.addColorStop(1, 'rgba(37, 99, 235, 0)');
        ctx.fillStyle = bloom;
        ctx.fillRect(0, 0, width, height);
      }

      // Top glass rim highlight
      const topGrad = ctx.createLinearGradient(0, 0, 0, height * 0.5);
      topGrad.addColorStop(0, 'rgba(255, 255, 255, 0.28)');
      topGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
      ctx.fillStyle = topGrad;
      ctx.fillRect(0, 0, width, height * 0.5);

      // Subtle stroke border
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
    };

    // Smart RAF Loop that pauses when idle
    let lastTime = performance.now();
    const loop = (time) => {
      if (!state.isVisible) {
        state.isRunning = false;
        return;
      }

      const dt = Math.max(0, Math.min((time - lastTime) / 1000, 0.1));
      lastTime = time;

      drawFrame(dt);

      // Check if we need to keep rendering
      const isMoving = Math.abs(state.targetMouseX - state.mouseX) > 0.1 || Math.abs(state.targetMouseY - state.mouseY) > 0.1;
      const isTransitioning = state.isHovered || state.hoverProgress > 0;

      if (isTransitioning || isMoving) {
        state.animationFrameId = requestAnimationFrame(loop);
      } else {
        // Stop the loop when fully settled in idle state!
        state.isRunning = false;
      }
    };

    const wakeLoop = () => {
      if (!state.isRunning && state.isVisible) {
        state.isRunning = true;
        lastTime = performance.now();
        state.animationFrameId = requestAnimationFrame(loop);
      }
    };

    state.wakeLoop = wakeLoop;

    updateSize();
    const resizeObserver = new ResizeObserver(updateSize);
    resizeObserver.observe(container);

    // Pause when off-screen
    const intersectionObserver = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        state.isVisible = entry.isIntersecting;
        if (state.isVisible && (state.isHovered || state.hoverProgress > 0)) {
          wakeLoop();
        }
      }
    }, { threshold: 0.1 });
    intersectionObserver.observe(container);

    return () => {
      if (state.animationFrameId) {
        cancelAnimationFrame(state.animationFrameId);
      }
      resizeObserver.disconnect();
      intersectionObserver.disconnect();
    };
  }, []);

  // Event handlers wake the loop on demand
  const handleMouseMove = (e) => {
    if (!containerRef.current) return;
    const rect = containerRef.current.getBoundingClientRect();
    const state = stateRef.current;
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;

    state.targetMouseX = x;
    state.targetMouseY = y;
    state.mouseX = x;
    state.mouseY = y;
    state.isHovered = true;
    state.wakeLoop?.();
  };

  const handleMouseEnter = (e) => {
    if (!containerRef.current) return;
    const rect = containerRef.current.getBoundingClientRect();
    const state = stateRef.current;
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;

    state.mouseX = x;
    state.mouseY = y;
    state.targetMouseX = x;
    state.targetMouseY = y;
    state.isHovered = true;
    state.wakeLoop?.();
  };

  const handleMouseLeave = () => {
    const state = stateRef.current;
    state.isHovered = false;
    state.wakeLoop?.();
  };

  const handleTouchMove = (e) => {
    if (!containerRef.current || !e.touches[0]) return;
    const rect = containerRef.current.getBoundingClientRect();
    const state = stateRef.current;
    const x = e.touches[0].clientX - rect.left;
    const y = e.touches[0].clientY - rect.top;

    state.targetMouseX = x;
    state.targetMouseY = y;
    state.mouseX = x;
    state.mouseY = y;
    state.isHovered = true;
    state.wakeLoop?.();
  };

  const handleTouchStart = (e) => {
    handleTouchMove(e);
  };

  const handleTouchEnd = () => {
    const state = stateRef.current;
    state.isHovered = false;
    state.wakeLoop?.();
  };

  const sizeConfig = {
    sm: {
      height: '40px',
      padding: '0 22px',
      fontSize: '14px',
      minWidth: '130px',
    },
    md: {
      height: '54px',
      padding: '0 34px',
      fontSize: '17px',
      minWidth: '210px',
    },
    lg: {
      height: '68px',
      padding: '0 52px',
      fontSize: '22px',
      minWidth: '280px',
    },
  }[size] || {
    height: '68px',
    padding: '0 52px',
    fontSize: '22px',
    minWidth: '280px',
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
