/**
 * How the 3D model reacts to the wheel and when it draws, as pure decisions: no DOM and no
 * three.js, so every rule here is unit-tested.
 */

/** What a wheel event over the scene means. */
export type WheelGesture = { kind: 'scroll' } | { kind: 'zoom'; factor: number };

export interface WheelInput {
  ctrlKey: boolean;
  metaKey: boolean;
  deltaY: number;
  /** 0 pixels, 1 lines, 2 pages, as in `WheelEvent.deltaMode`. */
  deltaMode: number;
}

const LINE_PIXELS = 16;
const PAGE_PIXELS = 100;
/** A pinch on a trackpad arrives as small Ctrl + wheel steps; this brings it to a wheel's pace. */
const PINCH_GAIN = 10;
/** One wheel notch (100 px) moves the camera by about 4.5% of its distance. */
const ZOOM_BASE = 0.95;
const ZOOM_SPEED = 0.9;
/** No single event moves the camera by more than this factor, however large its delta. */
const MAX_STEP = 1.6;

/**
 * The plain wheel belongs to the page: it scrolls, and the scene never cancels it. Only Ctrl or
 * Cmd + wheel, which is also how a trackpad pinch arrives, zooms the model. The factor multiplies
 * the camera's distance: above 1 moves away (wheel down), below 1 moves closer.
 *
 * `pinch` says the Ctrl flag came from a pinch gesture and not from the key.
 */
export function wheelGesture(event: WheelInput, pinch = false): WheelGesture {
  if (!event.ctrlKey && !event.metaKey) return { kind: 'scroll' };
  const unit = event.deltaMode === 1 ? LINE_PIXELS : event.deltaMode === 2 ? PAGE_PIXELS : 1;
  const pixels = event.deltaY * unit * (pinch ? PINCH_GAIN : 1);
  const factor = ZOOM_BASE ** ((-ZOOM_SPEED * pixels) / 100);
  return { kind: 'zoom', factor: Math.max(1 / MAX_STEP, Math.min(MAX_STEP, factor)) };
}

/** What the frame loop needs to know to decide whether to draw. */
export interface LoopState {
  /** Some part of the scene is inside the viewport. */
  onScreen: boolean;
  tabHidden: boolean;
  /** Auto-rotate is switched on. */
  autoRotate: boolean;
  pointerInside: boolean;
  /** The page scrolled a moment ago. */
  scrolling: boolean;
  /** The camera is travelling to a view. */
  travelling: boolean;
  /** The camera moved a moment ago, so its damping may not have run out yet. */
  settling: boolean;
}

/** A frame may be drawn only while the scene can be seen. */
export const canDraw = (state: LoopState) => state.onScreen && !state.tabHidden;

/**
 * Whether the model sways in this frame. It rests while the pointer is on it, while the camera
 * travels, and while the page scrolls, so that scrolling never competes with drawing the model.
 */
export const sways = (state: LoopState) =>
  canDraw(state) &&
  state.autoRotate &&
  !state.pointerInside &&
  !state.travelling &&
  !state.scrolling;

/**
 * Whether the camera is frozen for this frame: nothing moves by itself while the page scrolls.
 * Without this, a damped sway would go on turning, and drawing, for most of a second after the
 * scroll began. A camera on its way to a view still arrives, and a drag still turns the model.
 */
export const holdsStill = (state: LoopState) => state.scrolling && !state.travelling;

/**
 * Whether the loop asks for another frame although nothing changed in this one. At rest the
 * answer is no: the scene then draws nothing at all, and schedules nothing, until an input, a
 * selection or a resize asks for a frame. While the page scrolls, a sway or a settling camera
 * keeps the loop alive without drawing, so that it resumes by itself when the page stops.
 */
export const keepsRunning = (state: LoopState) =>
  canDraw(state) &&
  (state.travelling || state.settling || (state.autoRotate && !state.pointerInside));
