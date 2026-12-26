import { LDR_MAX, LDR_MIN } from '../core/protocol/schema';

export const SCENARIOS = [
  { id: 'day', label: 'Sunrise to sunset', short: 'Full day', hint: 'The sun rises in the virtual east, passes the south and sets in the west. Then a short night.' },
  { id: 'sun', label: 'Moving light', short: 'Moving light', hint: 'A light circles the farm, or stays where you put it.' },
  { id: 'clouds', label: 'Passing clouds', short: 'Clouds', hint: 'Clouds dim all four sensors. The direction stays.' },
  { id: 'shading', label: 'Partial shading', short: 'Shading', hint: 'A shadow edge crosses the sensors. The farm turns to the brighter side.' },
  { id: 'obstruction', label: 'One sensor covered', short: 'Covered LDR', hint: 'One covered sensor misleads the farm, although the light stands still.' },
  { id: 'low-light', label: 'Low light', short: 'Low light', hint: 'Too dark to find a direction. The farm holds its orientation.' },
  { id: 'saturation', label: 'Sensor saturation', short: 'Saturation', hint: 'All sensors sit at the top of the ADC range. This is not alignment.' },
  { id: 'connection-loss', label: 'Connection loss', short: 'Link loss', hint: 'Data stops, the link drops, then recovers. Repeats every 16 seconds.' },
  { id: 'balanced', label: 'Balanced illumination', short: 'Balanced', hint: 'All four sensors see the same light.' },
  { id: 'left', label: 'Light from left', short: 'Left', hint: 'LDR 01 and LDR 03 are brighter.' },
  { id: 'right', label: 'Light from right', short: 'Right', hint: 'LDR 02 and LDR 04 are brighter.' },
  { id: 'above', label: 'Light from above', short: 'Above', hint: 'LDR 01 and LDR 02 are brighter.' },
  { id: 'below', label: 'Light from below', short: 'Below', hint: 'LDR 03 and LDR 04 are brighter.' },
] as const;

export type ScenarioId = (typeof SCENARIOS)[number]['id'];

/** Scenarios with a simulated sun at a known position, see virtualSun.ts. */
const SUN_SCENARIOS = ['day', 'sun', 'clouds', 'shading', 'obstruction'] as const;
export type SunScenarioId = (typeof SUN_SCENARIOS)[number];
export const hasSun = (id: ScenarioId): id is SunScenarioId => (SUN_SCENARIOS as readonly ScenarioId[]).includes(id);

/** Scenarios with fixed light levels. */
export type FixedScenarioId = Exclude<ScenarioId, SunScenarioId>;

export type Reading4 = [number, number, number, number];

/** Mean level per channel (TL, TR, BL, BR) in ADC counts. Chosen for display, not measured. */
const BASE: Record<FixedScenarioId, Reading4> = {
  balanced: [640, 640, 640, 640],
  left: [780, 420, 780, 420],
  right: [420, 780, 420, 780],
  above: [780, 780, 420, 420],
  below: [420, 420, 780, 780],
  'low-light': [14, 14, 14, 14],
  saturation: [1021, 1021, 1021, 1021],
  'connection-loss': [640, 640, 640, 640],
};
const NOISE_COUNTS: Partial<Record<ScenarioId, number>> = { 'low-light': 3, saturation: 2 };
const DEFAULT_NOISE = 5;
/** Slow common brightness change. It is a factor, so it does not alter the imbalance. */
const DRIFT = 0.06;
/** Clipped sensors cannot follow a brightness change. */
const WITHOUT_DRIFT: ReadonlySet<ScenarioId> = new Set(['saturation']);

/** Small deterministic hash (mulberry32 finaliser), 0 to 1. */
export function noise(seed: number): number {
  let t = (seed + 0x6d2b79f5) | 0;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

/** Readings for one tick. The same scenario, tick and seed always give the same result. */
export function scenarioReadings(scenario: FixedScenarioId, tick: number, tickMs: number, seed = 1): Reading4 {
  const drift = WITHOUT_DRIFT.has(scenario) ? 1 : 1 + DRIFT * Math.sin((2 * Math.PI * tick * tickMs) / 12_000);
  const amplitude = NOISE_COUNTS[scenario] ?? DEFAULT_NOISE;
  return BASE[scenario].map((base, channel) => {
    const jitter = (noise(seed * 7919 + tick * 4 + channel) * 2 - 1) * amplitude;
    return Math.min(LDR_MAX, Math.max(LDR_MIN, Math.round(base * drift + jitter)));
  }) as Reading4;
}

const smoothstep = (from: number, to: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - from) / (to - from)));
  return t * t * (3 - 2 * t);
};

/** Clouds of one 26 s cycle: when they arrive, how long they stay and how much light they take away. */
const CLOUDS = [{ from: 3, to: 9, depth: 0.7 }, { from: 11.5, to: 14, depth: 0.4 }, { from: 16.5, to: 23, depth: 0.82 }] as const;
const CLOUD_EDGE_SECONDS = 1.4;

/** Share of the sunlight that gets through the clouds, 0 to 1. The same for all sensors. */
export function cloudLight(seconds: number): number {
  const time = seconds % 26;
  return CLOUDS.reduce((light, { from, to, depth }) => light * (1 - depth * smoothstep(from, from + CLOUD_EDGE_SECONDS, time) * (1 - smoothstep(to - CLOUD_EDGE_SECONDS, to, time))), 1);
}

const SHADE = 0.62;
const COVERED = 0.1;

/**
 * Share of the light that reaches each sensor. A shadow edge covers the left
 * sensors first, then all four, and leaves on the right after 24 seconds.
 */
export function sensorLight(scenario: SunScenarioId, seconds: number, coveredSensor: number): Reading4 {
  if (scenario === 'obstruction') return [0, 1, 2, 3].map((channel) => (channel === coveredSensor ? COVERED : 1)) as Reading4;
  if (scenario !== 'shading') return [1, 1, 1, 1];
  const time = seconds % 24;
  const shaded = (from: number, to: number) => 1 - (1 - SHADE) * smoothstep(from, from + 1, time) * (1 - smoothstep(to, to + 1, time));
  const [left, right] = [shaded(2, 13), shaded(8, 19)];
  return [left, right, left, right];
}

export type SimulatedLink = 'sending' | 'silent' | 'down';

/** Repeating 16 s cycle of the connection loss scenario. */
export function scenarioLink(scenario: ScenarioId, elapsedMs: number): SimulatedLink {
  if (scenario !== 'connection-loss') return 'sending';
  const phase = elapsedMs % 16_000;
  if (phase < 5_000) return 'sending';
  if (phase < 9_000) return 'silent';
  if (phase < 13_000) return 'down';
  return 'sending';
}
