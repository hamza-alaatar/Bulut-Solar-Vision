import { useState, type FormEvent, type ReactNode } from 'react';
import { DEFAULT_DEVICE_ADDRESS, parseDeviceAddress } from '../../core/transport/deviceAddress';
import type { DataSource } from '../../core/transport/types';
import { PUBLIC_DEMO } from '../../edition';
import { FARM_SIZES, type FarmSize } from '../../scene/farmLayout';
import { QUALITY_SETTINGS } from '../../scene/quality';
import { useQualityLevel } from '../../scene/useQualityLevel';
import { useViewStore } from '../../scene/viewStore';
import { isLowPowerRenderer, shortRendererName } from '../../scene/webgl';
import { useAppStore } from '../../state/appStore';
import { Select, Slider, Toggle, Warning } from '../../ui/controls';
import { formatPacketRate } from '../../ui/format';
import { GlassCard } from '../../ui/GlassCard';
import { StatList } from '../../ui/StatList';
import { GuideCard } from '../connection/GuideCard';
import { LinkStatus } from '../connection/LinkStatus';
import { MotionSettings } from '../control/MotionSettings';
import { DemoHardwareCard, DemoSourceCard } from '../demo/DemoConnection';
import { ReferencePanelCard } from '../power/ReferencePanelCard';
import { CalibrationCard } from '../sensors/CalibrationCard';
import { SensorNotice } from '../sensors/SensorNotice';
import { SensorQuadrants } from '../sensors/SensorQuadrants';
import styles from './ConfigurationSection.module.css';

const SOURCES: { id: DataSource; label: string; hint: string }[] = [
  { id: 'SIMULATION', label: 'Simulation', hint: 'Generated readings, no hardware needed' },
  { id: 'LIVE', label: 'Live device', hint: 'Readings from the ESP32 on this network' },
];

const FARM_OPTIONS = (Object.keys(FARM_SIZES) as FarmSize[]).map((id) => ({ id, label: FARM_SIZES[id].label }));

function ConnectionCard() {
  const settings = useAppStore((state) => state.settings);
  const saved = useAppStore((state) => state.settingsSaved);
  const enabled = useAppStore((state) => state.deviceEnabled);
  const updateSettings = useAppStore((state) => state.updateSettings);
  const setEnabled = useAppStore((state) => state.setDeviceEnabled);
  const [draft, setDraft] = useState(settings.deviceAddress);
  const [error, setError] = useState<string | null>(null);
  const current = parseDeviceAddress(settings.deviceAddress);
  const inUse = settings.source === 'LIVE' && enabled && current.ok;

  const connect = (event: FormEvent) => {
    event.preventDefault();
    const result = parseDeviceAddress(draft);
    if (!result.ok) return setError(result.error);
    setError(null);
    setDraft(result.endpoints.address);
    setEnabled(true);
    updateSettings({ source: 'LIVE', deviceAddress: result.endpoints.address });
  };

  return (
    <GlassCard title="Connection">
      <fieldset className={styles.sources}>
        <legend>Data source</legend>
        {SOURCES.map(({ id, label, hint }) => (
          <label key={id}>
            <input type="radio" name="source" checked={settings.source === id} onChange={() => updateSettings({ source: id })} />
            <span>
              {label}
              <small>{hint}</small>
            </span>
          </label>
        ))}
      </fieldset>
      <form className={styles.address} onSubmit={connect} noValidate>
        <label htmlFor="device-address">ESP32 IP address</label>
        <div>
          <input
            id="device-address"
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            placeholder={DEFAULT_DEVICE_ADDRESS}
            autoComplete="off"
            spellCheck={false}
            aria-invalid={error !== null}
            aria-describedby="device-address-note"
          />
          <button type="submit" className="button" data-primary>
            Connect
          </button>
          <button type="button" className="button" disabled={!inUse} onClick={() => setEnabled(false)}>
            Disconnect
          </button>
        </div>
        <p id="device-address-note" data-error={error !== null}>
          {error ?? 'Connect also switches to the live device.'}{' '}
          {!error && current.ok && (
            <a href={current.endpoints.diagnosticUrl} target="_blank" rel="noreferrer">
              Open the readings page
            </a>
          )}
        </p>
      </form>
      {settings.source === 'LIVE' && settings.deviceAddress !== '' && <LinkStatus />}
      {!saved && <Warning>This browser blocked local storage. Settings last until the page closes.</Warning>}
    </GlassCard>
  );
}

