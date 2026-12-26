import { useState } from 'react';
import type { EventKind, SessionEvent } from '../../core/analytics/SessionRecorder';
import { Segmented } from '../../ui/controls';
import { GlassCard } from '../../ui/GlassCard';
import styles from './EventList.module.css';
import { useRecorder } from './useRecorder';

const KIND: Record<EventKind, { label: string; tone: 'light' | 'problem' | 'farm' | 'note' }> = {
  saturation: { label: 'Saturation', tone: 'light' },
  'low-light': { label: 'Low light', tone: 'light' },
  missing: { label: 'Sensor', tone: 'problem' },
  connection: { label: 'Connection', tone: 'problem' },
  restart: { label: 'Device', tone: 'problem' },
  loss: { label: 'Loss', tone: 'problem' },
  response: { label: 'Farm', tone: 'farm' },
  note: { label: 'Change', tone: 'note' },
};

const FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'light', label: 'Light' },
  { id: 'problem', label: 'Link', name: 'Connection and device' },
  { id: 'farm', label: 'Farm' },
] as const;

const MOST = 80;

const clock = (time: number): string => new Date(performance.timeOrigin + time).toLocaleTimeString('en-GB');

function duration({ time, endedAt, open }: SessionEvent): string {
  if (open) return 'now';
  if (endedAt === null) return '';
  const seconds = (endedAt - time) / 1000;
  return seconds < 60 ? `${seconds.toFixed(1)} s` : `${Math.round(seconds / 60)} min`;
}

/** Newest first. */
export function EventList() {
  const events = useRecorder((recorder) => recorder.events);
  const [filter, setFilter] = useState<(typeof FILTERS)[number]['id']>('all');
  const shown = events.filter(({ kind }) => filter === 'all' || KIND[kind].tone === filter).slice(-MOST).toReversed();
  return (
    <GlassCard title="Events" aside={<Segmented label="Kind of events" options={FILTERS} value={filter} onChange={setFilter} />} className={styles.card}>
      {shown.length === 0 ? (
        <p className={styles.empty}>Nothing to report in this session.</p>
      ) : (
        <ol className={styles.list} tabIndex={0} aria-label="Events, newest first" data-testid="events">
          {shown.map((event) => (
            <li key={event.id} data-tone={KIND[event.kind].tone} data-open={event.open}>
              <time>{clock(event.time)}</time>
              <strong>{KIND[event.kind].label}</strong>
              <span>{event.text}</span>
              <em>{duration(event)}</em>
            </li>
          ))}
        </ol>
      )}
    </GlassCard>
  );
}
