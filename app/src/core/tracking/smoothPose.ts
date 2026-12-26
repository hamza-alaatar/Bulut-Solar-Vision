import type { VirtualPose } from './virtualPose';

/** Pose shown on the screen, with its velocity in degrees per second. */
export interface MovingPose extends VirtualPose {
  azRate: number;
  elRate: number;
}

/** Natural frequency in 1/s. The shown pose settles about 0.4 s after the tracked pose stops. */
const FREQUENCY = 12;

export const atRest = ({ az, el }: VirtualPose): MovingPose => ({ az, el, azRate: 0, elRate: 0 });

/**
 * Follows the tracked pose like a critically damped drive: it accelerates and
 * brakes smoothly and does not overshoot. The step is the exact solution of the
 * spring equation, so the result does not depend on the frame rate.
 */
export function followPose(shown: MovingPose, tracked: VirtualPose, dtSeconds: number): MovingPose {
  const dt = Math.max(0, dtSeconds);
  const decay = Math.exp(-FREQUENCY * dt);
  const axis = (position: number, rate: number, target: number): [number, number] => {
    const offset = position - target;
    const slope = rate + FREQUENCY * offset;
    const next = (offset + slope * dt) * decay;
    const nextRate = (rate - FREQUENCY * slope * dt) * decay;
    // Below a thousandth of a degree the drive is standing still.
    return Math.abs(next) < 1e-3 && Math.abs(nextRate) < 1e-2 ? [target, 0] : [target + next, nextRate];
  };
  const [az, azRate] = axis(shown.az, shown.azRate, tracked.az);
  const [el, elRate] = axis(shown.el, shown.elRate, tracked.el);
  return { az, el, azRate, elRate };
}
