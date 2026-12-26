import { create } from 'zustand';
import { SessionRecorder } from '../core/analytics/SessionRecorder';
import { TelemetrySession, type SessionSnapshot } from '../core/session/TelemetrySession';
import { describeTracking, type TrackingSummary } from '../core/tracking/trackingState';
import { estimateLight, type VirtualPose } from '../core/tracking/virtualPose';
import { parseDeviceAddress } from '../core/transport/deviceAddress';
import type { Transport } from '../core/transport/types';
import { WebSocketTransport } from '../core/transport/WebSocketTransport';
import type { FrameStats } from '../scene/frameStats';
import { advanceVirtualFarm, manualPose, motionConfig, virtualFarm } from '../scene/virtualFarm';
import type { GraphicsStatus } from '../scene/webgl';
import { PUBLIC_DEMO } from '../edition';
import { SimulatedTransport } from '../simulation/SimulatedTransport';
import { SCENARIOS, hasSun } from '../simulation/scenarios';
import { VirtualSun, simulatedClock } from '../simulation/virtualSun';
import { loadSettings, saveSettings, trackingConfig, type Settings } from './settings';

const initialSettings = loadSettings(window.localStorage);

/** Read every frame by the 3D scene, without going through React. */
export const session = new TelemetrySession(undefined, trackingConfig(initialSettings));

const virtualSun = new VirtualSun();

/** The simulated sun, or null in every other case. A real sun position is never known. */
export const knownSun = ({ source, scenario }: Settings): VirtualPose | null =>
  source === 'SIMULATION' && hasSun(scenario) && virtualSun.risen ? virtualSun : null;

/** Brightness of the picture, 0 to 1. Only a simulated sky can dim it: how bright a real place is remains unknown. */
export function sceneBrightness({ source, scenario }: Settings): number {
  if (source === 'LIVE') return 1;
  if (hasSun(scenario)) return virtualSun.level;
  return scenario === 'low-light' ? 0.04 : 1;
}

/**
 * Everything the Analytics page shows. A new source empties it. Closing and
 * opening the connection to the same device does not.
 */
export const recorder = new SessionRecorder(() => {
  const { settings } = useAppStore.getState();
  return {
    farm: { az: virtualFarm.shown.az, el: virtualFarm.shown.el },
    light: estimateLight(virtualFarm.pose, session.latest?.analysis ?? null, motionConfig(settings)),
    following: settings.controlMode === 'follow',
  };
});
session.observer = recorder;

const UI_REFRESH_MS = 100;

interface Graphics {
  status: GraphicsStatus;
  renderer: string | null;
  stats: FrameStats | null;
  /** The current page has no room for the 3D view, so nothing is drawn. */
  resting: boolean;
  /** Quality levels that Automatic gave up because the picture was too slow. */
  eased: number;
}

interface LightDirections {
  /** From the four readings. Relative, never a geographic heading. */
  estimate: VirtualPose | null;
  sun: VirtualPose | null;
  /** Time of the simulated day. Null in every other scenario and at night. */
  clock: string | null;
}

interface AppState {
  settings: Settings;
  /** False when the browser refused to store the last settings change. */
  settingsSaved: boolean;
  /** False after "Disconnect". The source stays LIVE, it never changes to simulation by itself. */
  deviceEnabled: boolean;
  telemetry: SessionSnapshot;
  tracking: TrackingSummary;
  virtualPose: VirtualPose;
  light: LightDirections;
  graphics: Graphics;
  /** The user hid the cards to see the whole farm. */
  cardsHidden: boolean;
  updateSettings(this: void, change: Partial<Settings>): void;
  setDeviceEnabled(this: void, deviceEnabled: boolean): void;
  setGraphics(this: void, change: Partial<Graphics>): void;
  toggleCards(this: void): void;
}

/** Stands in for the device after "Disconnect": no connection, no data, still LIVE. */
const closedDevice: Transport = {
  source: 'LIVE',
  start: (handlers) => handlers.onLink('closed', { reason: 'Disconnected in the app' }),
  stop: () => undefined,
};

function createTransport({ source, deviceAddress }: Settings, deviceEnabled: boolean): Transport | null {
  // The first condition also removes the code of the device connection from the public demo.
  if (PUBLIC_DEMO || source === 'SIMULATION') {
    const current = () => useAppStore.getState().settings;
    return new SimulatedTransport(() => current().scenario, 1, {
      sun: virtualSun,
      mode: () => current().sunMode,
      custom: () => ({ az: current().lightAzimuth, el: current().lightElevation }),
      sensors: () => ({ motion: motionConfig({ ...current(), controlMode: 'follow' }), swapVertical: current().swapVertical }),
      coveredSensor: () => current().coveredSensor,
    });
  }
  const address = parseDeviceAddress(deviceAddress);
  if (!address.ok) return null;
  return deviceEnabled ? new WebSocketTransport(address.endpoints.telemetryUrl) : closedDevice;
}

