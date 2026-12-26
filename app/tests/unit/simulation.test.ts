import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TelemetrySession } from '../../src/core/session/TelemetrySession';
import { INITIAL_TRACKING_STATE, analyzeLight, type LightAnalysis } from '../../src/core/tracking/lightAnalysis';
import { DEFAULT_MOTION_CONFIG, FULL_LIMITS, compassPoint, estimateLight, headingOf } from '../../src/core/tracking/virtualPose';
import { SimulatedTransport } from '../../src/simulation/SimulatedTransport';
import { SCENARIOS, hasSun, scenarioReadings, type FixedScenarioId, type ScenarioId } from '../../src/simulation/scenarios';
import { DAY, VirtualSun, simulatedClock } from '../../src/simulation/virtualSun';

const ticks = Array.from({ length: 1200 }, (_, i) => i);
const FIXED = SCENARIOS.map(({ id }) => id).filter((id): id is FixedScenarioId => !hasSun(id));
const series = (id: FixedScenarioId, seed = 1) => ticks.map((tick) => scenarioReadings(id, tick, 50, seed));
const motion = { ...DEFAULT_MOTION_CONFIG, limits: FULL_LIMITS };

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

/** Runs the simulated device and collects every analysed packet, like the application does. */
function run(scenario: ScenarioId, seconds: number, options: { covered?: number; mode?: 'south' | 'custom' } = {}) {
  const sun = new VirtualSun();
  const seen: { analysis: LightAnalysis; ldr: readonly (number | null)[]; sun: { az: number; el: number; level: number } }[] = [];
  const session = new TelemetrySession(() => Date.now());
  session.observer = { onSample: ({ analysis, packet }) => seen.push({ analysis, ldr: packet.ldr, sun: { az: sun.az, el: sun.el, level: sun.level } }), onRejected: () => { throw new Error('rejected'); } };
  session.use(new SimulatedTransport(() => scenario, 1, { sun, mode: () => options.mode ?? 'south', custom: () => ({ az: -60, el: 30 }), sensors: () => ({ motion, swapVertical: false }), coveredSensor: () => options.covered ?? 0 }));
  vi.advanceTimersByTime(seconds * 1000);
  session.use(null);
  return seen;
}

describe('fixed scenarios', () => {
  it.each(FIXED)('%s: valid, changing and deterministic for a minute', (id) => {
    const readings = series(id);
    expect(readings.flat().every((v) => Number.isInteger(v) && v >= 0 && v <= 1023)).toBe(true);
    for (let channel = 0; channel < 4; channel += 1) {
      expect(new Set(readings.map((r) => r[channel])).size).toBeGreaterThan(2);
    }
    expect(series(id)).toEqual(readings);
    expect(series(id, 2)).not.toEqual(readings);
  });

  it.each([
    ['balanced', 'OK', 0, 0], ['left', 'OK', -1, 0], ['right', 'OK', 1, 0], ['above', 'OK', 0, 1], ['below', 'OK', 0, -1],
    ['low-light', 'LOW_LIGHT', 0, 0], ['saturation', 'SATURATED', 0, 0],
  ] as const)('%s is analysed as %s with direction (%i, %i) on every tick', (id, quality, h, v) => {
    let state = INITIAL_TRACKING_STATE;
    for (const ldr of series(id)) {
      const result = analyzeLight(ldr, undefined, state);
      state = result.state;
      expect(result.quality).toBe(quality);
      expect([
        state.activeH ? Math.sign(result.error?.h ?? 0) : 0,
        state.activeV ? Math.sign(result.error?.v ?? 0) : 0,
      ]).toEqual([h, v]);
    }
  });
});

describe('virtual compass', () => {
  it('calls the direction straight ahead of the sensors south and counts clockwise', () => {
    expect([0, 44, 90, 180, -180, -90, -44, 359].map(compassPoint)).toEqual(['S', 'SW', 'W', 'N', 'N', 'E', 'SE', 'S']);
    expect([0, 90, 180, -180, -90].map(headingOf)).toEqual([180, 270, 0, 0, 90]);
  });
});

