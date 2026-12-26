import type { LinkState } from '../transport/types';

export const FRESHNESS_MS = { delayed: 500, stale: 1500, lost: 5000 } as const;

export type ConnectionStatus =
  | 'NOT_CONFIGURED'
  | 'CONNECTING'
  | 'WAITING'
  | 'CONNECTED'
  | 'DELAYED'
  | 'STALE'
  | 'RECONNECTING'
  | 'DISCONNECTED';

/**
 * @param ageMs age of the newest accepted packet on the current link, or null
 *   when this link has not delivered one yet.
 */
export function deriveConnectionStatus(link: LinkState, ageMs: number | null): ConnectionStatus {
  switch (link) {
    case 'idle':
      return 'NOT_CONFIGURED';
    case 'connecting':
      return 'CONNECTING';
    case 'reconnecting':
      return 'RECONNECTING';
    case 'closed':
      return 'DISCONNECTED';
    case 'open':
      if (ageMs === null) return 'WAITING';
      if (ageMs <= FRESHNESS_MS.delayed) return 'CONNECTED';
      if (ageMs <= FRESHNESS_MS.stale) return 'DELAYED';
      if (ageMs <= FRESHNESS_MS.lost) return 'STALE';
      return 'DISCONNECTED';
  }
}

/**
 * Virtual panels may only move while this is true. Otherwise they hold their
 * pose, so an old reading never drives motion for longer than 500 ms.
 */
export const isDataCurrent = (status: ConnectionStatus): boolean => status === 'CONNECTED';
