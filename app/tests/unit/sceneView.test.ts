import { PerspectiveCamera, Vector3 } from 'three';
import { beforeEach, describe, expect, it } from 'vitest';
import { CAMERA_PRESETS, FIELD_OF_VIEW, fieldOfView, applyLens, farmView, focusView, freeArea, lensShift, minimumCameraHeight, presetView, stationView, type CameraView, type FreeArea, type SceneLayout, type Viewport } from '../../src/scene/camera';
import { FARM_SIZES, arraySize, createLayout, trackerPlacements } from '../../src/scene/farmLayout';
import { FrameMeter } from '../../src/scene/frameStats';
import { chooseOffset } from '../../src/scene/LabelLayer';
import { AdaptiveResolution, QUALITY, basePixelRatio, resolveQuality } from '../../src/scene/quality';
import { createSitePlan } from '../../src/scene/sitePlan';
import { PIVOT_HEIGHT } from '../../src/scene/trackerRig';
import { useViewStore } from '../../src/scene/viewStore';
import { shortRendererName } from '../../src/scene/webgl';

const LAYOUTS = Object.values(FARM_SIZES).map(createLayout);
const WINDOWS: Viewport[] = [{ width: 1366, height: 768 }, { width: 1920, height: 1080 }, { width: 2560, height: 1440 }];

function project(view: CameraView, viewport: Viewport, area: FreeArea, point: readonly [number, number, number]) {
  const camera = new PerspectiveCamera(FIELD_OF_VIEW, 1, 0.1, 500);
  applyLens(camera, viewport, lensShift(viewport, area));
  camera.position.set(...view.position);
  camera.lookAt(...view.target);
  camera.updateMatrixWorld();
  const { x, y } = new Vector3(...point).project(camera);
  return { x: (x + 1) / 2, y: (1 - y) / 2 };
}

