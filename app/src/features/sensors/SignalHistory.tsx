import { useState } from 'react';
import { LDR_CHANNELS } from '../../core/protocol/schema';
import { isDataCurrent } from '../../core/session/connectionStatus';
import { useAppStore } from '../../state/appStore';
import { Segmented } from '../../ui/controls';
import { GlassCard } from '../../ui/GlassCard';
import { WINDOW_OPTIONS } from '../../ui/historyWindows';
import styles from './SignalHistory.module.css';
import type { PlotHover } from '../../ui/TimePlot';
import { SignalPlot } from './SignalPlot';

const ALL_CHANNELS = LDR_CHANNELS.map((_, i) => i);

function Legend({ hover }: { hover: PlotHover | null }) {
  const ldr = useAppStore((state) => state.telemetry.sample?.packet.ldr);
  const current = useAppStore((state) => isDataCurrent(state.telemetry.status));
  return (
    <ul className={styles.legend}>
      {LDR_CHANNELS.map(({ id }, i) => (
        <li key={id}>
          <i style={{ background: `var(--ldr-${i + 1})` }} aria-hidden="true" />
          {id}
          <strong>{(hover ? hover.values[i] : ldr?.[i]) ?? '—'}</strong>
        </li>
      ))}
      <li className={styles.when} data-shown={hover !== null || (!current && ldr !== undefined)}>{hover ? `${hover.secondsAgo} s ago` : current ? 'now' : 'last received'}</li>
    </ul>
  );
}

export function SignalHistory({ className }: { className?: string | undefined }) {
  const windowSeconds = useAppStore((state) => state.settings.historyWindow);
  const updateSettings = useAppStore((state) => state.updateSettings);
  const [hover, setHover] = useState<PlotHover | null>(null);

  const controls = (
    <div className={styles.controls}>
      <Legend hover={hover} />
      <Segmented label="History window" options={WINDOW_OPTIONS} value={windowSeconds} onChange={(historyWindow) => updateSettings({ historyWindow })} />
    </div>
  );

  return (
    <GlassCard title="Sensor signals" aside={controls} className={className}>
      <SignalPlot
        channels={ALL_CHANNELS}
        windowSeconds={windowSeconds}
        label={`Line chart of the four raw sensor readings, 0 to 1023, over the last ${WINDOW_OPTIONS.find(({ id }) => id === windowSeconds)?.name}`}
        onHover={setHover}
      />
    </GlassCard>
  );
}
