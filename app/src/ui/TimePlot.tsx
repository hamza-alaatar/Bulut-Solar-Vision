import { useEffect, useRef, type PointerEvent, type TouchEvent } from 'react';
import uPlot from 'uplot';
import { prefersReducedMotion, useFrameLoop } from './motion';
import styles from './TimePlot.module.css';

export interface PlotHover {
  secondsAgo: number;
  /** Place of the crosshair across the whole chart, 0 to 1. */
  x: number;
  values: (number | null)[];
}

export interface PlotColumns {
  /** Milliseconds on the clock of `performance.now()`. */
  time: readonly number[];
  /** One list per series. Null marks a gap. */
  values: readonly (readonly (number | null)[])[];
}

export interface PlotScale {
  min: number;
  max: number;
  ticks: readonly number[];
  format?: (value: number) => string;
}

interface Props {
  /** Names of CSS colours, one per series. Keep the object stable between renders. */
  colors: readonly string[];
  /** Real rows newer than `sinceMs`. Called on every redraw, so new data needs no render. */
  read: (sinceMs: number, maxRows: number) => PlotColumns;
  /** Keep the object stable between renders. */
  scale: PlotScale;
  windowSeconds: number;
  label: string;
  /** Strength of the gradient under each line, two hex digits. Leave it out for no fill. */
  fill?: string;
  /** Fewer time labels, for small charts. */
  compact?: boolean;
  /** Charts with the same key share their crosshair. */
  sync?: string;
  onHover: (hover: PlotHover | null) => void;
}

/** After a tap the values stay long enough to be read. */
const LINGER_MS = 1500;

const cssVar = (name: string): string => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

const timeSplits = (windowSeconds: number, compact: boolean): number[] => {
  const parts = compact ? 2 : windowSeconds === 30 || windowSeconds === 60 ? 6 : 5;
  return Array.from({ length: parts + 1 }, (_, i) => -windowSeconds + (i * windowSeconds) / parts);
};

const formatTime = (seconds: number, windowSeconds: number): string => (seconds === 0 ? 'now' : windowSeconds >= 300 ? `${seconds / 60} min` : `${seconds} s`);

/** Real samples only, x in seconds before now, so the chart scrolls evenly and gaps stay visible. */
function plotData(read: Props['read'], windowSeconds: number, width: number): uPlot.AlignedData {
  const now = performance.now();
  // One extra second keeps the line running into the left edge.
  const { time, values } = read(now - (windowSeconds + 1) * 1000, Math.max(600, width * 2));
  return [time.map((at) => (at - now) / 1000), ...values] as unknown as uPlot.AlignedData;
}

/** A redraw for every half pixel of scrolling. More would look the same. */
const redrawSeconds = (windowSeconds: number, width: number): number => {
  const seconds = (0.5 * windowSeconds) / Math.max(1, width);
  return Math.min(0.25, Math.max(prefersReducedMotion() ? 0.2 : 1 / 32, seconds));
};

/** Scrolling line chart of recorded values. */
export function TimePlot({ colors, read, scale, windowSeconds, label, fill, compact = false, sync, onHover }: Props) {
  const hostRef = useRef<HTMLDivElement>(null);
  const plotRef = useRef<uPlot | null>(null);
  const wait = useRef(0);
  const linger = useRef(0);
  const latest = useRef({ onHover, read });

  useEffect(() => {
    latest.current = { onHover, read };
  });

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const axis: uPlot.Axis = {
      stroke: cssVar('--text-muted'),
      font: '11px "Inter Variable", sans-serif',
      grid: { stroke: 'rgba(150,185,225,0.09)', width: 1 },
      ticks: { show: false },
    };
    const fade = (color: string) => (u: uPlot) => {
      const { top, height } = u.bbox;
      const gradient = u.ctx.createLinearGradient(0, top, 0, top + height);
      gradient.addColorStop(0, `${color}${fill}`);
      gradient.addColorStop(1, `${color}00`);
      return gradient;
    };
    const series = colors.map((name): uPlot.Series => {
      const color = cssVar(name);
      return { stroke: color, ...(fill && { fill: fade(color) }), width: 2, points: { show: false }, spanGaps: false };
    });
    const format = scale.format ?? String;
    const plot = new uPlot(
      {
        width: host.clientWidth,
        height: host.clientHeight,
        legend: { show: false },
        padding: [6, 14, 0, 0],
        cursor: { y: false, drag: { x: false, y: false }, points: { size: 7 }, ...(sync && { sync: { key: sync, scales: ['x', null] } }) },
        scales: { x: { time: false, range: [-windowSeconds, 0] }, y: { range: [scale.min, scale.max] } },
        axes: [
          { ...axis, size: 22, gap: 6, splits: timeSplits(windowSeconds, compact), values: (_, splits) => splits.map((s) => formatTime(s, windowSeconds)) },
          { ...axis, size: 40, gap: 6, splits: [...scale.ticks], values: (_, splits) => splits.map(format) },
        ],
        series: [{}, ...series],
        hooks: {
          setCursor: [
            (u) => {
              const index = u.cursor.idx;
              const x = index == null ? undefined : u.data[0][index];
              latest.current.onHover(index == null || x === undefined ? null : { secondsAgo: Math.max(0, Math.round(-x)), x: (u.bbox.left / devicePixelRatio + (u.cursor.left ?? 0)) / u.width, values: colors.map((_, i) => u.data[i + 1]?.[index] ?? null) });
            },
          ],
        },
      },
      plotData(latest.current.read, windowSeconds, host.clientWidth),
      host,
    );
    plotRef.current = plot;
    const resize = new ResizeObserver(() => plot.setSize({ width: host.clientWidth, height: host.clientHeight }));
    resize.observe(host);
    return () => {
      window.clearTimeout(linger.current);
      plotRef.current = null;
      resize.disconnect();
      plot.destroy();
    };
  }, [colors, scale, windowSeconds, compact, fill, sync]);

  useFrameLoop((delta) => {
    wait.current -= delta;
    const plot = plotRef.current;
    if (wait.current > 0 || !plot) return;
    wait.current = redrawSeconds(windowSeconds, plot.width);
    plot.setData(plotData(read, windowSeconds, plot.width));
  });

  // uPlot only knows the mouse. A finger that moves sideways reads the chart, one that moves up or down scrolls the page.
  const inspect = ({ pointerType, clientX, clientY }: PointerEvent) => {
    const plot = plotRef.current;
    if (!plot || pointerType !== 'touch') return;
    window.clearTimeout(linger.current);
    const { left, top } = plot.over.getBoundingClientRect();
    plot.setCursor({ left: clientX - left, top: clientY - top });
  };
  const clear = () => plotRef.current?.setCursor({ left: -10, top: -10 });
  const leave = ({ pointerType, type }: PointerEvent) => {
    if (pointerType !== 'touch') return;
    window.clearTimeout(linger.current);
    if (type === 'pointercancel') clear();
    else linger.current = window.setTimeout(clear, LINGER_MS);
  };
  // After a tap browsers also report a mouse at the same place, which would never leave again.
  const noMouse = (event: TouchEvent) => {
    if (event.cancelable) event.preventDefault();
  };

  return <div ref={hostRef} className={styles.plot} data-compact={compact} role="img" aria-label={label} onPointerDown={inspect} onPointerMove={inspect} onPointerUp={leave} onPointerCancel={leave} onTouchEnd={noMouse} />;
}
