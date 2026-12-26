import { z } from '../zod';

export const PROTOCOL_VERSION = 1;
export const LDR_MIN = 0;
export const LDR_MAX = 1023;

/** Fixed channel order of the `ldr` array. The firmware must use the same order. */
export const LDR_CHANNELS = [
  { id: 'LDR 01', position: 'Top left', gpio: 34 },
  { id: 'LDR 02', position: 'Top right', gpio: 35 },
  { id: 'LDR 03', position: 'Bottom left', gpio: 32 },
  { id: 'LDR 04', position: 'Bottom right', gpio: 33 },
] as const;

const UINT32_MAX = 0xffff_ffff;

/** `null` means "the device could not read this sensor". It is never replaced by 0. */
const ldrReading = z.int().min(LDR_MIN).max(LDR_MAX).nullable();

const bootId = z.string().min(1).max(64);

/**
 * Sensor telemetry. The protocol carries readings only: the browser derives
 * virtual motion from them. Unknown keys are stripped, so an angle sent by
 * mistake can never reach the application state.
 */
export const telemetrySchema = z.object({
  v: z.literal(PROTOCOL_VERSION),
  type: z.literal('telemetry'),
  boot: bootId,
  seq: z.int().min(0).max(UINT32_MAX),
  /** Milliseconds since the device booted. */
  up: z.int().min(0),
  ldr: z.tuple([ldrReading, ldrReading, ldrReading, ldrReading]),
  status: z.enum(['OK', 'DEGRADED', 'FAULT']),
  faults: z.array(z.string().regex(/^[A-Z][A-Z0-9_]{0,39}$/)).max(16),
});

/** Optional greeting, sent once after a client connects. */
export const helloSchema = z.object({
  v: z.literal(PROTOCOL_VERSION),
  type: z.literal('hello'),
  boot: bootId,
  fw: z.string().min(1).max(32),
});

export type Telemetry = z.infer<typeof telemetrySchema>;
export type Hello = z.infer<typeof helloSchema>;
export type DeviceMessage = Telemetry | Hello;
export type LdrReadings = Telemetry['ldr'];
export type DeviceStatus = Telemetry['status'];
