'use client';

import React, { useEffect, useRef, useState } from 'react';

interface TubesBackgroundProps {
  children?: React.ReactNode;
  className?: string;
  enableClickInteraction?: boolean;
  style?: React.CSSProperties;
}

const PALETTES = [
  ['#ffe17c', '#279b6e', '#b7c6c2'],
  ['#ffe17c', '#f59e0b', '#ffffff'],
  ['#53bc28', '#ffe17c', '#60aed5'],
  ['#ffe17c', '#fb7185', '#b7c6c2'],
];

/**
 * Interactive 3D Tubes background adapted from threejs-components TubesCursor.
 * Integrates CleanSpot's charcoal/gold/sage palette with a resilient Canvas 2D interactive fallback.
 */
export function TubesBackground({
  children,
  className,
  enableClickInteraction = true,
  style,
}: TubesBackgroundProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const tubesRef = useRef<{ tubes?: { setColors?: (c: string[]) => void; setLightsColors?: (c: string[]) => void } } | null>(null);
  const [fallbackActive, setFallbackActive] = useState(false);
  const fallbackPaletteIdx = useRef(0);

  useEffect(() => {
    let mounted = true;
    let rafId = 0;

    const startCanvas2DFallback = () => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      setFallbackActive(true);

      const resize = () => {
        const rect = canvas.parentElement?.getBoundingClientRect();
        canvas.width = Math.max(300, Math.floor(rect?.width ?? window.innerWidth));
        canvas.height = Math.max(300, Math.floor(rect?.height ?? 500));
      };
      resize();
      window.addEventListener('resize', resize);

      let mouseX = canvas.width * 0.5;
      let mouseY = canvas.height * 0.5;
      const points = Array.from({ length: 18 }, (_, i) => ({
        x: mouseX + i * 2,
        y: mouseY,
      }));

      const onMove = (e: PointerEvent) => {
        const rect = canvas.getBoundingClientRect();
        mouseX = e.clientX - rect.left;
        mouseY = e.clientY - rect.top;
      };
      canvas.parentElement?.addEventListener('pointermove', onMove);

      const tick = (t: number) => {
        if (!mounted) return;
        ctx.fillStyle = 'rgba(23, 30, 25, 0.18)';
        ctx.fillRect(0, 0, canvas.width, canvas.height);

        const targetX = mouseX + Math.sin(t * 0.0018) * 38;
        const targetY = mouseY + Math.cos(t * 0.0014) * 26;
        points[0]!.x += (targetX - points[0]!.x) * 0.16;
        points[0]!.y += (targetY - points[0]!.y) * 0.16;

        for (let i = 1; i < points.length; i++) {
          points[i]!.x += (points[i - 1]!.x - points[i]!.x) * 0.28;
          points[i]!.y += (points[i - 1]!.y - points[i]!.y) * 0.28;
        }

        const colors = PALETTES[fallbackPaletteIdx.current % PALETTES.length]!;
        colors.forEach((col, strand) => {
          ctx.beginPath();
          const offset = (strand - 1) * 18;
          ctx.moveTo(points[0]!.x + offset, points[0]!.y - offset * 0.5);
          for (let i = 1; i < points.length; i++) {
            const wave = Math.sin(t * 0.003 + i * 0.45 + strand) * 14;
            ctx.lineTo(points[i]!.x + offset + wave, points[i]!.y - offset * 0.5 + wave * 0.4);
          }
          ctx.strokeStyle = col;
          ctx.lineWidth = 6 - strand;
          ctx.shadowColor = col;
          ctx.shadowBlur = 18;
          ctx.lineCap = 'round';
          ctx.stroke();
        });

        rafId = requestAnimationFrame(tick);
      };
      rafId = requestAnimationFrame(tick);

      return () => {
        window.removeEventListener('resize', resize);
        canvas.parentElement?.removeEventListener('pointermove', onMove);
        cancelAnimationFrame(rafId);
      };
    };

    let cleanupFallback: (() => void) | undefined;

    const initTubes = async () => {
      if (!canvasRef.current) return;
      try {
        const remoteImport = new Function('u', 'return import(u)') as (u: string) => Promise<{
          default?: (canvas: HTMLCanvasElement, cfg: unknown) => {
            tubes?: { setColors?: (c: string[]) => void; setLightsColors?: (c: string[]) => void };
          };
        }>;
        const mod = await remoteImport(
          'https://cdn.jsdelivr.net/npm/threejs-components@0.0.19/build/cursors/tubes1.min.js',
        );
        if (!mounted || !canvasRef.current || !mod.default) {
          cleanupFallback = startCanvas2DFallback();
          return;
        }
        const app = mod.default(canvasRef.current, {
          tubes: {
            colors: ['#ffe17c', '#279b6e', '#b7c6c2'],
            lights: {
              intensity: 200,
              colors: ['#ffe17c', '#ffffff', '#279b6e', '#b7c6c2'],
            },
          },
        });
        tubesRef.current = app;
      } catch {
        if (mounted) cleanupFallback = startCanvas2DFallback();
      }
    };

    void initTubes();

    return () => {
      mounted = false;
      cleanupFallback?.();
    };
  }, []);

  const handleClick = () => {
    if (!enableClickInteraction) return;
    fallbackPaletteIdx.current += 1;
    if (tubesRef.current?.tubes) {
      const palette = PALETTES[fallbackPaletteIdx.current % PALETTES.length]!;
      tubesRef.current.tubes.setColors?.(palette);
      tubesRef.current.tubes.setLightsColors?.([...palette, '#ffffff']);
    }
  };

  return (
    <div
      onClick={handleClick}
      className={className}
      data-fallback={fallbackActive ? 'canvas2d' : 'webgl3d'}
      style={{
        position: 'relative',
        width: '100%',
        minHeight: 480,
        overflow: 'hidden',
        background: '#171e19',
        borderRadius: 24,
        border: '1px solid rgba(183,198,194,0.16)',
        ...style,
      }}
    >
      <canvas
        ref={canvasRef}
        style={{
          position: 'absolute',
          inset: 0,
          width: '100%',
          height: '100%',
          display: 'block',
          touchAction: 'none',
        }}
      />
      <div style={{ position: 'relative', zIndex: 2, width: '100%', height: '100%', pointerEvents: 'none' }}>
        {children}
      </div>
    </div>
  );
}
