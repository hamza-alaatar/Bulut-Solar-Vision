import { currentPower } from '../../core/power/powerModel';
import { isDataCurrent } from '../../core/session/connectionStatus';
import { useAppStore } from '../../state/appStore';

/** Both estimates for the newest reading. Empty as soon as the data is not current. */
export function usePower() {
  const analysis = useAppStore(({ telemetry: { sample, status } }) => (isDataCurrent(status) ? (sample?.analysis ?? null) : null));
  const ratedPower = useAppStore((state) => state.settings.ratedPower);
  return { ratedPower, ...currentPower(analysis, ratedPower) };
}
