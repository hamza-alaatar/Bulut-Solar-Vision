import { beforeEach, describe, expect, it } from 'vitest';
import { freeArea, minimumCameraHeight, type Viewport } from '../../src/scene/camera';
import { FARM_SIZES, createLayout } from '../../src/scene/farmLayout';
import { FLIGHT_SECONDS, SHOTS, betterSide, ease, mixOrbits, neighbour, orbitOf, planShot, shotSeconds, tourOrbit, viewOf, type Orbit, type TourStop } from '../../src/scene/tour';
import { nextShot, useViewStore } from '../../src/scene/viewStore';

const STOPS: TourStop[] = ['opening', ...SHOTS.map(({ id }) => id)];
const WINDOWS: Viewport[] = [{ width: 1366, height: 768 }, { width: 1920, height: 1080 }];
const orbit = (az: number, distance = 10): Orbit => ({ target: [0, 1, 0], az, el: 30, distance });

describe('cinematic camera', () => {
  it('turns on the short way around', () => {
    expect(mixOrbits(orbit(170), orbit(-170), 0.5).az).toBeCloseTo(180);
    expect(mixOrbits(orbit(-170), orbit(170), 0.5).az).toBeCloseTo(-180);
    expect(mixOrbits(orbit(0, 4), orbit(0, 16), 0.5).distance).toBeCloseTo(8);
  });

  it('converts between camera positions and orbits without loss', () => {
    const start = { ...orbit(-65, 12), target: [3, 1.5, -2] as const };
    const { az, el, distance, target } = orbitOf(viewOf(start));
    expect(az).toBeCloseTo(-65);
    expect(el).toBeCloseTo(30);
    expect(distance).toBeCloseTo(12);
    expect(target).toEqual(start.target);
  });

  it('visits every shot in turn, and shows the opening only once', () => {
    let stop = neighbour('opening', 1);
    const visited = SHOTS.map(() => {
      const current = stop;
      stop = neighbour(stop, 1);
      return current;
    });
    expect(visited).toEqual(SHOTS.map(({ id }) => id));
    expect(stop).toBe('farm');
    expect(neighbour('farm', -1)).toBe('sensors');
  });

  it('starts a flight where the camera is and ends it on the path of the shot', () => {
    const plan = { from: orbit(10), to: orbit(40) };
    const from = orbit(-80, 30);
    expect(tourOrbit('farm', plan, 0, { from, seconds: 0 })).toEqual(from);
    const landed = tourOrbit('farm', plan, FLIGHT_SECONDS, { from, seconds: FLIGHT_SECONDS });
    expect(landed.az).toBeCloseTo(tourOrbit('farm', plan, FLIGHT_SECONDS, null).az);
    expect(ease(0.01)).toBeLessThan(0.001);
    expect(1 - ease(0.99)).toBeLessThan(0.001);
  });

  it.each(Object.keys(FARM_SIZES) as (keyof typeof FARM_SIZES)[])('keeps the camera above the ground and the arrays in every shot, for farm size %s', (size) => {
    const layout = createLayout(FARM_SIZES[size]);
    for (const viewport of WINDOWS) {
      const area = freeArea(viewport, 'presentation');
      for (const stop of STOPS) {
        for (let azimuth = -180; azimuth < 180; azimuth += 45) {
          const plan = planShot(stop, azimuth, layout, viewport, area);
          for (const share of [0, 0.5, 1]) {
            const { position } = viewOf(tourOrbit(stop, plan, share * shotSeconds(stop), null));
            expect(position.every(Number.isFinite)).toBe(true);
            expect(position[1], `${stop} at ${azimuth}, ${share}`).toBeGreaterThanOrEqual(minimumCameraHeight(position[0], position[2], layout));
          }
        }
      }
    }
  });

  it('looks at the cells and not at the backs, wherever the panels face', () => {
    const layout = createLayout(FARM_SIZES[Object.keys(FARM_SIZES)[0] as keyof typeof FARM_SIZES]);
    const [, viewport] = WINDOWS as [Viewport, Viewport];
    for (const stop of ['opening', 'farm', 'panel', 'low'] as const) {
      for (const azimuth of [-135, 0, 90, 180]) {
        const { from, to } = planShot(stop, azimuth, layout, viewport, freeArea(viewport, 'presentation'));
        for (const { az } of [from, to]) expect(Math.cos(((az - azimuth) * Math.PI) / 180), stop).toBeGreaterThan(0);
      }
    }
  });
});

describe('side of the camera', () => {
  it('prefers the side of the overview and changes it only when the farm would look narrow', () => {
    expect(betterSide(0, 40)).toBe(1);
    expect(betterSide(-45, 40)).toBe(1);
    expect(betterSide(45, 40)).toBe(-1);
    expect(betterSide(180, 40)).toBe(1);
    const layout = createLayout(FARM_SIZES.wide);
    const [, viewport] = WINDOWS as [Viewport, Viewport];
    for (let azimuth = -180; azimuth < 180; azimuth += 15) {
      const { from } = planShot('farm', azimuth, layout, viewport, freeArea(viewport, 'presentation'));
      expect(Math.abs(Math.sin((from.az * Math.PI) / 180)), String(azimuth)).toBeLessThan(0.86);
    }
  });
});

describe('presentation state', () => {
  beforeEach(() => useViewStore.setState(useViewStore.getInitialState(), true));

  it('opens with the title shot and leaves everything as it was', () => {
    useViewStore.getState().select('T01');
    useViewStore.getState().startPresentation();
    expect(useViewStore.getState()).toMatchObject({ presenting: true, active: 'tour', stop: 'opening', playing: true, selected: null, layout: 'presentation' });
    nextShot();
    expect(useViewStore.getState()).toMatchObject({ stop: 'farm', playing: true });
    useViewStore.getState().endPresentation();
    expect(useViewStore.getState()).toMatchObject({ presenting: false, active: 'overview', playing: false });
  });

  it('pauses in place and resumes without a new flight', () => {
    const { startPresentation, setPlaying } = useViewStore.getState();
    startPresentation();
    const { request } = useViewStore.getState();
    setPlaying(false);
    expect(useViewStore.getState()).toMatchObject({ playing: false, active: 'tour', request });
    setPlaying(true);
    expect(useViewStore.getState()).toMatchObject({ playing: true, request });
  });

  it('stops for the hand of the user and flies back into the shot on resume', () => {
    const { startPresentation, movedByHand, setPlaying } = useViewStore.getState();
    startPresentation();
    movedByHand();
    expect(useViewStore.getState()).toMatchObject({ playing: false, active: 'custom' });
    const { request } = useViewStore.getState();
    setPlaying(true);
    expect(useViewStore.getState()).toMatchObject({ playing: true, active: 'tour', request: request + 1 });
  });

  it('never moves the camera by itself outside the cinematic mode', () => {
    expect(useViewStore.getState()).toMatchObject({ active: 'overview', playing: false });
    useViewStore.getState().setPlaying(true);
    useViewStore.getState().show('overview');
    expect(useViewStore.getState()).toMatchObject({ active: 'overview', playing: false });
  });
});
