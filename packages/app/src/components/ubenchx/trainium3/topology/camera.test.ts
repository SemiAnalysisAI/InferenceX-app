import { describe, expect, it } from 'bun:test';

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

import {
  boundingSphere,
  easeInOut,
  fitDistance,
  focusView,
  refitDirection,
  rememberView,
  sameView,
  selectionPoints3D,
  settleControls,
  travelView,
  VIEW_HISTORY_LIMIT,
  type FocusOptions,
  type View,
} from './camera';
import { buildLayout3D, SCENE, type Vec3 } from './layout';
import { TOPOLOGY_STRUCTURE } from './measure';

const LAYOUT = buildLayout3D(TOPOLOGY_STRUCTURE);
const OPTIONS: FocusOptions = {
  fovDegrees: 32,
  aspect: 1.6,
  minRadius: 2.6,
  margin: 1.3,
  minDistance: 3,
  maxDistance: 180,
};
const distance = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const HOME: View = { position: [30, 25, 80], target: [16.6, 10, 0] };

describe('what a selection covers in the 3D scene', () => {
  it('is the component itself: one NeuronCore, one chip slab, or a whole link', () => {
    expect(selectionPoints3D(LAYOUT, { kind: 'core', core: 139 })).toEqual([LAYOUT.cores[139]]);

    const slab = boundingSphere(selectionPoints3D(LAYOUT, { kind: 'chip', chip: 21 }));
    expect(slab.center[0]).toBeCloseTo(LAYOUT.chips[21].center[0], 9);
    expect(slab.center[1]).toBeCloseTo(LAYOUT.chips[21].center[1], 9);
    // Half the diagonal of the slab: much smaller than the links a selected chip raises.
    expect(slab.radius).toBeCloseTo(
      Math.hypot(LAYOUT.chips[21].size[0], LAYOUT.chips[21].size[2]) / 2,
      9,
    );
    expect(slab.radius).toBeLessThan(3.5);

    // A rack-to-rack cable spans both racks; a link inside an SEngine is one pitch long.
    const cable = boundingSphere(selectionPoints3D(LAYOUT, { kind: 'link', id: 'cable:0-48' }));
    expect(cable.radius).toBeGreaterThan(SCENE.rackPitch / 2);
    const seng = boundingSphere(selectionPoints3D(LAYOUT, { kind: 'link', id: 'seng:0-1' }));
    expect(seng.radius).toBeCloseTo(0.5, 9);
  });

  it('holds both ends of a pair of NeuronCores and of a pair of chips', () => {
    const pair = selectionPoints3D(LAYOUT, { kind: 'pair', a: 0, b: 139 });
    const sphere = boundingSphere(pair);
    for (const core of [0, 139])
      expect(distance(sphere.center, LAYOUT.cores[core])).toBeLessThanOrEqual(sphere.radius + 0.4);

    const chips = boundingSphere(selectionPoints3D(LAYOUT, { kind: 'chips', a: 0, b: 48 }));
    for (const chip of [0, 48])
      expect(distance(chips.center, LAYOUT.chips[chip].center)).toBeLessThanOrEqual(chips.radius);
  });
});

describe('the sphere around a set of points', () => {
  it('is centred on their bounding box and reaches the farthest point', () => {
    const sphere = boundingSphere([
      [0, 0, 0],
      [4, 0, 0],
      [4, 2, 0],
    ]);
    expect(sphere.center).toEqual([2, 1, 0]);
    expect(sphere.radius).toBeCloseTo(Math.hypot(2, 1), 12);
    expect(boundingSphere([[3, 4, 5]])).toEqual({ center: [3, 4, 5], radius: 0 });
    expect(() => boundingSphere([])).toThrow('at least one point');
  });
});

