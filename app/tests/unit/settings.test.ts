import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_SETTINGS, loadSettings, recordCalibration, saveSettings, trackingConfig } from '../../src/state/settings';

const memoryStorage = (initial: string | null = null) => {
  let value = initial;
  return { getItem: () => value, setItem: (_: string, next: string) => { value = next; } };
};

describe('settings', () => {
  it('starts without a device address', () => {
    expect(loadSettings(memoryStorage())).toEqual(DEFAULT_SETTINGS);
    expect(DEFAULT_SETTINGS.deviceAddress).toBe('192.168.1.106');
    // Earlier versions saved an empty address before the first connection.
    expect(loadSettings(memoryStorage('{"deviceAddress":""}')).deviceAddress).toBe('192.168.1.106');
  });

  it('survives a round trip', () => {
    const storage = memoryStorage();
    const settings = { ...DEFAULT_SETTINGS, source: 'LIVE' as const, deviceAddress: '10.1.2.3' };
    expect(saveSettings(storage, settings)).toBe(true);
    expect(loadSettings(storage)).toEqual(settings);
  });

  it('repairs damaged values one by one', () => {
    expect(loadSettings(memoryStorage('{"source":"LIVE","deviceAddress":"not an address","sensorMount":"moving","azimuthLimit":9999,"calibration":{"source":"LIVE","dark":[1]},"farmSize":"huge","quality":7,"sunMode":"up"}'))).toEqual({ ...DEFAULT_SETTINGS, source: 'LIVE' });
    for (const broken of ['{', 'null', '[]', '"x"']) expect(loadSettings(memoryStorage(broken))).toEqual(DEFAULT_SETTINGS);
  });

  it('keeps working when storage is blocked', () => {
    const blocked = { getItem: () => { throw new Error('blocked'); }, setItem: () => { throw new Error('blocked'); } };
    expect(loadSettings(blocked)).toEqual(DEFAULT_SETTINGS);
    expect(saveSettings(blocked, DEFAULT_SETTINGS)).toBe(false);
  });
});

describe('the public demo', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it('only knows the simulation, whatever was stored', async () => {
    vi.stubEnv('VITE_PUBLIC_DEMO', 'true');
    vi.resetModules();
    const demo = await import('../../src/state/settings');
    expect(demo.loadSettings(memoryStorage('{"source":"LIVE","scenario":"clouds"}'))).toMatchObject({ source: 'SIMULATION', scenario: 'clouds' });
  });

  it('is off in the local application', async () => {
    const { PUBLIC_DEMO } = await import('../../src/edition');
    expect(PUBLIC_DEMO).toBe(false);
  });
});

describe('sensor calibration', () => {
  const dark = [20, 30, 25, 22];
  const reference = [700, 640, 720, 690];

  it('applies only to the source it was recorded from', () => {
    const live = { ...DEFAULT_SETTINGS, source: 'LIVE' as const };
    const first = recordCalibration(live, 'dark', dark);
    const both = first.ok && recordCalibration({ ...live, calibration: first.calibration }, 'reference', reference);
    if (!both || !both.ok) throw new Error('calibration was refused');
    const calibrated = { ...live, calibration: both.calibration };
    expect(trackingConfig(calibrated).calibration).toEqual({ dark, reference, verified: true });
    expect(trackingConfig({ ...calibrated, source: 'SIMULATION' }).calibration).toEqual(trackingConfig(DEFAULT_SETTINGS).calibration);
    expect(loadSettings(memoryStorage(JSON.stringify(calibrated)))).toEqual(calibrated);
  });

  it('refuses missing readings and levels that are too close together', () => {
    expect(recordCalibration(DEFAULT_SETTINGS, 'dark', [1, null, 2, 3]).ok).toBe(false);
    expect(recordCalibration({ ...DEFAULT_SETTINGS, calibration: { source: 'SIMULATION', dark: [600, 600, 600, 600], reference: null } }, 'reference', [640, 640, 640, 640]).ok).toBe(false);
  });
});
