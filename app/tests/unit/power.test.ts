import { describe, expect, it } from 'vitest';
import { RATED_POWER, cellTemperature, currentPower, estimatePower } from '../../src/core/power/powerModel';
import { analyzeLight } from '../../src/core/tracking/lightAnalysis';
import { TelemetrySession } from '../../src/core/session/TelemetrySession';
import type { TransportHandlers } from '../../src/core/transport/types';
import { DEFAULT_SETTINGS, loadSettings } from '../../src/state/settings';

const LEVELS = Array.from({ length: 101 }, (_, i) => i / 100);
const at = (level: number, rating = 400) => {
  const estimate = estimatePower(level, rating);
  if (!estimate) throw new Error('no estimate');
  return estimate;
};

describe('panel power', () => {
  it('is the rating times the relative light', () => {
    for (const level of LEVELS) expect(at(level).calculated).toBeCloseTo(400 * level, 9);
    expect(at(0.75, 550).calculated).toBeCloseTo(412.5, 9);
  });

  it('never leaves the range from zero to the rating', () => {
    expect(at(0)).toEqual({ light: 0, calculated: 0, predicted: 0, difference: 0 });
    expect(at(-0.2).calculated).toBe(0);
    // Calibrated levels may reach 1.2 when the light is stronger than the reference light.
    expect(at(1.2)).toEqual(at(1));
    expect(at(1.2).calculated).toBe(400);
  });
});

describe('predicted power', () => {
  it('follows the documented formula', () => {
    // 25 °C air and 25/0.8 °C of warming at full light. 0.5% less per °C above 25 °C.
    expect(cellTemperature(0)).toBe(25);
    expect(cellTemperature(0.8)).toBeCloseTo(50, 9);
    expect(cellTemperature(1)).toBeCloseTo(56.25, 9);
    expect(at(1).predicted).toBeCloseTo(400 * (1 - 0.005 * 31.25), 9);
    expect(at(0.5).predicted).toBeCloseTo(200 * (1 - 0.005 * 15.625), 9);
  });

  it('is nonlinear, rises with the light and stays between zero and the calculated power', () => {
    const predicted = LEVELS.map((level) => at(level).predicted);
    predicted.forEach((value, i) => {
      if (i > 0) expect(value).toBeGreaterThan(predicted[i - 1] as number);
      expect(value).toBeLessThanOrEqual(at(LEVELS[i] as number).calculated);
    });
    expect(at(0.5).predicted).toBeGreaterThan(at(1).predicted / 2);
  });

  it('is nearly zero in the dark and gives the same result for the same light', () => {
    expect(at(0.005).predicted).toBeLessThan(2.01);
    expect(at(0.37)).toEqual(at(0.37));
  });

  it('changes smoothly: one percent more light never moves it by more than one percent of the rating', () => {
    LEVELS.slice(1).forEach((level, i) => expect(at(level).predicted - at(LEVELS[i] as number).predicted).toBeLessThanOrEqual(4.0001));
  });
});

describe('reference rating', () => {
  it('scales both estimates alike', () => {
    for (const rating of [100, 250, 800]) {
      const [small, large] = [at(0.6, rating), at(0.6, rating * 2)];
      expect(large.calculated).toBeCloseTo(small.calculated * 2, 9);
      expect(large.predicted).toBeCloseTo(small.predicted * 2, 9);
      expect(large.light).toBe(small.light);
    }
  });

  it('starts at 400 W and only accepts sensible stored values', () => {
    const stored = (ratedPower: unknown) => loadSettings({ getItem: () => JSON.stringify({ ratedPower }), setItem: () => undefined }).ratedPower;
    expect(DEFAULT_SETTINGS.ratedPower).toBe(400);
    expect(stored(550)).toBe(550);
    for (const wrong of [0, -400, 99, 5000, '400', null, 410.5]) expect(stored(wrong)).toBe(RATED_POWER.default);
  });

  it('refuses numbers that are no rating or no light level', () => {
    for (const wrong of [Number.NaN, Infinity, -1]) expect(estimatePower(0.5, wrong)).toBeNull();
    for (const wrong of [null, Number.NaN, Infinity]) expect(estimatePower(wrong, 400)).toBeNull();
  });
});

describe('what the interface may show', () => {
  it('uses the mean of all four sensors', () => {
    const { state, estimate } = currentPower(analyzeLight([400, 600, 500, 546]), 400);
    expect(state).toBe('ok');
    expect(estimate?.calculated).toBeCloseTo((400 * 2046) / 4 / 1023, 9);
  });

  it('shows nothing when a reading is missing or invalid', () => {
    expect(currentPower(analyzeLight([400, null, 500, 500]), 400)).toEqual({ state: 'missing', estimate: null });
    expect(currentPower(analyzeLight([400, 4000, 500, 500]), 400)).toEqual({ state: 'missing', estimate: null });
  });

  it('marks a saturated sensor, because the light may be stronger than the value says', () => {
    expect(currentPower(analyzeLight([1023, 700, 700, 700]), 400).state).toBe('limited');
    const { state, estimate } = currentPower(analyzeLight([1023, 1023, 1023, 1023]), 400);
    expect(state).toBe('limited');
    expect(estimate?.calculated).toBe(400);
  });

  it('goes to nearly zero in the dark', () => {
    const { state, estimate } = currentPower(analyzeLight([4, 6, 5, 5]), 400);
    expect(state).toBe('ok');
    expect(estimate?.calculated).toBeLessThan(3);
    expect(currentPower(analyzeLight([0, 0, 0, 0]), 400).estimate).toMatchObject({ calculated: 0, predicted: 0 });
  });

  it('shows nothing once the data is old or the device is gone, and returns with new data', () => {
    let now = 0;
    let link: TransportHandlers | undefined;
    const session = new TelemetrySession(() => now);
    const shown = () => currentPower(session.currentAnalysis(), 400);
    expect(shown().state).toBe('no-data');
    session.use({ source: 'LIVE', start: (handlers) => { link = handlers; handlers.onLink('open'); }, stop: () => undefined });
    const send = (seq: number) => link?.onMessage(JSON.stringify({ v: 1, type: 'telemetry', boot: 'a', seq, up: seq * 50, ldr: [500, 500, 500, 500], status: 'OK', faults: [] }));
    send(1);
    expect(shown().estimate?.calculated).toBeCloseTo((400 * 500) / 1023, 9);
    now = 501;
    expect(shown()).toEqual({ state: 'no-data', estimate: null });
    send(2);
    expect(shown().state).toBe('ok');
    link?.onLink('reconnecting');
    expect(shown()).toEqual({ state: 'no-data', estimate: null });
  });
});
