import { LDR_MAX, PROTOCOL_VERSION, type Telemetry } from '../core/protocol/schema';
import type { VirtualPose } from '../core/tracking/virtualPose';
import type { Transport, TransportHandlers } from '../core/transport/types';
import { cloudLight, hasSun, scenarioLink, scenarioReadings, sensorLight, type Reading4, type ScenarioId, type SimulatedLink } from './scenarios';
import { sunReadings, type SensorSetup, type SunMode, type VirtualSun } from './virtualSun';

/** What the scenarios with a sun need to know. Read on every tick, so changes apply at once. */
export interface SunWorld {
  sun: VirtualSun;
  mode: () => SunMode;
  /** Position for the `custom` mode. */
  custom: () => VirtualPose;
  sensors: () => SensorSetup;
  /** Index of the sensor that the `obstruction` scenario covers. */
  coveredSensor: () => number;
}

/** 20 Hz, the rate planned for the firmware. */
export const SIMULATION_TICK_MS = 50;

/**
 * A software stand-in for the ESP32. It emits the same JSON text a device would
 * send, so it is validated and processed exactly like live data. Its source is
 * always SIMULATION. A new scenario changes the light and not the device, so the
 * recording continues.
 */
export class SimulatedTransport implements Transport {
  readonly source = 'SIMULATION' as const;
  private timer: ReturnType<typeof setInterval> | undefined;

  constructor(
    private readonly scenario: () => ScenarioId,
    private readonly seed = 1,
    private readonly world?: SunWorld,
  ) {}

  start(handlers: TransportHandlers): void {
    this.stop();
    let tick = 0;
    let scenario = this.scenario();
    let scenarioTicks = 0;
    let link: SimulatedLink = 'sending';
    handlers.onLink('connecting');
    handlers.onLink('open');

    this.timer = setInterval(() => {
      tick += 1;
      scenarioTicks += 1;
      if (this.scenario() !== scenario) {
        scenario = this.scenario();
        scenarioTicks = 0;
        if (scenario === 'day') this.world?.sun.startDay();
      }
      const elapsedMs = scenarioTicks * SIMULATION_TICK_MS;
      const readings = this.readings(scenario, tick, elapsedMs / 1000);
      const next = scenarioLink(scenario, elapsedMs);
      if (next !== link) {
        if (next === 'down') handlers.onLink('reconnecting', { attempt: 1, reason: 'Simulated connection loss' });
        if (link === 'down') handlers.onLink('open');
        link = next;
      }
      if (link === 'sending') handlers.onMessage(JSON.stringify(this.packet(tick, readings)));
    }, SIMULATION_TICK_MS);
  }

  stop(): void {
    clearInterval(this.timer);
  }

  private readings(scenario: ScenarioId, tick: number, seconds: number): Reading4 {
    if (!hasSun(scenario)) return scenarioReadings(scenario, tick, SIMULATION_TICK_MS, this.seed);
    if (!this.world) return scenarioReadings('balanced', tick, SIMULATION_TICK_MS, this.seed);
    const { sun, mode, custom, sensors, coveredSensor } = this.world;
    if (scenario === 'day') sun.advanceDay(SIMULATION_TICK_MS / 1000);
    else sun.advance(mode(), SIMULATION_TICK_MS / 1000, custom());
    if (scenario === 'clouds') sun.level = cloudLight(seconds);
    const light = sensorLight(scenario, seconds, coveredSensor()).map((share) => share * sun.level) as Reading4;
    return sunReadings(sun, sensors(), tick, this.seed, light);
  }

  private packet(tick: number, ldr: Reading4): Telemetry {
    const clipped = ldr.every((value) => value >= LDR_MAX - 8);
    return {
      v: PROTOCOL_VERSION,
      type: 'telemetry',
      boot: 'simulated-device',
      seq: tick,
      up: tick * SIMULATION_TICK_MS,
      ldr,
      status: clipped ? 'DEGRADED' : 'OK',
      faults: clipped ? ['SENSOR_SATURATED'] : [],
    };
  }
}
