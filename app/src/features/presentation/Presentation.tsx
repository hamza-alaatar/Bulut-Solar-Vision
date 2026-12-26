import { useEffect, useRef, useState, type MouseEvent, type ReactNode } from 'react';
import { LDR_CHANNELS, LDR_MAX } from '../../core/protocol/schema';
import { isDataCurrent } from '../../core/session/connectionStatus';
import { compassPoint } from '../../core/tracking/virtualPose';
import { createLayout, FARM_SIZES, moduleCount } from '../../scene/farmLayout';
import { neighbour, SHOTS } from '../../scene/tour';
import { useViewStore } from '../../scene/viewStore';
import { useAppStore } from '../../state/appStore';
import { AnimatedNumber } from '../../ui/AnimatedNumber';
import { PUBLIC_DEMO } from '../../edition';
import { CONNECTION_LABELS } from '../../ui/connectionLabels';
import { formatAngle, formatHeading } from '../../ui/format';
import { Logo } from '../../ui/Logo';
import { DirectionDial } from '../direction/DirectionDial';
import { exitPresentation, isShortcut } from './enterPresentation';
import styles from './Presentation.module.css';

/** The controls and the pointer disappear after this time without a movement. */
const IDLE_MS = 3000;

const resetCamera = () => useViewStore.getState().show('overview');
const togglePlaying = () => {
  const { playing, setPlaying } = useViewStore.getState();
  setPlaying(!playing);
};
const step = (direction: 1 | -1) => {
  const { stop, showStop } = useViewStore.getState();
  showStop(neighbour(stop, direction));
};

/** Every shortcut of the presentation. Returns false for other keys. */
function runShortcut(key: string): boolean {
  const shot = SHOTS[Number(key) - 1];
  if (shot) useViewStore.getState().showStop(shot.id);
  else if (key === ' ') togglePlaying();
  else if (key === 'ArrowRight') step(1);
  else if (key === 'ArrowLeft') step(-1);
  else if (key.toLowerCase() === 'r') resetCamera();
  else if (key === 'Escape') exitPresentation();
  else return false;
  return true;
}

function useShortcuts() {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (isShortcut(event) && runShortcut(event.key)) event.preventDefault();
    };
    // Esc leaves full screen without a key event.
    const onFullscreen = () => {
      if (!document.fullscreenElement) exitPresentation();
    };
    window.addEventListener('keydown', onKey);
    // A phone has no Esc key, but a way back.
    window.addEventListener('hashchange', exitPresentation);
    document.addEventListener('fullscreenchange', onFullscreen);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('hashchange', exitPresentation);
      document.removeEventListener('fullscreenchange', onFullscreen);
    };
  }, []);
}

/** Keeps the projector on. Browsers may refuse, and drop the lock when the tab is hidden. */
function useWakeLock() {
  useEffect(() => {
    let lock: WakeLockSentinel | null = null;
    let ended = false;
    const request = () => {
      if (document.visibilityState !== 'visible' || !('wakeLock' in navigator)) return;
      navigator.wakeLock.request('screen').then(
        (next) => {
          if (ended) void next.release();
          else lock = next;
        },
        // Refused, for example in battery saver mode. The presentation works without it.
        () => undefined,
      );
    };
    request();
    document.addEventListener('visibilitychange', request);
    return () => {
      ended = true;
      document.removeEventListener('visibilitychange', request);
      void lock?.release();
    };
  }, []);
}

function useIdle(): boolean {
  const [idle, setIdle] = useState(false);
  const timer = useRef(0);
  useEffect(() => {
    const wake = () => {
      setIdle(false);
      clearTimeout(timer.current);
      timer.current = window.setTimeout(() => setIdle(true), IDLE_MS);
    };
    wake();
    window.addEventListener('pointermove', wake);
    window.addEventListener('pointerdown', wake);
    window.addEventListener('focusin', wake);
    return () => {
      clearTimeout(timer.current);
      window.removeEventListener('pointermove', wake);
      window.removeEventListener('pointerdown', wake);
      window.removeEventListener('focusin', wake);
    };
  }, []);
  return idle;
}

/** Where the readings come from. Always visible, in every shot. */
function Source() {
  const source = useAppStore((state) => state.settings.source);
  const status = useAppStore((state) => state.telemetry.status);
  const { label, tone } = CONNECTION_LABELS[status];
  return (
    <p className={styles.source} data-source={source} role="status">
      <strong data-testid="source">{source}</strong>
      <span data-tone={tone}>
        <i aria-hidden="true" />
        {source === 'LIVE' ? 'ESP32' : 'Simulated device'} <b data-testid="connection">{label}</b>
      </span>
    </p>
  );
}

function Readings() {
  const ldr = useAppStore((state) => state.telemetry.sample?.packet.ldr);
  const current = useAppStore((state) => isDataCurrent(state.telemetry.status));
  return (
    <dl className={styles.readings} data-current={current} data-testid="readings">
      {LDR_CHANNELS.map(({ id }, i) => {
        const value = ldr?.[i] ?? null;
        return (
          <div key={id}>
            <dt>{id}</dt>
            <dd>{value ?? '—'}</dd>
            <i aria-hidden="true">
              <b style={{ background: `var(--ldr-${i + 1})`, transform: `scaleX(${(value ?? 0) / LDR_MAX})` }} />
            </i>
          </div>
        );
      })}
      <p>{current ? 'Raw ADC readings, 0 to 1023' : 'Last received readings'}</p>
    </dl>
  );
}

