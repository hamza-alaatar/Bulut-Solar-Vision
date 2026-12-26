import { useEffect, useState } from 'react';
import { csvFileName, eventsCsv, samplesCsv } from '../../core/analytics/csv';
import { recorder, useAppStore } from '../../state/appStore';
import { Segmented } from '../../ui/controls';
import { formatDuration, formatPacketRate, formatPercent } from '../../ui/format';
import { GlassCard } from '../../ui/GlassCard';
import { ANALYTICS_WINDOW_OPTIONS } from '../../ui/historyWindows';
import styles from './SessionCard.module.css';
import { useRecorder } from './useRecorder';

const NUMBER_FORMATS = [
  { id: 'point', label: '1.5', name: 'Decimal point, columns split by commas' },
  { id: 'comma', label: '1,5', name: 'Decimal comma, columns split by semicolons' },
] as const;

function download(kind: 'samples' | 'events', decimalComma: boolean, ratedPower: number) {
  const format = { decimalComma, timeOrigin: performance.timeOrigin };
  const text = kind === 'samples' ? samplesCsv(recorder, format, ratedPower) : eventsCsv(recorder, format);
  const url = URL.createObjectURL(new Blob([text], { type: 'text/csv' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = csvFileName(kind, recorder.source, new Date());
  link.click();
  // The browser has taken over the file by then.
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** Asks once more, because a recording cannot be brought back. */
function ClearButton({ disabled }: { disabled: boolean }) {
  const [armed, setArmed] = useState(false);
  useEffect(() => {
    if (!armed) return;
    const timer = setTimeout(() => setArmed(false), 4000);
    return () => clearTimeout(timer);
  }, [armed]);
  return (
    <button
      type="button"
      className="button"
      disabled={disabled}
      data-armed={armed}
      onClick={() => {
        if (armed) recorder.begin(recorder.source);
        setArmed(!armed);
      }}
    >
      {armed ? 'Clear recording?' : 'Clear'}
    </button>
  );
}

function Stat({ label, value, unit, note, title }: { label: string; value: string; unit?: string; note: string; title?: string }) {
  return (
    <div title={title}>
      <dt>{label}</dt>
      <dd>
        <strong>
          {value}
          {unit && value !== '—' && <small>{unit}</small>}
        </strong>
        <span>{note}</span>
      </dd>
    </div>
  );
}

const count = (value: number, one: string, many = `${one}s`): string => `${value.toLocaleString('en')} ${value === 1 ? one : many}`;

export function SessionCard() {
  const windowSeconds = useAppStore((state) => state.settings.analyticsWindow);
  const decimalComma = useAppStore((state) => state.settings.decimalComma);
  const ratedPower = useAppStore((state) => state.settings.ratedPower);
  const source = useAppStore((state) => state.settings.source);
  const updateSettings = useAppStore((state) => state.updateSettings);
  const { durationMs, stability, interruptions, packets, lost, lossShare, frequency, illumination, facingShare, responses, medianResponseMs, lastResponseMs } = useRecorder((r) => r.summary());
  const empty = packets === 0;

  const controls = (
    <div className={styles.controls}>
      <Segmented label="Time range of the charts" options={ANALYTICS_WINDOW_OPTIONS} value={windowSeconds} onChange={(analyticsWindow) => updateSettings({ analyticsWindow })} />
      <span className={styles.export}>
        <span aria-hidden="true">CSV</span>
        <Segmented label="Number format of CSV files" options={NUMBER_FORMATS} value={decimalComma ? 'comma' : 'point'} onChange={(id) => updateSettings({ decimalComma: id === 'comma' })} />
        <button type="button" className="button" data-primary disabled={empty} onClick={() => download('samples', decimalComma, ratedPower)}>
          Export samples
        </button>
        <button type="button" className="button" disabled={empty} onClick={() => download('events', decimalComma, ratedPower)}>
          Export events
        </button>
        <ClearButton disabled={empty} />
      </span>
    </div>
  );

  return (
    <GlassCard title={source === 'LIVE' ? 'Live session' : 'Simulated session'} aside={controls}>
      <dl className={styles.stats} data-testid="session-summary">
        <Stat label="Session duration" value={formatDuration(durationMs)} note={count(packets, 'packet')} />
        <Stat label="Connection" value={stability === null ? '—' : formatPercent(stability, 1)} note={count(interruptions, 'interruption')} title="Share of the session with current data" />
        <Stat label="Frequency" value={formatPacketRate(frequency)} unit="Hz" note="Session mean" />
        <Stat label="Packet loss" value={lossShare === null ? '—' : formatPercent(lossShare, 1)} note={`${lost.toLocaleString('en')} lost`} />
        <Stat label="Illumination" value={illumination === null ? '—' : formatPercent(illumination)} note="Mean, not lux" title="Mean of the four calibrated sensors as a share of their range" />
        <Stat
          label="Response time"
          value={medianResponseMs === null ? '—' : (medianResponseMs / 1000).toFixed(1)}
          unit="s"
          note={lastResponseMs === null ? 'No turn yet' : `Median of ${count(responses, 'turn')}`}
          title="From a new estimated light direction until the virtual farm faces it. The delay of the sensors and of the network is not included."
        />
        <Stat label="Facing the light" value={facingShare === null ? '—' : formatPercent(facingShare)} note="Derived score" title="Share of the readings with a light direction in which the virtual farm was within 5° of it" />
      </dl>
    </GlassCard>
  );
}
