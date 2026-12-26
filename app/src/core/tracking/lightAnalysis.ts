import { LDR_MAX, LDR_MIN, type LdrReadings } from '../protocol/schema';

/**
 * Mathematics for four stationary LDRs. The ESP32 only publishes raw readings;
 * everything here runs in the browser. contracts/fixtures/tracking-v1.json pins
 * the behaviour.
 *
 * Directions follow the sensor labels:
 *   horizontal > 0  the right sensors (LDR 2 and LDR 4) are brighter
 *   vertical   > 0  the top sensors (LDR 1 and LDR 2) are brighter
 * Which way the virtual panels turn for "right" depends on the side the labels
 * were read from. That belongs to the motion, see `sensorView` in virtualPose.ts.
 *
 * An imbalance is a relative error. It is not an absolute sun angle and not a
 * measurement of irradiance.
 */
export type Quad = readonly [number, number, number, number];

export interface TrackingConfig {
  calibration: {
    /** Raw reading of each sensor in darkness. */
    dark: Quad;
    /** Raw reading of each sensor under one common reference light. May be lower than `dark`. */
    reference: Quad;
    /** True only when both rows were recorded with the real sensors. */
    verified: boolean;
  };
  /** -1 flips an axis when the sensors are mounted mirrored. */
  sign: { h: 1 | -1; v: 1 | -1 };
  /** An axis becomes active above `release` and rests at or below `hold`. */
  deadband: { hold: number; release: number };
  /** Limits on the mean normalised light level. */
  lowLight: { enter: number; exit: number };
  /** Counts from the bright end of the ADC range that already count as saturated. */
  saturationMargin: number;
}

/** Neutral starting values. They are placeholders, not measurements of the real sensors. */
export const DEFAULT_TRACKING_CONFIG: TrackingConfig = {
  calibration: {
    dark: [LDR_MIN, LDR_MIN, LDR_MIN, LDR_MIN],
    reference: [LDR_MAX, LDR_MAX, LDR_MAX, LDR_MAX],
    verified: false,
  },
  sign: { h: 1, v: 1 },
  deadband: { hold: 0.03, release: 0.06 },
  lowLight: { enter: 0.04, exit: 0.06 },
  saturationMargin: 8,
};

/** Memory needed for hysteresis. Pass the previous result's `state` back in. */
export interface TrackingState {
  activeH: boolean;
  activeV: boolean;
  lowLight: boolean;
}

export const INITIAL_TRACKING_STATE: TrackingState = { activeH: false, activeV: false, lowLight: false };

export type LightQuality = 'OK' | 'LOW_LIGHT' | 'SATURATED' | 'INVALID';

export interface LightAnalysis {
  quality: LightQuality;
  /** Calibrated level per sensor, 0 to 1.2, or null for an unusable reading. */
  normalized: [number | null, number | null, number | null, number | null];
  /** Indexes of sensors at the bright end of the ADC range. */
  saturated: number[];
  averages: { left: number; right: number; top: number; bottom: number; all: number } | null;
  /** Normalised imbalance, -1 to 1. Null whenever no trustworthy direction exists. */
  error: { h: number; v: number } | null;
  state: TrackingState;
}

const NORMALIZED_MAX = 1.2;
const EPSILON = 1e-6;

const isValidReading = (value: number | null): value is number =>
  value !== null && Number.isInteger(value) && value >= LDR_MIN && value <= LDR_MAX;

const mean = (a: number, b: number): number => (a + b) / 2;

function normalizeReading(raw: number, dark: number, reference: number): number | null {
  const span = reference - dark;
  if (span === 0) return null;
  return Math.min(NORMALIZED_MAX, Math.max(0, (raw - dark) / span));
}

function isSaturated(raw: number, dark: number, reference: number, margin: number): boolean {
  return reference > dark ? raw >= LDR_MAX - margin : raw <= LDR_MIN + margin;
}

const imbalance = (positive: number, negative: number): number =>
  (positive - negative) / Math.max(positive + negative, EPSILON);

function isActive(error: number, wasActive: boolean, { hold, release }: TrackingConfig['deadband']): boolean {
  return Math.abs(error) > (wasActive ? hold : release);
}

export function analyzeLight(
  readings: LdrReadings,
  config: TrackingConfig = DEFAULT_TRACKING_CONFIG,
  previous: TrackingState = INITIAL_TRACKING_STATE,
): LightAnalysis {
  const { dark, reference } = config.calibration;
  const normalized = readings.map((raw, i) =>
    isValidReading(raw) ? normalizeReading(raw, dark[i] as number, reference[i] as number) : null,
  ) as LightAnalysis['normalized'];
  const saturated = readings.flatMap((raw, i) =>
    isValidReading(raw) && isSaturated(raw, dark[i] as number, reference[i] as number, config.saturationMargin) ? [i] : [],
  );

  const [tl, tr, bl, br] = normalized;
  if (tl === null || tr === null || bl === null || br === null) {
    // Three sensors cannot separate "one is broken" from "light moved", so hold.
    return {
      quality: 'INVALID',
      normalized,
      saturated,
      averages: null,
      error: null,
      state: { ...INITIAL_TRACKING_STATE, lowLight: previous.lowLight },
    };
  }

  const averages = {
    left: mean(tl, bl),
    right: mean(tr, br),
    top: mean(tl, tr),
    bottom: mean(bl, br),
    all: (tl + tr + bl + br) / 4,
  };
  const lowLight = averages.all < (previous.lowLight ? config.lowLight.exit : config.lowLight.enter);

  if (lowLight || saturated.length === readings.length) {
    // In the dark, or with every sensor clipped, all channels look equal.
    // That is missing information, not even light.
    return {
      quality: lowLight ? 'LOW_LIGHT' : 'SATURATED',
      normalized,
      saturated,
      averages,
      error: null,
      state: { ...INITIAL_TRACKING_STATE, lowLight },
    };
  }

  const error = {
    h: config.sign.h * imbalance(averages.right, averages.left),
    v: config.sign.v * imbalance(averages.top, averages.bottom),
  };
  return {
    quality: 'OK',
    normalized,
    saturated,
    averages,
    error,
    state: {
      activeH: isActive(error.h, previous.activeH, config.deadband),
      activeV: isActive(error.v, previous.activeV, config.deadband),
      lowLight,
    },
  };
}
