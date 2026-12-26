import { CameraControls, CameraControlsImpl } from '@react-three/drei';
import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useRef, useState } from 'react';
import { Box3, Vector3, type PerspectiveCamera } from 'three';
import { useAppStore } from '../state/appStore';
import { prefersReducedMotion } from '../ui/motion';
import { OVERVIEW_ANGLE, applyLens, farmView, focusView, freeArea, lensShift, presetView, stationView, type CameraView, type FreeArea, type Viewport } from './camera';
import { NEAREST_TRACKER, type FarmLayout } from './farmLayout';
import { createSitePlan } from './sitePlan';
import { FLIGHT_SECONDS, orbitOf, planShot, shotSeconds, tourOrbit, viewOf, type Orbit, type ShotPlan, type TourStop } from './tour';
import { nextShot, useViewStore } from './viewStore';
import { virtualFarm } from './virtualFarm';

const { ACTION } = CameraControlsImpl;
const MOUSE = { left: ACTION.ROTATE, middle: ACTION.TRUCK, right: ACTION.TRUCK, wheel: ACTION.DOLLY } as const;
const TOUCH = { one: ACTION.TOUCH_ROTATE, two: ACTION.TOUCH_DOLLY_TRUCK, three: ACTION.TOUCH_TRUCK } as const;
/** How often the optional panel-following camera aims again. The controls smooth the steps in between. */
const FOLLOW_SECONDS = 0.1;

const facingView = (layout: FarmLayout, viewport: Viewport, area: FreeArea): CameraView =>
  farmView(layout, viewport, area, { az: virtualFarm.shown.az + OVERVIEW_ANGLE.az, el: OVERVIEW_ANGLE.el });

/** The view that the store asks for, or null while the user or the tour steers the camera. */
function wantedView(layout: FarmLayout, viewport: Viewport, area: FreeArea, camera: PerspectiveCamera): CameraView | null {
  const { active, selected } = useViewStore.getState();
  switch (active) {
    case 'custom':
    case 'tour':
      return null;
    case 'station':
      return stationView(layout, viewport, area);
    case 'facing':
      return facingView(layout, viewport, area);
    case 'focus':
      return focusView(layout, selected ?? NEAREST_TRACKER, viewport, area, (Math.atan2(camera.position.x, -camera.position.z) * 180) / Math.PI);
    default:
      return presetView(active, layout, viewport, area);
  }
}

/** Runs the shots of the cinematic camera, one frame at a time. */
class TourCamera {
  private request = -1;
  private stop: TourStop = 'farm';
  private plan: ShotPlan | null = null;
  /** Where the panels faced when the shot began. */
  private panelAzimuth = 0;
  private resized = false;
  private drifted = 0;
  /** 0 paused, 1 moving. Eased, so a pause brakes softly. */
  private speed = 0;
  private flight: { from: Orbit; seconds: number; whilePaused: boolean } | null = null;

  /** Forgets the shot, so it starts again when the tour is next in use. */
  leave(): void {
    this.request = -1;
  }

  /** Fits the running shot to a new window size, without starting it again. */
  refit(): void {
    this.resized = true;
  }

  /** True when the picture has just changed without a flight. */
  advance(delta: number, controls: CameraControlsImpl, layout: FarmLayout, viewport: Viewport, area: FreeArea): boolean {
    const { request, stop, playing } = useViewStore.getState();
    const still = prefersReducedMotion();
    const chosen = request !== this.request;
    if (chosen) {
      const same = this.request !== -1 && stop === this.stop;
      this.request = request;
      this.stop = stop;
      this.panelAzimuth = virtualFarm.shown.az;
      if (!same) this.drifted = 0;
      const from = orbitOf({ position: controls.getPosition(new Vector3()).toArray(), target: controls.getTarget(new Vector3()).toArray() });
      this.flight = stop === 'opening' || still ? null : { from, seconds: 0, whilePaused: !playing };
      if (stop === 'opening') this.speed = 1;
    }
    const refitted = this.resized;
    if (chosen || refitted || !this.plan) this.plan = planShot(this.stop, this.panelAzimuth, layout, viewport, area);
    this.resized = false;
    this.speed += ((playing ? 1 : 0) - this.speed) * (1 - Math.exp(-5 * delta));
    this.drifted += delta * this.speed;
    if (this.flight) {
      if (playing) this.flight.whilePaused = false;
      this.flight.seconds += delta * (this.flight.whilePaused ? 1 : this.speed);
    }
    if (this.flight && this.flight.seconds >= FLIGHT_SECONDS) this.flight = null;
    const { position, target } = viewOf(tourOrbit(this.stop, this.plan, still ? 0 : this.drifted, this.flight));
    void controls.setLookAt(...position, ...target, false);
    if (playing && this.drifted >= shotSeconds(this.stop)) nextShot();
    return refitted || (chosen && !this.flight);
  }
}

