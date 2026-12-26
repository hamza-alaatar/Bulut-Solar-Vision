import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useState, type RefObject } from 'react';
import { Matrix4, Vector3, type PerspectiveCamera, type WebGLRenderer } from 'three';
import { isDataCurrent } from '../core/session/connectionStatus';
import { estimateLight } from '../core/tracking/virtualPose';
import { knownSun, sceneBrightness, session, useAppStore } from '../state/appStore';
import { formatPacketRate } from '../ui/format';
import { minimumCameraHeight } from './camera';
import { arraySize, trackerPlacements, type FarmLayout } from './farmLayout';
import { FarmScene } from './FarmScene';
import { FrameMeter } from './frameStats';
import { LabelLayer } from './LabelLayer';
import { AdaptiveResolution, QUALITY, basePixelRatio, type QualityLevel, type QualityProfile } from './quality';
import { RenderPipeline } from './RenderPipeline';
import type { SceneLabelsHandle } from './SceneLabels';
import { PIVOT_HEIGHT } from './trackerRig';
import { sceneCamera, useViewStore } from './viewStore';
import { advanceVirtualFarm, manualPose, motionConfig, virtualFarm } from './virtualFarm';

/** The shadows are only drawn again when the panels or the light move. */
function redrawShadows(gl: WebGLRenderer): void {
  gl.shadowMap.autoUpdate = false;
  gl.shadowMap.needsUpdate = true;
}

const showPointer = (gl: WebGLRenderer, clickable: boolean) => {
  gl.domElement.style.cursor = clickable ? 'pointer' : '';
};

/** Everything that happens once per frame, in a fixed order. Owns no geometry itself. */
class FrameLoop {
  readonly resolution = new AdaptiveResolution();
  pipeline: RenderPipeline | null = null;
  private readonly labels = new LabelLayer();
  private readonly meter = new FrameMeter();
  private cabinetTimer = 0;
  private readonly direction = new Vector3();
  private readonly lastView = new Matrix4();
  private readonly lastLens = new Matrix4();
  private frame = 0;
  private shadowsOutdated = false;

  constructor(private readonly world: FarmScene) {}

  /** Keeps the camera above the ground and outside the mechanical structures. */
  private keepClear(camera: PerspectiveCamera, controls: unknown): void {
    const lowest = minimumCameraHeight(camera.position.x, camera.position.z, this.world.layout);
    if (camera.position.y >= lowest) return;
    camera.position.y = lowest;
    const target = this.world.position.clone();
    (controls as { getTarget?: (out: typeof target) => void } | null)?.getTarget?.(target);
    camera.lookAt(target);
  }

  run(state: { camera: PerspectiveCamera; controls: unknown; scene: Parameters<FarmScene['enter']>[0]; gl: ConstructorParameters<typeof RenderPipeline>[0]; size: { width: number; height: number } }, delta: number, labels: SceneLabelsHandle | null, profile: QualityProfile): ReturnType<FrameMeter['add']> {
    const { camera, controls, scene, gl, size } = state;
    const { settings, telemetry } = useAppStore.getState();
    const analysis = session.currentAnalysis();
    const motion = motionConfig(settings);
    advanceVirtualFarm(analysis, motion, delta, manualPose(settings));
    this.keepClear(camera, controls);
    camera.updateMatrixWorld();
    camera.getWorldDirection(this.direction);
    sceneCamera.azimuth = (Math.atan2(-this.direction.x, this.direction.z) * 180) / Math.PI;

    const estimate = estimateLight(virtualFarm.pose, analysis, motion);
    const dataCurrent = isDataCurrent(telemetry.status);
    const moved = this.world.update({ shown: virtualFarm.shown, estimate, sun: knownSun(settings), faced: virtualFarm.target, brightness: sceneBrightness(settings), dataCurrent, wiring: { view: settings.sensorView, swapVertical: settings.swapVertical } }, camera, scene, delta);
    this.frame += 1;
    this.shadowsOutdated ||= moved;
    if (this.shadowsOutdated && this.frame % profile.shadowInterval === 0) {
      this.shadowsOutdated = false;
      redrawShadows(gl);
    }

    this.cabinetTimer -= delta;
    if (this.cabinetTimer <= 0) {
      this.cabinetTimer = 0.5;
      this.world.showOnCabinet({
        source: settings.source,
        status: dataCurrent ? 'Data current' : 'No current data',
        rate: formatPacketRate(telemetry.packetRate),
        live: settings.source === 'LIVE',
        current: dataCurrent,
      });
    }
    if (!this.pipeline?.ready) return null;
    const still = !moved && camera.matrixWorld.equals(this.lastView) && camera.projectionMatrix.equals(this.lastLens);
    this.lastView.copy(camera.matrixWorld);
    this.lastLens.copy(camera.projectionMatrix);
    if (!profile.restful || !still || this.frame % 2 === 0) this.pipeline.render(delta);
    gl.domElement.dataset.ready = 'true';
    if (labels) this.labels.update(labels.targets(this.world), camera, gl.domElement, size, delta);
    return this.meter.add(delta, { calls: gl.info.render.calls, triangles: gl.info.render.triangles });
  }
}