function ConnectionDiagnostics() {
  const { counters, firmware, lastRejection, packetRate, sample, link } = useAppStore((state) => state.telemetry);
  const rows: [string, string | number][] = [
    ['Packets per second', formatPacketRate(packetRate)],
    ['Accepted packets', counters.accepted],
    ['Rejected packets', counters.invalid],
    ['Lost packets', counters.lost],
    ['Duplicate or late packets', counters.duplicates + counters.outOfOrder],
    ['Device restarts', counters.restarts],
    ['Device boot ID', sample?.packet.boot ?? '—'],
    ['Firmware', firmware ?? '—'],
    ['Last link message', link.reason ?? 'None'],
  ];
  return (
    <GlassCard title="Connection diagnostics">
      <StatList rows={rows} testId="diagnostics" />
      {lastRejection && <Warning>Last rejected packet: {lastRejection.detail}</Warning>}
    </GlassCard>
  );
}

function SensorMappingCard() {
  const { sensorView, swapVertical } = useAppStore((state) => state.settings);
  const updateSettings = useAppStore((state) => state.updateSettings);
  return (
    <GlassCard title="Direction mapping">
      <div className={styles.fields}>
        <Select
          label="LDR 01 is at the top left when seen from"
          value={sensorView}
          options={[
            { id: 'front', label: 'The front, facing the sensors' },
            { id: 'behind', label: 'Behind the sensors' },
          ]}
          onChange={(value) => updateSettings({ sensorView: value })}
          hint="Change this if the farm turns left when the light is on the right."
        />
        <Toggle label="Sensor board is upside down" hint="Swaps the top and bottom sensors." checked={swapVertical} onChange={(value) => updateSettings({ swapVertical: value })} />
      </div>
    </GlassCard>
  );
}

function LimitsCard() {
  const { azimuthLimit, elevationMin, elevationMax } = useAppStore((state) => state.settings);
  const updateSettings = useAppStore((state) => state.updateSettings);
  return (
    <GlassCard title="Virtual angle limits">
      <div className={styles.fields}>
        <Slider label="Azimuth limit" value={azimuthLimit} min={10} max={180} step={5} format={(value) => `±${value}°`} onChange={(value) => updateSettings({ azimuthLimit: value })} />
        <Slider label="Lowest elevation" value={elevationMin} min={5} max={40} step={1} format={(value) => `${value}°`} onChange={(value) => updateSettings({ elevationMin: value })} />
        <Slider label="Highest elevation" value={elevationMax} min={55} max={85} step={1} format={(value) => `${value}°`} onChange={(value) => updateSettings({ elevationMax: value })} />
        <p className={styles.note}>Used while the sensors turn the farm. Manual View and the simulated sun use the full circle.</p>
      </div>
    </GlassCard>
  );
}

function SceneCard() {
  const { farmSize, quality } = useAppStore((state) => state.settings);
  const used = useQualityLevel();
  const updateSettings = useAppStore((state) => state.updateSettings);
  const level = QUALITY_SETTINGS.find(({ id }) => id === used)?.label;
  return (
    <GlassCard title="Farm and quality">
      <div className={styles.fields}>
        <Select label="Farm size" value={farmSize} options={FARM_OPTIONS} onChange={(value) => updateSettings({ farmSize: value })} />
        <Select
          label="Rendering quality"
          value={quality}
          options={QUALITY_SETTINGS}
          onChange={(value) => updateSettings({ quality: value })}
          hint={quality === 'auto' ? `Using ${level} on this device.` : undefined}
        />
      </div>
    </GlassCard>
  );
}

