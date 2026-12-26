import { linkAdvice } from '../../core/session/linkAdvice';
import { useAppStore } from '../../state/appStore';
import styles from './LinkStatus.module.css';

/** What is wrong with the live connection and how to fix it. Empty while readings arrive. */
export function LinkStatus({ most = 3 }: { most?: number }) {
  const { status, link, counters, lastRejection } = useAppStore((state) => state.telemetry);
  const address = useAppStore((state) => state.settings.deviceAddress);
  const enabled = useAppStore((state) => state.deviceEnabled);
  const advice = linkAdvice({ status, link, counters, lastRejection, address, enabled });
  if (!advice) return null;
  return (
    <div className={styles.advice} data-tone={advice.tone} role="status" data-testid="link-advice">
      <strong>{advice.title}</strong>
      <ul>
        {advice.steps.slice(0, most).map((step) => (
          <li key={step}>{step}</li>
        ))}
      </ul>
    </div>
  );
}
