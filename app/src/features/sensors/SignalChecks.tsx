import { isDataCurrent } from '../../core/session/connectionStatus';
import { useAppStore } from '../../state/appStore';
import styles from './SignalChecks.module.css';

type Verdict = 'ok' | 'warn' | 'unknown';

/** Four checks on the signal itself. Each one says what was found, not only a colour. */
export function SignalChecks() {
  const sample = useAppStore((state) => state.telemetry.sample);
  const status = useAppStore((state) => state.telemetry.status);
  const rate = useAppStore((state) => state.telemetry.packetRate);
  const current = isDataCurrent(status);
  const missing = sample?.packet.ldr.filter((value) => value === null).length ?? 0;
  const saturated = sample?.analysis.saturated.length ?? 0;
  const dark = sample?.analysis.state.lowLight ?? false;
  const judge = (good: boolean): Verdict => (sample ? (good ? 'ok' : 'warn') : 'unknown');

  const checks: [label: string, verdict: Verdict, text: string][] = [
    ['Data freshness', judge(current), !sample ? 'No data' : current ? (rate === null ? 'Current' : `Current, ${rate.toFixed(0)} per second`) : 'Outdated'],
    ['Readings', judge(missing === 0), !sample ? 'No data' : missing === 0 ? 'All four present' : `${missing} missing`],
    ['Saturation', judge(saturated === 0), !sample ? 'No data' : saturated === 0 ? 'None' : `${saturated} of 4 sensors`],
    ['Light', judge(!dark), !sample ? 'No data' : dark ? 'Too dark to track' : 'Enough to track'],
  ];

  return (
    <dl className={styles.checks} data-testid="signal-checks">
      {checks.map(([label, verdict, text]) => (
        <div key={label} data-verdict={verdict}>
          <dt>{label}</dt>
          <dd>{text}</dd>
        </div>
      ))}
    </dl>
  );
}