describe('the view of a selection', () => {
  it('stands where the whole sphere fits the narrower of the two fields of view', () => {
    // 90 degrees vertically: the half angle is 45 degrees, so the distance is radius / sin 45.
    expect(fitDistance(1, 90, 2)).toBeCloseTo(Math.SQRT2, 12);
    // A picture half as wide as it is tall is limited by its width.
    const narrow = Math.atan(Math.tan(Math.PI / 4) * 0.5);
    expect(fitDistance(1, 90, 0.5)).toBeCloseTo(1 / Math.sin(narrow), 12);
    expect(fitDistance(3, 32, 1.6)).toBeCloseTo(3 * fitDistance(1, 32, 1.6), 12);
  });

  it('puts the selection at the centre and keeps the direction the camera looks from', () => {
    const sphere = { center: [22.6, 5, 0.95] as Vec3, radius: 4 };
    const view = focusView(HOME, sphere, OPTIONS);
    expect(view.target).toEqual(sphere.center);
    const before = HOME.position.map((value, axis) => value - HOME.target[axis]);
    const after = view.position.map((value, axis) => value - view.target[axis]);
    const scale = Math.hypot(...after) / Math.hypot(...before);
    for (let axis = 0; axis < 3; axis++) expect(after[axis]).toBeCloseTo(before[axis] * scale, 9);
    expect(Math.hypot(...after)).toBeCloseTo(fitDistance(4 * 1.3, 32, 1.6), 9);
    // Closer than the overview, so everything else leaves the picture.
    expect(Math.hypot(...after)).toBeLessThan(Math.hypot(...before) / 3);
  });

  it('frames a single NeuronCore like a chip, and never passes the distance limits', () => {
    const core = focusView(HOME, { center: [0, 0, 0], radius: 0 }, OPTIONS);
    expect(distance(core.position, core.target)).toBeCloseTo(fitDistance(2.6 * 1.3, 32, 1.6), 9);
    const far = focusView(HOME, { center: [0, 0, 0], radius: 500 }, OPTIONS);
    expect(distance(far.position, far.target)).toBeCloseTo(180, 9);
    const near = focusView(HOME, { center: [0, 0, 0], radius: 0 }, { ...OPTIONS, minDistance: 40 });
    expect(distance(near.position, near.target)).toBeCloseTo(40, 9);
  });

  it('stands farther back when a panel leaves less of the picture free', () => {
    const sphere = { center: [0, 0, 0] as Vec3, radius: 4 };
    const free = focusView(HOME, sphere, { ...OPTIONS, aspect: 1.9 });
    const covered = focusView(HOME, sphere, { ...OPTIONS, aspect: 0.6 });
    expect(distance(covered.position, covered.target)).toBeGreaterThan(
      distance(free.position, free.target),
    );
  });
});

describe('the way between two views', () => {
  const to: View = { position: [10, 6, 20], target: [5, 3, 0] };

  it('starts and ends exactly, and passes the midpoint half way', () => {
    expect(travelView(HOME, to, 0)).toEqual(HOME);
    expect(travelView(HOME, to, 1)).toEqual(to);
    expect(travelView(HOME, to, 0.5)).toEqual({ position: [20, 15.5, 50], target: [10.8, 6.5, 0] });
  });

  it('eases in and out, and stays inside 0 to 1', () => {
    expect(easeInOut(0)).toBe(0);
    expect(easeInOut(1)).toBe(1);
    expect(easeInOut(0.5)).toBe(0.5);
    expect(easeInOut(0.1)).toBeLessThan(0.1);
    expect(easeInOut(0.9)).toBeGreaterThan(0.9);
    expect(easeInOut(-3)).toBe(0);
    expect(easeInOut(7)).toBe(1);
    for (let step = 1; step <= 20; step++)
      expect(easeInOut(step / 20)).toBeGreaterThan(easeInOut((step - 1) / 20));
  });
});

/** A view that differs from the others only in where it stands along x. */
const view = (x: number): View => ({ position: [x, 0, 10], target: [x, 0, 0] });

describe('the views to return to', () => {
  it('remembers each view the camera left, the latest last', () => {
    const history = rememberView(rememberView([], view(1)), view(2));
    expect(history).toEqual([view(1), view(2)]);
    expect(history.at(-1)).toEqual(view(2));
  });

  it('keeps a view once when the camera leaves it twice in a row', () => {
    const once = rememberView([view(1)], view(1));
    expect(once).toEqual([view(1)]);
    expect(sameView(view(1), { position: [1.0004, 0, 10], target: [1, 0, 0] })).toBe(true);
    expect(sameView(view(1), view(1.01))).toBe(false);
  });

  it('drops the oldest views beyond the limit, without changing its input', () => {
    let history: View[] = [];
    for (let x = 0; x < VIEW_HISTORY_LIMIT + 5; x++) {
      const next = rememberView(history, view(x));
      expect(next).not.toBe(history);
      history = next;
    }
    expect(history).toHaveLength(VIEW_HISTORY_LIMIT);
    expect(history[0]).toEqual(view(5));
    expect(history.at(-1)).toEqual(view(VIEW_HISTORY_LIMIT + 4));
  });
});

const HOME_DIRECTION: Vec3 = [0.34, 0.26, 1];
/** A vector scaled to length 1. */
const unit = (vector: Vec3) => {
  const length = Math.hypot(...vector);
  return vector.map((value) => value / length);
};

