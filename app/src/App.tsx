import { useEffect, useRef } from 'react';
import styles from './App.module.css';
import { PUBLIC_DEMO } from './edition';
import { AnalyticsSection } from './features/analytics/AnalyticsSection';
import { ConfigurationSection } from './features/configuration/ConfigurationSection';
import { ControlSection } from './features/control/ControlSection';
import { DemoBadge } from './features/demo/DemoBadge';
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
import { Logo } from './ui/Logo';
import { SectionNotice } from './ui/SectionNotice';
import { StatusBar } from './ui/StatusBar';
import { NARROW, useMediaQuery } from './ui/useMediaQuery';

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

/** Small screens show the icons alone. iPhones have no full screen for web pages, so the button is missing there. */
function Tools({ narrow }: { narrow: boolean }) {
  const cardsHidden = useAppStore((state) => state.cardsHidden);
  const toggleCards = useAppStore((state) => state.toggleCards);
  const cards = cardsHidden ? 'Show cards' : 'Hide cards';
  return (
    <div className={styles.tools}>
      <button type="button" aria-pressed={cardsHidden} aria-label={cards} onClick={toggleCards}>
        <Icon name={cardsHidden ? 'show' : 'hide'} size={narrow ? 22 : 19} />
        {!narrow && cards}
      </button>
      {document.fullscreenEnabled && (
        <button type="button" aria-label="Full screen" onClick={toggleFullscreen}>
          <Icon name="fullscreen" size={narrow ? 22 : 19} />
          {!narrow && 'Full screen'}
        </button>
      )}
    </div>
  );
}

/** Two of the names are too long for the tabs of a phone. Screen readers still say the full one. */
const TAB_NAMES: Partial<Record<Section['id'], string>> = { configuration: 'Settings', presentation: 'Present' };

function Rail({ current, narrow }: { current: Section['id']; narrow: boolean }) {
  return (
    <nav className={styles.rail} aria-label="Main" data-covers-scene>
      {!narrow && <Logo alt="Bulut Solar Vision" size={40} />}
      <ul>
        {SECTIONS.map(({ id, label }) => (
          <li key={id}>
            <a href={`#/${id}`} aria-label={label} aria-current={id === current ? 'page' : undefined}>
              <Icon name={id} />
              {(narrow && TAB_NAMES[id]) || label}
            </a>
          </li>
        ))}
      </ul>
      {!narrow && <Tools narrow={false} />}
    </nav>
  );
}

export function App() {
  const { section, tab } = useRoute();
  const graphicsReady = useAppStore((state) => state.graphics.status === 'ready');
  const resting = useAppStore((state) => state.graphics.resting);
  const cardsHidden = useAppStore((state) => state.cardsHidden);
  const presenting = useViewStore((state) => state.presenting);
  const layout = presenting ? 'presentation' : cardsHidden ? 'open' : section.id === 'configuration' && (tab ?? 'connection') === 'connection' ? 'connection' : section.layout;
  const narrow = useMediaQuery(NARROW);
  const header = useRef<HTMLElement>(null);
  const content = useRef<HTMLElement>(null);
  useEffect(startTelemetry, []);
  // On small screens the camera has to know how much of the picture the title covers.
  useEffect(() => {
    if (!header.current) return;
    const observer = new ResizeObserver(([entry]) => useViewStore.setState({ head: Math.round(entry?.borderBoxSize[0]?.blockSize ?? 0) }));
    observer.observe(header.current);
    return () => observer.disconnect();
  }, [presenting]);
  // On small screens the cards scroll. Every page starts at its top.
  useEffect(() => {
    // The braces matter: newer browsers return a promise here, and React would take it for a clean-up function.
    content.current?.scrollTo(0, 0);
  }, [section.id, tab]);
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
      <div className={styles.shell} data-page={layout}>
        <Rail current={section.id} narrow={narrow} />
        <header ref={header} className={styles.header}>
          <div className={styles.heading} data-covers-scene>
            {narrow && <Logo alt="Bulut Solar Vision" size={34} />}
            <div>
              <p className={styles.breadcrumb}>
                <strong>Bulut Solar Vision</strong> / {section.label}
              </p>
              <h1>{section.title}</h1>
            </div>
            {narrow && <Tools narrow />}
          </div>
          {PUBLIC_DEMO && <DemoBadge />}
          <StatusBar />
        </header>

        <main ref={content} className={styles.content} data-hidden={cardsHidden} inert={cardsHidden}>
          <ErrorBoundary key={section.id} fallback={<SectionNotice title="This section stopped" text="Open another section or reload the page." />}>
            <div key={section.id} className={styles.page}>
              {!cardsHidden && <SectionContent section={section} tab={tab} />}
            </div>
          </ErrorBoundary>
        </main>

        {graphicsReady && !resting && layout !== 'sensors' && <SceneToolbar />}
      </div>
    </>
  );
}
