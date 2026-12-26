/**
 * True only in the public demo that `npm run build:demo` makes. That edition runs
 * on a web page, so it has no way to a device and never tries to reach one. The
 * local application does not set this and keeps both sources.
 */
export const PUBLIC_DEMO: boolean = import.meta.env.VITE_PUBLIC_DEMO === 'true';

export const REPOSITORY_URL = 'https://github.com/hamza-alaatar/Bulut-Solar-Vision';
