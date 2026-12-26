import { beforeEach, describe, expect, it } from 'vitest';
import { INITIAL_TRACKING_STATE, analyzeLight, type LightAnalysis } from '../../src/core/tracking/lightAnalysis';
import { atRest, followPose } from '../../src/core/tracking/smoothPose';
import { describeTracking } from '../../src/core/tracking/trackingState';
import { DEFAULT_MOTION_CONFIG, type SensorView } from '../../src/core/tracking/virtualPose';
import { advanceVirtualFarm, manualPose, motionConfig, virtualFarm } from '../../src/scene/virtualFarm';
import { scenarioReadings } from '../../src/simulation/scenarios';
import { VirtualSun, sunReadings, type SunMode } from '../../src/simulation/virtualSun';
import { DEFAULT_SETTINGS, trackingConfig } from '../../src/state/settings';

const read = (ldr: readonly number[], state = INITIAL_TRACKING_STATE): LightAnalysis => analyzeLight(ldr as [number, number, number, number], undefined, state);
const LEFT = [780, 420, 780, 420];
const EQUAL = [640, 640, 640, 640];
/** A scenario without a simulated sun, so the virtual limits of the settings apply. */
const FIXED_LIGHT = { ...DEFAULT_SETTINGS, scenario: 'balanced' as const };
const angleBetween = (a: number, b: number) => Math.abs(((a - b + 540) % 360) - 180);

beforeEach(() => {
  virtualFarm.pose = DEFAULT_MOTION_CONFIG.neutral;
  Object.assign(virtualFarm, { shown: atRest(DEFAULT_MOTION_CONFIG.neutral), target: null, recentring: false });
});

describe('smooth motion', () => {
  it('gives the same result at 30, 60 and 144 frames per second', () => {
    const results = [30, 60, 144].map((fps) => {
      let shown = atRest({ az: 0, el: 40 });
      for (let i = 0; i < fps / 2; i += 1) shown = followPose(shown, { az: 30, el: 60 }, 1 / fps);
      return shown;
    });
    for (const result of results) {
      expect(result.az).toBeCloseTo(results[0]?.az as number, 6);
      expect(result.azRate).toBeCloseTo(results[0]?.azRate as number, 6);
    }
  });

  it('accelerates and brakes, without overshoot, and comes to a full stop', () => {
    let shown = atRest({ az: 0, el: 40 });
    const rates: number[] = [];
    for (let i = 0; i < 180; i += 1) {
      shown = followPose(shown, { az: 20, el: 40 }, 1 / 60);
      rates.push(shown.azRate);
      expect(shown.az).toBeLessThanOrEqual(20);
    }
    const peak = rates.indexOf(Math.max(...rates));
    expect(rates[0]).toBeLessThan(rates[peak] as number);
    expect(peak).toBeGreaterThan(2);
    expect(shown).toEqual({ az: 20, el: 40, azRate: 0, elRate: 0 });
  });
});

