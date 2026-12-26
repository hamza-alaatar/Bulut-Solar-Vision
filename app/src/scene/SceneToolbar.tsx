import type { ReactNode } from 'react';
import type { VirtualPose } from '../core/tracking/virtualPose';
import { useAppStore } from '../state/appStore';
import { CAMERA_PRESETS, OVERVIEW_ANGLE, type CameraPreset } from './camera';
import styles from './SceneToolbar.module.css';
import { sceneCamera, useViewStore } from './viewStore';

const ICONS: Record<CameraPreset | 'facing' | 'focus' | 'tour' | 'reset', ReactNode> = {
  overview: <path d="m12 4 8 4.5-8 4.5-8-4.5L12 4Zm-8 9.5 8 4.5 8-4.5" />,
  low: <path d="M3 18h18M6 18l3-9h9l-3 9M4 13l1.5-4.500" />,
  detail: <path d="M4 5h16l-2 8H6L4 5Zm8 8v6m-4 0h8M12 5v8M5 9h14" />,
  top: <path d="M5 5h6v6H5V5Zm8 0h6v6h-6V5ZM5 13h6v6H5v-6Zm8 0h6v6h-6v-6Z" />,
  facing: <path d="M4 5h16v9H4V5Zm8 0v9M4 9.500h16M12 22v-4m-3 1.800 3-2.800 3 2.800" />,
  focus: <path d="M4 9V4h5m6 0h5v5m0 6v5h-5m-6 0H4v-5m8-5.500a2.500 2.500 0 1 0 0 5 2.500 2.500 0 0 0 0-5Z" />,
  tour: <path d="M4 8h11v9H4V8Zm11 3 5-3v9l-5-3M7 8V5h5v3" />,
  reset: <path d="M4.500 12a7.500 7.500 0 1 0 2.300-5.400M4 4v4h4" />,
};

function ToolButton({ icon, label, pressed, disabled, suggested, onClick }: { icon: keyof typeof ICONS; label: string; pressed?: boolean; disabled?: boolean; suggested?: boolean; onClick: () => void }) {
  return (
    <button type="button" aria-label={label} aria-pressed={pressed} disabled={disabled} data-suggested={suggested} onClick={onClick}>
      <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        {ICONS[icon]}
      </svg>
      <span aria-hidden="true">{label}</span>
    </button>
  );
}

/** True when the camera sees the panels from the side or from behind. */
function facesAway({ az, el }: VirtualPose): boolean {
  const RAD = Math.PI / 180;
  const across = Math.cos((az - sceneCamera.azimuth) * RAD) * Math.cos(el * RAD) * Math.cos(OVERVIEW_ANGLE.el * RAD);
  return across + Math.sin(el * RAD) * Math.sin(OVERVIEW_ANGLE.el * RAD) < 0.25;
}

/** Camera views. The camera only moves by itself while the cinematic camera is on. Mouse: drag to orbit, right drag to pan, wheel to zoom, double click to focus. */
export function SceneToolbar() {
  const active = useViewStore((state) => state.active);
  const selected = useViewStore((state) => state.selected);
  // The camera never turns by itself. When only the edges of the panels are visible, the button offers the better side.
  const away = useAppStore((state) => facesAway(state.virtualPose)) && active === 'overview';
  const touring = useViewStore((state) => state.active === 'tour');
  const { show, select, setPlaying } = useViewStore.getState();
  return (
    <div className={styles.toolbar} role="toolbar" aria-label="Camera views" data-covers-scene>
      {CAMERA_PRESETS.map(({ id, label }) => (
        <ToolButton key={id} icon={id} label={label} pressed={active === id} onClick={() => show(id)} />
      ))}
      <i aria-hidden="true" />
      <ToolButton icon="facing" label="Face the panels" pressed={active === 'facing'} suggested={away} onClick={() => show('facing')} />
      <ToolButton icon="focus" label={selected ? `Focus on ${selected}` : 'Focus: click a tracker first'} pressed={active === 'focus'} disabled={!selected} onClick={() => show('focus')} />
      <ToolButton icon="tour" label={touring ? 'Stop cinematic camera' : 'Cinematic camera'} pressed={touring} onClick={() => (touring ? show('overview') : setPlaying(true))} />
      <ToolButton
        icon="reset"
        label="Reset view"
        onClick={() => {
          select(null);
          show('overview');
        }}
      />
    </div>
  );
}
