import { RATED_POWER } from '../core/power/powerModel';
import { LDR_MAX, LDR_MIN } from '../core/protocol/schema';
import { DEFAULT_TRACKING_CONFIG, type Quad, type TrackingConfig } from '../core/tracking/lightAnalysis';
import { DEFAULT_DEVICE_ADDRESS, parseDeviceAddress } from '../core/transport/deviceAddress';
import type { DataSource } from '../core/transport/types';
import { z } from '../core/zod';
import { PUBLIC_DEMO } from '../edition';
import { FARM_SIZES, type FarmSize } from '../scene/farmLayout';
import { QUALITY_SETTINGS, type QualitySetting } from '../scene/quality';
import { SCENARIOS, type ScenarioId } from '../simulation/scenarios';
import { SUN_MODES, type SunMode } from '../simulation/virtualSun';

const scenarioIds = SCENARIOS.map((scenario) => scenario.id) as [ScenarioId, ...ScenarioId[]];
const sunModeIds = SUN_MODES.map((mode) => mode.id) as [SunMode, ...SunMode[]];
const qualityIds = QUALITY_SETTINGS.map((quality) => quality.id) as [QualitySetting, ...QualitySetting[]];
const farmSizeIds = Object.keys(FARM_SIZES) as [FarmSize, ...FarmSize[]];

const reading = z.int().min(LDR_MIN).max(LDR_MAX);
const readings = z.tuple([reading, reading, reading, reading]);

/** Chart windows in seconds. The longest one equals the telemetry history. */
export const HISTORY_WINDOWS = [30, 60, 300, 600] as const;
/** The longest one equals the capacity of the session recorder. */
export const ANALYTICS_WINDOWS = [60, 300, 600, 1800] as const;

/** The public demo knows one source, so a stored LIVE has no meaning there. */
const SOURCES: [DataSource, ...DataSource[]] = PUBLIC_DEMO ? ['SIMULATION'] : ['LIVE', 'SIMULATION'];

const settingsSchema = z.object({
  source: z.enum(SOURCES),
  /** Empty until the user enters one. There is no default device address. */
  deviceAddress: z.string().refine((value) => parseDeviceAddress(value).ok),
  scenario: z.enum(scenarioIds),
  /** Where the simulated sun goes in the `sun` scenario. */
  sunMode: z.enum(sunModeIds),
  /** Position of the simulated light in the `custom` mode. */
  lightAzimuth: z.int().min(-180).max(180),
  lightElevation: z.int().min(5).max(85),
  /** Index of the sensor that the `obstruction` scenario covers. */
  coveredSensor: z.int().min(0).max(3),

  /** follow: the four sensors turn the virtual farm. manual: the sliders do. */
  controlMode: z.enum(['follow', 'manual']),
  manualAzimuth: z.int().min(-180).max(180),
  manualElevation: z.int().min(5).max(85),
  sensitivity: z.number().min(0.4).max(3),
  /** Imbalance that counts as even light. */
  deadband: z.number().min(0.01).max(0.2),
  /** Degrees per second. */
  animationSpeed: z.int().min(5).max(90),
  azimuthLimit: z.int().min(10).max(180),
  elevationMin: z.int().min(5).max(40),
  elevationMax: z.int().min(55).max(85),

  sensorView: z.enum(['front', 'behind']),
  /** The sensor board is mounted upside down, so LDR 03 and LDR 04 are on top. */
  swapVertical: z.boolean(),
  /** Relative calibration. It only applies to the source it was recorded from. */
  calibration: z.object({ source: z.enum(['LIVE', 'SIMULATION']), dark: readings.nullable(), reference: readings.nullable() }).nullable(),

  /** Rating of the virtual reference panel in watts. A model value, not the prototype. */
  ratedPower: z.int().min(RATED_POWER.min).max(RATED_POWER.max),

  historyWindow: z.literal(HISTORY_WINDOWS),
  analyticsWindow: z.literal(ANALYTICS_WINDOWS),
  /** Semicolons and decimal commas in exported files. */
  decimalComma: z.boolean(),
  farmSize: z.enum(farmSizeIds),
  quality: z.enum(qualityIds),
  trackerLabels: z.enum(['selected', 'all']),
  /** Off by default: the camera stays where it is while the panels turn. */
  cameraFollow: z.boolean(),
});

