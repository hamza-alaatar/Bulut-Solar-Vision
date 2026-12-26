import { Canvas, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useAppStore } from '../state/appStore';
import { ErrorBoundary } from '../ui/ErrorBoundary';
import { FIELD_OF_VIEW, defaultView } from './camera';
import { CameraDirector } from './CameraDirector';
import { FARM_SIZES, createLayout, trackerPlacements } from './farmLayout';
import { FarmWorld } from './FarmWorld';
import { resolveQuality } from './quality';
import { SceneLabels, type SceneLabelsHandle } from './SceneLabels';
import styles from './SceneViewport.module.css';
import { isWebGLAvailable, readRendererName } from './webgl';

/** Reports graphics state and follows WebGL context loss (driver reset, GPU switch, sleep). */
function GraphicsMonitor() {
  const gl = useThree((state) => state.gl);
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

  return null;
}

function SceneNotice({ title, text, onRetry }: { title: string; text: string; onRetry?: () => void }) {
  return (
    <div className={styles.notice} role="alert">
      <h2>{title}</h2>
      <p>{text}</p>
      {onRetry && (
        <button type="button" className="button" onClick={onRetry}>
          Restart 3D view
        </button>
      )}
    </div>
  );
}

/** Mounted once for the lifetime of the app. Sections change around it, never inside it. */
export function SceneViewport() {
  const [available] = useState(isWebGLAvailable);
  const [generation, setGeneration] = useState(0);
  const status = useAppStore((state) => state.graphics.status);
  const renderer = useAppStore((state) => state.graphics.renderer);
  const farmSize = useAppStore((state) => state.settings.farmSize);
  const quality = useAppStore((state) => resolveQuality(state.settings.quality, state.graphics.renderer));
  const layout = useMemo(() => createLayout(FARM_SIZES[farmSize]), [farmSize]);
  const labels = useRef<SceneLabelsHandle>(null);
  const setGraphics = useAppStore((state) => state.setGraphics);

  useEffect(() => {
    if (!available) setGraphics({ status: 'unavailable' });
  }, [available, setGraphics]);

  const restart = () => {
    setGraphics({ status: 'starting' });
    setGeneration((value) => value + 1);
  };

  if (!available) {
    return (
      <div className={styles.viewport}>
        <SceneNotice
          title="3D view unavailable"
          text="This browser could not start WebGL 2. Sensor data keeps working. Turn on hardware acceleration in the browser settings and update the graphics driver, then reload."
        />
      </div>
    );
  }

  return (
    <div className={styles.viewport} data-testid="scene">
      <ErrorBoundary
        key={generation}
        onError={() => setGraphics({ status: 'unavailable' })}
        fallback={
          <SceneNotice title="3D view stopped" text="The 3D scene hit an error. Sensor data keeps working." onRetry={restart} />
        }
      >
        <Canvas
          shadows="percentage"
          dpr={1}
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
