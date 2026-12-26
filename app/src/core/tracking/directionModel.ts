/**
 * MODEL, NOT A MEASUREMENT.
 *
 * The four LDRs stand still. How far the light has moved to one side is therefore
 * read from the size of the imbalance alone: no imbalance means straight ahead,
 * and FULL_SCALE_IMBALANCE or more means the end of the virtual range. Everything
 * between is proportional.
 *
 *   angle = neutral + imbalance x sensitivity / FULL_SCALE_IMBALANCE x range
 *
 * The same imbalance always gives the same angle, so a persistent imbalance ends
 * at a fixed orientation. Real LDRs are not linear and also see diffuse light, so
 * the angle is good for showing a direction and for nothing more precise.
 */
export const FULL_SCALE_IMBALANCE = 0.6;

type Range = readonly [min: number, max: number];

export function angleForImbalance(imbalance: number, neutral: number, [min, max]: Range, sensitivity = 1): number {
  const share = Math.min(1, Math.max(-1, (imbalance * sensitivity) / FULL_SCALE_IMBALANCE));
  return neutral + share * (share > 0 ? max - neutral : neutral - min);
}

/** The inverse at sensitivity 1. Only the simulated sun uses it, to create readings for a known position. */
export function imbalanceForAngle(angle: number, neutral: number, [min, max]: Range): number {
  const share = angle > neutral ? (angle - neutral) / (max - neutral) : (angle - neutral) / (neutral - min);
  return Math.min(1, Math.max(-1, share)) * FULL_SCALE_IMBALANCE;
}
