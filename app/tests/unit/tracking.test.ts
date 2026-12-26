import { describe, expect, it } from 'vitest';
import fixtures from '../../../contracts/fixtures/tracking-v1.json';
import type { LdrReadings } from '../../src/core/protocol/schema';
import { INITIAL_TRACKING_STATE, analyzeLight, type TrackingConfig } from '../../src/core/tracking/lightAnalysis';
import { FULL_SCALE_IMBALANCE, angleForImbalance, imbalanceForAngle } from '../../src/core/tracking/directionModel';
import { DEFAULT_MOTION_CONFIG, estimateLight, stepTowards, type VirtualPose } from '../../src/core/tracking/virtualPose';
import { findOutlier, sensorDeviation } from '../../src/core/tracking/sensorInsight';

describe('light analysis, fixed examples', () => {
  it.each(fixtures.cases)('$name', ({ config, steps }) => {
    let state = INITIAL_TRACKING_STATE;
    for (const { ldr, expect: expected } of steps) {
      const result = analyzeLight(ldr as LdrReadings, config as unknown as TrackingConfig, state);
      expect(result.quality).toBe(expected.quality);
      expect(result.saturated).toEqual(expected.saturated);
      expect(result.state).toEqual(expected.state);
      if (expected.error === null) {
        expect(result.error).toBeNull();
      } else {
        expect(Math.abs((result.error?.h ?? NaN) - expected.error.h)).toBeLessThanOrEqual(fixtures.tolerance);
        expect(Math.abs((result.error?.v ?? NaN) - expected.error.v)).toBeLessThanOrEqual(fixtures.tolerance);
      }
      state = result.state;
    }
  });

  it('treats equal calibration points as unusable instead of dividing by zero', () => {
    const config = structuredClone(fixtures.cases[0]?.config) as unknown as TrackingConfig;
    const broken = { ...config, calibration: { ...config.calibration, dark: [0, 500, 0, 0], reference: [1023, 500, 1023, 1023] } } as TrackingConfig;
    expect(analyzeLight([500, 500, 500, 500], broken).quality).toBe('INVALID');
  });
});

describe('direction model', () => {
  const RANGE = [-90, 90] as const;

  it('is neutral without imbalance, proportional in between and bounded', () => {
    expect(angleForImbalance(0, 0, RANGE)).toBe(0);
    expect(angleForImbalance(FULL_SCALE_IMBALANCE / 2, 0, RANGE)).toBeCloseTo(45, 9);
    expect(angleForImbalance(-FULL_SCALE_IMBALANCE / 2, 0, RANGE)).toBeCloseTo(-45, 9);
    for (const extreme of [FULL_SCALE_IMBALANCE, 1, 50]) {
      expect(angleForImbalance(extreme, 0, RANGE)).toBe(90);
      expect(angleForImbalance(-extreme, 0, RANGE)).toBe(-90);
    }
  });

  it('uses the whole range on both sides of an uncentred start', () => {
    expect(angleForImbalance(1, 48, [5, 85])).toBe(85);
    expect(angleForImbalance(-1, 48, [5, 85])).toBe(5);
  });

  it('reaches further with a higher sensitivity', () => {
    expect(angleForImbalance(0.1, 0, RANGE, 2)).toBeCloseTo(2 * angleForImbalance(0.1, 0, RANGE), 9);
  });

  it('can be inverted for the simulated sun', () => {
    for (const angle of [-180, -77, 0, 12, 180]) expect(angleForImbalance(imbalanceForAngle(angle, 0, [-180, 180]), 0, [-180, 180])).toBeCloseTo(angle, 9);
    for (const angle of [5, 30, 48, 60, 85]) expect(angleForImbalance(imbalanceForAngle(angle, 48, [5, 85]), 48, [5, 85])).toBeCloseTo(angle, 9);
  });
});

