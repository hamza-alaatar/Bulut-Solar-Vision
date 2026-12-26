import { CircleGeometry, Group, Mesh, MeshBasicMaterial, PlaneGeometry, RingGeometry, Vector3, type BufferGeometry, type Material } from 'three';
import { DEFAULT_MOTION_CONFIG, type SensorView } from '../../core/tracking/virtualPose';
import { CONTROLLER_BOX, SENSOR_HEAD, controllerBoxGeometry, sensorHeadGeometry, stationBaseGeometry, stationCableGeometry, stationPostGeometry } from '../geometry/equipment';
import { GeometryBuilder } from '../geometry/GeometryBuilder';
import type { SceneMaterials } from '../materials/surfaces';
import { elevationRotationX } from '../orientation';

/** Larger than life, so the four sensors can be recognised next to the arrays. */
const SCALE = 1.7;
/** Label sides of LDR 01 to 04: right is +1, top is +1. */
const LDR_SIDES = [[-1, 1], [1, 1], [-1, -1], [1, -1]] as const;

export interface SensorWiring {
  view: SensorView;
  swapVertical: boolean;
}

/** Position of each LDR on the head, depending on how the labels were read. */
export const ldrPositions = ({ view, swapVertical }: SensorWiring): [x: number, y: number][] =>
  LDR_SIDES.map(([right, top]) => [(view === 'front' ? -right : right) * SENSOR_HEAD.spread, (swapVertical ? -top : top) * SENSOR_HEAD.spread]);

/**
 * The only real hardware in the scene: four stationary LDRs and the ESP32 that
 * reads them. The head never turns. It faces virtual south, the direction that
 * stands for light from straight ahead.
 */
export class SensorStation extends Group {
  readonly head = new Group();
  private readonly ldrs: Group[] = [];
  private readonly owned: (BufferGeometry | Material)[] = [];

  constructor(materials: SceneMaterials, ldrColors: readonly string[]) {
    super();
    this.scale.setScalar(SCALE);
    this.add(this.mesh(stationBaseGeometry(), materials.concrete), this.mesh(stationPostGeometry(), materials.galvanized), this.mesh(stationCableGeometry(), materials.polymer));

    this.head.position.y = SENSOR_HEAD.height;
    this.head.rotation.x = elevationRotationX(DEFAULT_MOTION_CONFIG.neutral);
    this.head.add(this.mesh(sensorHeadGeometry(), materials.polymer));
    const disc = new CircleGeometry(0.034, 32).rotateY(Math.PI);
    const ring = new RingGeometry(0.036, 0.0465, 40).rotateY(Math.PI);
    for (const color of ldrColors) {
      const ldr = new Group();
      const ringMaterial = new MeshBasicMaterial({ color });
      this.owned.push(ringMaterial);
      ldr.add(this.mesh(disc, materials.sensor, false), this.mesh(ring, ringMaterial, false));
      this.ldrs.push(ldr);
      this.head.add(ldr);
    }
    this.setWiring({ view: 'front', swapVertical: false });

    const { x, y, z, width, height } = CONTROLLER_BOX;
    const board = new GeometryBuilder().box([0.004, 0.15, 0.082], [x - 0.001, y, z], { bevel: 0 }).build();
    const parts = new GeometryBuilder()
      .box([0.009, 0.05, 0.05], [x + 0.005, y + 0.042, z], { bevel: 0.001 })
      .box([0.01, 0.018, 0.026], [x + 0.005, y - 0.066, z], { bevel: 0.002 })
      .box([0.007, 0.016, 0.016], [x + 0.004, y - 0.02, z], { bevel: 0.001 })
      .box([0.006, 0.13, 0.005], [x + 0.004, y - 0.005, z + 0.036], { bevel: 0 })
      .box([0.006, 0.13, 0.005], [x + 0.004, y - 0.005, z - 0.036], { bevel: 0 })
      .build();
    this.add(
      this.head,
      this.mesh(controllerBoxGeometry(), materials.enclosure),
      this.mesh(board, materials.circuitBoard),
      this.mesh(parts, materials.chipShield),
      this.mesh(new PlaneGeometry(width - 0.004, height - 0.004).rotateY(Math.PI / 2).translate(x + 0.034, y, z), materials.lid, false),
    );
  }

  setWiring(wiring: SensorWiring): void {
    ldrPositions(wiring).forEach(([x, y], i) => this.ldrs[i]?.position.set(x, y, -0.0405));
  }

  /** World position of one LDR. */
  ldrPosition(index: number, target: Vector3): Vector3 {
    return this.ldrs[index]?.getWorldPosition(target) ?? target;
  }

  /** On which side of the head one LDR appears to somebody facing it: right and down are positive, as on a screen. */
  ldrSide(index: number): [x: number, y: number] {
    const { x, y } = this.ldrs[index]?.position ?? { x: 0, y: 0 };
    return [x > 0 ? -1 : 1, y > 0 ? -1 : 1];
  }

  override dispose(): void {
    for (const resource of this.owned) resource.dispose();
  }

  private mesh(geometry: BufferGeometry, material: Material, castShadow = true): Mesh {
    const mesh = new Mesh(geometry, material);
    mesh.castShadow = castShadow;
    mesh.receiveShadow = true;
    this.owned.push(geometry);
    return mesh;
  }
}
