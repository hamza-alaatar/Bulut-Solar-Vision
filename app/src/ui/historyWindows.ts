import { ANALYTICS_WINDOWS, HISTORY_WINDOWS } from '../state/settings';

const option = <Seconds extends number>(id: Seconds) => (id <= 60 ? { id, label: `${id} s`, name: `${id} seconds` } : { id, label: `${id / 60} min`, name: `${id / 60} minutes` });

export const WINDOW_OPTIONS = HISTORY_WINDOWS.map(option);
export const ANALYTICS_WINDOW_OPTIONS = ANALYTICS_WINDOWS.map(option);
