import { LDR_CHANNELS } from '../../core/protocol/schema';
import { isDataCurrent } from '../../core/session/connectionStatus';
import type { SessionSnapshot } from '../../core/session/TelemetrySession';
import { findOutlier } from '../../core/tracking/sensorInsight';
import { useAppStore } from '../../state/appStore';
import { Warning } from '../../ui/controls';

const names = (indexes: readonly number[]): string => indexes.map((i) => LDR_CHANNELS[i]?.id).join(', ');

/** The one thing worth knowing about the current readings, most serious first. */
function noticeFor({ sample, status }: SessionSnapshot): string | null {
  if (!sample) return null;
  if (!isDataCurrent(status)) return 'Outdated readings. The farm holds its orientation.';
  const { ldr } = sample.packet;
  const { quality, saturated } = sample.analysis;
  switch (quality) {
    case 'INVALID':
      return `No reading from ${names(ldr.flatMap((value, i) => (value === null ? [i] : [])))}. Check its wiring.`;
    case 'LOW_LIGHT':
      return 'Too dark to find a direction.';
    case 'SATURATED':
      return 'All four sensors are saturated. This is not alignment.';
    case 'OK':
  }
  if (saturated.length > 0) return `${names(saturated)} saturated. The direction is less reliable.`;
  const outlier = findOutlier(ldr);
  if (!outlier) return null;
  const id = LDR_CHANNELS[outlier.index]?.id;
  return outlier.kind === 'covered' ? `${id} is much darker than the others. Is it covered?` : `${id} is lit more than the others.`;
}

export function SensorNotice() {
  const notice = useAppStore((state) => noticeFor(state.telemetry));
  return notice && <Warning testId="sensor-notice">{notice}</Warning>;
}
