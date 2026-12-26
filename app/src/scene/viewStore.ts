import { create } from 'zustand';
import type { CameraPreset, SceneLayout } from './camera';
import { neighbour, type TourStop } from './tour';

/**
 * `custom`: moved by hand. `station`: the four sensors, shown with the Sensors
 * page. `tour`: the cinematic camera, which only ever runs after the user started it.
 */
export type ActiveView = CameraPreset | 'facing' | 'focus' | 'station' | 'tour' | 'custom';

interface ViewState {
  active: ActiveView;
  /** Changes with every request, so the same view can be requested twice. */
  request: number;
  /** Which part of the window the current page leaves free for the scene. */
  layout: SceneLayout;
  /** Pixels at the top of the picture that the title covers on small screens. */
  head: number;
  selected: string | null;
  hovered: string | null;
  /** Shot of the cinematic camera. Kept while the user looks around by hand. */
  stop: TourStop;
  /** False while the cinematic camera is paused. */
  playing: boolean;
  /** Full-screen presentation without the dashboard. */
  presenting: boolean;
  show(this: void, view: Exclude<ActiveView, 'custom' | 'tour'>): void;
  setLayout(this: void, layout: SceneLayout): void;
  select(this: void, trackerId: string | null): void;
  hover(this: void, trackerId: string | null): void;
  movedByHand(this: void): void;
  /** Flies to a shot. The camera keeps moving or stays paused, as before. */
  showStop(this: void, stop: TourStop): void;
  /** Starts, pauses or resumes the cinematic camera. */
  setPlaying(this: void, playing: boolean): void;
  startPresentation(this: void): void;
  endPresentation(this: void): void;
}

export const useViewStore = create<ViewState>()((set) => ({
  active: 'overview',
  request: 0,
  layout: 'overview',
  head: 0,
  selected: null,
  hovered: null,
  stop: 'farm',
  playing: false,
  presenting: false,
  show: (active) => set(({ request }) => ({ active, playing: false, request: request + 1 })),
  setLayout: (layout) =>
    set((state) => {
      if (layout === state.layout) return state;
      // The Sensors page looks at the sensor station. Leaving it returns to the farm.
      const active = layout === 'sensors' ? 'station' : state.active === 'station' ? 'overview' : state.active;
      return { layout, active, request: active === 'custom' ? state.request : state.request + 1 };
    }),
  select: (selected) => set({ selected }),
  hover: (hovered) => set({ hovered }),
  movedByHand: () => set({ active: 'custom', playing: false }),
  showStop: (stop) => set(({ request }) => ({ active: 'tour', stop, request: request + 1 })),
  setPlaying: (playing) =>
    set((state) => {
      if (!playing) return { playing };
      // Coming from another view, the camera first flies back into the shot.
      return state.active === 'tour' ? { playing } : { playing, active: 'tour', request: state.request + 1 };
    }),
  startPresentation: () => set(({ request }) => ({ presenting: true, layout: 'presentation', active: 'tour', stop: 'opening', playing: true, selected: null, hovered: null, request: request + 1 })),
  endPresentation: () => set(({ request }) => ({ presenting: false, active: 'overview', stop: 'farm', playing: false, request: request + 1 })),
}));

/** Called by the camera at the end of a shot. */
export const nextShot = (): void => {
  const { stop, showStop } = useViewStore.getState();
  showStop(neighbour(stop, 1));
};

/** Compass direction the camera stands in, in degrees. Written by the render loop, read by the compass instrument. */
export const sceneCamera = { azimuth: 40 };
