import { estimatePower } from '../power/powerModel';
import { headingOf } from '../tracking/virtualPose';
import { QUALITIES, type SessionRecorder } from './SessionRecorder';

export interface CsvFormat {
  /** Semicolons and decimal commas, as Excel expects them with Turkish and many other number formats. */
  decimalComma: boolean;
  /** Wall-clock time of zero on the clock of the session, in ms. */
  timeOrigin: number;
}

type Cell = string | number | null;

const rounded = (value: number | null, digits: number): number | null => (value === null ? null : Number(value.toFixed(digits)));

function toCsv(header: readonly string[], rows: readonly (readonly Cell[])[], { decimalComma }: CsvFormat): string {
  const separator = decimalComma ? ';' : ',';
  const text = (cell: Cell): string => {
    if (cell === null) return '';
    if (typeof cell === 'number') return decimalComma ? String(cell).replace('.', ',') : String(cell);
    return /[",;\n]/.test(cell) ? `"${cell.replaceAll('"', '""')}"` : cell;
  };
  return [header, ...rows].map((row) => row.map(text).join(separator)).join('\r\n') + '\r\n';
}

const SAMPLE_HEADER = [
  'time_utc', 'elapsed_s', 'source', 'sequence', 'device_uptime_ms', 'ldr1_adc', 'ldr2_adc', 'ldr3_adc', 'ldr4_adc', 'light_quality', 'relative_illumination_pct',
  'horizontal_imbalance', 'vertical_imbalance', 'estimated_light_azimuth_deg', 'estimated_light_elevation_deg', 'virtual_azimuth_deg', 'virtual_elevation_deg',
  'reference_panel_w', 'panel_power_model_w', 'predicted_power_model_w',
] as const;

/**
 * One row per received packet. Every row names its source, so an exported simulation stays recognisable.
 * The power columns are model values for a reference panel of `ratedPower` watts, not measurements.
 */
export function samplesCsv(recorder: SessionRecorder, format: CsvFormat, ratedPower: number): string {
  const keys = ['sequence', 'uptime', 'ldr1', 'ldr2', 'ldr3', 'ldr4', 'quality', 'illumination', 'horizontal', 'vertical', 'lightAz', 'lightEl', 'farmAz', 'farmEl'] as const;
  const { time, values } = recorder.samples.read(keys);
  const start = recorder.startedAt ?? 0;
  const rows = time.flatMap((at, row): Cell[][] => {
    const [sequence, uptime, ldr1, ldr2, ldr3, ldr4, quality, illumination, horizontal, vertical, lightAz, lightEl, farmAz, farmEl] = values.map((column) => column[row] ?? null);
    // Gaps are only drawn, they are not readings.
    if (sequence == null) return [];
    const power = estimatePower(illumination ?? null, ratedPower);
    const heading = (az: number | null | undefined) => (az == null ? null : rounded(headingOf(az), 1));
    return [[
      new Date(format.timeOrigin + at).toISOString(), rounded((at - start) / 1000, 3), recorder.source, sequence, uptime ?? null, ldr1 ?? null, ldr2 ?? null, ldr3 ?? null, ldr4 ?? null,
      QUALITIES[quality ?? 0] ?? null, illumination == null ? null : rounded(illumination * 100, 1), rounded(horizontal ?? null, 4), rounded(vertical ?? null, 4),
      heading(lightAz), rounded(lightEl ?? null, 1), heading(farmAz), rounded(farmEl ?? null, 1),
      ratedPower, rounded(power?.calculated ?? null, 1), rounded(power?.predicted ?? null, 1),
    ]];
  });
  return toCsv(SAMPLE_HEADER, rows, format);
}

export function eventsCsv(recorder: SessionRecorder, format: CsvFormat): string {
  const start = recorder.startedAt ?? 0;
  const rows = recorder.events.map(({ kind, time, endedAt, open, text }): Cell[] => [
    new Date(format.timeOrigin + time).toISOString(), rounded((time - start) / 1000, 3), recorder.source, kind, text, endedAt === null ? (open ? 'ongoing' : null) : rounded((endedAt - time) / 1000, 3),
  ]);
  return toCsv(['time_utc', 'elapsed_s', 'source', 'event', 'description', 'duration_s'], rows, format);
}

/** For example `bulut-solar-vision_simulation_samples_2026-12-24_15-30-05.csv`, in local time. */
export function csvFileName(kind: 'samples' | 'events', source: string | null, now: Date): string {
  const two = (value: number) => String(value).padStart(2, '0');
  const date = `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`;
  const clock = `${two(now.getHours())}-${two(now.getMinutes())}-${two(now.getSeconds())}`;
  return `bulut-solar-vision_${(source ?? 'no-source').toLowerCase()}_${kind}_${date}_${clock}.csv`;
}