describe('camera views', () => {
  it('offers the four required presets', () => {
    expect(CAMERA_PRESETS.map(({ label }) => label)).toEqual(['Farm overview', 'Low-angle industrial view', 'Tracker detail', 'Top view']);
  });

  it.each(['overview', 'top'] as const)('%s shows every tracker inside the free area, in every window and farm size', (preset) => {
    for (const layout of LAYOUTS) {
      for (const viewport of WINDOWS) {
        const area = freeArea(viewport, 'overview', preset);
        const view = presetView(preset, layout, viewport, area);
        const points = trackerPlacements(layout).map(({ x, z }) => project(view, viewport, area, [x, PIVOT_HEIGHT, z]));
        for (const { x, y } of points) {
          expect(x).toBeGreaterThan(area.left);
          expect(x).toBeLessThan(area.right);
          expect(y).toBeGreaterThan(area.top);
          expect(y).toBeLessThan(area.bottom);
        }
        if (preset === 'overview') {
          // The farm with its station and cabinet fills the free area in at least one direction instead of looking lost.
          const { station, cabinet } = createSitePlan(layout);
          points.push(...[station, cabinet].map(({ x, z }) => project(view, viewport, area, [x, 0, z])));
          const span = (values: number[]) => Math.max(...values) - Math.min(...values);
          const filled = Math.max(span(points.map(({ x }) => x)) / (area.right - area.left), span(points.map(({ y }) => y)) / (area.bottom - area.top));
          expect(filled).toBeGreaterThan(0.8);
        }
      }
    }
  });

  it('shows virtual north at the top of the top view', () => {
    const [layout] = LAYOUTS as [(typeof LAYOUTS)[number]];
    const viewport = WINDOWS[1] as Viewport;
    const area = freeArea(viewport, 'overview', 'top');
    const view = presetView('top', layout, viewport, area);
    const at = (x: number, z: number) => project(view, viewport, area, [x, 0, z]);
    // +Z is virtual north and -X is virtual east, see orientation.ts.
    expect(at(0, 5).y).toBeLessThan(at(0, -5).y);
    expect(at(-5, 0).x).toBeGreaterThan(at(5, 0).x);
  });

  it.each(['overview', 'control', 'open'] as const)('keeps farm, sensor station and compass clear of the cards on the %s page', (page: SceneLayout) => {
    for (const layout of LAYOUTS) {
      const { station, compass } = createSitePlan(layout);
      for (const viewport of WINDOWS) {
        const area = freeArea(viewport, page);
        const view = farmView(layout, viewport, area);
        for (const point of [...trackerPlacements(layout), station, compass]) {
          const { x, y } = project(view, viewport, area, [point.x, 0.5, point.z]);
          expect(x).toBeGreaterThan(area.left);
          expect(x).toBeLessThan(1);
          expect(y).toBeGreaterThan(area.top);
          expect(y).toBeLessThan(area.bottom);
        }
      }
    }
  });

  it('shows the four fixed sensors between the cards of the Sensors page', () => {
    for (const layout of LAYOUTS) {
      const { station } = createSitePlan(layout);
      for (const viewport of WINDOWS) {
        const area = freeArea(viewport, 'sensors');
        const { x, y } = project(stationView(layout, viewport, area), viewport, area, [station.x, 2.1, station.z]);
        expect(x).toBeGreaterThan(area.left);
        expect(x).toBeLessThan(area.right);
        expect(y).toBeGreaterThan(area.top);
        expect(y).toBeLessThan(area.bottom);
      }
    }
  });

  it('starts every view outside the ground and the machines', () => {
    for (const layout of LAYOUTS) {
      for (const viewport of WINDOWS) {
        for (const { id } of CAMERA_PRESETS) {
          const [x, y, z] = presetView(id, layout, viewport).position;
          expect(y, id).toBeGreaterThanOrEqual(minimumCameraHeight(x, z, layout));
        }
      }
    }
  });

  it.each([[360, 438], [430, 470], [768, 503], [434, 390], [540, 768]])('shows the whole farm in the small picture of %ix%i', (width, height) => {
    // The window decides about the layout, the picture is only the part next to the cards.
    const viewport: Viewport = { width, height, head: 134 };
    for (const layout of LAYOUTS) {
      const { station, compass } = createSitePlan(layout);
      const area = freeArea(viewport, 'overview');
      const view = farmView(layout, viewport, area);
      const points = trackerPlacements(layout).map(({ x, z }) => project(view, viewport, area, [x, PIVOT_HEIGHT, z]));
      points.push(...[station, compass].map(({ x, z }) => project(view, viewport, area, [x, 0.5, z])));
      for (const { x, y } of points) {
        expect(x).toBeGreaterThan(0);
        expect(x).toBeLessThan(1);
        expect(y).toBeGreaterThan(area.top);
        expect(y).toBeLessThan(area.bottom);
      }
    }
  });

  it('opens the lens only on small, tall pictures', () => {
    for (const viewport of [...WINDOWS, { width: 1200, height: 1000 }, { width: 900, height: 500 }]) expect(fieldOfView(viewport)).toBe(FIELD_OF_VIEW);
    expect(fieldOfView({ width: 390, height: 844 })).toBeGreaterThan(FIELD_OF_VIEW);
  });

  it('focuses on one tracker and ignores unknown names', () => {
    const [layout] = LAYOUTS as [(typeof LAYOUTS)[number]];
    const placement = trackerPlacements(layout)[5] as { id: string; x: number; z: number };
    const viewport = WINDOWS[1] as Viewport;
    const view = focusView(layout, placement.id, viewport, freeArea(viewport), 47);
    expect(Math.hypot((view?.target[0] ?? 99) - placement.x, (view?.target[2] ?? 99) - placement.z)).toBeLessThan(1);
    expect(focusView(layout, 'T-99', viewport, freeArea(viewport), 47)).toBeNull();
  });

  it('keeps the camera above ground, arrays and cabinet', () => {
    for (const layout of LAYOUTS) {
      const { halfWidth, halfDepth, cabinet } = createSitePlan(layout);
      const highest = PIVOT_HEIGHT + arraySize(layout.modulesPerTracker).height / 2;
      expect(minimumCameraHeight(halfWidth + 20, 0, layout)).toBeGreaterThan(0.2);
      expect(minimumCameraHeight(halfWidth + 20, 0, layout)).toBeLessThan(0.5);
      for (const { x, z } of trackerPlacements(layout)) expect(minimumCameraHeight(x, z, layout)).toBeGreaterThan(highest);
      expect(minimumCameraHeight(halfWidth, halfDepth, layout)).toBeGreaterThan(highest);
      expect(minimumCameraHeight(cabinet.x, cabinet.z, layout)).toBeGreaterThan(1.5);
    }
  });
});

describe('view selection', () => {
  beforeEach(() => useViewStore.setState({ active: 'overview', request: 0, selected: null }));

  it('leaves the preset when moved by hand and can request the same view again', () => {
    const { show, movedByHand } = useViewStore.getState();
    show('top');
    movedByHand();
    expect(useViewStore.getState()).toMatchObject({ active: 'custom', request: 1 });
    show('top');
    expect(useViewStore.getState()).toMatchObject({ active: 'top', request: 2 });
  });
});

describe('label placement', () => {
  const view = { left: 0, top: 0, right: 1000, bottom: 600 };
  const offsets = [[100, 0], [-100, 0]] as const;

  it('takes the first free place, never covers another label and hides when nothing is free', () => {
    expect(chooseOffset(500, 300, 80, 30, offsets, 0, [], view)?.index).toBe(0);
    const right = { left: 560, top: 280, right: 640, bottom: 320 };
    expect(chooseOffset(500, 300, 80, 30, offsets, 0, [right], view)?.index).toBe(1);
    expect(chooseOffset(500, 300, 80, 30, offsets, 0, [right, { left: 360, top: 280, right: 440, bottom: 320 }], view)).toBeNull();
    expect(chooseOffset(950, 300, 80, 30, offsets, 0, [], view)?.index).toBe(1);
  });

  it('keeps its current place while that is free, so labels do not flicker', () => {
    expect(chooseOffset(500, 300, 80, 30, offsets, 1, [], view)?.index).toBe(1);
  });
});

