import { Canvas, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useAppStore } from '../state/appStore';
import { ErrorBoundary } from '../ui/ErrorBoundary';
import { NARROW, NARROW_BELOW, useMediaQuery } from '../ui/useMediaQuery';
import { FIELD_OF_VIEW, defaultView, freeArea, type SceneLayout } from './camera';
import { CameraDirector } from './CameraDirector';
import { FARM_SIZES, createLayout, trackerPlacements, type FarmLayout } from './farmLayout';
import { FarmPlan } from './FarmPlan';
import { FarmWorld } from './FarmWorld';
import { SceneLabels, type SceneLabelsHandle } from './SceneLabels';
import styles from './SceneViewport.module.css';
import { useQualityLevel } from './useQualityLevel';
import { useViewStore } from './viewStore';
import { isWebGLAvailable, readRendererName } from './webgl';

/** Reports graphics state and follows WebGL context loss (driver reset, GPU switch, sleep). */
function GraphicsMonitor() {
  const gl = useThree((state) => state.gl);
  const frameloop = useThree((state) => state.frameloop);
  const invalidate = useThree((state) => state.invalidate);
  const setGraphics = useAppStore((state) => state.setGraphics);

  useEffect(() => {
    const canvas = gl.domElement;
    const onLost = (event: Event) => {
      event.preventDefault(); // Allows the browser to restore the context.
      setGraphics({ status: 'lost' });
    };
    const onRestored = () => setGraphics({ status: 'ready' });
    canvas.addEventListener('webglcontextlost', onLost);
    canvas.addEventListener('webglcontextrestored', onRestored);
    setGraphics({ status: 'ready', renderer: readRendererName(gl.getContext()) });
    return () => {
      canvas.removeEventListener('webglcontextlost', onLost);
      canvas.removeEventListener('webglcontextrestored', onRestored);
    };
  }, [gl, setGraphics]);

  // The loop does not start again by itself after a page without the 3D view.
  useEffect(() => {
    if (frameloop !== 'never') invalidate();
  }, [frameloop, invalidate]);

  return null;
}

function SceneNotice({ title, text, onRetry, children }: { title: string; text: string; onRetry?: () => void; children?: ReactNode }) {
  return (
    <div className={styles.notice} role="alert">
      <h2>{title}</h2>
      <p>{text}</p>
      {onRetry && (
        <button type="button" className="button" onClick={onRetry}>
          Restart 3D view
        </button>
      )}
      {children}
    </div>
  );
}

/** Takes the place of the 3D view: the farm as a drawing, with the reason next to it. */
function FlatView({ layout, title, text, onRetry }: { layout: FarmLayout; title: string; text: string; onRetry?: () => void }) {
  const host = useRef<HTMLDivElement>(null);
  const page = useViewStore((state) => state.layout);
  const head = useViewStore((state) => state.head);
  const [{ width, height }, setSize] = useState({ width: 1920, height: 1080 });
  useEffect(() => {
    const element = host.current;
    if (!element) return;
    const observer = new ResizeObserver(() => setSize({ width: Math.max(1, element.clientWidth), height: Math.max(1, element.clientHeight) }));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  // The drawing stands where the camera would show the farm. It has no camera buttons
  // that need room on small screens, and on large ones it stays below the power cards.
  const small = width < NARROW_BELOW;
  const area = freeArea({ width, height, head }, small && page === 'overview' ? 'sensors' : page);
  const { left, right, bottom } = area;
  const top = small || page !== 'overview' ? area.top : Math.max(area.top, 0.235);
  return (
    <div ref={host} className={styles.flat}>
      <div style={{ left: `${left * 100}%`, right: `${(1 - right) * 100}%`, top: `${top * 100}%`, bottom: `${(1 - bottom) * 100}%` }}>
        <FarmPlan layout={layout} />
        <SceneNotice title={title} text={text} {...(onRetry && { onRetry })} />
      </div>
    </div>
  );
}

/** Pages that need the whole screen of a phone or tablet. Nothing is drawn while they are open. */
const WITHOUT_SCENE: readonly SceneLayout[] = ['analytics', 'connection'];

/** Mounted once for the lifetime of the app. Sections change around it, never inside it. */
export function SceneViewport() {
  const [available] = useState(isWebGLAvailable);
  const [generation, setGeneration] = useState(0);
  const status = useAppStore((state) => state.graphics.status);
  const renderer = useAppStore((state) => state.graphics.renderer);
  const farmSize = useAppStore((state) => state.settings.farmSize);
  const quality = useQualityLevel();
  const narrow = useMediaQuery(NARROW);
  const page = useViewStore((state) => state.layout);
  const resting = narrow && WITHOUT_SCENE.includes(page);
  const layout = useMemo(() => createLayout(FARM_SIZES[farmSize]), [farmSize]);
  const labels = useRef<SceneLabelsHandle>(null);
  const setGraphics = useAppStore((state) => state.setGraphics);

  useEffect(() => {
    if (!available) setGraphics({ status: 'unavailable' });
  }, [available, setGraphics]);

  useEffect(() => setGraphics({ resting }), [resting, setGraphics]);

  const restart = () => {
    setGraphics({ status: 'starting' });
    setGeneration((value) => value + 1);
  };

  if (!available || status === 'too-slow') {
    return (
      <div className={styles.viewport} data-page={page} data-resting={resting} data-testid="flat-view">
        {available ? (
          <FlatView layout={layout} title="3D view paused" text="This device draws the 3D view too slowly, so the farm is drawn from above. Everything else keeps working." onRetry={restart} />
        ) : (
          <FlatView
            layout={layout}
            title="3D view unavailable"
            text="This browser could not start WebGL 2, so the farm is drawn from above. Everything else keeps working. For the 3D view, turn on hardware acceleration in the browser settings, then reload."
          />
        )}
      </div>
    );
  }

  return (
    <div className={styles.viewport} data-page={page} data-resting={resting} data-testid="scene">
      <ErrorBoundary
        key={generation}
        onError={() => setGraphics({ status: 'unavailable' })}
        fallback={
          <FlatView layout={layout} title="3D view stopped" text="The 3D scene hit an error. The farm is drawn from above, and everything else keeps working." onRetry={restart} />
        }
      >
        <Canvas
          shadows="percentage"
          dpr={1}
          frameloop={resting ? 'never' : 'always'}
          camera={{ position: [...defaultView(layout).position], fov: FIELD_OF_VIEW, near: 0.3, far: 160 }}
          gl={{ antialias: false, alpha: false, stencil: false, powerPreference: 'high-performance' }}
        >
          <GraphicsMonitor />
          <CameraDirector layout={layout} />
          {renderer !== null && <FarmWorld key={farmSize} layout={layout} quality={quality} labels={labels} />}
        </Canvas>
        <p className={styles.preparing}>Preparing 3D view</p>
        <SceneLabels ref={labels} placements={trackerPlacements(layout)} />
      </ErrorBoundary>
      {status === 'lost' && (
        <SceneNotice title="Graphics connection lost" text="Waiting for the browser to restore the 3D view." onRetry={restart} />
      )}
    </div>
  );
}