describe('shared orientation', () => {
  const config = motionConfig(FIXED_LIGHT);
  const run = (seconds: number, analysis: LightAnalysis | null, using = config) => { for (let i = 0; i < seconds * 60; i += 1) advanceVirtualFarm(analysis, using, 1 / 60, null); };

  it('turns a persistent imbalance into one stable orientation instead of endless rotation', () => {
    run(10, read(LEFT));
    const settled = { ...virtualFarm.shown };
    expect(settled.az).toBeGreaterThan(44);
    expect(settled.az).toBeLessThan(46);
    run(300, read(LEFT));
    expect(virtualFarm.shown).toEqual(settled);
  });

  it('never leaves the limits, however strong the light is', () => {
    const narrow = motionConfig({ ...FIXED_LIGHT, azimuthLimit: 30, elevationMax: 60 });
    run(60, read([1000, 60, 60, 20]), narrow);
    expect(virtualFarm.pose).toEqual({ az: 30, el: 60 });
  });

  it('ignores sensor noise once it has arrived', () => {
    let analysis = read(LEFT);
    const seen = new Set<number>();
    for (let tick = 0; tick < 20 * 60; tick += 1) {
      analysis = read(scenarioReadings('left', tick, 50), analysis.state);
      for (let frame = 0; frame < 3; frame += 1) advanceVirtualFarm(analysis, config, 1 / 60);
      if (tick > 200) seen.add(virtualFarm.pose.az);
    }
    expect(Math.max(...seen) - Math.min(...seen)).toBeLessThan(2);
    expect(seen.size).toBeLessThan(120);
  });

  it.each([
    ['no current data', null], ['saturation', read([1023, 1023, 1023, 1023])], ['darkness', read([3, 0, 2, 1])], ['balance', read(EQUAL)],
  ])('keeps the last orientation during %s', (_name, analysis) => {
    run(1, read(LEFT));
    run(2, analysis);
    const held = { ...virtualFarm.shown };
    expect(held.az).toBeGreaterThan(5);
    run(60, analysis);
    expect(virtualFarm.shown).toEqual(held);
  });

  it('turns back without a jump when the limit is narrowed', () => {
    run(10, read(LEFT));
    const narrow = motionConfig({ ...FIXED_LIGHT, azimuthLimit: 10 });
    advanceVirtualFarm(null, narrow, 1 / 60);
    expect(virtualFarm.pose.az).toBeGreaterThan(44);
    run(8, null, narrow);
    expect(virtualFarm.shown.az).toBeCloseTo(10, 6);
  });

  it('returns to the start orientation only on request, and light takes over again', () => {
    run(10, read(LEFT));
    virtualFarm.recentring = true;
    run(10, read(EQUAL));
    expect(virtualFarm.pose).toEqual(DEFAULT_MOTION_CONFIG.neutral);
    run(10, read(LEFT));
    expect(virtualFarm.recentring).toBe(false);
    expect(virtualFarm.pose.az).toBeGreaterThan(44);
  });

  it('uses the full circle only for the simulated sun and the manual view', () => {
    const sun = { ...DEFAULT_SETTINGS, scenario: 'sun' as const };
    expect(motionConfig(sun).limits.az).toEqual([-180, 180]);
    expect(motionConfig({ ...sun, source: 'LIVE' }).limits.az).toEqual([-90, 90]);
    expect(motionConfig({ ...DEFAULT_SETTINGS, source: 'LIVE', controlMode: 'manual' }).limits.az).toEqual([-180, 180]);
    expect(motionConfig(FIXED_LIGHT).limits.az).toEqual([-90, 90]);
  });
});

describe('manual view', () => {
  it.each([[0, 48], [90, 30], [180, 60], [-90, 85]])('reaches azimuth %i, elevation %i and ignores the sensors', (manualAzimuth, manualElevation) => {
    const settings = { ...DEFAULT_SETTINGS, controlMode: 'manual' as const, manualAzimuth, manualElevation };
    for (let i = 0; i < 12 * 60; i += 1) advanceVirtualFarm(read(LEFT), motionConfig(settings), 1 / 60, manualPose(settings));
    expect(virtualFarm.shown).toMatchObject({ az: manualAzimuth, el: manualElevation });
  });

  it('is off while the light is followed', () => {
    expect(manualPose(DEFAULT_SETTINGS)).toBeNull();
  });
});

