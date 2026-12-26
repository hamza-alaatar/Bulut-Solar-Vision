import { Group, InstancedMesh, Matrix4, Vector3, type BufferGeometry, type Material } from 'three';
import type { VirtualPose } from '../../core/tracking/virtualPose';
import { arraySize, type FarmLayout } from '../farmLayout';
import { backsheetGeometry, frameGeometry, glassGeometry, moduleLabelGeometry, moduleWiringGeometry } from '../geometry/pvModule';
import {
  actuatorBodyGeometry,
  actuatorRodGeometry,
  columnCableGeometry,
  columnGeometry,
  driveGeometry,
  foundationGeometry,
  frameCableGeometry,
  moduleClampGeometry,
  mountingFrameGeometry,
  turretCableGeometry,
  turretGeometry,
} from '../geometry/tracker';
import type { SceneMaterials } from '../materials/surfaces';
import { FarmRig, MODULE_PLANE_Z, type RigLevel } from '../trackerRig';

/** All trackers as instanced meshes on top of one kinematic rig. */
export class SolarFarm extends Group {
  readonly rig: FarmRig;
  private readonly owned: (BufferGeometry | Material)[] = [];
  private readonly scratch = new Matrix4();
  private readonly from = new Vector3();
  private readonly to = new Vector3();

  constructor(layout: FarmLayout, materials: SceneMaterials) {
    super();
    this.rig = new FarmRig(layout);
    const perTracker = layout.modulesPerTracker;

    this.instances('fixed', foundationGeometry(), materials.concrete);
    this.instances('fixed', columnGeometry(), materials.galvanized);
    this.instances('fixed', columnCableGeometry(), materials.polymer);
    this.instances('azimuth', turretGeometry(), materials.galvanized);
    this.instances('azimuth', driveGeometry(), materials.drive);
    this.instances('azimuth', turretCableGeometry(), materials.polymer);
    this.instances('actuatorBody', actuatorBodyGeometry(), materials.drive);
    this.instances('actuatorRod', actuatorRodGeometry(), materials.zinc);
    this.instances('elevation', mountingFrameGeometry(perTracker), materials.galvanized);
    this.instances('elevation', moduleClampGeometry(perTracker), materials.aluminium);
    this.instances('elevation', frameCableGeometry(perTracker), materials.polymer);
    this.instances('module', frameGeometry(), materials.aluminium);
    this.instances('module', glassGeometry(), materials.pvGlass);
    this.instances('module', backsheetGeometry(), materials.backsheet);
    this.instances('module', moduleWiringGeometry(), materials.polymer);
    this.instances('module', moduleLabelGeometry(), materials.label, false);

    this.setPose({ az: 0, el: 48 });
  }

  setPose(pose: VirtualPose): void {
    this.rig.setOrientation(pose);
  }

  /** True when another array stands between the camera and a point on the given tracker. */
  hides(point: Vector3, camera: Vector3, trackerId: string): boolean {
    const { width, height } = arraySize(this.rig.layout.modulesPerTracker);
    return this.rig.trackers.some(({ placement, mountingFrame }) => {
      if (placement.id === trackerId) return false;
      const inverse = this.scratch.copy(mountingFrame.matrixWorld).invert();
      const from = this.from.copy(camera).applyMatrix4(inverse);
      const to = this.to.copy(point).applyMatrix4(inverse);
      if (from.z * to.z >= 0) return false;
      const share = from.z / (from.z - to.z);
      return Math.abs(from.x + (to.x - from.x) * share) < width / 2 && Math.abs(from.y + (to.y - from.y) * share) < height / 2;
    });
  }

  /** Middle of the lower edge of one array, where its label hangs without hiding the cells. */
  labelAnchor(trackerIndex: number, target: Vector3): Vector3 {
    const node = this.rig.trackers[trackerIndex];
    target.set(0, -arraySize(this.rig.layout.modulesPerTracker).height / 2, MODULE_PLANE_Z);
    return node ? target.applyMatrix4(node.mountingFrame.matrixWorld) : target;
  }

  override dispose(): void {
    for (const child of this.children) if (child instanceof InstancedMesh) child.dispose();
    for (const resource of this.owned) resource.dispose();
  }

  private instances(level: RigLevel, geometry: BufferGeometry, material: Material, castShadow = true): void {
    const matrices = this.rig.matrices[level];
    const mesh = new InstancedMesh(geometry, material, matrices.count);
    mesh.instanceMatrix = matrices;
    mesh.name = level;
    mesh.castShadow = castShadow;
    mesh.receiveShadow = true;
    // The bounds would have to be recomputed on every turn, and the farm is almost always in view.
    mesh.frustumCulled = false;
    this.owned.push(geometry);
    this.add(mesh);
  }
}
