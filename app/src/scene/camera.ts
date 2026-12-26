import { PerspectiveCamera, Vector3 } from 'three';
import type { VirtualPose } from '../core/tracking/virtualPose';
import { NARROW_BELOW } from '../ui/useMediaQuery';
import { arraySize, trackerPlacements, type FarmLayout, type TrackerPlacement } from './farmLayout';
import { CABINET } from './geometry/equipment';
import { poseToDirection } from './orientation';
import { createSitePlan } from './sitePlan';
import { PIVOT_HEIGHT } from './trackerRig';

export const FIELD_OF_VIEW = 20;

export const CAMERA_PRESETS = [
  { id: 'overview', label: 'Farm overview' },
  { id: 'low', label: 'Low-angle industrial view' },
  { id: 'detail', label: 'Tracker detail' },
  { id: 'top', label: 'Top view' },
] as const;

export type CameraPreset = (typeof CAMERA_PRESETS)[number]['id'];

type Point = readonly [number, number, number];

export interface CameraView {
  position: Point;
  target: Point;
}

/** Part of the window that the dashboard leaves free, in fractions from the top left. */
export interface FreeArea {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

export interface Viewport {
  width: number;
  height: number;
  /** Height of the title over the picture. Only small screens need it, the other margins are fixed. */
  head?: number;
}

/** Pages with cards in different places. `launch`: the page that starts the presentation. `open`: the cards are hidden. */
export type SceneLayout = 'overview' | 'sensors' | 'control' | 'analytics' | 'configuration' | 'connection' | 'launch' | 'presentation' | 'open';

/** Margins in pixels that the cards of each page cover: left, top, right, bottom. Second row: small windows. */
const MARGINS: Record<SceneLayout, readonly [regular: readonly [number, number, number, number], compact: readonly [number, number, number, number]]> = {
  overview: [[404, 92, 24, 244], [322, 74, 12, 196]],
  sensors: [[530, 110, 630, 50], [404, 84, 476, 30]],
  control: [[480, 100, 350, 50], [410, 80, 284, 40]],
  analytics: [[1206, 130, 24, 488], [890, 118, 16, 346]],
  configuration: [[600, 100, 40, 40], [520, 74, 20, 30]],
  connection: [[1096, 130, 30, 60], [936, 118, 20, 40]],
  launch: [[560, 100, 40, 40], [470, 74, 20, 30]],
  presentation: [[70, 90, 70, 190], [48, 70, 48, 150]],
  open: [[110, 92, 40, 40], [96, 74, 20, 30]],
};

type Margins = readonly [left: number, top: number, right: number, bottom: number];

/**
 * On phones and tablets the cards stand under or beside the 3D view, so only the
 * camera buttons at its lower edge cover it. A presentation still fills the window.
 */
function narrowMargins({ width, height, head = 0 }: Viewport, layout: SceneLayout): Margins {
  // Upright, the readings of a presentation stand under each other and need more room.
  if (layout === 'presentation') return width < height ? [14, 118, 14, 320] : height < 560 ? [16, 56, 16, 112] : [32, 74, 32, 190];
  return layout === 'sensors' ? [12, head + 8, 12, 12] : [10, head + 6, 10, 66];
}

const isNarrow = ({ width }: Viewport): boolean => width < NARROW_BELOW;

export const isCompact = ({ width, height }: Viewport): boolean => height <= 820 || width < 1500;

/** The direction card stands in a corner that only the slanted views leave empty. */
const CARD_COLUMN = [350, 272] as const;

export function freeArea(viewport: Viewport, layout: SceneLayout = 'overview', view: string = 'overview'): FreeArea {
  const { width, height } = viewport;
  const size = isCompact(viewport) ? 1 : 0;
  const narrow = isNarrow(viewport);
  const [left, top, margin, bottom] = narrow ? narrowMargins(viewport, layout) : MARGINS[layout][size];
  const right = view === 'top' && layout === 'overview' && !narrow ? CARD_COLUMN[size] : margin;
  return { left: left / width, right: 1 - right / width, top: top / height, bottom: 1 - bottom / height };
}

/** Shift of the picture in pixels that puts the orbit centre into the middle of the free area. */
export function lensShift(viewport: Viewport, { left, right, top, bottom }: FreeArea): { x: number; y: number } {
  return { x: (0.5 - (left + right) / 2) * viewport.width, y: (0.5 - (top + bottom) / 2) * viewport.height };
}

/** Up to this proportion of the picture its height decides about the lens. */
const WIDE = 1.5;
const RAD = Math.PI / 180;

/**
 * The lens opens on tall pictures, so that a phone sees the farm from about the
 * same distance as a wide screen and not as a tiny strip far away.
 */
export function fieldOfView(viewport: Viewport): number {
  const aspect = viewport.width / viewport.height;
  return aspect >= WIDE || !isNarrow(viewport) ? FIELD_OF_VIEW : (2 * Math.atan((Math.tan((FIELD_OF_VIEW / 2) * RAD) * WIDE) / aspect)) / RAD;
}

export function applyLens(camera: PerspectiveCamera, viewport: Viewport, { x, y }: { x: number; y: number }): void {
  camera.fov = fieldOfView(viewport);
  camera.aspect = viewport.width / viewport.height;
  camera.setViewOffset(viewport.width, viewport.height, x, y, viewport.width, viewport.height);
}

/**
 * Closest camera that looks from the given direction and still shows all points
 * inside the area. Works on the real projection, so it fits any window size.
 */
export function fit(points: readonly Point[], from: VirtualPose, viewport: Viewport, area: FreeArea): CameraView {
  const camera = new PerspectiveCamera(FIELD_OF_VIEW, 1, 0.1, 500);
  applyLens(camera, viewport, lensShift(viewport, area));
  const towardsCamera = new Vector3(...poseToDirection(from));
  const target = points.reduce((sum, point) => sum.add(new Vector3(...point)), new Vector3()).divideScalar(points.length);
  const projected = new Vector3();
  let distance = 30;

  const bounds = () => {
    camera.position.copy(target).addScaledVector(towardsCamera, distance);
    camera.lookAt(target);
    camera.updateMatrixWorld();
    let [minX, maxX, minY, maxY] = [Infinity, -Infinity, Infinity, -Infinity];
    for (const point of points) {
      projected.set(...point).project(camera);
      minX = Math.min(minX, (projected.x + 1) / 2);
      maxX = Math.max(maxX, (projected.x + 1) / 2);
      minY = Math.min(minY, (1 - projected.y) / 2);
      maxY = Math.max(maxY, (1 - projected.y) / 2);
    }
    return { minX, maxX, minY, maxY };
  };

  const right = new Vector3();
  const up = new Vector3();
  for (let i = 0; i < 24; i += 1) {
    const { minX, maxX, minY, maxY } = bounds();
    const scale = Math.max((maxX - minX) / (area.right - area.left), (maxY - minY) / (area.bottom - area.top));
    distance = Math.min(200, Math.max(1.5, distance * (1 + (scale - 1) * 0.8)));
    const worldHeight = 2 * distance * Math.tan((camera.fov / 2) * RAD);
    right.setFromMatrixColumn(camera.matrixWorld, 0);
    up.setFromMatrixColumn(camera.matrixWorld, 1);
    target.addScaledVector(right, ((minX + maxX) / 2 - (area.left + area.right) / 2) * worldHeight * camera.aspect * 0.8);
    target.addScaledVector(up, ((area.top + area.bottom) / 2 - (minY + maxY) / 2) * worldHeight * 0.8);
  }
  return { position: target.clone().addScaledVector(towardsCamera, distance).toArray(), target: target.toArray() };
}

/** Points around one array that should stay in the picture. */
function arrayPoints({ x, z }: { x: number; z: number }, reach: number, low = 0.1, high = PIVOT_HEIGHT + 0.85): Point[] {
  return [[-1, -1], [1, -1], [1, 1], [-1, 1]].flatMap(([dx, dz]): Point[] => {
    const [px, pz] = [x + (dx as number) * reach, z + (dz as number) * reach];
    return [[px, low, pz], [px, high, pz]];
  });
}

const reachOf = (layout: FarmLayout): number => arraySize(layout.modulesPerTracker).width * 0.42;

/** From the ground to the top edge of the given trackers. */
export const lowPoints = (placements: readonly TrackerPlacement[], layout: FarmLayout): Point[] => placements.flatMap((placement) => arrayPoints(placement, reachOf(layout), 0));

function compassPoints(layout: FarmLayout): Point[] {
  const { x, z, radius } = createSitePlan(layout).compass;
  return [[x + radius, 0, z], [x, 0, z + radius], [x, 0, z - radius]];
}

const stationPoints = (layout: FarmLayout): Point[] => arrayPoints(createSitePlan(layout).station, 0.5, 0, 2);

export function cabinetPoints(layout: FarmLayout): Point[] {
  const { x, z } = createSitePlan(layout).cabinet;
  return [[x - 1.3, 1.6, z], [x + 1.3, 1.6, z], [x, 0, z - 0.6], [x, 0, z + 0.6]];
}

/** Everything that belongs into a view from above. */
export const overheadPoints = (layout: FarmLayout): Point[] => [
  ...trackerPlacements(layout).flatMap((placement) => arrayPoints(placement, reachOf(layout) * 1.15, 0.5)),
  ...compassPoints(layout),
  ...stationPoints(layout),
];

/** Side of the default view, clockwise from the direction the panels face at the start. */
export const OVERVIEW_ANGLE: VirtualPose = { az: 40, el: 34 };

/** The whole farm from any side. The page decides which part of the window is free. */
export function farmView(layout: FarmLayout, viewport: Viewport, area: FreeArea, from: VirtualPose = OVERVIEW_ANGLE): CameraView {
  const reach = reachOf(layout);
  const { cabinet } = createSitePlan(layout);
  const equipment: Point[] = [...stationPoints(layout), [cabinet.x, 0, cabinet.z], [cabinet.x, 1.6, cabinet.z]];
  return fit([...trackerPlacements(layout).flatMap((placement) => arrayPoints(placement, reach, 0.5)), ...equipment], from, viewport, area);
}

/** One tracker from a comfortable distance. `azimuth` is the side the camera stands on. */
export function focusView(layout: FarmLayout, trackerId: string, viewport: Viewport, area: FreeArea, azimuth: number): CameraView | null {
  const placement = trackerPlacements(layout).find(({ id }) => id === trackerId);
  if (!placement) return null;
  return fit(arrayPoints(placement, arraySize(layout.modulesPerTracker).width * 0.46), { az: azimuth, el: 38 }, viewport, area);
}

/** The four fixed sensors and the ESP32. */
export function stationView(layout: FarmLayout, viewport: Viewport, area: FreeArea): CameraView {
  const { station } = createSitePlan(layout);
  return fit(arrayPoints(station, 0.5, 0, 2.55), { az: 38, el: 22 }, viewport, area);
}

export function presetView(preset: CameraPreset, layout: FarmLayout, viewport: Viewport, area: FreeArea = freeArea(viewport)): CameraView {
  const placements = trackerPlacements(layout);
  switch (preset) {
    case 'overview':
      return farmView(layout, viewport, area);
    case 'low':
      return fit(lowPoints(placements.slice(0, Math.ceil(layout.columns / 2) + 1), layout), { az: 28, el: 5 }, viewport, area);
    case 'detail':
      // The end of the front row that is away from the sensor station, seen from behind.
      return fit(arrayPoints(placements[layout.columns - 1] ?? { x: 0, z: 0 }, 0.5, 0, PIVOT_HEIGHT + 1.1), { az: -118, el: 12 }, viewport, area);
    case 'top':
      // Seen from slightly south, so that virtual north is at the top of the screen.
      return fit(overheadPoints(layout), { az: 0, el: 88 }, viewport, area);
  }
}

/** The default overview at the reference window size. */
export const defaultView = (layout: FarmLayout): CameraView => presetView('overview', layout, { width: 1920, height: 1080 });

const GROUND_CLEARANCE = 0.32;
const STATION_CLEARANCE = 2.7;
const smoothstep = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/**
 * Lowest allowed camera height above a ground position: just above the ground in
 * the open, and above everything that can move or stand there inside the farm.
 */
export function minimumCameraHeight(x: number, z: number, layout: FarmLayout): number {
  const { halfWidth, halfDepth, cabinet, station } = createSitePlan(layout);
  const farm = Math.max(Math.abs(x) - halfWidth, Math.abs(z) - halfDepth);
  const box = Math.max(Math.abs(x - cabinet.x) - CABINET.width / 2, Math.abs(z - cabinet.z) - CABINET.depth / 2);
  const aboveFarm = PIVOT_HEIGHT + arraySize(layout.modulesPerTracker).height / 2 + 0.85;
  const aboveCabinet = CABINET.base + CABINET.height + 0.5;
  return Math.max(
    GROUND_CLEARANCE,
    GROUND_CLEARANCE + (aboveFarm - GROUND_CLEARANCE) * (1 - smoothstep(0.15, 1.6, farm)),
    GROUND_CLEARANCE + (aboveCabinet - GROUND_CLEARANCE) * (1 - smoothstep(0.3, 1.4, box)),
    GROUND_CLEARANCE + (STATION_CLEARANCE - GROUND_CLEARANCE) * (1 - smoothstep(0.7, 1.5, Math.hypot(x - station.x, z - station.z))),
  );
}