describe('simulated sun', () => {
  /** The whole loop: sun, four readings, analysis, shared orientation. */
  const follow = (mode: SunMode, seconds: number, sensorView: SensorView = 'front', swapVertical = false) => {
    const sun = new VirtualSun();
    const settings = { ...DEFAULT_SETTINGS, scenario: 'sun' as const, sensorView, swapVertical };
    const config = motionConfig(settings);
    let analysis: LightAnalysis | null = null;
    let widest = 0;
    for (let frame = 0; frame < seconds * 60; frame += 1) {
      sun.advance(mode, 1 / 60);
      if (frame % 3 === 0) {
        const ldr = sunReadings(sun, { motion: config, swapVertical }, frame / 3);
        expect(ldr.every((value) => Number.isInteger(value) && value >= 0 && value < 1015)).toBe(true);
        analysis = analyzeLight(ldr, trackingConfig(settings), analysis?.state);
      }
      advanceVirtualFarm(analysis, config, 1 / 60);
      widest = Math.max(widest, angleBetween(virtualFarm.shown.az, sun.az));
      expect(Math.abs(virtualFarm.shown.az)).toBeLessThanOrEqual(180 + 1e-6);
    }
    return { sun, widest };
  };

  it.each([['north', 180], ['east', -90], ['south', 0], ['west', 90]] as const)('leads the farm to the %s', (mode, azimuth) => {
    for (const [view, swap] of [['front', false], ['behind', false], ['front', true]] as const) {
      const { sun } = follow(mode, 14, view, swap);
      expect(angleBetween(sun.az, azimuth)).toBeLessThan(0.01);
      expect(angleBetween(virtualFarm.shown.az, azimuth)).toBeLessThan(8);
      expect(Math.abs(virtualFarm.shown.el - sun.el)).toBeLessThan(8);
    }
  });

  it.each(['east', 'west', 'north'] as const)('comes back from the %s to straight ahead, and the farm has caught up before it holds', (start) => {
    const settings = { ...DEFAULT_SETTINGS, scenario: 'sun' as const };
    const config = motionConfig(settings);
    for (const fps of [30, 60]) {
      const sun = new VirtualSun();
      let analysis: LightAnalysis | null = null;
      for (let frame = 0; frame < 32 * fps; frame += 1) {
        sun.advance(frame < 14 * fps ? start : 'south', 1 / fps);
        if (frame % (fps / 15) === 0) analysis = analyzeLight(sunReadings(sun, { motion: config, swapVertical: false }, frame), trackingConfig(settings), analysis?.state);
        advanceVirtualFarm(analysis, config, 1 / fps);
      }
      expect(sun.az).toBeCloseTo(0);
      // The light counts as even from about 4 degrees on. Sensor noise and the step below which a
      // new estimate is ignored add 1.5 degrees each, and the farm lags behind by 1 degree.
      expect(Math.abs(virtualFarm.shown.az), `${fps} fps`).toBeLessThan(8);
    }
  });

  it('is followed around all four directions without losing it', () => {
    expect(follow('orbit', 100).widest).toBeLessThan(25);
  });
});

describe('tracking state', () => {
  const aligned = { az: 45, el: 48 };
  it.each([
    ['CONNECTED', LEFT, { az: 10, el: 48 }, 'moving', 'Following the light'],
    ['CONNECTED', LEFT, aligned, 'aligned', 'Facing the estimated light'],
    ['CONNECTED', [900, 100, 900, 100], { az: 90, el: 48 }, 'limit', 'At the virtual limit'],
    ['CONNECTED', EQUAL, aligned, 'holding', 'Holding position'],
    ['CONNECTED', [1023, 1023, 1023, 1023], aligned, 'on-hold', 'On hold, sensors saturated'],
    ['CONNECTED', [3, 0, 2, 1], aligned, 'on-hold', 'On hold, too dark'],
    ['STALE', LEFT, aligned, 'on-hold', 'On hold, no current data'],
    ['DISCONNECTED', LEFT, aligned, 'on-hold', 'On hold, no current data'],
  ] as const)('%s with %j at %j reads as %s', (status, ldr, at, id, text) => {
    expect(describeTracking(status, read(ldr), at, DEFAULT_MOTION_CONFIG)).toMatchObject({ id, text });
  });

  it('says that the manual view does not follow the sensors, whatever they read', () => {
    // A light that creeps along does not switch the words back and forth.
    expect(describeTracking('CONNECTED', read(LEFT), { az: 41, el: 48 }, DEFAULT_MOTION_CONFIG)).toMatchObject({ id: 'moving' });
    expect(describeTracking('CONNECTED', read(LEFT), { az: 41, el: 48 }, DEFAULT_MOTION_CONFIG, false, 'aligned')).toMatchObject({ id: 'aligned' });
    expect(describeTracking('CONNECTED', read(LEFT), { az: 30, el: 48 }, DEFAULT_MOTION_CONFIG, false, 'aligned')).toMatchObject({ id: 'moving' });
    expect(describeTracking('STALE', null, aligned, DEFAULT_MOTION_CONFIG, true)).toMatchObject({ id: 'manual', text: 'Manual view, sensors not followed' });
  });
});