function CameraCard() {
  const { cameraFollow, trackerLabels } = useAppStore((state) => state.settings);
  const updateSettings = useAppStore((state) => state.updateSettings);
  const show = useViewStore((state) => state.show);
  return (
    <GlassCard title="Camera and labels">
      <div className={styles.fields}>
        <Toggle
          label="Camera follows the panels"
          hint="Turns the overview with the farm. Off keeps the camera still."
          checked={cameraFollow}
          onChange={(value) => updateSettings({ cameraFollow: value })}
        />
        <Toggle label="Label every tracker" hint="Off shows the name of the tracker under the pointer." checked={trackerLabels === 'all'} onChange={(value) => updateSettings({ trackerLabels: value ? 'all' : 'selected' })} />
        <button type="button" className="button" onClick={() => show('overview')}>
          Reset camera
        </button>
      </div>
    </GlassCard>
  );
}

function GraphicsDiagnostics() {
  const { status, renderer, stats } = useAppStore((state) => state.graphics);
  const rows: [string, string | number][] = [
    ['Graphics card', status === 'unavailable' ? 'Unavailable' : status === 'too-slow' ? 'Too slow for 3D' : renderer === null ? 'Starting' : shortRendererName(renderer)],
    ['Frames per second', stats ? Math.round(stats.fps) : '—'],
    ['Slowest 5% of frames', stats ? `${stats.p95Ms.toFixed(1)} ms or more` : '—'],
    ['Draw calls', stats ? stats.drawCalls : '—'],
    ['Triangles', stats ? stats.triangles.toLocaleString('en') : '—'],
  ];
  return (
    <GlassCard title="Graphics diagnostics">
      <StatList rows={rows} testId="graphics-diagnostics" />
      {renderer !== null && isLowPowerRenderer(renderer) && navigator.userAgent.includes('Windows') && (
        <Warning>The browser is using low-power graphics. In Windows, open Settings, System, Display, Graphics and set this browser to High performance.</Warning>
      )}
    </GlassCard>
  );
}

interface Tab {
  id: string;
  label: string;
  content: () => ReactNode;
}

const TABS: [Tab, ...Tab[]] = [
  {
    id: 'connection',
    label: 'Connection',
    content: () => (
      <>
        <div>
          {PUBLIC_DEMO ? <DemoSourceCard /> : <ConnectionCard />}
          <ConnectionDiagnostics />
        </div>
        {PUBLIC_DEMO ? <DemoHardwareCard /> : <GuideCard />}
      </>
    ),
  },
  {
    id: 'sensors',
    label: 'Sensors',
    content: () => (
      <>
        <SensorMappingCard />
        <GlassCard title="Current readings">
          <SensorQuadrants />
          <SensorNotice />
        </GlassCard>
        <CalibrationCard />
      </>
    ),
  },
  {
    id: 'tracking',
    label: 'Tracking',
    content: () => (
      <>
        <GlassCard title="Motion">
          <MotionSettings />
        </GlassCard>
        <LimitsCard />
        <ReferencePanelCard />
      </>
    ),
  },
  {
    id: 'view',
    label: '3D view',
    content: () => (
      <>
        <SceneCard />
        <CameraCard />
        <GraphicsDiagnostics />
      </>
    ),
  },
];

export function ConfigurationSection({ tab }: { tab: string | undefined }) {
  const current = TABS.find(({ id }) => id === tab) ?? TABS[0];
  return (
    <div className={styles.layout} data-tab={current.id}>
      <nav aria-label="Configuration" data-covers-scene>
        {TABS.map(({ id, label }) => (
          <a key={id} href={`#/configuration/${id}`} aria-current={id === current.id ? 'page' : undefined}>
            {label}
          </a>
        ))}
      </nav>
      <div key={current.id} className={styles.panel}>
        {current.content()}
      </div>
    </div>
  );
}
