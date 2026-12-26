import type { SessionSnapshot } from './TelemetrySession';

const COMPARE = 'Compare the IP address with the Serial Monitor. The router can change it.';
const SAME_NETWORK = 'Connect this computer and the ESP32 to the same Wi-Fi, not a guest network.';

export interface LinkAdvice {
  tone: 'info' | 'problem';
  title: string;
  /** What to do, most likely cause first. */
  steps: readonly string[];
}

interface Situation extends Pick<SessionSnapshot, 'status' | 'link' | 'lastRejection'> {
  counters: Pick<SessionSnapshot['counters'], 'accepted' | 'invalid'>;
  address: string;
  /** False after "Disconnect". */
  enabled: boolean;
}

/** Explains the connection to the ESP32 in plain words. Null while everything works. */
export function linkAdvice({ status, link, counters, lastRejection, address, enabled }: Situation): LinkAdvice | null {
  if (address === '') return { tone: 'info', title: 'No ESP32 address yet', steps: ['Enter the IP address that the Serial Monitor shows, then press Connect.'] };
  if (!enabled) return { tone: 'info', title: `Disconnected from ${address}`, steps: ['Press Connect to receive readings again.'] };

  const worked = counters.accepted > 0;
  switch (status) {
    case 'CONNECTED':
      return null;
    case 'CONNECTING':
      return { tone: 'info', title: `Connecting to ${address}`, steps: ['This takes up to 5 seconds.'] };
    case 'DELAYED':
    case 'STALE':
      return { tone: 'problem', title: 'Readings arrive late', steps: ['Move the ESP32 closer to the Wi-Fi router.', 'Close other browser tabs that use the ESP32.'] };
    case 'WAITING':
    case 'DISCONNECTED':
      if (lastRejection && !worked) return wrongFormat(lastRejection.detail);
      return { tone: 'problem', title: 'Connected, but no readings', steps: ['Press the EN button on the ESP32 to restart it.', 'Check that the sensor_node sketch runs on it.'] };
    case 'RECONNECTING':
      if (lastRejection && !worked) return wrongFormat(lastRejection.detail);
      if (worked) return { tone: 'problem', title: `Connection to ${address} lost`, steps: ['Check that the ESP32 has power.', 'Check the Wi-Fi. The app reconnects by itself.', COMPARE] };
      if (link.reason === 'Connection closed') return { tone: 'problem', title: `${address} refused the connection`, steps: [COMPARE, 'Check that the sensor_node sketch runs on the ESP32.'] };
      return {
        tone: 'problem',
        title: `No answer from ${address}`,
        steps: ['Check that the ESP32 has power.', COMPARE, SAME_NETWORK],
      };
    case 'NOT_CONFIGURED':
      return { tone: 'problem', title: `${address} cannot be used`, steps: ['Enter the IP address that the Serial Monitor shows.'] };
  }
}

const wrongFormat = (detail: string): LinkAdvice => ({ tone: 'problem', title: 'Unknown data format', steps: [`The device answers, but not as expected: ${detail}`, 'Upload the sensor_node sketch that belongs to this application.'] });
