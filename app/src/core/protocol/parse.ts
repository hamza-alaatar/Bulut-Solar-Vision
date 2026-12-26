import { PROTOCOL_VERSION, helloSchema, telemetrySchema, type DeviceMessage } from './schema';

export type ParseFailure =
  | 'not-text'
  | 'too-large'
  | 'invalid-json'
  | 'unsupported-version'
  | 'unsupported-type'
  | 'invalid-fields';

export type ParseResult =
  | { ok: true; message: DeviceMessage }
  | { ok: false; reason: ParseFailure; detail: string };

/** A valid v1 packet is around 150 characters. Anything far larger is not ours. */
export const MAX_MESSAGE_LENGTH = 4096;

const fail = (reason: ParseFailure, detail: string): ParseResult => ({ ok: false, reason, detail });

/** The single entry point for device data. LIVE and SIMULATION both go through it. */
export function parseDeviceMessage(raw: unknown): ParseResult {
  if (typeof raw !== 'string') return fail('not-text', `Expected a text frame, got ${typeof raw}`);
  if (raw.length > MAX_MESSAGE_LENGTH) return fail('too-large', `${raw.length} characters`);

  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return fail('invalid-json', 'Not valid JSON');
  }
  if (typeof data !== 'object' || data === null || Array.isArray(data)) {
    return fail('invalid-fields', 'Expected a JSON object');
  }

  const { v, type } = data as { v?: unknown; type?: unknown };
  if (v !== PROTOCOL_VERSION) {
    return fail('unsupported-version', `Device protocol ${JSON.stringify(v) ?? 'missing'}, expected ${PROTOCOL_VERSION}`);
  }
  if (type !== 'telemetry' && type !== 'hello') {
    return fail('unsupported-type', `Message type ${JSON.stringify(type) ?? 'missing'}`);
  }

  const parsed = type === 'telemetry' ? telemetrySchema.safeParse(data) : helloSchema.safeParse(data);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return fail('invalid-fields', issue ? `${issue.path.join('.') || 'message'}: ${issue.message}` : 'Invalid');
  }
  return { ok: true, message: parsed.data };
}