describe('estimated light direction', () => {
  const pose: VirtualPose = { az: 20, el: 60 };
  const estimate = (ldr: LdrReadings, config = DEFAULT_MOTION_CONFIG, from = pose) => estimateLight(from, analyzeLight(ldr), config);
  const LEFT: LdrReadings = [780, 420, 780, 420];
  const ABOVE: LdrReadings = [780, 780, 420, 420];

  it('depends on the imbalance and not on the current orientation, because the sensors stand still', () => {
    expect(estimate(LEFT)?.az).toBeCloseTo(45, 9);
    expect(estimate(LEFT, DEFAULT_MOTION_CONFIG, { az: -80, el: 10 })?.az).toBeCloseTo(45, 9);
    expect(estimate(ABOVE)?.el).toBeCloseTo(48 + 37 / 2, 9);
  });

  it('keeps the current angle on an axis with even light', () => {
    expect(estimate(LEFT)?.el).toBe(60);
    expect(estimate(ABOVE)?.az).toBe(20);
  });

  it('mirrors left and right when the labels were read from behind', () => {
    expect(estimate(LEFT, { ...DEFAULT_MOTION_CONFIG, sensorView: 'behind' })?.az).toBeCloseTo(-45, 9);
  });

  it.each([
    ['even light', [640, 640, 640, 640]], ['saturation', [1023, 1023, 1023, 1023]], ['darkness', [3, 0, 2, 1]], ['a missing reading', [780, null, 780, 420]],
  ] as [string, LdrReadings][])('is unknown for %s', (_name, ldr) => {
    expect(estimate(ldr)).toBeNull();
  });
});

describe('motion towards a target', () => {
  it('limits the speed, brakes, never overshoots and arrives exactly', () => {
    let pose: VirtualPose = { az: 0, el: 40 };
    for (let i = 0; i < 60 * 12; i += 1) {
      const previous = pose;
      pose = stepTowards(pose, { az: 90, el: 20 }, 30, 1 / 60);
      expect(pose.az - previous.az).toBeLessThanOrEqual(30 / 60 + 1e-9);
      expect(pose.az).toBeLessThanOrEqual(90);
    }
    expect(pose).toEqual({ az: 90, el: 20 });
  });

  it('does not jump after a paused tab', () => {
    expect(stepTowards({ az: 0, el: 40 }, { az: 90, el: 40 }, 30, 60).az).toBeLessThanOrEqual(3);
  });
});

describe('sensor insight', () => {
  it('measures each sensor against the mean of all four', () => {
    expect(sensorDeviation([150, 50, 150, 50])).toEqual([0.5, -0.5, 0.5, -0.5]);
    expect(sensorDeviation([0, 0, 0, 0])).toEqual([0, 0, 0, 0]);
    expect(sensorDeviation([1, null, 1, 1])).toBeNull();
  });

  it('notices one covered or one lit sensor', () => {
    expect(findOutlier([640, 640, 120, 640])).toEqual({ index: 2, kind: 'covered' });
    expect(findOutlier([500, 980, 510, 495])).toEqual({ index: 1, kind: 'lit' });
  });

  it('never takes an ordinary light from any direction for a light on one sensor', () => {
    for (let h = -0.6; h <= 0.6; h += 0.02) {
      for (let v = -0.6; v <= 0.6; v += 0.02) {
        const ldr = [[-1, 1], [1, 1], [-1, -1], [1, -1]].map(([right, top]) => 380 * (1 + (right as number) * h) * (1 + (top as number) * v));
        expect(findOutlier(ldr as [number, number, number, number])?.kind, `${h} ${v}`).not.toBe('lit');
      }
    }
  });

  it('says nothing about a normal direction, even light, darkness or a missing reading', () => {
    for (const ldr of [[780, 420, 780, 420], [640, 650, 630, 640], [14, 12, 3, 15], [640, 640, null, 640]] as const) {
      expect(findOutlier(ldr as unknown as Parameters<typeof findOutlier>[0])).toBeNull();
    }
  });
});
