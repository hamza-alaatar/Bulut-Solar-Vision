import { beforeEach, describe, expect, it } from 'vitest';
import { firmwareTelemetry } from '../../../tools/firmware-packets.mjs';
import { TelemetrySession } from '../../src/core/session/TelemetrySession';
import { atRest } from '../../src/core/tracking/smoothPose';
import { DEFAULT_MOTION_CONFIG, type VirtualPose } from '../../src/core/tracking/virtualPose';
import type { Transport, TransportHandlers } from '../../src/core/transport/types';
import { defaultView } from '../../src/scene/camera';
import { FARM_SIZES, createLayout } from '../../src/scene/farmLayout';
import { poseToDirection } from '../../src/scene/orientation';
import { advanceVirtualFarm, motionConfig, virtualFarm } from '../../src/scene/virtualFarm';
import { DEFAULT_SETTINGS, trackingConfig } from '../../src/state/settings';

type Ldr = (number | null)[];
const FRAME_MS = 10;
const PACKET_MS = 50;

/** A live device sending the sketch's packet format at 20 Hz, seen by a 100 FPS scene. */
class Rig {
  time = 0;
  seq = 0;
  boot = 'esp32-00000001';
  bootedAt = 0;
  link: TransportHandlers | null = null;
  readonly session = new TelemetrySession(() => this.time, trackingConfig({ ...DEFAULT_SETTINGS, source: 'LIVE' }));
  private readonly motion = motionConfig({ ...DEFAULT_SETTINGS, source: 'LIVE' });

  constructor() {
    Object.assign(virtualFarm, { pose: DEFAULT_MOTION_CONFIG.neutral, shown: atRest(DEFAULT_MOTION_CONFIG.neutral), target: null, recentring: false });
    const transport: Transport = { source: 'LIVE', start: (handlers) => { this.link = handlers; }, stop: () => { this.link = null; } };
    this.session.use(transport);
    this.link?.onLink('open');
  }

  get pose(): VirtualPose {
    return virtualFarm.pose;
  }

  /** @param message packet content, raw text, or null for silence */
  run(seconds: number, message: Ldr | string | null): this {
    for (let end = this.time + seconds * 1000; this.time < end; ) {
      this.time += FRAME_MS;
      if (this.time % PACKET_MS === 0 && message !== null) {
        this.seq += 1;
        this.link?.onMessage(typeof message === 'string' ? message : firmwareTelemetry({ boot: this.boot, seq: this.seq, up: this.time - this.bootedAt, ldr: message }));
      }
      advanceVirtualFarm(this.session.currentAnalysis(), this.motion, FRAME_MS / 1000);
    }
    return this;
  }

  reboot() {
    this.boot = 'esp32-00000002';
    this.bootedAt = this.time;
    this.seq = 0;
  }
}

const VIEW = defaultView(createLayout(FARM_SIZES[DEFAULT_SETTINGS.farmSize]));

/** Where the panel faces, as seen on the screen in the default view: x to the right, y up. */
function onScreen(pose: VirtualPose): { x: number; y: number } {
  const forward = VIEW.target.map((value, i) => value - (VIEW.position[i] as number)) as [number, number, number];
  const length = Math.hypot(forward[0], forward[2]);
  const normal = poseToDirection(pose);
  return { x: (normal[0] * -forward[2] + normal[2] * forward[0]) / length, y: normal[1] };
}

const LEFT: Ldr = [780, 420, 780, 420];
const RIGHT: Ldr = [420, 780, 420, 780];
const TOP: Ldr = [780, 780, 420, 420];
const BOTTOM: Ldr = [420, 420, 780, 780];
const EQUAL: Ldr = [640, 640, 640, 640];

let rig: Rig;
beforeEach(() => { rig = new Rig(); });

