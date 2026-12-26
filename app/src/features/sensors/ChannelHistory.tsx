import { useRef, useState } from 'react';
import { LDR_CHANNELS } from '../../core/protocol/schema';
import { session, useAppStore } from '../../state/appStore';
import { Segmented } from '../../ui/controls';
import { GlassCard } from '../../ui/GlassCard';
import { useFrameLoop } from '../../ui/motion';
import styles from './ChannelHistory.module.css';
import { WINDOW_OPTIONS } from '../../ui/historyWindows';
import { SignalPlot } from './SignalPlot';

type Range = { min: number; max: number } | null;

function ranges(windowSeconds: number): Range[] {
  return session.history.toColumns(performance.now() - windowSeconds * 1000).channels.map((values) => {
    const present = values.filter((value) => value !== null);
    return present.length === 0 ? null : { min: present.reduce((a, b) => Math.min(a, b)), max: present.reduce((a, b) => Math.max(a, b)) };
  });
}

/** One chart per sensor, all on the same 0 to 1023 scale so they can be compared. */
export function ChannelHistory({ className }: { className?: string | undefined }) {
  const ldr = useAppStore((state) => state.telemetry.sample?.packet.ldr);
  const windowSeconds = useAppStore((state) => state.settings.historyWindow);
  const updateSettings = useAppStore((state) => state.updateSettings);
  const [range, setRange] = useState<Range[]>([]);
  const [hover, setHover] = useState<{ index: number; value: number | null; secondsAgo: number } | null>(null);
  const wait = useRef(0);

  useFrameLoop((delta) => {
    wait.current -= delta;
    if (wait.current > 0) return;
    wait.current = 0.5;
    setRange(ranges(windowSeconds));
  });

  return (
    <GlassCard
      title="Individual signals"
      aside={<Segmented label="History window" options={WINDOW_OPTIONS} value={windowSeconds} onChange={(historyWindow) => updateSettings({ historyWindow })} />}
      className={className}
    >
      <div className={styles.charts}>
        {LDR_CHANNELS.map(({ id, position }, i) => {
          const value = ldr?.[i] ?? null;
          const limits = range[i];
          const inspected = hover?.index === i ? hover : null;
          return (
            <figure key={id}>
              <figcaption>
                <i style={{ background: `var(--ldr-${i + 1})` }} aria-hidden="true" />
                {id} <span>{position}</span>
                <strong>{(inspected ? inspected.value : value) ?? '—'}</strong>
                <span className={styles.range}>{inspected ? `${inspected.secondsAgo} s ago` : limits ? `${Math.min(limits.min, value ?? limits.min)} to ${Math.max(limits.max, value ?? limits.max)}` : 'No data'}</span>
              </figcaption>
              <SignalPlot
                channels={[i]}
                windowSeconds={windowSeconds}
                compact
                label={`Line chart of ${id}, 0 to 1023`}
                onHover={(point) => setHover(point && { index: i, value: point.values[0] ?? null, secondsAgo: point.secondsAgo })}
              />
            </figure>
          );
        })}
      </div>
    </GlassCard>
  );
}
