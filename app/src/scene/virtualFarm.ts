import type { LightAnalysis } from '../core/tracking/lightAnalysis';
import { atRest, followPose, type MovingPose } from '../core/tracking/smoothPose';
import { DEFAULT_MOTION_CONFIG, FULL_LIMITS, clampPose, estimateLight, poseDistance, stepTowards, type VirtualMotionConfig, type VirtualPose } from '../core/tracking/virtualPose';
import { hasSun } from '../simulation/scenarios';
import type { Settings } from '../state/settings';

/**
 * The single orientation shared by every virtual panel. The render loop writes
 * it, so panels cannot drift apart. It survives section changes.
 */
export const virtualFarm: {
  /** Result of the tracking rules. */
  pose: VirtualPose;
  /** What the 3D view shows: the same orientation with acceleration and braking. */
  shown: MovingPose;
  /** The light direction being faced. Kept after arrival, so sensor noise never makes the farm twitch. */
  target: VirtualPose | null;
  /** Set by "Reset orientation" and by a new data source: return to the start orientation unless light is being followed. */
  recentring: boolean;
} = { pose: DEFAULT_MOTION_CONFIG.neutral, shown: atRest(DEFAULT_MOTION_CONFIG.neutral), target: null, recentring: false };

const ARRIVED_DEG = 0.3;
/** A new estimate must differ by this much before a resting farm moves again. */
const LEAVE_DEG = 1.5;

type MotionSettings = Pick<Settings, 'controlMode' | 'sensorView' | 'sensitivity' | 'animationSpeed' | 'azimuthLimit' | 'elevationMin' | 'elevationMax' | 'source' | 'scenario'>;

export function motionConfig(settings: MotionSettings): VirtualMotionConfig {
  const { controlMode, sensorView, sensitivity, animationSpeed, azimuthLimit, elevationMin, elevationMax, source, scenario } = settings;
  // Manual view and the simulated sun visit all four directions, so they need the full circle.
  const everywhere = controlMode === 'manual' || (source === 'SIMULATION' && hasSun(scenario));
  return {
    ...DEFAULT_MOTION_CONFIG,
    sensorView,
    sensitivity,
    maxRate: animationSpeed,
    limits: everywhere ? FULL_LIMITS : { az: [-azimuthLimit, azimuthLimit], el: [elevationMin, elevationMax] },
  };
}

export const manualPose = ({ controlMode, manualAzimuth, manualElevation }: Pick<Settings, 'controlMode' | 'manualAzimuth' | 'manualElevation'>): VirtualPose | null =>
  controlMode === 'manual' ? { az: manualAzimuth, el: manualElevation } : null;

/**
 * Where the farm should turn now.
 *
 * - A light direction gives one fixed, bounded target. Endless rotation is impossible.
 * - Even, missing, saturated, dark or stale light gives no target: the farm keeps
 *   its orientation and never drifts back to the centre by itself.
 */
function wantedPose(analysis: LightAnalysis | null, config: VirtualMotionConfig, manual: VirtualPose | null): VirtualPose {
  // Outside narrowed limits the nearest allowed orientation is the target, so the farm turns back without a jump.
  const inside = clampPose(virtualFarm.pose, config.limits);
  if (manual) return clampPose(manual, config.limits);
  const light = estimateLight(virtualFarm.pose, analysis, config);
  if (!light) {
    virtualFarm.target = null;
    return virtualFarm.recentring ? config.neutral : inside;
  }
  virtualFarm.recentring = false;
  const { target } = virtualFarm;
  if (!target || poseDistance(virtualFarm.pose, target) > ARRIVED_DEG || poseDistance(light, target) > LEAVE_DEG) virtualFarm.target = light;
  return virtualFarm.target ?? light;
}

/** Advances the shared orientation by one frame. */
export function advanceVirtualFarm(analysis: LightAnalysis | null, config: VirtualMotionConfig, dtSeconds: number, manual: VirtualPose | null = null): void {
  virtualFarm.pose = stepTowards(virtualFarm.pose, wantedPose(analysis, config, manual), config.maxRate, dtSeconds);
  virtualFarm.shown = followPose(virtualFarm.shown, virtualFarm.pose, dtSeconds);
}
