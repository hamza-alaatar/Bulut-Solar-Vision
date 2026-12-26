import { headingOf } from '../core/tracking/virtualPose';

export const formatPacketRate = (rate: number | null): string => (rate === null ? '—' : rate.toFixed(1));

/** Whole degrees. The direction model is not precise enough for more. Never shows "-0°". */
export const formatAngle = (degrees: number): string => `${Math.round(degrees) || 0}°`;

/** Direction on the virtual compass, 0 to 359 degrees. */
export const formatHeading = (azimuth: number): string => `${Math.round(headingOf(azimuth)) % 360}°`;

/** Avoids showing a rounded-away value as "-0.00". */
export function formatSigned(value: number): string {
  const text = value.toFixed(2);
  return Number(text) === 0 ? '0.00' : value > 0 ? `+${text}` : text;
}

/** Share from 0 to 1. A share below 100% is never rounded up to it. */
export function formatPercent(share: number, digits = 0): string {
  const percent = share * 100;
  const step = 10 ** digits;
  return `${(percent < 100 ? Math.min(Math.round(percent * step) / step, 100 - 1 / step) : percent).toFixed(digits)}%`;
}

/** Whole watts. The model behind them is not precise enough for more. */
export const formatWatts = (watts: number): string => String(Math.round(watts));

/** Decimal units, for example "2.5 kB" or "219 MB". */
export function formatBytes(bytes: number): string {
  const [divisor, unit] = bytes >= 1e9 ? [1e9, 'GB'] : bytes >= 1e6 ? [1e6, 'MB'] : [1e3, 'kB'];
  const value = bytes / divisor;
  return `${value.toFixed(value < 10 ? 1 : 0)} ${unit}`;
}

/** For example "6.9 M". */
export const formatCompact = (value: number): string => (value >= 1e6 ? `${(value / 1e6).toFixed(1)} M` : Math.round(value).toLocaleString('en'));

/** For example "4:07" or "1:12:30". */
export function formatDuration(ms: number): string {
  const seconds = Math.floor(ms / 1000);
  const two = (value: number) => String(value).padStart(2, '0');
  const [hours, minutes] = [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60];
  return hours > 0 ? `${hours}:${two(minutes)}:${two(seconds % 60)}` : `${minutes}:${two(seconds % 60)}`;
}
