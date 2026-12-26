import { arraySize, trackerPlacements, type FarmLayout } from './farmLayout';
import { CABINET } from './geometry/equipment';

type Ground = readonly [x: number, z: number];

export interface Conduit {
  /** sensor: readings travel to the controller. orientation: the shared pose travels to the trackers. */
  kind: 'sensor' | 'orientation';
  points: Ground[];
}

export interface SitePlan {
  /** Radius around a mast that its array can sweep. */
  sweep: number;
  /** Half size of the paved area. */
  halfWidth: number;
  halfDepth: number;
  cabinet: { x: number; z: number };
  compass: { x: number; z: number; radius: number };
  /** The post with the four fixed sensors and the ESP32. */
  station: { x: number; z: number };
  conduits: Conduit[];
}

/** Places everything around the trackers, for any farm size. */
export function createSitePlan(layout: FarmLayout): SitePlan {
  const { width, height } = arraySize(layout.modulesPerTracker);
  const sweep = Math.hypot(width, height) / 2;
  const halfWidth = ((layout.columns - 1) / 2) * layout.pitch + sweep + 0.12;
  const halfDepth = ((layout.rows - 1) / 2) * layout.pitch + sweep + 0.12;
  const cabinet = { x: halfWidth - 2.7, z: halfDepth + 2.5 };
  // In front of the first row, on the side that the panels face at the start.
  const compass = { x: 2.8, z: -halfDepth - 2.1, radius: 1.35 };

  const trunk = halfWidth + 0.42;
  const feed = halfDepth + 0.62;
  const front = cabinet.z - CABINET.depth / 2;
  const placements = trackerPlacements(layout);
  const conduits: Conduit[] = [{ kind: 'orientation', points: [[cabinet.x - 0.2, front], [cabinet.x - 0.2, feed], [trunk, feed], [trunk, (placements[0]?.z ?? 0) + 0.12]] }];
  for (let row = 0; row < layout.rows; row += 1) {
    const inRow = placements.slice(row * layout.columns, (row + 1) * layout.columns);
    const z = (inRow[0]?.z ?? 0) + 0.12;
    conduits.push({ kind: 'orientation', points: [[trunk, z], [inRow.at(-1)?.x ?? 0, z]] });
  }
  const station = { x: halfWidth + 1.75, z: 0.4 - halfDepth / 2 };
  const lane = trunk + 0.2;
  conduits.push({ kind: 'sensor', points: [[station.x - 0.4, station.z], [lane, station.z], [lane, feed + 0.2], [cabinet.x + 0.1, feed + 0.2], [cabinet.x + 0.1, front]] });
  return { sweep, halfWidth, halfDepth, cabinet, compass, station, conduits };
}
