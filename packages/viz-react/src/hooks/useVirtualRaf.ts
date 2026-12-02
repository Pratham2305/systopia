import { useEffect, useRef } from 'react';

export interface UseVirtualRafOptions {
  running: boolean;
  speed: number;
  reducedMotion: boolean;
  onTick: (deltaMs: number) => void;
}

/**
 * Single requestAnimationFrame loop per simulation player.
 * - Caps raw dt to 50ms so background tabs never cause giant simulation jumps.
 * - Pauses automatically when document.visibilityState !== 'visible'.
 * - Under prefers-reduced-motion, steps discretely at ~650ms intervals rather than continuous 60fps motion.
 */
export function useVirtualRaf({
  running,
  speed,
  reducedMotion,
  onTick,
}: UseVirtualRafOptions): void {
  const onTickRef = useRef(onTick);
  onTickRef.current = onTick;

  useEffect(() => {
    if (!running || typeof window === 'undefined') return;

    if (reducedMotion) {
      const timer = window.setInterval(() => {
        if (document.visibilityState === 'visible') {
          onTickRef.current(Math.round(350 * speed));
        }
      }, 650);
      return () => {
        window.clearInterval(timer);
      };
    }

    let rafId = 0;
    let lastTs: number | null = null;
    let disposed = false;

    const frame = (ts: number) => {
      if (disposed) return;
      if (document.visibilityState !== 'visible') {
        lastTs = null;
      } else if (lastTs === null) {
        lastTs = ts;
      } else {
        const rawDt = Math.min(50, Math.max(0, ts - lastTs));
        lastTs = ts;
        if (rawDt > 0) {
          onTickRef.current(rawDt * speed);
        }
      }
      rafId = window.requestAnimationFrame(frame);
    };

    const onVisibility = () => {
      if (document.visibilityState !== 'visible') {
        lastTs = null;
      }
    };

    document.addEventListener('visibilitychange', onVisibility);
    rafId = window.requestAnimationFrame(frame);

    return () => {
      disposed = true;
      window.cancelAnimationFrame(rafId);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [running, speed, reducedMotion]);
}
