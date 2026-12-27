'use client';

import React, { useRef, useEffect } from 'react';

interface Star {
  x: number;
  y: number;
  size: number;
  baseOpacity: number;
  twinkleSpeed: number;
  twinklePhase: number;
}

export default function StarfieldCanvas() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let animationId: number;
    let stars: Star[] = [];

    // The sky never changes, and stretching a picture over the whole screen on
    // every frame would compete with the mic and pitch loops for the phone's
    // CPU. It is painted once here and blitted instead.
    const backdrop = document.createElement('canvas');
    const backdropCtx = backdrop.getContext('2d');

    const reduceMotion =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const resize = () => {
      // Match the backing store to the device's pixels so stars are not blurry
      // on a phone, but keep drawing in CSS pixels.
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(window.innerWidth * dpr);
      canvas.height = Math.floor(window.innerHeight * dpr);
      canvas.style.width = `${window.innerWidth}px`;
      canvas.style.height = `${window.innerHeight}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      generateStars();
      paintBackdrop();
      // Painted straight away rather than waiting on the next frame: rAF does
      // not fire while the tab is backgrounded, so the sky would otherwise come
      // back blank until the browser decides to animate again.
      renderOnce();
    };

    const generateStars = () => {
      const count = Math.floor((width() * height()) / 9000);
      stars = Array.from({ length: Math.min(count, 350) }, () => ({
        x: Math.random() * width(),
        y: Math.random() * height(),
        size: Math.random() * 2.2 + 0.3,
        baseOpacity: Math.random() * 0.7 + 0.15,
        twinkleSpeed: Math.random() * 0.008 + 0.002,
        twinklePhase: Math.random() * Math.PI * 2,
      }));
    };

    const width = () => canvas.clientWidth || window.innerWidth;
    const height = () => canvas.clientHeight || window.innerHeight;

    const paintBackdrop = () => {
      if (!backdropCtx) return;
      backdrop.width = canvas.width;
      backdrop.height = canvas.height;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      backdropCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
      backdropCtx.clearRect(0, 0, width(), height());
      drawSky(backdropCtx);
    };

    // The Milky Way. Until it has arrived there are only the stars.
    const milky = new Image();
    let arrived = false;
    const drawSky = (ctx: CanvasRenderingContext2D) => {
      if (!arrived) return;
      const side = Math.max(width(), height());
      ctx.drawImage(milky, (width() - side) * 0.62, 0, side, side);
    };

    const drawStars = (t: number) => {
      for (const star of stars) {
        const twinkle = Math.sin(t * star.twinkleSpeed + star.twinklePhase);
        const opacity = star.baseOpacity * (0.6 + 0.4 * twinkle);
        ctx.beginPath();
        ctx.arc(star.x, star.y, star.size, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(240, 246, 252, ${Math.max(0.05, opacity)})`;
        ctx.fill();

        // Bright stars get a subtle glow
        if (star.size > 1.5) {
          ctx.beginPath();
          ctx.arc(star.x, star.y, star.size * 3, 0, Math.PI * 2);
          ctx.fillStyle = `rgba(200, 220, 255, ${Math.max(0.01, opacity * 0.12)})`;
          ctx.fill();
        }
      }
    };

    const renderOnce = (t = 0) => {
      // A window with no size (a hidden tab, a 0x0 frame) has nothing to paint,
      // and drawImage throws on a 0x0 source - which surfaced as an uncaught
      // error on every page load.
      if (canvas.width === 0 || canvas.height === 0) return;
      ctx.clearRect(0, 0, width(), height());
      if (backdropCtx) {
        ctx.drawImage(backdrop, 0, 0, width(), height());
      } else {
        drawSky(ctx);
      }
      drawStars(t);
    };

    const animate = (t: number) => {
      animationId = requestAnimationFrame(animate);
      if ((window as any).pauseStarfield) return; // Optimize CPU by pausing during heavy mini-games
      renderOnce(t);
    };

    milky.onload = () => {
      arrived = true;
      paintBackdrop();
      renderOnce();
    };
    milky.src = '/space/night.webp';
    resize();
    window.addEventListener('resize', resize);

    // Someone who has asked for less motion gets the same sky, just without the
    // twinkle — resize() has already drawn it.
    if (!reduceMotion) animationId = requestAnimationFrame(animate);

    return () => {
      milky.onload = null;
      cancelAnimationFrame(animationId);
      window.removeEventListener('resize', resize);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      className="fixed inset-0 pointer-events-none"
      // Behind everything: it is a whole picture now, not a few see-through stars.
      style={{ zIndex: -1 }}
      aria-hidden="true"
    />
  );
}
