import { useEffect, useRef } from 'react';
import type { ControllerTelemetry } from '../types/controller';

interface VirtualCursorOverlayProps {
  enabled: boolean;
  cameraActive: boolean;
  telemetryRef: React.RefObject<ControllerTelemetry>;
}

/**
 * Butter-smooth 60-120fps compositor-only (transform: translate3d) virtual cursor
 * driven by hand pointer / face assist with instant pinch click & OPEN_PALM freeze.
 */
export function VirtualCursorOverlay({
  enabled,
  cameraActive,
  telemetryRef,
}: VirtualCursorOverlayProps) {
  const cursorElRef = useRef<HTMLDivElement | null>(null);
  const ringElRef = useRef<HTMLDivElement | null>(null);
  const labelElRef = useRef<HTMLSpanElement | null>(null);
  const rippleElRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!enabled || !cameraActive) return;

    let rafId = 0;
    let curX = window.innerWidth * 0.5;
    let curY = window.innerHeight * 0.5;
    let lastTs = performance.now();
    let prevClicking = false;
    let lastClickMs = 0;

    const tick = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTs) / 1000));
      lastTs = now;

      const tel = telemetryRef.current;
      const el = cursorElRef.current;
      const ring = ringElRef.current;
      const label = labelElRef.current;
      const ripple = rippleElRef.current;

      if (tel && el && ring && label) {
        const c = tel.cursor;
        if (!c.active) {
          el.style.opacity = '0';
        } else {
          el.style.opacity = '1';

          if (!c.frozen) {
            const targetX = c.x * window.innerWidth;
            const targetY = c.y * window.innerHeight;
            // Frame-rate independent exponential spring interpolation
            const k = 1 - Math.exp(-dt * 34);
            curX += (targetX - curX) * k;
            curY += (targetY - curY) * k;
          }

          el.style.transform = `translate3d(${curX.toFixed(1)}px, ${curY.toFixed(1)}px, 0)`;

          if (c.frozen) {
            ring.style.borderColor = '#f43f5e';
            ring.style.backgroundColor = 'rgba(244, 63, 94, 0.18)';
            ring.style.transform = 'translate(-50%, -50%) scale(1.15)';
            label.textContent = 'STOP';
            label.style.color = '#fda4af';
          } else if (c.clicking) {
            ring.style.borderColor = '#34d399';
            ring.style.backgroundColor = 'rgba(52, 211, 153, 0.28)';
            ring.style.transform = 'translate(-50%, -50%) scale(0.82)';
            label.textContent = 'CLICK';
            label.style.color = '#6ee7b7';
          } else if (c.rightClicking) {
            ring.style.borderColor = '#fbbf24';
            ring.style.backgroundColor = 'rgba(251, 191, 36, 0.24)';
            ring.style.transform = 'translate(-50%, -50%) scale(0.9)';
            label.textContent = 'R-CLICK';
            label.style.color = '#fde68a';
          } else {
            ring.style.borderColor = '#38bdf8';
            ring.style.backgroundColor = 'rgba(56, 189, 248, 0.14)';
            ring.style.transform = 'translate(-50%, -50%) scale(1)';
            label.textContent = '';
          }

          // Edge-triggered zero-delay click on UI buttons under the smooth cursor
          if (c.clicking && !prevClicking && !c.frozen && now - lastClickMs > 260) {
            lastClickMs = now;
            if (ripple) {
              ripple.animate(
                [
                  { transform: 'translate(-50%, -50%) scale(0.5)', opacity: 0.9 },
                  { transform: 'translate(-50%, -50%) scale(2.4)', opacity: 0 },
                ],
                { duration: 280, easing: 'cubic-bezier(0.16, 1, 0.3, 1)' }
              );
            }
            const target = document.elementFromPoint(curX, curY) as HTMLElement | null;
            if (target) {
              const clickable = target.closest('button, a, input, select, [role="button"]') as HTMLElement | null;
              if (clickable && typeof clickable.click === 'function') {
                clickable.click();
              }
            }
          }
          prevClicking = c.clicking;
        }
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [cameraActive, enabled, telemetryRef]);

  if (!enabled || !cameraActive) return null;

  return (
    <div
      ref={cursorElRef}
      aria-hidden="true"
      className="pointer-events-none fixed left-0 top-0 z-50 opacity-0 will-change-transform"
    >
      <div
        ref={rippleElRef}
        className="absolute left-0 top-0 h-8 w-8 rounded-full border-2 border-emerald-400 opacity-0"
      />
      <div
        ref={ringElRef}
        className="absolute left-0 top-0 flex h-8 w-8 items-center justify-center rounded-full border-2 border-sky-400 bg-sky-400/15 shadow-[0_0_18px_rgba(56,189,248,0.45)] backdrop-blur-[2px] transition-[transform,border-color,background-color] duration-100"
      >
        <div className="h-1.5 w-1.5 rounded-full bg-white" />
      </div>
      <span
        ref={labelElRef}
        className="absolute left-5 top-3 font-mono text-[10px] font-bold tracking-wide drop-shadow"
      />
    </div>
  );
}
