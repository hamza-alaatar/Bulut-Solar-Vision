import { Vector3, type PerspectiveCamera } from 'three';
import { NARROW_BELOW } from '../ui/useMediaQuery';

export interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export interface LabelTarget {
  element: HTMLElement;
  /** Thin connector from the label to its anchor. */
  line?: SVGLineElement | null;
  /** Writes the world position of the anchor. */
  anchor: (target: Vector3) => void;
  /** Allowed positions of the label centre relative to the anchor in pixels, best first. */
  offsets: readonly (readonly [x: number, y: number])[];
  /** True while something in the scene hides the anchor. */
  hidden?: (anchor: Vector3, camera: Vector3) => boolean;
}

const overlaps = (a: Box, b: Box, gap = 6): boolean => a.left < b.right + gap && b.left < a.right + gap && a.top < b.bottom + gap && b.top < a.bottom + gap;

/** First offset whose box is inside the view and free, starting with the current one. */
export function chooseOffset(x: number, y: number, width: number, height: number, offsets: LabelTarget['offsets'], current: number, taken: readonly Box[], view: Box): { index: number; box: Box } | null {
  const order = [...new Set([current, ...offsets.keys()])];
  for (const index of order) {
    const offset = offsets[index];
    if (!offset) continue;
    const [centreX, centreY] = [x + offset[0], y + offset[1]];
    const box: Box = { left: centreX - width / 2, right: centreX + width / 2, top: centreY - height / 2, bottom: centreY + height / 2 };
    const inside = box.left >= view.left && box.right <= view.right && box.top >= view.top && box.bottom <= view.bottom;
    if (inside && !taken.some((other) => overlaps(box, other))) return { index, box };
  }
  return null;
}

interface Placed {
  index: number;
  width: number;
  height: number;
  visible: boolean;
  offsetX: number;
  offsetY: number;
  /** Seconds since a better place became free. */
  waited: number;
}

const BETTER_AFTER_SECONDS = 0.7;

/**
 * Keeps HTML labels attached to points of the 3D scene. Labels earlier in the
 * list win. A label without a free place is hidden, so labels never cover each
 * other or the cards of the dashboard.
 */
export class LabelLayer {
  private readonly placed = new WeakMap<HTMLElement, Placed>();
  private readonly point = new Vector3();
  private covers: Box[] = [];
  private frame = 0;

  update(labels: readonly LabelTarget[], camera: PerspectiveCamera, canvas: HTMLCanvasElement, { width, height }: { width: number; height: number }, deltaSeconds: number): void {
    const measure = this.frame % 20 === 0;
    this.frame += 1;
    if (measure) {
      // On small screens the picture does not start in the corner of the window.
      const { left: x, top: y } = canvas.getBoundingClientRect();
      // The cards of a small screen scroll next to the picture and never cover it.
      const covering = window.innerWidth < NARROW_BELOW ? '[data-covers-scene]:not(main *)' : '[data-covers-scene]';
      this.covers = Array.from(document.querySelectorAll(covering), (element) => {
        const { left, top, right, bottom } = element.getBoundingClientRect();
        return { left: left - x, top: top - y, right: right - x, bottom: bottom - y };
      });
    }
    const taken = [...this.covers];
    const view: Box = { left: 8, top: 8, right: width - 8, bottom: height - 8 };

    for (const { element, line, anchor, offsets, hidden } of labels) {
      const state = this.placed.get(element) ?? { index: 0, width: 0, height: 0, visible: false, offsetX: offsets[0]?.[0] ?? 0, offsetY: offsets[0]?.[1] ?? 0, waited: 0 };
      if (measure || state.width === 0) {
        state.width = element.offsetWidth;
        state.height = element.offsetHeight;
      }
      this.placed.set(element, state);

      anchor(this.point);
      const behind = hidden?.(this.point, camera.position) ?? false;
      this.point.project(camera);
      const [x, y] = [((this.point.x + 1) / 2) * width, ((1 - this.point.y) / 2) * height];
      const inFront = this.point.z < 1 && x > view.left && x < view.right && y > view.top && y < view.bottom;
      const covered = this.covers.some((box) => x > box.left && x < box.right && y > box.top && y < box.bottom);
      const usable = inFront && !covered && !behind;
      let place = usable ? chooseOffset(x, y, state.width, state.height, offsets, state.index, taken, view) : null;
      // Back to the best place, but only once it stays free, so labels do not jump to and fro.
      const best = place && state.index > 0 ? chooseOffset(x, y, state.width, state.height, offsets, 0, taken, view) : null;
      state.waited = best && best.index < state.index ? state.waited + deltaSeconds : 0;
      if (state.waited > BETTER_AFTER_SECONDS) place = best;
      this.setVisible(element, line, state, place !== null);
      if (!place) continue;

      taken.push(place.box);
      const [goalX, goalY] = offsets[place.index] ?? [0, 0];
      const share = state.index === place.index && Math.abs(goalX - state.offsetX) + Math.abs(goalY - state.offsetY) < 0.3 ? 1 : 1 - Math.exp(-10 * deltaSeconds);
      state.index = place.index;
      state.offsetX += (goalX - state.offsetX) * share;
      state.offsetY += (goalY - state.offsetY) * share;
      const [left, top] = [x + state.offsetX - state.width / 2, y + state.offsetY - state.height / 2];
      element.style.transform = `translate3d(${left.toFixed(1)}px, ${top.toFixed(1)}px, 0)`;
      if (line) {
        // Ends at the edge of the label, not in its middle.
        const endX = Math.min(left + state.width, Math.max(left, x));
        const endY = Math.min(top + state.height, Math.max(top, y));
        line.setAttribute('x1', x.toFixed(1));
        line.setAttribute('y1', y.toFixed(1));
        line.setAttribute('x2', endX.toFixed(1));
        line.setAttribute('y2', endY.toFixed(1));
      }
    }
  }

  private setVisible(element: HTMLElement, line: SVGLineElement | null | undefined, state: Placed, visible: boolean): void {
    if (state.visible === visible && element.dataset.visible !== undefined) return;
    state.visible = visible;
    element.dataset.visible = String(visible);
    if (line) line.dataset.visible = String(visible);
  }
}