export function FarmWorld({ layout, quality, labels }: { layout: FarmLayout; quality: QualityLevel; labels: RefObject<SceneLabelsHandle | null> }) {
  const [world] = useState(() => new FarmScene(layout));
  const [loop] = useState(() => new FrameLoop(world));
  const gl = useThree((state) => state.gl);
  const scene = useThree((state) => state.scene);
  const camera = useThree((state) => state.camera) as PerspectiveCamera;
  const { width, height } = useThree((state) => state.size);
  const setDpr = useThree((state) => state.setDpr);
  // Belongs to one level: the next one starts with its full resolution again.
  const [lowered, setLowered] = useState({ quality, scale: 1 });
  const scale = lowered.quality === quality ? lowered.scale : 1;
  const profile = QUALITY[quality];
  const pixelRatio = basePixelRatio(profile, window.devicePixelRatio) * scale;

  useEffect(() => {
    const detach = world.enter(scene);
    return () => {
      detach();
      world.dispose();
    };
  }, [world, scene]);

  useEffect(() => {
    const pipeline = new RenderPipeline(gl, scene, camera, profile);
    // eslint-disable-next-line react-hooks/immutability -- The loop is an imperative object owned by this component.
    loop.pipeline = pipeline;
    world.setShadowMapSize(profile.shadowMapSize);
    void pipeline.prepare();
    redrawShadows(gl);
    loop.resolution.reset(profile.scales);
    return () => {
      loop.pipeline = null;
      pipeline.dispose();
    };
  }, [gl, scene, camera, profile, loop, world]);

  useEffect(() => {
    setDpr(pixelRatio);
    loop.pipeline?.resize(width, height, pixelRatio);
  }, [loop, profile, setDpr, width, height, pixelRatio]);

  const selected = useViewStore((state) => state.selected);
  useEffect(() => world.select(selected), [world, selected]);

  // A positive priority hands the drawing over to the pipeline.
  useFrame((state, delta) => {
    const stats = loop.run(state as Parameters<FrameLoop['run']>[0], delta, labels.current, profile);
    if (!stats) return;
    const { graphics, settings, setGraphics } = useAppStore.getState();
    setGraphics({ stats });
    if (document.visibilityState !== 'visible') return;
    const automatic = settings.quality === 'auto';
    if (loop.resolution.observe(1000 / stats.fps, 1)) {
      // Far too slow: straight to the lightest level instead of one step after the other.
      if (automatic && loop.resolution.crawling && quality !== 'light') setGraphics({ eased: 2 });
      else setLowered({ quality, scale: loop.resolution.scale });
    } else if (loop.resolution.hopeless && automatic) {
      if (quality !== 'light') setGraphics({ eased: graphics.eased + 1 });
      // Not even the lightest picture works here, so the drawing from above takes over.
      else if (loop.resolution.crawling) setGraphics({ status: 'too-slow', stats: null });
    }
  }, 1);

  return <TrackerPicker layout={layout} />;
}

/** Invisible boxes that make every tracker clickable. */
function TrackerPicker({ layout }: { layout: FarmLayout }) {
  const { select, show, hover } = useViewStore.getState();
  const gl = useThree((state) => state.gl);
  const placements = useMemo(() => trackerPlacements(layout), [layout]);
  const width = arraySize(layout.modulesPerTracker).width;
  const enter = (id: string) => {
    hover(id);
    showPointer(gl, true);
  };
  const leave = (id: string) => {
    // The pointer may already be on the next tracker.
    if (useViewStore.getState().hovered !== id) return;
    hover(null);
    showPointer(gl, false);
  };
  return placements.map(({ id, x, z }) => (
    <mesh
      key={id}
      position={[x, PIVOT_HEIGHT, z]}
      visible={false}
      onPointerEnter={() => enter(id)}
      onPointerLeave={() => leave(id)}
      onClick={(event) => {
        event.stopPropagation();
        if (event.delta < 5) select(id);
      }}
      onDoubleClick={(event) => {
        event.stopPropagation();
        select(id);
        show('focus');
      }}
    >
      <boxGeometry args={[width * 0.85, 1.7, width * 0.85]} />
    </mesh>
  ));
}
