/**
 * Where the 3D camera goes when the reader picks something, as pure geometry: what a selection
 * covers, the view that frames it, the path between two views and the list of views to return
 * to. No three.js here, so all of it is unit-tested.
 */
import { linkPolyline3D, pairChord3D, type Box3, type Layout3D, type Vec3 } from './layout';
import { firstCoreOfChip } from './structure';
import { linkOf, type Selection } from './view-model';

/**
 * From the middle of the UltraServer to the camera of the home view: from the front, a little to
 * the side and well above, so the boards show their tops and the upper node does not cover the
 * lower one.
 */
export const HOME_DIRECTION: Vec3 = [0.36, 0.74, 1];

/** A camera position and the point it looks at and turns around. */
export interface View {
  position: Vec3;
  target: Vec3;
}

export interface Sphere {
  center: Vec3;
  radius: number;
}

const corners = (box: Box3): Vec3[] => {
  const points: Vec3[] = [];
  for (const dx of [-0.5, 0.5])
    for (const dz of [-0.5, 0.5])
      points.push([
        box.center[0] + dx * box.size[0],
        box.center[1],
        box.center[2] + dz * box.size[2],
      ]);
  return points;
};

/**
 * The points a selection covers in the scene: the selected component itself, not everything it
 * highlights. A chip is its slab, a link its whole line, a pair both of its ends with the chord
 * between them.
 */
export function selectionPoints3D(layout: Layout3D, selection: Selection): Vec3[] {
  if (selection.kind === 'core') return [layout.cores[selection.core]];
  if (selection.kind === 'chip') return corners(layout.chips[selection.chip]);
  if (selection.kind === 'link') return linkPolyline3D(layout, linkOf(selection.id));
  if (selection.kind === 'pair') return pairChord3D(layout, selection.a, selection.b);
  return [
    ...corners(layout.chips[selection.a]),
    ...corners(layout.chips[selection.b]),
    ...pairChord3D(layout, firstCoreOfChip(selection.a), firstCoreOfChip(selection.b)),
  ];
}

/** The smallest sphere around the middle of the points' bounding box that holds them all. */
export function boundingSphere(points: readonly Vec3[]): Sphere {
  if (points.length === 0) throw new Error('boundingSphere needs at least one point');
  const low = [Infinity, Infinity, Infinity];
  const high = [-Infinity, -Infinity, -Infinity];
  for (const point of points)
    for (let axis = 0; axis < 3; axis++) {
      low[axis] = Math.min(low[axis], point[axis]);
      high[axis] = Math.max(high[axis], point[axis]);
    }
  const center: Vec3 = [(low[0] + high[0]) / 2, (low[1] + high[1]) / 2, (low[2] + high[2]) / 2];
  let radius = 0;
  for (const point of points)
    radius = Math.max(
      radius,
      Math.hypot(point[0] - center[0], point[1] - center[1], point[2] - center[2]),
    );
  return { center, radius };
}

/**
 * How far a camera must stand from the middle of a sphere for the whole sphere to be inside its
 * view, for a vertical field of view in degrees and a width-to-height ratio of the picture.
 */
export function fitDistance(radius: number, fovDegrees: number, aspect: number): number {
  const vertical = (fovDegrees * Math.PI) / 360;
  const horizontal = Math.atan(Math.tan(vertical) * aspect);
  return radius / Math.sin(Math.min(vertical, horizontal));
}

export interface FocusOptions {
  fovDegrees: number;
  /** Width over height of the part of the picture that nothing covers. */
  aspect: number;
  /** A single NeuronCore is framed as if it were this large, so its neighbours stay in view. */
  minRadius: number;
  /** Room around the selection, as a factor on its radius. */
  margin: number;
  minDistance: number;
  maxDistance: number;
}

/**
 * The view that puts a selection at the centre and fills the picture with it. The camera keeps
 * the direction it looks from, so the reader does not lose their bearings: it only moves its
 * target onto the selection and comes as close as the selection's size allows.
 */
export function focusView(current: View, sphere: Sphere, options: FocusOptions): View {
  const offset = [
    current.position[0] - current.target[0],
    current.position[1] - current.target[1],
    current.position[2] - current.target[2],
  ];
  const length = Math.hypot(offset[0], offset[1], offset[2]) || 1;
  const distance = Math.max(
    options.minDistance,
    Math.min(
      options.maxDistance,
      fitDistance(
        Math.max(sphere.radius, options.minRadius) * options.margin,
        options.fovDegrees,
        options.aspect,
      ),
    ),
  );
  return {
    target: sphere.center,
    position: [
      sphere.center[0] + (offset[0] / length) * distance,
      sphere.center[1] + (offset[1] / length) * distance,
      sphere.center[2] + (offset[2] / length) * distance,
    ],
  };
}

/** Slow at both ends, for a camera that starts and stops without a jolt. */
export const easeInOut = (t: number) => {
  const clamped = Math.max(0, Math.min(1, t));
  return clamped < 0.5 ? 4 * clamped ** 3 : 1 - (-2 * clamped + 2) ** 3 / 2;
};

const mix = (a: Vec3, b: Vec3, t: number): Vec3 => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
];

/** The view a share `t` (0 to 1) of the way from one view to another. */
export const travelView = (from: View, to: View, t: number): View => ({
  position: mix(from.position, to.position, t),
  target: mix(from.target, to.target, t),
});

/** Two views a reader could not tell apart. */
export const sameView = (a: View, b: View, tolerance = 1e-3) =>
  [...a.position, ...a.target].every(
    (value, index) => Math.abs(value - [...b.position, ...b.target][index]) <= tolerance,
  );

/**
 * The direction from the target to the camera, at unit length, when the scene is fitted to its
 * canvas. The first fit and a reset have no view to keep and take `home`. A later fit keeps the
 * direction the camera already stands in, so that a sway in progress keeps its angle and only
 * the distance changes; a camera that sits on its target takes `home` as well.
 */
export function refitDirection(view: View | null, home: Vec3): Vec3 {
  const offset = view ? view.position.map((value, axis) => value - view.target[axis]) : home;
  const [x, y, z] = Math.hypot(...offset) < 1e-6 ? home : offset;
  const norm = Math.hypot(x, y, z);
  return [x / norm, y / norm, z / norm];
}

/** The part of OrbitControls that the rest of a drag lives in. */
export interface DampedControls {
  enableDamping: boolean;
  autoRotate: boolean;
  update: () => boolean;
}

/**
 * Ends a coasting drag at once. With damping, OrbitControls spreads the rest of a drag over its
 * next updates. A camera that is about to travel does not update on the way, so it would carry
 * that rest to its destination and drift off the view it was sent to. One update without damping
 * applies what is left and clears it: the camera stands where the coast would have ended.
 */
export function settleControls(controls: DampedControls): void {
  if (!controls.enableDamping) return;
  const swaying = controls.autoRotate;
  controls.enableDamping = false;
  controls.autoRotate = false;
  controls.update();
  controls.enableDamping = true;
  controls.autoRotate = swaying;
}

/** How many views "Return to last view" can go back through. */
export const VIEW_HISTORY_LIMIT = 24;

/**
 * The views to return to, after the camera leaves `view` for a selection. Leaving the same view
 * twice keeps it once, and the oldest views are dropped beyond the limit.
 */
export function rememberView(history: readonly View[], view: View): View[] {
  const last = history.at(-1);
  if (last && sameView(last, view)) return [...history];
  return [...history, view].slice(-VIEW_HISTORY_LIMIT);
}
