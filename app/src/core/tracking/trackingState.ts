import { isDataCurrent, type ConnectionStatus } from '../session/connectionStatus';
import type { LightAnalysis } from './lightAnalysis';
import { estimateLight, poseDistance, type VirtualMotionConfig, type VirtualPose } from './virtualPose';

export type TrackingStateId = 'moving' | 'aligned' | 'limit' | 'holding' | 'on-hold' | 'manual';

export interface TrackingSummary {
  id: TrackingStateId;
  /** One word for the status bar. */
  short: string;
  text: string;
}

/** Closer than this counts as arrived. Matches the rest zone of the farm motion. */
const ARRIVED_DEG = 2;
/** Once arrived, the light has to move this far before the farm counts as following again. A slow sun would otherwise switch the words every second. */
const LEFT_BEHIND_DEG = 6;
const LIMIT_DEG = 0.5;

const atEnd = (value: number, [min, max]: readonly [number, number]): boolean => value - min < LIMIT_DEG || max - value < LIMIT_DEG;

/** What the virtual farm is doing right now, in words. */
export function describeTracking(
  status: ConnectionStatus,
  analysis: LightAnalysis | null,
  pose: VirtualPose,
  config: VirtualMotionConfig,
  manual = false,
  previous?: TrackingStateId,
): TrackingSummary {
  if (manual) return { id: 'manual', short: 'Manual', text: 'Manual view, sensors not followed' };
  const onHold = (text: string): TrackingSummary => ({ id: 'on-hold', short: 'On hold', text });
  if (!isDataCurrent(status) || !analysis) return onHold('On hold, no current data');
  switch (analysis.quality) {
    case 'INVALID':
      return onHold('On hold, reading missing');
    case 'LOW_LIGHT':
      return onHold('On hold, too dark');
    case 'SATURATED':
      return onHold('On hold, sensors saturated');
    case 'OK':
  }
  const light = estimateLight(pose, analysis, config);
  if (!light) return { id: 'holding', short: 'Holding', text: 'Holding position' };
  if (poseDistance(pose, light) > (previous === 'aligned' || previous === 'limit' ? LEFT_BEHIND_DEG : ARRIVED_DEG)) return { id: 'moving', short: 'Following', text: 'Following the light' };

  const { activeH, activeV } = analysis.state;
  const { az, el } = config.limits;
  // A full circle has no end.
  if ((activeH && az[1] < 180 && atEnd(pose.az, az)) || (activeV && atEnd(pose.el, el))) return { id: 'limit', short: 'At limit', text: 'At the virtual limit' };
  return { id: 'aligned', short: 'Aligned', text: 'Facing the estimated light' };
}
