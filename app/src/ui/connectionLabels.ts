import type { ConnectionStatus } from '../core/session/connectionStatus';

export type Tone = 'good' | 'warn' | 'bad' | 'idle';

export const CONNECTION_LABELS: Record<ConnectionStatus, { label: string; tone: Tone }> = {
  NOT_CONFIGURED: { label: 'Device not configured', tone: 'idle' },
  CONNECTING: { label: 'Connecting', tone: 'warn' },
  WAITING: { label: 'Waiting for data', tone: 'warn' },
  CONNECTED: { label: 'Connected', tone: 'good' },
  DELAYED: { label: 'Delayed', tone: 'warn' },
  STALE: { label: 'Stale data', tone: 'bad' },
  RECONNECTING: { label: 'Reconnecting', tone: 'bad' },
  DISCONNECTED: { label: 'Disconnected', tone: 'bad' },
};