/** The little of a DOM element that OrbitControls touches when it connects. */
const element = () => {
  const listeners = { addEventListener() {}, removeEventListener() {} };
  return {
    ...listeners,
    style: {},
    ownerDocument: listeners,
    getRootNode: () => listeners,
  } as unknown as HTMLElement;
};
const controlsWith = (damping: boolean) => {
  const camera = new THREE.PerspectiveCamera(32, 1.6, 0.1, 1000);
  camera.position.set(30, 25, 80);
  const controls = new OrbitControls(camera, element());
  controls.target.set(16.6, 10, 0);
  controls.enableDamping = damping;
  controls.dampingFactor = 0.1;
  controls.update();
  return { camera, controls };
};
/** A drag as OrbitControls records it: an angle still to be turned, and a pan still to be made. */
const drag = (controls: OrbitControls) => {
  const internals = controls as unknown as {
    _rotateLeft: (angle: number) => void;
    _panOffset: THREE.Vector3;
  };
  internals._rotateLeft(0.5);
  internals._panOffset.set(2, 0, 0);
};

describe('re-fitting the home view', () => {
  it('keeps the direction the camera stands in, whatever its distance', () => {
    // A camera that auto-rotate has turned away from the home direction.
    const swayed: View = { position: [46.6, 22, 40], target: [16.6, 10, 0] };
    const direction = refitDirection(swayed, HOME_DIRECTION);
    expect(Math.hypot(...direction)).toBeCloseTo(1, 12);
    for (const [axis, value] of unit([30, 12, 40]).entries())
      expect(direction[axis]).toBeCloseTo(value, 12);
    // Twice as far along the same line is the same direction.
    const further: View = { position: [76.6, 34, 80], target: swayed.target };
    for (const axis of [0, 1, 2])
      expect(refitDirection(further, HOME_DIRECTION)[axis]).toBeCloseTo(direction[axis], 12);
  });

  it('takes the home direction, at unit length, for the first fit and for a reset', () => {
    // The home direction is given as a slope, not as a unit vector: a fit that used it as it
    // is would stand the camera 8.8% further away than the fit after it.
    expect(Math.hypot(...HOME_DIRECTION)).toBeGreaterThan(1.08);
    const direction = refitDirection(null, HOME_DIRECTION);
    expect(Math.hypot(...direction)).toBeCloseTo(1, 12);
    for (const [axis, value] of unit(HOME_DIRECTION).entries())
      expect(direction[axis]).toBeCloseTo(value, 12);
  });

  it('takes the home direction for a camera that sits on its target', () => {
    const unplaced: View = { position: [16.6, 10, 0], target: [16.6, 10, 0] };
    const direction = refitDirection(unplaced, HOME_DIRECTION);
    expect(Math.hypot(...direction)).toBeCloseTo(1, 12);
    for (const [axis, value] of unit(HOME_DIRECTION).entries())
      expect(direction[axis]).toBeCloseTo(value, 12);
  });
});

describe('settling a coasting drag', () => {
  it('applies the rest of a drag at once, so nothing is left to move the camera later', () => {
    const { camera, controls } = controlsWith(true);
    const start = controls.getAzimuthalAngle();
    drag(controls);
    // One damped update turns a tenth of the drag; the rest would follow over later updates.
    controls.update();
    expect(controls.getAzimuthalAngle()).toBeCloseTo(start - 0.05, 6);

    settleControls(controls);
    // The camera stands where the coast would have ended: the whole angle and the whole pan.
    expect(controls.getAzimuthalAngle()).toBeCloseTo(start - 0.5, 6);
    expect(controls.target.x).toBeCloseTo(18.6, 6);
    expect(controls.enableDamping).toBe(true);

    // What a travelling camera does on arrival: no later update moves it any further.
    const position = camera.position.clone();
    const target = controls.target.clone();
    for (let frame = 0; frame < 30; frame++) controls.update();
    expect(camera.position.distanceTo(position)).toBeLessThan(1e-9);
    expect(controls.target.distanceTo(target)).toBeLessThan(1e-9);
  });

  it('shows the drift it prevents: without settling, the rest of the drag is applied later', () => {
    const { camera, controls } = controlsWith(true);
    drag(controls);
    controls.update();
    const position = camera.position.clone();
    for (let frame = 0; frame < 30; frame++) controls.update();
    expect(camera.position.distanceTo(position)).toBeGreaterThan(1);
  });

  it('leaves auto-rotate as it was and does not turn the model by a step of it', () => {
    const { controls } = controlsWith(true);
    controls.autoRotate = true;
    const before = controls.getAzimuthalAngle();
    settleControls(controls);
    expect(controls.autoRotate).toBe(true);
    expect(controls.getAzimuthalAngle()).toBeCloseTo(before, 9);
  });

  it('does nothing without damping, where no rest of a drag exists', () => {
    const { controls } = controlsWith(false);
    let updates = 0;
    const update = controls.update.bind(controls);
    controls.update = () => {
      updates += 1;
      return update();
    };
    settleControls(controls);
    expect(updates).toBe(0);
    expect(controls.enableDamping).toBe(false);
  });
});
