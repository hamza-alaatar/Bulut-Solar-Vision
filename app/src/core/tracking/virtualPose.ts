import { angleForImbalance } from './directionModel';
import type { LightAnalysis } from './lightAnalysis';

/**
 * Orientation of the virtual farm in degrees. This is an animation angle
 * computed in the browser. Nothing physical moves, and it is not a compass heading.
 */
export interface VirtualPose {
  /** Clockwise from straight ahead of the sensors. The virtual compass calls that direction south. */
  az: number;
  /** Elevation of the panel normal: 0 = upright panel, 90 = lying flat. */
  el: number;
}

/** The side of the sensor board from which LDR 01 is at the top left. */
export type SensorView = 'front' | 'behind';

export interface VirtualMotionConfig {
  /**
   * front:  labels were given while facing the sensors, so "right" is the farm's own left.
   * behind: labels were given from the back, looking the same way as the sensors.
   */
  sensorView: SensorView;
  limits: { az: readonly [number, number]; el: readonly [number, number] };
  /** Orientation that stands for light from straight ahead of the sensors. */
  neutral: VirtualPose;
  /** Factor on the imbalance. Higher values reach the limits with less imbalance. */
  sensitivity: number;
  /** Degrees per second. */
  maxRate: number;
}

export const DEFAULT_MOTION_CONFIG: VirtualMotionConfig = {
  sensorView: 'front',
  limits: { az: [-90, 90], el: [5, 85] },
  neutral: { az: 0, el: 48 },
  sensitivity: 1,
  maxRate: 30,
};

/** The farm turns with every direction available: manual view and the simulated sun. */
export const FULL_LIMITS: VirtualMotionConfig['limits'] = { az: [-180, 180], el: DEFAULT_MOTION_CONFIG.limits.el };

/** A paused tab can report a huge frame time. Never turn that into a jump. */
const MAX_STEP_SECONDS = 0.1;
/** Braking starts this many degrees before the target. */
const BRAKING_DISTANCE = 15;
const ARRIVED = 0.01;

const clamp = (value: number, [min, max]: readonly [number, number]): number => Math.min(max, Math.max(min, value));

export function clampPose(pose: VirtualPose, limits: VirtualMotionConfig['limits']): VirtualPose {
  return { az: clamp(pose.az, limits.az), el: clamp(pose.el, limits.el) };
}

/**
 * Where the four fixed sensors suggest the light is, in virtual coordinates. An
 * estimate from the direction model: not a measured sun position and not a
 * geographic heading. An axis inside the deadband keeps its current angle.
 * Null when the readings give no direction, so the farm holds its orientation.
 */
export function estimateLight(pose: VirtualPose, analysis: LightAnalysis | null, config: VirtualMotionConfig): VirtualPose | null {
  if (!analysis?.error) return null;
  const { error, state } = analysis;
  if (!state.activeH && !state.activeV) return null;
  const { neutral, limits, sensitivity } = config;
  const clockwise = config.sensorView === 'behind' ? error.h : -error.h;
  const held = clampPose(pose, limits);
  return {
    az: state.activeH ? angleForImbalance(clockwise, neutral.az, limits.az, sensitivity) : held.az,
    el: state.activeV ? angleForImbalance(error.v, neutral.el, limits.el, sensitivity) : held.el,
  };
}

/** Moves one frame towards a fixed target: limited speed, then braking. Never overshoots. */
export function stepTowards(pose: VirtualPose, target: VirtualPose, maxRate: number, dtSeconds: number): VirtualPose {
  const dt = Math.min(MAX_STEP_SECONDS, Math.max(0, dtSeconds));
  const axis = (from: number, to: number): number => {
    const remaining = to - from;
    const distance = Math.abs(remaining);
    if (distance <= ARRIVED) return to;
    const speed = maxRate * Math.min(1, distance / BRAKING_DISTANCE);
    return from + Math.sign(remaining) * Math.min(distance, speed * dt);
  };
  return { az: axis(pose.az, target.az), el: axis(pose.el, target.el) };
}

export const poseDistance = (a: VirtualPose, b: VirtualPose): number => Math.max(Math.abs(a.az - b.az), Math.abs(a.el - b.el));

const POINTS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'] as const;

/**
 * Azimuth on the virtual compass, 0 to 360, north = 0. The sensors look to virtual
 * south, the side that solar farms north of the equator face. A convention of
 * this application: nothing in the hardware knows a geographic direction.
 */
export const headingOf = (az: number): number => (((az + 180) % 360) + 360) % 360;

/** Nearest of eight virtual compass points. */
export const compassPoint = (az: number): (typeof POINTS)[number] => POINTS[Math.round(headingOf(az) / 45) % 8] as (typeof POINTS)[number];
