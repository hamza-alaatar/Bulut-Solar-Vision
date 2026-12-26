/** A 72-cell photovoltaic module, in metres. Common real dimensions. */
export const MODULE = { width: 1.002, height: 2.008, depth: 0.035, gap: 0.022 } as const;

export const FARM_SIZES = {
  standard: { label: '12 trackers, 24 modules', rows: 3, columns: 4, modulesPerTracker: 2 },
  wide: { label: '12 trackers, 36 modules', rows: 3, columns: 4, modulesPerTracker: 3 },
  large: { label: '18 trackers, 36 modules', rows: 3, columns: 6, modulesPerTracker: 2 },
} as const;

export type FarmSize = keyof typeof FARM_SIZES;

export interface FarmLayout {
  rows: number;
  columns: number;
  modulesPerTracker: number;
  /** Distance between neighbouring masts in metres, the same along and across the rows. */
  pitch: number;
}

export interface TrackerPlacement {
  id: string;
  x: number;
  z: number;
}

/** Free space left between two neighbouring arrays in their worst common orientation. */
const CLEARANCE = 0.12;

export function arraySize(modulesPerTracker: number): { width: number; height: number } {
  return { width: modulesPerTracker * MODULE.width + (modulesPerTracker - 1) * MODULE.gap, height: MODULE.height };
}

/**
 * All arrays share one orientation, so two neighbours are shifted copies of the
 * same rectangle. Copies shifted by more than the diagonal can never touch, at
 * any azimuth and elevation.
 */
export function createLayout(size: Pick<FarmLayout, 'rows' | 'columns' | 'modulesPerTracker'>): FarmLayout {
  const { width, height } = arraySize(size.modulesPerTracker);
  const { rows, columns, modulesPerTracker } = size;
  return { rows, columns, modulesPerTracker, pitch: Math.hypot(width, height) + CLEARANCE };
}

export const moduleCount = ({ rows, columns, modulesPerTracker }: FarmLayout): number => rows * columns * modulesPerTracker;

/**
 * Mast positions, centred on the origin. The first row faces the default view.
 * T-01 is its nearest tracker, so numbers grow from left to right on the screen.
 */
export function trackerPlacements({ rows, columns, pitch }: FarmLayout): TrackerPlacement[] {
  return Array.from({ length: rows * columns }, (_, i) => ({
    id: `T-${String(i + 1).padStart(2, '0')}`,
    x: ((columns - 1) / 2 - (i % columns)) * pitch,
    z: (Math.floor(i / columns) - (rows - 1) / 2) * pitch,
  }));
}

/** Shown by the tracker detail view and focused when nothing else is selected. */
export const NEAREST_TRACKER = 'T-01';