/** Settings that require a new connection when they change. A new scenario only changes the simulated light. */
const transportKey = ({ source, deviceAddress }: Settings): string => (source === 'LIVE' ? `live:${deviceAddress}` : 'simulation');

/** Everything the interface shows, read from the running session and the 3D scene. */
function refresh({ settings, tracking }: Pick<AppState, 'settings' | 'tracking'>): Pick<AppState, 'telemetry' | 'tracking' | 'virtualPose' | 'light'> {
  const telemetry = session.snapshot();
  const analysis = session.currentAnalysis();
  const motion = motionConfig(settings);
  const sun = knownSun(settings);
  const next = describeTracking(telemetry.status, analysis, virtualFarm.pose, motion, settings.controlMode === 'manual', tracking.id);
  return {
    telemetry,
    // Keeping the old object spares every reader a render while nothing changes.
    tracking: next.text === tracking.text ? tracking : next,
    virtualPose: { az: virtualFarm.shown.az, el: virtualFarm.shown.el },
    light: { estimate: estimateLight(virtualFarm.pose, analysis, motion), sun: sun && { az: sun.az, el: sun.el }, clock: sun && settings.scenario === 'day' ? simulatedClock(virtualSun.dayTime) : null },
  };
}

const initialTelemetry = session.snapshot();

export const useAppStore = create<AppState>()((set, get) => ({
  settings: initialSettings,
  settingsSaved: true,
  deviceEnabled: true,
  telemetry: initialTelemetry,
  tracking: describeTracking(initialTelemetry.status, null, virtualFarm.pose, motionConfig(initialSettings)),
  virtualPose: virtualFarm.pose,
  light: { estimate: null, sun: null, clock: null },
  graphics: { status: 'starting', renderer: null, stats: null, resting: false, eased: 0 },
  cardsHidden: false,
  updateSettings(change) {
    const { settings: previous, tracking, deviceEnabled } = get();
    const settings: Settings = { ...previous, ...change, ...(PUBLIC_DEMO && { source: 'SIMULATION' }) };
    const settingsSaved = saveSettings(window.localStorage, settings);
    session.configure(trackingConfig(settings));
    set({ settings, settingsSaved });
    if (transportKey(settings) !== transportKey(previous)) {
      recorder.begin(settings.source);
      session.use(createTransport(settings, deviceEnabled));
      // An orientation that came from the simulation must not stand under the word LIVE, and the other way around.
      if (settings.source !== previous.source && settings.controlMode !== 'manual') virtualFarm.recentring = true;
    } else if (settings.source === 'SIMULATION' && settings.scenario !== previous.scenario) {
      recorder.note(performance.now(), `Scenario: ${SCENARIOS.find(({ id }) => id === settings.scenario)?.label}`);
    }
    if (settings.controlMode !== previous.controlMode) recorder.note(performance.now(), settings.controlMode === 'manual' ? 'Manual View on' : 'Follow Light on');
    set(refresh({ settings, tracking }));
  },
  setDeviceEnabled(deviceEnabled) {
    const { settings, tracking, deviceEnabled: previous } = get();
    if (deviceEnabled === previous) return;
    if (settings.source === 'LIVE') session.use(createTransport(settings, deviceEnabled));
    set({ deviceEnabled, ...refresh({ settings, tracking }) });
  },
  setGraphics(change) {
    set({ graphics: { ...get().graphics, ...change } });
  },
  toggleCards() {
    set({ cardsHidden: !get().cardsHidden });
  },
}));

/** Starts the selected source and the 10 Hz interface refresh. Returns a cleanup function. */
export function startTelemetry(): () => void {
  const { settings, deviceEnabled } = useAppStore.getState();
  recorder.begin(settings.source);
  session.use(createTransport(settings, deviceEnabled));
  const timer = setInterval(() => {
    const { graphics, settings: current, deviceEnabled: enabled } = useAppStore.getState();
    // Without a 3D picture nothing else turns the farm. The compass and the readouts then still follow the light.
    if (graphics.status === 'unavailable' || graphics.status === 'too-slow' || graphics.resting) advanceVirtualFarm(session.currentAnalysis(), motionConfig(current), UI_REFRESH_MS / 1000, manualPose(current));
    useAppStore.setState(refresh);
    const { status, packetRate } = useAppStore.getState().telemetry;
    recorder.tick(performance.now(), status, packetRate, current.source === 'LIVE' && !enabled);
  }, UI_REFRESH_MS);
  return () => {
    clearInterval(timer);
    session.use(null);
  };
}
