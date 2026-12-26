import { useRef, useState } from 'react';
import { prefersReducedMotion, useFrameLoop } from './motion';

/** Share of the remaining distance per second, as an exponential rate. */
const RATE = 14;
/** Close enough to count as arrived, so the last digit is the one of the value itself. */
const ARRIVED = 0.001;

/**
 * Glides to a new value and writes it into the page directly. Meant for values
 * derived from the readings. Raw sensor readings are shown as they arrive.
 */
export function AnimatedNumber({ value, format }: { value: number | null; format: (value: number) => string }) {
  const element = useRef<HTMLSpanElement>(null);
  const shown = useRef(value);
  const [first] = useState(() => (value === null ? '—' : format(value)));
  const written = useRef(first);

  useFrameLoop((delta) => {
    const from = shown.current;
    if (value === null || from === null || prefersReducedMotion() || Math.abs(value - from) < ARRIVED) shown.current = value;
    else shown.current = from + (value - from) * (1 - Math.exp(-RATE * delta));
    const text = shown.current === null ? '—' : format(shown.current);
    if (text === written.current || !element.current) return;
    written.current = text;
    element.current.textContent = text;
  });

  return <span ref={element}>{first}</span>;
}
