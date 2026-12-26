import { PIVOT_HEIGHT } from './trackerRig';
import { cabinetPoints, farmView, fit, lowPoints, overheadPoints, stationView, OVERVIEW_ANGLE, type CameraView, type FreeArea, type Viewport } from './camera';
import { trackerPlacements, type FarmLayout, type TrackerPlacement } from './farmLayout';
import { poseToDirection } from './orientation';

/** The cinematic camera shows these in turn. `opening` only runs once, at the start of a presentation. */
export const SHOTS = [
  { id: 'farm', label: 'Solar farm', seconds: 18 },
  { id: 'panel', label: 'Panel', seconds: 13 },
  { id: 'low', label: 'Low angle', seconds: 14 },
  { id: 'overhead', label: 'Overhead', seconds: 13 },
  { id: 'sensors', label: 'Sensors', seconds: 13 },
] as const;

export type ShotId = (typeof SHOTS)[number]['id'];
export type TourStop = ShotId | 'opening';

export const OPENING_SECONDS = 10;
/** Length of the flight from one shot to the next. */
export const FLIGHT_SECONDS = 3.6;

export const shotSeconds = (stop: TourStop): number => SHOTS.find(({ id }) => id === stop)?.seconds ?? OPENING_SECONDS;

/** Next or previous shot. The opening leads into the first one. */
export function neighbour(stop: TourStop, step: 1 | -1): ShotId {
  const index = SHOTS.findIndex(({ id }) => id === stop);
  return (SHOTS[index === -1 ? 0 : (index + step + SHOTS.length) % SHOTS.length] ?? SHOTS[0]).id;
}

type Point = readonly [number, number, number];

/** A camera position as a circle around its target. Mixing two of them never cuts through the farm in a straight line. */
export interface Orbit {
  target: Point;
  /** Side the camera stands on, on the internal compass. */
  az: number;
  el: number;
  distance: number;
}

const DEG = 180 / Math.PI;

export function orbitOf({ position, target }: CameraView): Orbit {
  const [x, y, z] = [position[0] - target[0], position[1] - target[1], position[2] - target[2]];
  const distance = Math.hypot(x, y, z);
  return { target, az: Math.atan2(x, -z) * DEG, el: Math.asin(y / distance) * DEG, distance };
}

export function viewOf({ target, az, el, distance }: Orbit): CameraView {
  const [x, y, z] = poseToDirection({ az, el });
  return { target, position: [target[0] + x * distance, target[1] + y * distance, target[2] + z * distance] };
}

const mix = (a: number, b: number, share: number): number => a + (b - a) * share;

/** Between two orbits, on the short way around. */
export function mixOrbits(from: Orbit, to: Orbit, share: number): Orbit {
  const turn = ((((to.az - from.az + 180) % 360) + 360) % 360) - 180;
  return {
    target: [mix(from.target[0], to.target[0], share), mix(from.target[1], to.target[1], share), mix(from.target[2], to.target[2], share)],
    az: from.az + turn * share,
    el: mix(from.el, to.el, share),
    distance: from.distance * (to.distance / from.distance) ** share,
  };
}

/** Starts and ends without a jerk. */
export const ease = (share: number): number => {
  const t = Math.min(1, Math.max(0, share));
  return t * t * t * (t * (t * 6 - 15) + 10);
};

/** The camera glides from one orbit to the other during a shot. */
export interface ShotPlan {
  from: Orbit;
  to: Orbit;
}

/** Trackers ordered by their distance to a camera on the given side, nearest first. */
function nearestTo(az: number, layout: FarmLayout): TrackerPlacement[] {
  const [x, , z] = poseToDirection({ az, el: 0 });
  return trackerPlacements(layout).toSorted((a, b) => b.x * x + b.z * z - (a.x * x + a.z * z));
}

/** How narrow the farm looks from a side: 0 along its long front, 1 from its end. */
const narrowness = (az: number): number => Math.abs(Math.sin(az / DEG));

/**
 * The camera stands to the right or to the left of where the panels face. +1 is
 * the side of the overview. The other one is taken when it shows the farm wider.
 */
export const betterSide = (panelAzimuth: number, offset: number): 1 | -1 => (narrowness(panelAzimuth - offset) < narrowness(panelAzimuth + offset) - 0.15 ? -1 : 1);

/**
 * Plans one shot. `panelAzimuth` is where the panels face when it starts, so the
 * camera always takes the side that shows the cells, whatever the light does.
 */
export function planShot(stop: TourStop, panelAzimuth: number, layout: FarmLayout, viewport: Viewport, area: FreeArea): ShotPlan {
  const around = (view: CameraView, from: Partial<Orbit>, to: Partial<Orbit>, closer = 1): ShotPlan => {
    const base = orbitOf(view);
    return { from: { ...base, ...from }, to: { ...base, ...to, distance: base.distance * closer } };
  };
  switch (stop) {
    case 'opening':
    case 'farm': {
      const side = betterSide(panelAzimuth, OVERVIEW_ANGLE.az);
      const az = panelAzimuth + side * OVERVIEW_ANGLE.az;
      const wide = orbitOf(farmView(layout, viewport, area, { az, el: OVERVIEW_ANGLE.el }));
      if (stop === 'farm') return { from: wide, to: { ...wide, az: az - side * 22, el: OVERVIEW_ANGLE.el - 5, distance: wide.distance * 0.95 } };
      return { from: { ...wide, az: az + side * 46, el: 7, distance: wide.distance * 0.62 }, to: wide };
    }
    case 'panel': {
      const az = panelAzimuth + 24;
      const { x, z } = nearestTo(az, layout)[0] ?? { x: 0, z: 0 };
      const cell: Point[] = [[x - 0.8, PIVOT_HEIGHT - 0.5, z], [x + 0.8, PIVOT_HEIGHT + 0.6, z], [x, PIVOT_HEIGHT - 0.5, z - 0.8], [x, PIVOT_HEIGHT + 0.6, z + 0.8]];
      return around(fit(cell, { az, el: 45 }, viewport, area), {}, { az: az - 34, el: 52 }, 0.9);
    }
    case 'low': {
      const side = betterSide(panelAzimuth, 30);
      const az = panelAzimuth + side * 30;
      const front = nearestTo(az, layout).slice(0, Math.ceil(layout.columns / 2) + 1);
      return around(fit(lowPoints(front, layout), { az, el: 5 }, viewport, area), {}, { az: az - side * 16, el: 8 }, 0.94);
    }
    case 'overhead': {
      // From above every side shows the cells, so the long front of the farm fills the picture.
      const az = Math.cos(panelAzimuth / DEG) >= 0 ? 0 : 180;
      return around(fit([...overheadPoints(layout), ...cabinetPoints(layout)], { az, el: 86 }, viewport, area), {}, { az: az + 20, el: 74 }, 0.96);
    }
    case 'sensors':
      return around(stationView(layout, viewport, area), { az: 44, el: 16 }, { az: 16, el: 24 }, 0.94);
  }
}

/** Camera of a running shot. `flight`: where the camera was when the shot was chosen. */
export function tourOrbit(stop: TourStop, plan: ShotPlan, drifted: number, flight: { from: Orbit; seconds: number } | null): Orbit {
  const share = Math.min(1, drifted / shotSeconds(stop));
  const goal = mixOrbits(plan.from, plan.to, stop === 'opening' ? ease(share) : share);
  return flight ? mixOrbits(flight.from, goal, ease(flight.seconds / FLIGHT_SECONDS)) : goal;
}
