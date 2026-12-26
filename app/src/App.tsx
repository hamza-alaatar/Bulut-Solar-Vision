import { useEffect } from 'react';
import styles from './App.module.css';
import { AnalyticsSection } from './features/analytics/AnalyticsSection';
import { ConfigurationSection } from './features/configuration/ConfigurationSection';
import { ControlSection } from './features/control/ControlSection';
import { OverviewSection } from './features/overview/OverviewSection';
import { enterPresentation, isShortcut } from './features/presentation/enterPresentation';
import { Presentation } from './features/presentation/Presentation';
import { PresentationSection } from './features/presentation/PresentationSection';
import { SensorsSection } from './features/sensors/SensorsSection';
import { SceneToolbar } from './scene/SceneToolbar';
import { SceneViewport } from './scene/SceneViewport';
import { useViewStore } from './scene/viewStore';
import { SECTIONS, useRoute, type Section } from './sections';
import { startTelemetry, useAppStore } from './state/appStore';
import { ErrorBoundary } from './ui/ErrorBoundary';
import { Icon } from './ui/Icon';
import { SectionNotice } from './ui/SectionNotice';
import { StatusBar } from './ui/StatusBar';

function SectionContent({ section, tab }: { section: Section; tab: string | undefined }) {
  switch (section.id) {
    case 'overview':
      return <OverviewSection />;
    case 'sensors':
      return <SensorsSection />;
    case 'control':
      return <ControlSection />;
    case 'analytics':
      return <AnalyticsSection />;
    case 'configuration':
      return <ConfigurationSection tab={tab} />;
    case 'presentation':
      return <PresentationSection />;
  }
}

function toggleFullscreen() {
  if (document.fullscreenElement) void document.exitFullscreen();
  else void document.documentElement.requestFullscreen();
}

function Rail({ current }: { current: Section['id'] }) {
  const cardsHidden = useAppStore((state) => state.cardsHidden);
  const toggleCards = useAppStore((state) => state.toggleCards);
  return (
    <nav className={styles.rail} aria-label="Main" data-covers-scene>
      <img src="/favicon.svg" alt="Bulut Solar Vision" width={40} height={40} />
      <ul>
        {SECTIONS.map(({ id, label }) => (
          <li key={id}>
            <a href={`#/${id}`} aria-current={id === current ? 'page' : undefined}>
              <Icon name={id} />
              {label}
            </a>
          </li>
        ))}
      </ul>
      <div className={styles.tools}>
        <button type="button" aria-pressed={cardsHidden} onClick={toggleCards}>
          <Icon name={cardsHidden ? 'show' : 'hide'} size={19} />
          {cardsHidden ? 'Show cards' : 'Hide cards'}
        </button>
        <button type="button" onClick={toggleFullscreen}>
          <Icon name="fullscreen" size={19} />
          Full screen
        </button>
      </div>
    </nav>
  );
}

export function App() {
  const { section, tab } = useRoute();
  const graphicsReady = useAppStore((state) => state.graphics.status === 'ready');
  const cardsHidden = useAppStore((state) => state.cardsHidden);
  const presenting = useViewStore((state) => state.presenting);
  const layout = presenting ? 'presentation' : cardsHidden ? 'open' : section.id === 'configuration' && (tab ?? 'connection') === 'connection' ? 'connection' : section.layout;
  useEffect(startTelemetry, []);
  useEffect(() => useViewStore.getState().setLayout(layout), [layout]);
  useEffect(() => {
    if (presenting) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() === 'p' && isShortcut(event)) enterPresentation();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [presenting]);

  if (presenting) {
    return (
      <>
        <SceneViewport />
        <Presentation />
      </>
    );
  }

  return (
    <>
      <SceneViewport />
      <div className={styles.shell}>
        <Rail current={section.id} />
        <header className={styles.header}>
          <div data-covers-scene>
            <p className={styles.breadcrumb}>
              <strong>Bulut Solar Vision</strong> / {section.label}
            </p>
            <h1>{section.title}</h1>
          </div>
          <StatusBar />
        </header>

        <main className={styles.content} data-hidden={cardsHidden} inert={cardsHidden}>
          <ErrorBoundary key={section.id} fallback={<SectionNotice title="This section stopped" text="Open another section or reload the page." />}>
            <div key={section.id} className={styles.page}>
              {!cardsHidden && <SectionContent section={section} tab={tab} />}
            </div>
          </ErrorBoundary>
        </main>

        {graphicsReady && layout !== 'sensors' && <SceneToolbar />}
      </div>
    </>
  );
}
