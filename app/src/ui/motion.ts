import { useEffect, useRef } from 'react';

const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

export const prefersReducedMotion = (): boolean => reducedMotion.matches;

type FrameCallback = (deltaSeconds: number, now: number) => void;

const callbacks = new Set<FrameCallback>();
let last = 0;
let running = 0;

/** One shared animation frame for all instruments of the dashboard. */
function tick(now: number): void {
  const delta = Math.min(0.1, (now - last) / 1000);
  last = now;
  for (const callback of callbacks) callback(delta, now);
  running = callbacks.size > 0 ? requestAnimationFrame(tick) : 0;
}

/** Runs on every frame and changes the page directly, without rendering React components again. */
export function useFrameLoop(callback: FrameCallback): void {
  const latest = useRef(callback);
  useEffect(() => {
    latest.current = callback;
  });
  useEffect(() => {
    const run: FrameCallback = (delta, now) => latest.current(delta, now);
    callbacks.add(run);
    if (running === 0) {
      last = performance.now();
      running = requestAnimationFrame(tick);
    }
    return () => {
      callbacks.delete(run);
    };
  }, []);
}
