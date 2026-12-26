import type { Telemetry } from '../protocol/schema';

/** What we remember about the last accepted packet. */
export interface SequenceState {
  boot: string;
  seq: number;
  up: number;
}

export type SequenceVerdict =
  | { accept: true; restarted: boolean; lost: number }
  | { accept: false; reason: 'duplicate' | 'out-of-order' };

/**
 * Uptime must fall by at least this much, together with the sequence number,
 * before the same boot id is treated as a restart. It separates a rebooted
 * device with a constant boot id from an old packet that arrived late.
 */
export const RESTART_UPTIME_DROP_MS = 2000;

/**
 * @param linkContinuous false for the first packet after a (re)connect. Packets
 *   the device sent while nobody was listening are not counted as lost.
 */
export function checkSequence(
  previous: SequenceState | null,
  packet: Pick<Telemetry, 'boot' | 'seq' | 'up'>,
  linkContinuous: boolean,
): SequenceVerdict {
  if (previous === null) return { accept: true, restarted: false, lost: 0 };
  if (packet.boot !== previous.boot) return { accept: true, restarted: true, lost: 0 };

  if (packet.seq > previous.seq) {
    const gap = packet.seq - previous.seq - 1;
    return { accept: true, restarted: false, lost: linkContinuous ? gap : 0 };
  }
  if (previous.up - packet.up >= RESTART_UPTIME_DROP_MS) {
    return { accept: true, restarted: true, lost: 0 };
  }
  return { accept: false, reason: packet.seq === previous.seq ? 'duplicate' : 'out-of-order' };
}
