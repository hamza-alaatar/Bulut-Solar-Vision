import { useViewStore } from '../../scene/viewStore';

/**
 * Starts the presentation. Call it from a click or a key press, otherwise the
 * browser refuses full screen. The presentation then runs inside the window.
 */
export function enterPresentation(): void {
  if (!document.fullscreenElement) document.documentElement.requestFullscreen?.().catch(() => undefined);
  useViewStore.getState().startPresentation();
}

export function exitPresentation(): void {
  useViewStore.getState().endPresentation();
  if (document.fullscreenElement) void document.exitFullscreen();
}

/** False while the user types or changes a control, so shortcuts never get in the way. */
export function isShortcut(event: KeyboardEvent): boolean {
  if (event.ctrlKey || event.altKey || event.metaKey || event.repeat) return false;
  return !(event.target instanceof HTMLElement && event.target.closest('input, select, textarea, [contenteditable]'));
}
