import { useSyncExternalStore } from 'react';
import type { SceneLayout } from './scene/camera';
import type { IconName } from './ui/Icon';

interface SectionInfo {
  id: IconName;
  label: string;
  title: string;
  /** Which part of the window stays free for the 3D scene. */
  layout: SceneLayout;
}

export const SECTIONS = [
  { id: 'overview', label: 'Overview', title: 'Solar Farm', layout: 'overview' },
  { id: 'sensors', label: 'Sensors', title: 'Light Sensors', layout: 'sensors' },
  { id: 'control', label: 'Control', title: 'Virtual Control', layout: 'control' },
  { id: 'analytics', label: 'Analytics', title: 'Session Analytics', layout: 'analytics' },
  { id: 'configuration', label: 'Configuration', title: 'Configuration', layout: 'configuration' },
  { id: 'presentation', label: 'Presentation', title: 'Presentation', layout: 'launch' },
] as const satisfies readonly SectionInfo[];

export type Section = (typeof SECTIONS)[number];

function subscribe(onChange: () => void) {
  window.addEventListener('hashchange', onChange);
  return () => window.removeEventListener('hashchange', onChange);
}

const readHash = (): string => window.location.hash;

/**
 * The address bar is the single source of truth, so back, forward and reload
 * work: `#/section` or `#/section/tab`.
 */
export function useRoute(): { section: Section; tab: string | undefined } {
  const [, id, tab] = useSyncExternalStore(subscribe, readHash).split('/');
  return { section: SECTIONS.find((section) => section.id === id) ?? SECTIONS[0], tab };
}