function State() {
  const tracking = useAppStore((state) => state.tracking);
  const from = useAppStore((state) => (state.light.estimate ? compassPoint(state.light.estimate.az) : null));
  return (
    <p className={styles.state} data-tone={tracking.id === 'on-hold' ? 'warn' : 'good'} data-testid="tracking-state">
      <strong>{tracking.text}</strong>
      <span>{from ? `Estimated light from ${from}` : 'No light direction'}</span>
    </p>
  );
}

function Orientation() {
  const azimuth = useAppStore((state) => Math.round(state.virtualPose.az));
  const elevation = useAppStore((state) => Math.round(state.virtualPose.el));
  return (
    <div className={styles.orientation}>
      <DirectionDial className={styles.dial} />
      <dl data-testid="virtual-pose">
        <div>
          <dt>Virtual azimuth</dt>
          <dd>
            <AnimatedNumber value={azimuth} format={formatHeading} />
            <small>{compassPoint(azimuth)}</small>
          </dd>
        </div>
        <div>
          <dt>Virtual elevation</dt>
          <dd>
            <AnimatedNumber value={elevation} format={formatAngle} />
          </dd>
        </div>
      </dl>
    </div>
  );
}

function Control({ label, icon, pressed, onClick, children }: { label?: string; icon?: ReactNode; pressed?: boolean; onClick: () => void; children?: ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={pressed}
      title={label}
      onClick={(event: MouseEvent<HTMLButtonElement>) => {
        // After a mouse click, the space bar belongs to the camera again and not to this button.
        if (event.detail > 0) event.currentTarget.blur();
        onClick();
      }}
    >
      {icon && (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          {icon}
        </svg>
      )}
      {children}
    </button>
  );
}

function Controls() {
  const stop = useViewStore((state) => (state.active === 'tour' ? state.stop : null));
  const playing = useViewStore((state) => state.playing);
  const { showStop } = useViewStore.getState();
  return (
    <div className={styles.controls} role="toolbar" aria-label="Presentation">
      <Control label="Previous shot" icon={<path d="m14 6-6 6 6 6" />} onClick={() => step(-1)} />
      {SHOTS.map(({ id, label }) => (
        <Control key={id} pressed={stop === id} onClick={() => showStop(id)}>
          {label}
        </Control>
      ))}
      <Control label="Next shot" icon={<path d="m10 6 6 6-6 6" />} onClick={() => step(1)} />
      <hr />
      <Control label={playing ? 'Pause Camera Motion' : 'Resume Camera Motion'} icon={playing ? <path d="M9 6v12m6-12v12" /> : <path d="M8 5.500v13l10-6.500-10-6.500Z" />} onClick={togglePlaying}>
        <span>
          {playing ? 'Pause' : 'Resume'}
          <span className={styles.long}> Camera Motion</span>
        </span>
      </Control>
      <Control label="Reset Camera" icon={<path d="M4.500 12a7.500 7.500 0 1 0 2.300-5.400M4 4v4h4" />} onClick={resetCamera}>
        <span>
          Reset<span className={styles.long}> Camera</span>
        </span>
      </Control>
      <Control label="Exit Presentation" icon={<path d="M6 6l12 12M18 6 6 18" />} onClick={exitPresentation}>
        <span>
          Exit<span className={styles.long}> Presentation</span>
        </span>
      </Control>
    </div>
  );
}

/** Full-screen view for an audience: the farm, the real or simulated readings, and nothing else. */
export function Presentation() {
  const opening = useViewStore((state) => state.active === 'tour' && state.stop === 'opening');
  const modules = useAppStore((state) => moduleCount(createLayout(FARM_SIZES[state.settings.farmSize])));
  const idle = useIdle();
  useShortcuts();
  useWakeLock();
  return (
    <main className={styles.presentation} data-idle={idle} data-opening={opening} data-testid="presentation">
      <h1 className="visually-hidden">Bulut Solar Vision presentation</h1>
      <p className={styles.brand}>
        <Logo size={34} />
        Bulut Solar Vision
      </p>
      <Source />
      {PUBLIC_DEMO && <p className={styles.demo}>Interactive Simulation Demo</p>}
      {opening && (
        <div className={styles.title} data-testid="opening-title">
          <p>Bulut Solar Vision</p>
          <span>A virtual solar farm that follows the light</span>
          <small>{modules} virtual modules, four {PUBLIC_DEMO ? 'simulated light sensors' : 'light sensors, one ESP32'}</small>
        </div>
      )}
      <div className={styles.strip}>
        <Readings />
        <State />
        <Orientation />
      </div>
      <Controls />
      <div className={styles.veil} aria-hidden="true" />
    </main>
  );
}
