import { CircleGeometry, DirectionalLight, Group, Mesh, MeshBasicMaterial, RingGeometry, Vector3, type PerspectiveCamera, type Scene, type Texture } from 'three';
import type { VirtualPose } from '../core/tracking/virtualPose';
import type { FarmLayout } from './farmLayout';
import { createGroundMaterial } from './materials/ground';
import { createSkyTexture } from './materials/sky';
import { createMaterials } from './materials/surfaces';
import { Backdrop } from './objects/Backdrop';
import { Cabinet, type CabinetReadout } from './objects/Cabinet';
import { Compass } from './objects/Compass';
import { Conduits } from './objects/Conduits';
import { LightGuide } from './objects/LightGuide';
import { SensorStation, type SensorWiring } from './objects/SensorStation';
import { SolarFarm } from './objects/SolarFarm';
import { RAD, poseToDirection } from './orientation';
import { createSitePlan, type SitePlan } from './sitePlan';
import { PIVOT_HEIGHT } from './trackerRig';

/**
 * Direction of the scene lighting until the readings give one. It only
 * illuminates the picture and says nothing about the measured light.
 */
export const STUDIO_LIGHT: VirtualPose = { az: -98, el: 35 };

const LDR_COLORS = ['#18b5a8', '#d98a1f', '#5b6cf5', '#b8408c'];
const KEY_DISTANCE = 30;
const KEY_INTENSITY = 3;
const FILL_INTENSITY = 0.75;
const ENVIRONMENT_INTENSITY = 0.85;

export interface FarmFrame {
  shown: VirtualPose;
  /** Light direction estimated from the four readings, or null without a trustworthy one. */
  estimate: VirtualPose | null;
  /** Position of the simulated sun. Null whenever the real position is unknown. */
  sun: VirtualPose | null;
  /** The estimate that the farm is turning to. Steadier than the estimate itself, so it can carry the lighting. */
  faced: VirtualPose | null;
  /** 0 to 1. Below 1 only under a simulated sky. */
  brightness: number;
  dataCurrent: boolean;
  wiring: SensorWiring;
}

/** The complete world: trackers, equipment, ground, light and direction indicators. */
export class FarmScene extends Group {
  readonly plan: SitePlan;
  readonly farm: SolarFarm;
  readonly station: SensorStation;
  /** Used to place the labels. */
  readonly anchors = { sensorHead: new Vector3(), compass: new Vector3() };
  private readonly materials = createMaterials();
  private readonly cabinet = new Cabinet(this.materials);
  private readonly conduits: Conduits;
  private readonly compass: Compass;
  private readonly guide: LightGuide;
  private readonly backdrop = new Backdrop();
  private readonly ground: Mesh;
  /** Outline on the ground around the selected tracker. */
  private readonly marker = new Mesh(new RingGeometry(0.86, 0.885, 4, 1, Math.PI / 4).rotateX(-Math.PI / 2), new MeshBasicMaterial({ color: '#2fd3e6', transparent: true, depthWrite: false }));
  private readonly key = new DirectionalLight('#ffe4c4', KEY_INTENSITY);
  private readonly fill = new DirectionalLight('#86b4ff', FILL_INTENSITY);
  private readonly sky: Texture = createSkyTexture(STUDIO_LIGHT.az);
  private readonly light = { ...STUDIO_LIGHT };
  /** The last known or estimated direction. The lighting stays there when the light is lost. */
  private wantedLight: VirtualPose = STUDIO_LIGHT;
  private brightness = 1;
  private readonly shadowState = { az: NaN, el: NaN, lightAz: NaN, lightEl: NaN };
  private wiring = '';

  constructor(readonly layout: FarmLayout) {
    super();
    this.plan = createSitePlan(layout);
    const { plan } = this;
    this.farm = new SolarFarm(layout, this.materials);
    this.station = new SensorStation(this.materials, LDR_COLORS);
    this.station.position.set(plan.station.x, 0, plan.station.z);
    this.station.updateMatrixWorld(true);
    this.station.head.getWorldPosition(this.anchors.sensorHead);
    this.conduits = new Conduits(plan.conduits);
    this.compass = new Compass(plan.compass.radius);
    this.compass.position.set(plan.compass.x, 0, plan.compass.z);
    this.anchors.compass.set(plan.compass.x, 0.02, plan.compass.z);
    this.cabinet.position.set(plan.cabinet.x, 0, plan.cabinet.z);
    this.guide = new LightGuide(Math.max(plan.halfWidth, plan.halfDepth) + 2.6);

    const first = this.farm.rig.trackers[0]?.placement ?? { x: 0, z: 0 };
    this.ground = new Mesh(
      new CircleGeometry(30, 96).rotateX(-Math.PI / 2),
      createGroundMaterial({ pitch: layout.pitch, halfWidth: plan.halfWidth, halfDepth: plan.halfDepth, offsetX: first.x + layout.pitch / 2, offsetZ: first.z + layout.pitch / 2, cabinet: plan.cabinet }),
    );
    this.ground.receiveShadow = true;
    this.ground.renderOrder = -1;

    this.marker.visible = false;
    this.marker.position.y = 0.016;
    this.marker.renderOrder = 3;

    this.key.castShadow = true;
    this.key.shadow.bias = -0.0002;
    this.key.shadow.normalBias = 0.012;
    this.key.shadow.radius = 2.2;
    this.fill.position.set(12, 9, -10);
    this.add(this.backdrop, this.ground, this.conduits, this.compass, this.cabinet, this.station, this.farm, this.guide, this.marker, this.key, this.key.target, this.fill);
  }