describe('live packets move the virtual farm', () => {
  it.each([
    ['left', LEFT, -1, 0],
    ['right', RIGHT, 1, 0],
    ['top', TOP, 0, 1],
    ['bottom', BOTTOM, 0, -1],
  ] as const)('light on the %s sensors turns the panels that way on the screen', (_name, ldr, x, y) => {
    const before = onScreen(rig.pose);
    const after = onScreen(rig.run(1, ldr).pose);
    if (x !== 0) expect(Math.sign(after.x - before.x)).toBe(x);
    expect(Math.abs(after.y - before.y) < 1e-9 ? 0 : Math.sign(after.y - before.y)).toBe(y);
  });

  it('starts moving within 100 ms of the first uneven packet', () => {
    rig.run(1, EQUAL);
    const { az } = rig.pose;
    expect(rig.run(0.1, LEFT).pose.az).not.toBe(az);
  });

  it('holds when balanced and comes to rest when the imbalance never stops', () => {
    const turned = rig.run(1, LEFT).run(0.05, EQUAL).pose;
    expect(turned.az).toBeGreaterThan(5);
    expect(rig.run(60, EQUAL).pose).toEqual(turned);
    const rest = rig.run(10, LEFT).pose;
    expect(rest.az).toBeGreaterThan(turned.az);
    expect(rest.az).toBeLessThan(DEFAULT_MOTION_CONFIG.limits.az[1]);
    expect(rig.run(600, LEFT).pose).toEqual(rest);
  });

  it('turns further for a stronger imbalance and never past the limit', () => {
    const weak = rig.run(20, [700, 560, 700, 560]).pose.az;
    const strong = rig.run(20, LEFT).pose.az;
    expect(strong).toBeGreaterThan(weak);
    expect(rig.run(20, [980, 40, 980, 40]).pose.az).toBe(DEFAULT_MOTION_CONFIG.limits.az[1]);
  });

  it.each([
    ['all sensors at 1023', [1023, 1023, 1023, 1023], 'SATURATED'],
    ['darkness', [3, 0, 2, 1], 'LOW_LIGHT'],
    ['a missing reading', [780, null, 780, 420], 'INVALID'],
  ] as const)('holds and names the reason for %s', (_name, ldr, quality) => {
    const turned = rig.run(1, LEFT).pose;
    rig.run(0.05, ldr as unknown as Ldr);
    expect(rig.run(10, ldr as unknown as Ldr).pose).toEqual(rig.pose);
    expect(rig.session.snapshot().sample?.analysis).toMatchObject({ quality, error: null });
    expect(Math.abs(rig.pose.az - turned.az)).toBeLessThan(2);
  });

  it('stops at most 0.5 s after the data stops, and stays stopped', () => {
    rig.run(1, LEFT).run(0.51, null);
    const stopped = rig.pose;
    expect(rig.run(30, null).pose).toEqual(stopped);
    expect(rig.session.snapshot()).toMatchObject({ source: 'LIVE', status: 'DISCONNECTED', packetRate: null });
  });

  it('invalid packets are counted but never move anything', () => {
    const { pose } = rig.run(1, EQUAL);
    rig.run(5, '{"v":1,"type":"telemetry","boot":"x","seq":1,"up":1,"ldr":[5000,0,0,0],"status":"OK","faults":[]}');
    expect(rig.pose).toEqual(pose);
    expect(rig.session.snapshot().counters).toMatchObject({ accepted: 20, invalid: 100 });
  });

  it('survives a lost connection and a device restart without a jump', () => {
    const { pose } = rig.run(1, LEFT).run(1, EQUAL);
    rig.link?.onLink('reconnecting', { attempt: 1, reason: 'Connection closed' });
    rig.run(8, null);
    rig.reboot();
    rig.link?.onLink('open');
    rig.run(1, EQUAL);
    expect(rig.pose).toEqual(pose);
    expect(rig.session.snapshot()).toMatchObject({ status: 'CONNECTED', counters: { restarts: 1, lost: 0, duplicates: 0, outOfOrder: 0 } });
  });

  it('measures the packet rate', () => {
    expect(rig.session.snapshot().packetRate).toBeNull();
    expect(rig.run(10, EQUAL).session.snapshot().packetRate).toBeCloseTo(20, 0);
    rig.run(1.5, null);
    expect(rig.session.snapshot().packetRate).toBeLessThan(12);
  });
});
