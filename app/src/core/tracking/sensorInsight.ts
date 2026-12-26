import type { LdrReadings } from '../protocol/schema';

/** How far each sensor is above or below the mean of all four, as a share. Null without four readings. */
export function sensorDeviation(ldr: LdrReadings): [number, number, number, number] | null {
  if (ldr.some((value) => value === null)) return null;
  const values = ldr as [number, number, number, number];
  const mean = values.reduce((sum, value) => sum + value, 0) / values.length;
  return (mean === 0 ? [0, 0, 0, 0] : values.map((value) => value / mean - 1)) as [number, number, number, number];
}

export interface Outlier {
  index: number;
  kind: 'covered' | 'lit';
}

/** One reading that is far away from three similar ones: a covered sensor, or a light held to one sensor. */
const COVERED_BELOW = 0.6;
const LIT_ABOVE = 1.5;
const SIMILAR_WITHIN = 0.25;
/** Tighter, because one light from the corner also makes one sensor the brightest. It then shades the opposite one. */
const SIMILAR_BESIDE_LIT = 0.15;

export function findOutlier(ldr: LdrReadings): Outlier | null {
  if (ldr.some((value) => value === null)) return null;
  const values = ldr as [number, number, number, number];
  for (const [index, value] of values.entries()) {
    const others = values.filter((_, i) => i !== index);
    const mean = others.reduce((sum, other) => sum + other, 0) / others.length;
    const similar = (share: number) => others.every((other) => Math.abs(other / mean - 1) <= share);
    if (mean < 40) continue;
    if (value < mean * COVERED_BELOW && similar(SIMILAR_WITHIN)) return { index, kind: 'covered' };
    if (value > mean * LIT_ABOVE && similar(SIMILAR_BESIDE_LIT)) return { index, kind: 'lit' };
  }
  return null;
}