describe('scenarios with a sun', () => {
  it('runs from sunrise in the east over a high noon in the south to sunset in the west, then night', () => {
    const seen = run('day', DAY.daylight + DAY.night);
    // The page starts in the morning, so the day wraps around once.
    const day = seen.filter(({ sun }) => sun.level > 0.05).toSorted((a, b) => a.sun.az - b.sun.az);
    expect(compassPoint(day[0]?.sun.az ?? 0)).toBe('E');
    expect(compassPoint(day.at(-1)?.sun.az ?? 0)).toBe('W');
    const noon = day.reduce((highest, now) => (now.sun.el > highest.sun.el ? now : highest));
    expect(compassPoint(noon.sun.az)).toBe('S');
    expect(noon.sun.el).toBeGreaterThan(60);

    const bright = seen.filter(({ sun }) => sun.level > 0.3);
    expect(bright.length).toBeGreaterThan(seen.length / 2);
    for (const { analysis, sun } of bright) {
      expect(analysis.quality).toBe('OK');
      const light = estimateLight(sun, analysis, motion);
      if (light) expect(Math.abs(light.az - sun.az)).toBeLessThan(15);
    }
    const night = seen.filter(({ sun }) => sun.level < 0.05);
    expect(night.length).toBeGreaterThan(100);
    expect(night.slice(1).every(({ analysis }) => analysis.quality === 'LOW_LIGHT')).toBe(true);
  });

  it('shows the simulated time of the day', () => {
    expect([0, DAY.daylight / 2, DAY.daylight, DAY.daylight + 1].map(simulatedClock)).toEqual(['06:00', '12:00', '18:00', null]);
  });

  it('dims all sensors under clouds without losing the direction', () => {
    const seen = run('clouds', 30, { mode: 'custom' }).slice(5);
    const means = seen.map(({ analysis }) => analysis.averages?.all ?? 0);
    expect(Math.min(...means)).toBeLessThan(Math.max(...means) * 0.3);
    for (const { analysis } of seen) {
      expect(analysis.quality).toBe('OK');
      expect(Math.abs((estimateLight(motion.neutral, analysis, motion)?.az ?? 0) + 60)).toBeLessThan(12);
    }
  });

  it('moves a shadow over the sensors from left to right', () => {
    const errors = run('shading', 24).map(({ analysis }) => analysis.error?.h ?? 0);
    const [towardsRight, towardsLeft] = [errors.findIndex((h) => h > 0.15), errors.findIndex((h) => h < -0.15)];
    expect(towardsRight).toBeGreaterThan(0);
    expect(towardsLeft).toBeGreaterThan(towardsRight);
    // In between, the shadow covers all four and there is no imbalance.
    expect(errors.slice(towardsRight, towardsLeft).some((h) => Math.abs(h) < 0.03)).toBe(true);
  });

  it.each([0, 1, 2, 3])('covers only sensor %i', (covered) => {
    const { ldr } = run('obstruction', 3, { covered }).at(-1) ?? { ldr: [] };
    const others = ldr.filter((_, i) => i !== covered) as number[];
    expect(ldr[covered]).toBeLessThan(Math.min(...others) * 0.25);
  });

  it('puts the light where the user placed it', () => {
    const last = run('sun', 1, { mode: 'custom' }).at(-1);
    expect(last?.sun).toMatchObject({ az: -60, el: 30 });
  });
});

describe('change of scenario', () => {
  it('keeps the same simulated device, its sequence and the recording', () => {
    let scenario: ScenarioId = 'left';
    const session = new TelemetrySession(() => Date.now());
    session.use(new SimulatedTransport(() => scenario));
    vi.advanceTimersByTime(1000);
    scenario = 'right';
    vi.advanceTimersByTime(1000);
    expect(session.snapshot()).toMatchObject({ status: 'CONNECTED', counters: { accepted: 40, lost: 0, restarts: 0 } });
    expect(session.latest?.analysis.error?.h).toBeGreaterThan(0);
    expect(session.history.size).toBe(40);
    session.use(null);
  });

  it('opens the link again when a scenario with a connection follows a simulated loss', () => {
    let scenario: ScenarioId = 'connection-loss';
    const session = new TelemetrySession(() => Date.now());
    session.use(new SimulatedTransport(() => scenario));
    vi.advanceTimersByTime(10_000);
    expect(session.status()).toBe('RECONNECTING');
    scenario = 'balanced';
    vi.advanceTimersByTime(200);
    expect(session.status()).toBe('CONNECTED');
    session.use(null);
  });
});
