import { LDR_MAX } from '../core/protocol/schema';
import { imbalanceForAngle } from '../core/tracking/directionModel';
import type { VirtualMotionConfig, VirtualPose } from '../core/tracking/virtualPose';
import { noise, type Reading4 } from './scenarios';

const RAD = Math.PI / 180;

export const SUN_MODES = [
  { id: 'orbit', label: 'Orbit' },
  { id: 'north', label: 'North' },
  { id: 'east', label: 'East' },
  { id: 'south', label: 'South' },
  { id: 'west', label: 'West' },
  /** The position that the user chose by hand. */
  { id: 'custom', label: 'Custom' },
] as const;

export type SunMode = (typeof SUN_MODES)[number]['id'];

/** Slower than the virtual farm (30 degrees per second), so the farm can keep up. */
const SUN_RATE = 24;
/**
 * It slows down before a fixed direction and creeps over the last degrees. The
 * farm holds its orientation as soon as the light counts as even, so it must
 * have caught up by then. Otherwise it rests well short of straight ahead.
 */
const EASE_PER_SECOND = 0.8;
const CREEP_DEG = 5;
const SLOWEST_RATE = 2;
/** One full sweep: south, west, north, back over south, east, north, and back to south. */
const ORBIT_SECONDS = 96;

/** A simulated day: 90 seconds from sunrise to sunset, then 7 seconds of night. */
export const DAY = { daylight: 90, night: 7 } as const;
const DAY_LENGTH = DAY.daylight + DAY.night;
/** A page that opens with this scenario starts at nine o'clock and not in the dark. */
const FIRST_START = DAY.daylight / 4;
const NIGHT_LEVEL = 0.02;

/**
 * Height of the simulated sun over a direction. It stands higher on the side
 * away from the default camera, so the panel faces stay in view all the way.
 */
const elevationOver = (az: number): number => 44 + 30 * Math.sin(((az - 40) / 2) * RAD) ** 2;

/** Brightness for a height above the horizon. Too dark for a direction right at the horizon, full light from 24 degrees. */
const daylight = (el: number): number => {
  const t = Math.min(1, Math.max(0, el / 24));
  return 0.1 + 0.9 * t * t * (3 - 2 * t);
};

/**
 * The simulated sun. Its position is known exactly, in the virtual coordinates
 * of the scene. It sweeps between -180 and 180 degrees instead of circling, so
 * the farm never has to unwind a full turn.
 */
export class VirtualSun {
  az = 0;
  el = elevationOver(0);
  /** Brightness, 0 to 1. */
  level = 1;
  /** Seconds since sunrise in the `day` scenario. */
  dayTime = FIRST_START;
  private orbitTime = 0;

  get risen(): boolean {
    return this.level > NIGHT_LEVEL;
  }

  advance(mode: SunMode, dtSeconds: number, custom?: VirtualPose): void {
    this.level = 1;
    if (mode === 'custom' && custom) {
      this.az = custom.az;
      this.el = custom.el;
      return;
    }
    const remaining = this.goal(mode, dtSeconds) - this.az;
    const rate = mode === 'orbit' ? SUN_RATE : Math.min(SUN_RATE, Math.max(SLOWEST_RATE, (Math.abs(remaining) - CREEP_DEG) * EASE_PER_SECOND));
    const step = rate * dtSeconds;
    this.az += Math.min(step, Math.max(-step, remaining));
    const climb = SUN_RATE * dtSeconds;
    this.el += Math.min(climb, Math.max(-climb, elevationOver(this.az) - this.el));
  }

  startDay(): void {
    this.dayTime = 0;
  }

  /** From the virtual east over the south to the west. */
  advanceDay(dtSeconds: number): void {
    this.dayTime = (this.dayTime + dtSeconds) % DAY_LENGTH;
    const share = this.dayTime / DAY.daylight;
    if (share > 1) {
      this.level = NIGHT_LEVEL;
      return;
    }
    this.az = -90 + 180 * share;
    this.el = 3 + 63 * Math.sin(Math.PI * share);
    this.level = daylight(this.el);
  }

  private goal(mode: SunMode, dtSeconds: number): number {
    switch (mode) {
      case 'orbit':
        this.orbitTime += dtSeconds;
        return 180 * Math.sin((2 * Math.PI * this.orbitTime) / ORBIT_SECONDS);
      case 'north':
        return this.az < 0 ? -180 : 180;
      case 'east':
        return -90;
      case 'west':
        return 90;
      default:
        return 0;
    }
  }
}

/** Clock of the simulated day, from 06:00 at sunrise to 18:00 at sunset. Null at night. */
export function simulatedClock(dayTime: number): string | null {
  if (dayTime > DAY.daylight) return null;
  const minutes = 6 * 60 + Math.floor((dayTime / DAY.daylight) * 48) * 15;
  return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
}

/** How the simulated sensors are labelled and which range their readings stand for. */
export interface SensorSetup {
  motion: VirtualMotionConfig;
  swapVertical: boolean;
}

/** Mean level in ADC counts under full light. Leaves room for the largest imbalance without clipping. */
const MEAN_LEVEL = 380;
const NOISE_COUNTS = 4;
/** Label side of LDR 01 to 04: right is +1, top is +1. */
const SENSOR_SIDES = [[-1, 1], [1, 1], [-1, -1], [1, -1]] as const;

/**
 * Four simulated readings for a sun position. They come from the inverse of the
 * direction model, so the farm can reach every direction of the virtual compass.
 * Four real LDRs cannot resolve a full circle.
 *
 * @param light share of the light that reaches each sensor, 0 to 1
 */
export function sunReadings(sun: VirtualPose, { motion, swapVertical }: SensorSetup, tick: number, seed = 1, light: Reading4 = [1, 1, 1, 1]): Reading4 {
  const { neutral, limits, sensorView } = motion;
  const clockwise = imbalanceForAngle(sun.az, neutral.az, limits.az);
  const upwards = imbalanceForAngle(sun.el, neutral.el, limits.el);
  const h = sensorView === 'front' ? -clockwise : clockwise;
  const v = swapVertical ? -upwards : upwards;
  return SENSOR_SIDES.map(([right, top], channel) => {
    const jitter = (noise(seed * 7919 + tick * 4 + channel) * 2 - 1) * NOISE_COUNTS;
    // Half of the noise scales with the light, so a dark sensor does not flicker between directions.
    const level = MEAN_LEVEL * (light[channel] ?? 1);
    return Math.min(LDR_MAX, Math.max(0, Math.round(level * (1 + right * h) * (1 + top * v) + jitter * Math.min(1, 0.25 + level / MEAN_LEVEL))));
  }) as Reading4;
}
