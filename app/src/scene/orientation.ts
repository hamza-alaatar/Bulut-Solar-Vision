import type { VirtualPose } from '../core/tracking/virtualPose';

export const RAD = Math.PI / 180;

/**
 * Scene axes: +Y up, -Z virtual south, +X virtual west. Azimuth grows clockwise
 * seen from above. A panel at azimuth 0 and elevation 0 faces -Z, straight ahead
 * of the sensors.
 */
export const azimuthRotationY = (pose: VirtualPose): number => -pose.az * RAD;
export const elevationRotationX = (pose: VirtualPose): number => pose.el * RAD;

/** Unit vector of the panel normal. */
export function poseToDirection({ az, el }: VirtualPose): [number, number, number] {
  return [Math.sin(az * RAD) * Math.cos(el * RAD), Math.sin(el * RAD), -Math.cos(az * RAD) * Math.cos(el * RAD)];
}