/** Mouse control and smooth transitions between the camera views. */
export function CameraDirector({ layout }: { layout: FarmLayout }) {
  const controls = useRef<CameraControlsImpl>(null);
  const camera = useThree((state) => state.camera) as PerspectiveCamera;
  const { width, height } = useThree((state) => state.size);
  const request = useViewStore((state) => state.request);
  const page = useViewStore((state) => state.layout);
  const head = useViewStore((state) => state.head);
  const movedByHand = useViewStore((state) => state.movedByHand);
  const handled = useRef(-1);
  const lens = useRef<{ x: number; y: number } | null>(null);
  const followTimer = useRef(0);
  const [tour] = useState(() => new TourCamera());

  useEffect(() => {
    const plan = createSitePlan(layout);
    controls.current?.setBoundary(new Box3(new Vector3(-plan.halfWidth - 2, 0, -plan.halfDepth - 2), new Vector3(plan.halfWidth + 3, 3, plan.halfDepth + 3)));
  }, [layout]);

  // A new window size or farm is applied at once.
  useEffect(() => {
    lens.current = null;
    handled.current = -1;
    tour.refit();
  }, [width, height, layout, tour]);

  useEffect(() => {
    const viewport = { width, height, head };
    const area = freeArea(viewport, page, useViewStore.getState().active);
    const animate = handled.current !== -1 && !prefersReducedMotion();
    handled.current = request;
    const view = wantedView(layout, viewport, area, camera);
    if (!controls.current || !view) return;
    // Takes the short way around instead of unwinding earlier turns.
    controls.current.normalizeRotations();
    void controls.current.setLookAt(...view.position, ...view.target, animate);
  }, [camera, width, height, head, request, page, layout]);

  useFrame((_, delta) => {
    // Glides the picture into the part of the window that the current page leaves free.
    const viewport = { width, height, head };
    const { active } = useViewStore.getState();
    const area = freeArea(viewport, page, active);
    if (active !== 'tour') tour.leave();
    else if (controls.current && tour.advance(delta, controls.current, layout, viewport, area)) lens.current = null;
    const goal = lensShift(viewport, area);
    const share = lens.current && !prefersReducedMotion() ? 1 - Math.exp(-6 * delta) : 1;
    const from = lens.current ?? goal;
    lens.current = { x: from.x + (goal.x - from.x) * share, y: from.y + (goal.y - from.y) * share };
    applyLens(camera, viewport, lens.current);

    // Only after an explicit choice in Configuration. Otherwise the camera never turns by itself.
    followTimer.current -= delta;
    if (followTimer.current > 0 || !controls.current || !useAppStore.getState().settings.cameraFollow) return;
    if (active !== 'overview' && active !== 'facing') return;
    followTimer.current = FOLLOW_SECONDS;
    const view = facingView(layout, viewport, area);
    controls.current.normalizeRotations();
    void controls.current.setLookAt(...view.position, ...view.target, true);
  });

  return (
    <CameraControls
      ref={controls}
      makeDefault
      minDistance={2.2}
      maxDistance={70}
      minPolarAngle={0.02}
      maxPolarAngle={1.56}
      smoothTime={0.55}
      draggingSmoothTime={0.1}
      azimuthRotateSpeed={0.7}
      polarRotateSpeed={0.7}
      dollySpeed={0.6}
      boundaryFriction={0.6}
      mouseButtons={MOUSE}
      touches={TOUCH}
      onControlStart={movedByHand}
    />
  );
}
