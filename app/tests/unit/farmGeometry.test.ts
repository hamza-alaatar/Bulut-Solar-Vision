import { Matrix4, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import type { VirtualPose } from '../../src/core/tracking/virtualPose';
import { FARM_SIZES, MODULE, NEAREST_TRACKER, arraySize, createLayout, moduleCount, trackerPlacements } from '../../src/scene/farmLayout';
import { poseToDirection } from '../../src/scene/orientation';
import { createSitePlan } from '../../src/scene/sitePlan';
import { FOUNDATION_TOP, FarmRig, MODULE_PLANE_Z, PIVOT_HEIGHT, actuatorSpan } from '../../src/scene/trackerRig';

const LAYOUTS = Object.entries(FARM_SIZES).map(([id, size]) => [id, createLayout(size)] as const);
const layout = createLayout(FARM_SIZES.standard);
const POSES: VirtualPose[] = [-180, -135, -90, -30, 0, 45, 90, 180].flatMap((az) => [5, 40, 85].map((el) => ({ az, el })));
const matrixAt = (rig: FarmRig, level: 'fixed' | 'module' | 'elevation', index: number) => new Matrix4().fromArray(rig.matrices[level].array, index * 16);

describe('farm sizes', () => {
  it.each([['standard', 12, 24], ['wide', 12, 36], ['large', 18, 36]] as const)('%s has %i trackers and %i modules', (id, trackers, modules) => {
    const size = createLayout(FARM_SIZES[id]);
    const rig = new FarmRig(size);
    expect(FARM_SIZES[id].label).toBe(`${trackers} trackers, ${modules} modules`);
    expect(trackerPlacements(size)).toHaveLength(trackers);
    expect(moduleCount(size)).toBe(modules);
    expect(rig.matrices.module.count).toBe(modules);
    expect(rig.matrices.fixed.count).toBe(trackers);
  });

  it('accepts any other count, centred, with unique names and the nearest tracker first', () => {
    const placements = trackerPlacements(createLayout({ rows: 5, columns: 7, modulesPerTracker: 1 }));
    expect(placements).toHaveLength(35);
    expect(new Set(placements.map(({ id }) => id)).size).toBe(35);
    expect(placements[0]?.id).toBe(NEAREST_TRACKER);
    expect(placements.reduce((sum, { x }) => sum + x, 0)).toBeCloseTo(0);
    expect(placements.reduce((sum, { z }) => sum + z, 0)).toBeCloseTo(0);
  });
});

describe('coordinates', () => {
  it.each([
    ['north', 0, 0, [0, 0, -1]], ['east', 90, 0, [1, 0, 0]], ['south', 180, 0, [0, 0, 1]], ['west', -90, 0, [-1, 0, 0]], ['up', 0, 90, [0, 1, 0]],
  ] as const)('%s is azimuth %i, elevation %i', (_name, az, el, expected) => {
    poseToDirection({ az, el }).forEach((value, i) => expect(value).toBeCloseTo(expected[i] as number, 12));
  });
});

describe('mechanical hierarchy', () => {
  it('chains foundation, column, azimuth pivot, elevation pivot, frame and modules', () => {
    for (const tracker of new FarmRig(layout).trackers) {
      expect(tracker.modules).toHaveLength(2);
      for (const module of tracker.modules) expect(module.parent).toBe(tracker.mountingFrame);
      expect(tracker.mountingFrame.parent).toBe(tracker.elevationPivot);
      expect(tracker.elevationPivot.parent).toBe(tracker.azimuthPivot);
      expect(tracker.azimuthPivot.parent).toBe(tracker.column);
      expect(tracker.column.parent).toBe(tracker.foundation);
      expect(tracker.foundation.parent).toBeNull();
    }
  });

  it('turns about each own mast and never moves a foundation', () => {
    const rig = new FarmRig(layout);
    const fixed = Array.from(rig.matrices.fixed.array);
    for (const pose of POSES) {
      rig.setOrientation(pose);
      expect(Array.from(rig.matrices.fixed.array)).toEqual(fixed);
      for (const { azimuthPivot, elevationPivot, column, placement } of rig.trackers) {
        expect(column.getWorldPosition(new Vector3()).toArray()).toEqual([placement.x, FOUNDATION_TOP, placement.z]);
        for (const pivot of [azimuthPivot, elevationPivot]) {
          const position = pivot.getWorldPosition(new Vector3());
          expect(position.distanceTo(new Vector3(placement.x, PIVOT_HEIGHT, placement.z))).toBeLessThan(1e-9);
        }
        // The azimuth stage stays upright: only the elevation stage tilts.
        expect(new Vector3(0, 1, 0).transformDirection(azimuthPivot.matrixWorld).y).toBeCloseTo(1, 12);
      }
    }
  });

  it('keeps the elevation actuator attached, with a possible stroke', () => {
    const lengths = Array.from({ length: 81 }, (_, i) => actuatorSpan(((i + 5) * Math.PI) / 180).length);
    const [shortest, longest] = [Math.min(...lengths), Math.max(...lengths)];
    expect(shortest).toBeGreaterThan(0.2);
    expect(longest - shortest).toBeLessThan(shortest);
  });
});

describe('synchronised movement', () => {
  it.each(LAYOUTS)('%s: every module faces the same direction, which is the shared pose', (_id, size) => {
    const rig = new FarmRig(size);
    for (const pose of POSES) {
      rig.setOrientation(pose);
      const expected = new Vector3(...poseToDirection(pose));
      for (let i = 0; i < rig.matrices.module.count; i += 1) {
        const normal = new Vector3(0, 0, -1).transformDirection(matrixAt(rig, 'module', i));
        expect(normal.distanceTo(expected)).toBeLessThan(1e-6);
      }
    }
  });

  it('raises the upper edge towards the sky when the elevation falls', () => {
    const rig = new FarmRig(layout);
    const top = (el: number) => {
      rig.setOrientation({ az: 0, el });
      return new Vector3(0, MODULE.height / 2, 0).applyMatrix4(matrixAt(rig, 'module', 0)).y;
    };
    expect(top(5)).toBeGreaterThan(top(40));
    expect(top(40)).toBeGreaterThan(top(85));
  });

  it.each(LAYOUTS)('%s: arrays never touch a neighbour or the ground', (_id, size) => {
    const { width, height } = arraySize(size.modulesPerTracker);
    const rig = new FarmRig(size);
    for (const pose of POSES) {
      rig.setOrientation(pose);
      const inverse = matrixAt(rig, 'elevation', 0).invert();
      for (let i = 0; i < rig.trackers.length; i += 1) {
        const matrix = matrixAt(rig, 'elevation', i);
        for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) {
          const corner = new Vector3((x * width) / 2, (y * height) / 2, MODULE_PLANE_Z).applyMatrix4(matrix);
          expect(corner.y).toBeGreaterThan(FOUNDATION_TOP);
        }
        if (i === 0) continue;
        // Shifted copies of one rectangle touch only if the shift lies in its plane and is smaller than the rectangle.
        const shift = new Vector3().setFromMatrixPosition(matrix).applyMatrix4(inverse);
        expect(Math.abs(shift.x) > width || Math.abs(shift.y) > height || Math.abs(shift.z) > MODULE.depth).toBe(true);
      }
    }
  });

  it.each(LAYOUTS)('%s: cabinet and compass stay outside the swept area', (_id, size) => {
    const { sweep, cabinet, compass } = createSitePlan(size);
    for (const { x, z } of trackerPlacements(size)) {
      expect(Math.hypot(x - cabinet.x, z - cabinet.z)).toBeGreaterThan(sweep + 0.5);
      expect(Math.hypot(x - compass.x, z - compass.z)).toBeGreaterThan(sweep + compass.radius);
    }
  });
});