describe('rendering quality', () => {
  const RTX = 'ANGLE (NVIDIA, NVIDIA GeForce RTX 4050 Laptop GPU (0x000028A1) Direct3D11 vs_5_0 ps_5_0, D3D11)';
  const UHD = 'ANGLE (Intel, Intel(R) UHD Graphics (0x000046A3) Direct3D11 vs_5_0 ps_5_0, D3D11)';

  it('chooses automatically by graphics card and respects a manual choice', () => {
    expect([RTX, UHD, null].map((name) => resolveQuality('auto', name))).toEqual(['high', 'balanced', 'balanced']);
    expect(resolveQuality('ultra', UHD)).toBe('ultra');
  });

  it('shows a readable graphics card name', () => {
    expect([RTX, UHD, 'Mali-G78'].map(shortRendererName)).toEqual(['NVIDIA GeForce RTX 4050 Laptop GPU', 'Intel(R) UHD Graphics', 'Mali-G78']);
  });

  it('keeps the pixel ratio inside the range of the profile', () => {
    expect([1, 1.25, 3].map((display) => basePixelRatio(QUALITY.high, display))).toEqual([1, 1.25, 1.5]);
    expect(basePixelRatio(QUALITY.ultra, 1)).toBe(1.5);
  });

  it('lowers the resolution only after several slow seconds, in two steps', () => {
    const resolution = new AdaptiveResolution();
    const seconds = (count: number, frameMs: number) => Array.from({ length: count }, () => resolution.observe(frameMs, 1)).filter(Boolean).length;
    expect(seconds(20, 16.7)).toBe(0);
    expect(seconds(2, 30)).toBe(0);
    expect(seconds(1, 16)).toBe(0);
    expect(seconds(3, 30)).toBe(1);
    expect(resolution.scale).toBe(0.85);
    expect(seconds(30, 30)).toBe(1);
    expect(resolution.scale).toBe(0.7);
    resolution.reset();
    expect(resolution.scale).toBe(1);
  });

  it('starts phones on the light level and gives up levels that stay too slow', () => {
    expect(resolveQuality('auto', 'Mali-G78', true)).toBe('light');
    expect(resolveQuality('high', 'Mali-G78', true)).toBe('high');
    expect([0, 1, 2, 3].map((eased) => resolveQuality('auto', RTX, false, eased))).toEqual(['high', 'balanced', 'light', 'light']);
    expect(resolveQuality('auto', UHD, false, 1)).toBe('light');
    // Large screens keep what they had: no level but the light one saves on shadows or frames.
    for (const level of ['ultra', 'high', 'balanced'] as const) expect(QUALITY[level]).toMatchObject({ shadowInterval: 1, restful: false });

    const resolution = new AdaptiveResolution();
    for (let i = 0; i < 6; i += 1) resolution.observe(30, 1);
    expect(resolution.scale).toBe(0.7);
    for (let i = 0; i < 5; i += 1) resolution.observe(30, 1);
    expect(resolution.hopeless).toBe(false);
    resolution.observe(30, 1);
    expect(resolution).toMatchObject({ hopeless: true, crawling: false });
  });

  it('goes straight to the lowest resolution when the picture is far too slow', () => {
    const resolution = new AdaptiveResolution();
    resolution.reset(QUALITY.light.scales);
    expect([1, 2, 3].map(() => resolution.observe(580, 1))).toEqual([false, false, true]);
    expect(resolution).toMatchObject({ scale: 0.5, crawling: true, hopeless: false });
    for (let i = 0; i < 3; i += 1) resolution.observe(500, 1);
    expect(resolution).toMatchObject({ crawling: true, hopeless: true });
    resolution.observe(16, 1);
    expect(resolution).toMatchObject({ crawling: false, hopeless: false });
  });

  it('does not mistake a covered window for a slow graphics card', () => {
    const resolution = new AdaptiveResolution();
    for (let i = 0; i < 60; i += 1) expect(resolution.observe(1007, 1)).toBe(false);
    expect(resolution.scale).toBe(1);
  });

  it('summarises frame times once per second', () => {
    const meter = new FrameMeter();
    const results = Array.from({ length: 65 }, (_, i) => meter.add(i % 20 === 0 ? 0.05 : 0.015, { calls: 90, triangles: 1000 })).filter((stats) => stats !== null);
    expect(results).toHaveLength(1);
    expect(results[0]).toMatchObject({ drawCalls: 90, triangles: 1000 });
    expect(results[0]?.fps).toBeGreaterThan(55);
    expect(results[0]?.p95Ms).toBeGreaterThanOrEqual(15);
  });
});