  /** Connects the parts that belong to the three.js scene and not to this group. */
  enter(scene: Scene): () => void {
    scene.environment = this.sky;
    scene.environmentIntensity = ENVIRONMENT_INTENSITY;
    scene.add(this);
    return () => {
      scene.remove(this);
      scene.environment = null;
    };
  }

  setShadowMapSize(size: number): void {
    const { shadow } = this.key;
    if (shadow.mapSize.width === size) return;
    shadow.mapSize.set(size, size);
    shadow.map?.dispose();
    shadow.map = null;
    this.shadowState.az = NaN;
  }

  select(trackerId: string | null): void {
    const placement = this.farm.rig.trackers.find((tracker) => tracker.placement.id === trackerId)?.placement;
    this.marker.visible = placement !== undefined;
    if (placement) this.marker.position.set(placement.x, this.marker.position.y, placement.z);
  }

  showOnCabinet(readout: CabinetReadout): void {
    this.cabinet.show(readout);
  }

  /** @returns true when the shadows have to be drawn again. */
  update(frame: FarmFrame, camera: PerspectiveCamera, scene: Scene, deltaSeconds: number): boolean {
    const { shown, estimate, sun, faced, brightness, dataCurrent, wiring } = frame;
    const wiringKey = `${wiring.view} ${wiring.swapVertical}`;
    if (wiringKey !== this.wiring) {
      this.wiring = wiringKey;
      this.station.setWiring(wiring);
    }
    this.wantedLight = sun ?? faced ?? this.wantedLight;
    this.moveLight(this.wantedLight, deltaSeconds);
    this.dim(scene, brightness, deltaSeconds);
    scene.environmentRotation.y = -(this.light.az - STUDIO_LIGHT.az) * RAD;

    this.farm.setPose(shown);
    this.guide.update(this.anchors.sensorHead, sun ?? estimate, sun, camera.position, deltaSeconds);
    const cameraAzimuth = Math.atan2(camera.position.x - this.compass.position.x, -(camera.position.z - this.compass.position.z)) / RAD;
    const { radius } = this.plan.compass;
    this.anchors.compass.set(this.compass.position.x + Math.sin(cameraAzimuth * RAD) * radius, 0.02, this.compass.position.z - Math.cos(cameraAzimuth * RAD) * radius);
    this.compass.update(shown, estimate ? { pose: estimate, known: false } : null, sun, cameraAzimuth, deltaSeconds);
    this.conduits.advance(deltaSeconds, dataCurrent);
    this.backdrop.update(camera, this.light, this.brightness);

    const state = this.shadowState;
    const changed = state.az !== shown.az || state.el !== shown.el || state.lightAz !== this.light.az || state.lightEl !== this.light.el;
    if (changed) Object.assign(state, { az: shown.az, el: shown.el, lightAz: this.light.az, lightEl: this.light.el });
    return changed;
  }

  override dispose(): void {
    for (const part of [this.farm, this.station, this.cabinet, this.conduits, this.compass, this.guide, this.backdrop, this.materials, this.sky, this.key]) part.dispose();
    this.marker.geometry.dispose();
    this.marker.material.dispose();
    this.ground.geometry.dispose();
    (this.ground.material as { dispose(): void }).dispose();
  }

  /** Dawn, night and clouds. Never fully dark, so the farm stays readable. */
  private dim(scene: Scene, wanted: number, deltaSeconds: number): void {
    this.brightness += (wanted - this.brightness) * (1 - Math.exp(-3 * deltaSeconds));
    this.key.intensity = KEY_INTENSITY * this.brightness;
    this.fill.intensity = FILL_INTENSITY * (0.6 + 0.4 * this.brightness);
    scene.environmentIntensity = ENVIRONMENT_INTENSITY * (0.32 + 0.68 * this.brightness);
  }

  /** Glides to the wanted direction on the shorter way, so a change of scenario never flashes. */
  private moveLight(wanted: VirtualPose, deltaSeconds: number): void {
    const turn = ((wanted.az - this.light.az + 540) % 360) - 180;
    const rise = wanted.el - this.light.el;
    const share = Math.abs(turn) + Math.abs(rise) < 0.02 ? 1 : 1 - Math.exp(-3.5 * deltaSeconds);
    this.light.az += turn * share;
    this.light.el += rise * share;
    this.key.position.set(...poseToDirection(this.light)).multiplyScalar(KEY_DISTANCE);
    this.fitShadowCamera();
  }

  /** Fits the shadow map tightly around the farm, seen from the light. */
  private fitShadowCamera(): void {
    const camera = this.key.shadow.camera;
    camera.position.copy(this.key.position);
    camera.lookAt(0, 0, 0);
    camera.updateMatrixWorld();
    const { halfWidth, halfDepth, cabinet, station } = this.plan;
    const point = new Vector3();
    let [left, right, bottom, top] = [Infinity, -Infinity, Infinity, -Infinity];
    for (const y of [0, PIVOT_HEIGHT + 1.45]) {
      for (const [x, z] of [[-halfWidth, -halfDepth], [halfWidth, -halfDepth], [halfWidth, halfDepth], [-halfWidth, halfDepth], [cabinet.x + 1.3, cabinet.z + 0.6], [cabinet.x - 1.3, cabinet.z + 0.6], [station.x + 0.8, station.z - 0.8], [station.x + 0.8, station.z + 0.8]] as const) {
        point.set(x, y, z).applyMatrix4(camera.matrixWorldInverse);
        left = Math.min(left, point.x);
        right = Math.max(right, point.x);
        bottom = Math.min(bottom, point.y);
        top = Math.max(top, point.y);
      }
    }
    Object.assign(camera, { left, right, bottom, top, near: 5, far: KEY_DISTANCE * 2 });
    camera.updateProjectionMatrix();
  }
}