export type Settings = z.infer<typeof settingsSchema>;

export const DEFAULT_SETTINGS: Settings = {
  source: 'SIMULATION',
  deviceAddress: DEFAULT_DEVICE_ADDRESS,
  scenario: 'day',
  sunMode: 'orbit',
  lightAzimuth: 35,
  lightElevation: 40,
  coveredSensor: 0,
  controlMode: 'follow',
  manualAzimuth: 0,
  manualElevation: 48,
  sensitivity: 1,
  deadband: 0.04,
  animationSpeed: 30,
  azimuthLimit: 90,
  elevationMin: 5,
  elevationMax: 85,
  sensorView: 'front',
  swapVertical: false,
  calibration: null,
  ratedPower: RATED_POWER.default,
  historyWindow: 60,
  analyticsWindow: 60,
  decimalComma: (0.5).toLocaleString().includes(','),
  farmSize: 'large',
  quality: 'auto',
  trackerLabels: 'selected',
  cameraFollow: false,
};

/** An axis comes to rest at this share of the deadband, so it does not flicker at the edge. */
const HOLD_SHARE = 0.35;

export function trackingConfig({ source, deadband, swapVertical, calibration }: Pick<Settings, 'source' | 'deadband' | 'swapVertical' | 'calibration'>): TrackingConfig {
  const recorded = calibration?.source === source ? calibration : null;
  const { dark, reference } = DEFAULT_TRACKING_CONFIG.calibration;
  return {
    ...DEFAULT_TRACKING_CONFIG,
    calibration: { dark: recorded?.dark ?? dark, reference: recorded?.reference ?? reference, verified: source === 'LIVE' && !!recorded?.dark && !!recorded.reference },
    sign: { h: 1, v: swapVertical ? -1 : 1 },
    deadband: { hold: deadband * HOLD_SHARE, release: deadband },
  };
}

/** Counts between darkness and reference light that every sensor needs for a usable calibration. */
const MIN_SPAN = 60;

/** Records one calibration point, or explains why the readings cannot be used. */
export function recordCalibration(settings: Settings, point: 'dark' | 'reference', values: readonly (number | null)[]): { ok: true; calibration: NonNullable<Settings['calibration']> } | { ok: false; error: string } {
  const parsed = readings.safeParse(values);
  if (!parsed.success) return { ok: false, error: 'All four sensors need a current reading first.' };
  const kept = settings.calibration?.source === settings.source ? settings.calibration : { source: settings.source, dark: null, reference: null };
  const calibration = { ...kept, [point]: parsed.data };
  const dark: Quad = calibration.dark ?? DEFAULT_TRACKING_CONFIG.calibration.dark;
  const reference: Quad = calibration.reference ?? DEFAULT_TRACKING_CONFIG.calibration.reference;
  if (dark.some((value, i) => Math.abs((reference[i] as number) - value) < MIN_SPAN)) {
    return { ok: false, error: `Dark and reference levels must differ by at least ${MIN_SPAN} counts on every sensor.` };
  }
  return { ok: true, calibration };
}

const STORAGE_KEY = 'bulut-solar-vision/settings/v1';

type SettingsStorage = Pick<Storage, 'getItem' | 'setItem'>;

/** Reads each field on its own, so one damaged or outdated value does not reset the rest. */
export function loadSettings(storage: SettingsStorage): Settings {
  let stored: unknown;
  try {
    stored = JSON.parse(storage.getItem(STORAGE_KEY) ?? '{}');
  } catch {
    return DEFAULT_SETTINGS;
  }
  if (typeof stored !== 'object' || stored === null) return DEFAULT_SETTINGS;

  const candidate = stored as Record<string, unknown>;
  const valid = Object.entries(settingsSchema.shape).flatMap(([key, field]) => {
    const parsed = field.safeParse(candidate[key]);
    return parsed.success ? [[key, parsed.data]] : [];
  });
  return { ...DEFAULT_SETTINGS, ...(Object.fromEntries(valid) as Partial<Settings>) };
}

/** Returns false when the browser refuses storage. The app keeps working without it. */
export function saveSettings(storage: SettingsStorage, settings: Settings): boolean {
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(settings));
    return true;
  } catch {
    return false;
  }
}
