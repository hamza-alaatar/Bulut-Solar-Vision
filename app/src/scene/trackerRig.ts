import { InstancedBufferAttribute, Object3D } from 'three';
import type { VirtualPose } from '../core/tracking/virtualPose';
import { MODULE, trackerPlacements, type FarmLayout, type TrackerPlacement } from './farmLayout';
import { azimuthRotationY, elevationRotationX } from './orientation';

/** Heights above the ground in metres. */
export const FOUNDATION_TOP = 0.22;
export const COLUMN_TOP = 1.2;
export const PIVOT_HEIGHT = 1.55;
/** The module plane sits in front of the elevation axis, on top of the rails. */
export const MODULE_PLANE_Z = -0.1275;

/**
 * Ends of the elevation actuator in the y-z plane: `base` on the arm that turns
 * with the azimuth drive, `rod` on the panel frame. Chosen so that the retracted
 * length stays longer than the stroke, as in a real linear actuator.
 */
export const ACTUATOR = { base: { y: -0.65, z: 0.3 }, rod: { y: 0.55, z: -0.04 } } as const;

/** Direction and length of the actuator for an elevation, seen from the azimuth pivot. */
export function actuatorSpan(elevationRotation: number): { angle: number; length: number } {
  const { base, rod } = ACTUATOR;
  const cos = Math.cos(elevationRotation);
  const sin = Math.sin(elevationRotation);
  const dy = rod.y * cos - rod.z * sin - base.y;
  const dz = rod.y * sin + rod.z * cos - base.z;
  return { angle: Math.atan2(dz, dy), length: Math.hypot(dy, dz) };
}

/**
 * The kinematic chain of one tracker. Only the two pivots ever rotate:
 *
 *   foundation > column > azimuthPivot > elevationPivot > mountingFrame > modules
 */
export class TrackerNode {
  readonly foundation = new Object3D();
  readonly column = new Object3D();
  readonly azimuthPivot = new Object3D();
  readonly actuatorBody = new Object3D();
  readonly elevationPivot = new Object3D();
  readonly actuatorRod = new Object3D();
  readonly mountingFrame = new Object3D();
  readonly modules: Object3D[];

  constructor(
    readonly placement: TrackerPlacement,
    modulesPerTracker: number,
  ) {
    this.foundation.position.set(placement.x, 0, placement.z);
    this.column.position.y = FOUNDATION_TOP;
    this.azimuthPivot.position.y = PIVOT_HEIGHT - FOUNDATION_TOP;
    this.actuatorBody.position.set(0, ACTUATOR.base.y, ACTUATOR.base.z);
    this.actuatorRod.position.set(0, ACTUATOR.rod.y, ACTUATOR.rod.z);
    this.modules = Array.from({ length: modulesPerTracker }, (_, i) => {
      const module = new Object3D();
      module.position.set((i - (modulesPerTracker - 1) / 2) * (MODULE.width + MODULE.gap), 0, MODULE_PLANE_Z);
      return module;
    });
    this.foundation.add(this.column);
    this.column.add(this.azimuthPivot);
    this.azimuthPivot.add(this.actuatorBody, this.elevationPivot);
    this.elevationPivot.add(this.actuatorRod, this.mountingFrame);
    this.mountingFrame.add(...this.modules);
    this.foundation.updateMatrixWorld(true);
  }

  setOrientation(pose: VirtualPose): void {
    const elevation = elevationRotationX(pose);
    const { angle } = actuatorSpan(elevation);
    this.azimuthPivot.rotation.y = azimuthRotationY(pose);
    this.elevationPivot.rotation.x = elevation;
    this.actuatorBody.rotation.x = angle;
    this.actuatorRod.rotation.x = angle + Math.PI - elevation;
    this.foundation.updateMatrixWorld();
  }
}

/** Parts that move together. Every mesh of a level shares one set of instance matrices. */
export type RigLevel = 'fixed' | 'azimuth' | 'actuatorBody' | 'actuatorRod' | 'elevation' | 'module';

/** All trackers, driven by one shared pose. */
export class FarmRig {
  readonly trackers: TrackerNode[];
  readonly matrices: Record<RigLevel, InstancedBufferAttribute>;
  private readonly nodes: Record<RigLevel, Object3D[]>;

  constructor(readonly layout: FarmLayout) {
    this.trackers = trackerPlacements(layout).map((placement) => new TrackerNode(placement, layout.modulesPerTracker));
    this.nodes = {
      fixed: this.trackers.map((tracker) => tracker.foundation),
      azimuth: this.trackers.map((tracker) => tracker.azimuthPivot),
      actuatorBody: this.trackers.map((tracker) => tracker.actuatorBody),
      actuatorRod: this.trackers.map((tracker) => tracker.actuatorRod),
      elevation: this.trackers.map((tracker) => tracker.mountingFrame),
      module: this.trackers.flatMap((tracker) => tracker.modules),
    };
    this.matrices = Object.fromEntries(
      Object.entries(this.nodes).map(([level, nodes]) => [level, new InstancedBufferAttribute(new Float32Array(nodes.length * 16), 16)]),
    ) as Record<RigLevel, InstancedBufferAttribute>;
    this.write('fixed');
  }

  setOrientation(pose: VirtualPose): void {
    for (const tracker of this.trackers) tracker.setOrientation(pose);
    for (const level of ['azimuth', 'actuatorBody', 'actuatorRod', 'elevation', 'module'] as const) this.write(level);
  }

  private write(level: RigLevel): void {
    const attribute = this.matrices[level];
    this.nodes[level].forEach((node, i) => node.matrixWorld.toArray(attribute.array, i * 16));
    attribute.needsUpdate = true;
  }
}
