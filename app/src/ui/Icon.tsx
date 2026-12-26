import type { ReactNode } from 'react';

const PATHS = {
  overview: <path d="m12 3 9 5-9 5-9-5 9-5Zm-9 9.5 9 5 9-5M3 17l9 5 9-5" />,
  sensors: <path d="M4 4h7v7H4V4Zm9 0h7v7h-7V4ZM4 13h7v7H4v-7Zm9 0h7v7h-7v-7Z" />,
  control: <path d="M12 3v3m0 12v3M3 12h3m12 0h3M12 7a5 5 0 1 0 0 10 5 5 0 0 0 0-10Zm0 4v2m-1-1h2" />,
  analytics: <path d="M4 20V10m5.3 10V4m5.4 16v-7M20 20V7" />,
  configuration: <path d="M4 7h9m5 0h2M4 17h2m5 0h9M15.5 4.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5Zm-7 10a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5Z" />,
  presentation: <path d="M3 5h18v12H3V5Zm7 3.500v5l4-2.500-4-2.500ZM8 21h8" />,
  fullscreen: <path d="M4 9V4h5m6 0h5v5m0 6v5h-5m-6 0H4v-5" />,
  hide: <path d="M3 3l18 18M10.600 6.200A9 9 0 0 1 21 12a14 14 0 0 1-2.500 3M6.500 7.500A14 14 0 0 0 3 12a9.500 9.500 0 0 0 12.500 5M10 10a3 3 0 0 0 4 4" />,
  show: <path d="M3 12s3.500-6 9-6 9 6 9 6-3.500 6-9 6-9-6-9-6Zm9-2.500a2.500 2.500 0 1 0 0 5 2.500 2.500 0 0 0 0-5Z" />,
  sun: <path d="M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8Zm0-6v2m0 16v2M4.900 4.900l1.400 1.400m11.400 11.400 1.400 1.400M2 12h2m16 0h2M4.900 19.100l1.400-1.400M17.700 6.300l1.400-1.400" />,
  day: <path d="M3 18h18M12 7a5 5 0 0 0-5 5v1.500m10 0V12a5 5 0 0 0-5-5Zm0-4.500V4M4.900 7.500l1.200 1M19.100 7.500l-1.200 1M7 13.500h10" />,
  clouds: <path d="M7 18.500a4 4 0 0 1-.500-8 5.500 5.500 0 0 1 10.600-1.200A4.600 4.600 0 0 1 17 18.500H7Z" />,
  shading: <path d="M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16Zm0 0v16m0-13h5m-5 3.500h7.500m-7.500 3.500h7m-7 3h4" />,
  obstruction: <path d="M4 4h7v7H4V4Zm9 0h7v7h-7V4ZM4 13h7v7H4v-7Zm9 0h7v7h-7v-7ZM4.500 10.500l6-6M4.500 7.500l3-3m0 6 3-3" />,
  orbit: <path d="M12 9.500a2.500 2.500 0 1 0 0 5 2.500 2.500 0 0 0 0-5ZM4 15.500C2 12 5.500 7 11 5.500M20 8.500c2 3.500-1.500 8.500-7 10M8 4l3.200 1.400L9.800 8.600M16 20l-3.200-1.400 1.400-3.200" />,
  balanced: <path d="M5 9h14M5 15h14" />,
  left: <path d="M20 12H5m6-6-6 6 6 6" />,
  right: <path d="M4 12h15m-6-6 6 6-6 6" />,
  above: <path d="M12 20V5m-6 6 6-6 6 6" />,
  below: <path d="M12 4v15m-6-6 6 6 6-6" />,
  'low-light': <path d="M20 14.500A8 8 0 1 1 9.500 4a6.500 6.500 0 0 0 10.500 10.500Z" />,
  saturation: <path d="M4 6h16M12 20V10m-4 4 4-4 4 4" />,
  'connection-loss': <path d="M4 4l16 16M5 12.500a10 10 0 0 1 4-2.400m6 .1a10 10 0 0 1 4 2.300M8.500 16a5 5 0 0 1 4.500-1.200M12 19.500v.01" />,
  horizontal: <path d="M3 12h18M7 8l-4 4 4 4M17 8l4 4-4 4" />,
  vertical: <path d="M12 3v18M8 7l4-4 4 4M8 17l4 4 4-4" />,
  target: <path d="M12 5a7 7 0 1 0 0 14 7 7 0 0 0 0-14Zm0-3v5m0 10v5M2 12h5m10 0h5" />,
  hand: <path d="M8 12V6a1.500 1.500 0 0 1 3 0v4-6a1.500 1.500 0 0 1 3 0v6-4.500a1.500 1.500 0 0 1 3 0V14c0 4-2 7-6 7-3 0-4.500-1.500-6.500-5L3.500 13a1.500 1.500 0 0 1 2.500-1.500L8 14" />,
  pause: <path d="M9 6v12m6-12v12" />,
} satisfies Record<string, ReactNode>;

export type IconName = keyof typeof PATHS;

export function Icon({ name, size = 21 }: { name: IconName; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {PATHS[name]}
    </svg>
  );
}
