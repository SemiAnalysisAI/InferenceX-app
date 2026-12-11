/**
 * Where everything is drawn, as pure geometry: the 3D scene and the 2D schematic share one
 * arrangement. Two racks stand side by side; in each, the slot-0 node is below the slot-1 node
 * with an empty gap where the switch trays are (they are not drawn). A node is eight stacked
 * trays; a tray holds an even chip on the left and an odd chip, mirrored, on the right, so the
 * SEngines that own the tray ports face each other and the ones that own the plane ports face
 * outward. A chip is two rows of four NeuronCores: one row per die, two NeuronCores per SEngine.
 *
 * Positions are schematic. Upstream does not know where SEngines sit on a die, which package edge
 * a port is on, the order of trays in a node, or which port carries the rack-to-rack cable.
 */
import {
  chipCount,
  coreCount,
  coreInfo,
  firstCoreOfChip,
  type TopologyLink,
  type TopologyStructure,
} from './structure';

export type Vec3 = readonly [number, number, number];
export type Vec2 = readonly [number, number];

export interface Box3 {
  center: Vec3;
  size: Vec3;
}

export interface SceneLabel {
  key: string;
  kind: 'rack' | 'node';
  /** Rack or node number. */
  index: number;
  position: Vec3;
}

/** Column of a NeuronCore inside its tray, 0 to 7 from the left; odd chips are mirrored. */
export function trayColumn(parity: number, core: number): number {
  const column = 2 * ((core >> 1) & 1) + (core & 1);
  return parity === 0 ? column : 7 - column;
}

/** Row of a NeuronCore inside its chip: 0 for die 1 (NC0-3), 1 for die 0 (NC4-7). */
export const dieRow = (core: number) => core >> 2;

/** Trays below this one in its rack: slot-0 trays 0 to 7, then slot-1 trays 8 to 15. */
export const rackLevel = (slot: number, tray: number) => 8 * slot + tray;

// ---- 3D scene, in world units (one unit = the pitch of two NeuronCores of an SEngine) ---------

export const SCENE = {
  core: 0.6,
  coreHeight: 0.34,
  /** x of the eight tray columns: a gap between SEngines, a wider one between the two chips. */
  columns: [0, 1, 2.7, 3.7, 6.9, 7.9, 9.6, 10.6],
  rows: [-0.95, 0.95],
  trayPitch: 1.25,
  /** Extra height between the two nodes of a rack, where the switch trays are. */
  nodeGap: 2.5,
  rackPitch: 22.6,
} as const;

const levelY = (slot: number, tray: number) =>
  rackLevel(slot, tray) * SCENE.trayPitch + (slot > 0 ? SCENE.nodeGap : 0);

const TOP = SCENE.coreHeight / 2 + 0.03;

export interface Layout3D {
  /** Centre of each NeuronCore, by id. */
  cores: readonly Vec3[];
  /** One slab per chip, by chip id (16 * node + chip). */
  chips: readonly Box3[];
  /** One board per tray, by 8 * node + tray. */
  trays: readonly Box3[];
  labels: readonly SceneLabel[];
  center: Vec3;
  /** Radius of the sphere around `center` that holds the scene. */
  radius: number;
}

export function buildLayout3D(structure: TopologyStructure): Layout3D {
  const cores: Vec3[] = [];
  for (let id = 0; id < coreCount(structure); id++) {
    const info = coreInfo(structure, id);
    cores.push([
      info.rack * SCENE.rackPitch + SCENE.columns[trayColumn(info.parity, info.core)],
      levelY(info.slot, info.tray),
      SCENE.rows[dieRow(info.core)],
    ]);
  }
  const chips: Box3[] = [];
  for (let chip = 0; chip < chipCount(structure); chip++) {
    const own = cores.slice(firstCoreOfChip(chip), firstCoreOfChip(chip) + 8);
    const xs = own.map((position) => position[0]);
    const [minX, maxX] = [Math.min(...xs), Math.max(...xs)];
    chips.push({
      center: [(minX + maxX) / 2, own[0][1] - SCENE.coreHeight / 2 - 0.06, 0],
      size: [
        maxX - minX + SCENE.core + 0.5,
        0.12,
        SCENE.rows[1] - SCENE.rows[0] + SCENE.core + 0.5,
      ],
    });
  }
  const trays: Box3[] = [];
  for (let node = 0; node < structure.nodes; node++)
    for (let tray = 0; tray < structure.chips_per_node / 2; tray++) {
      const [left, right] = [chips[16 * node + 2 * tray], chips[16 * node + 2 * tray + 1]];
      const minX = left.center[0] - left.size[0] / 2 - 0.35;
      const maxX = right.center[0] + right.size[0] / 2 + 0.35;
      trays.push({
        center: [(minX + maxX) / 2, left.center[1] - 0.11, 0],
        size: [maxX - minX, 0.08, left.size[2] + 0.6],
      });
    }
  const xs = cores.map((position) => position[0]);
  const ys = cores.map((position) => position[1]);
  const [minX, maxX, minY, maxY] = [
    Math.min(...xs),
    Math.max(...xs),
    Math.min(...ys),
    Math.max(...ys),
  ];
  const labels: SceneLabel[] = [];
  const trayWidth = SCENE.columns[7] - SCENE.columns[0];
  for (let rack = 0; rack < structure.racks; rack++)
    labels.push({
      key: `rack-${rack}`,
      kind: 'rack',
      index: rack,
      position: [rack * SCENE.rackPitch + trayWidth / 2, maxY + 3.2, 0],
    });
  for (let node = 0; node < structure.nodes; node++) {
    const slot = structure.slot_of_node[node];
    labels.push({
      key: `node-${node}`,
      kind: 'node',
      index: node,
      // Above the node's top tray: in the gap between the two nodes for the lower one.
      position: [
        structure.rack_of_node[node] * SCENE.rackPitch + trayWidth / 2,
        levelY(slot, 7) + 1.5,
        0,
      ],
    });
  }
  const center: Vec3 = [(minX + maxX) / 2, (minY + maxY) / 2, 0];
  return {
    cores,
    chips,
    trays,
    labels,
    center,
    radius: Math.hypot(maxX - minX, maxY - minY + 4, 6) / 2 + PLANE_BULGE.max,
  };
}

/** How far a switched path bows out of its rack, by the height it spans. */
const PLANE_BULGE = { base: 0.5, perUnit: 0.17, max: 4.2 } as const;
/** How far behind the racks a rack-to-rack cable runs: even chips nearer, odd chips farther. */
const CABLE_DEPTH = [3.4, 4.8] as const;

const quadratic = (a: Vec3, control: Vec3, b: Vec3, segments: number): Vec3[] => {
  const points: Vec3[] = [];
  for (let step = 0; step <= segments; step++) {
    const t = step / segments;
    const u = 1 - t;
    points.push([
      u * u * a[0] + 2 * u * t * control[0] + t * t * b[0],
      u * u * a[1] + 2 * u * t * control[1] + t * t * b[1],
      u * u * a[2] + 2 * u * t * control[2] + t * t * b[2],
    ]);
  }
  return points;
};

const lifted = (position: Vec3): Vec3 => [position[0], position[1] + TOP, position[2]];

/** The facing edges of two NeuronCores in one row, at the height of their top faces. */
const facing = (a: Vec3, b: Vec3): [Vec3, Vec3] => {
  const sign = Math.sign(b[0] - a[0]) || 1;
  const half = SCENE.core / 2;
  return [
    [a[0] + sign * half, a[1], a[2]],
    [b[0] - sign * half, b[1], b[2]],
  ];
};

/** The two NeuronCores of an SEngine (4 * chip id + pair). */
const sengineCores = (sengine: number): [number, number] => {
  const first = firstCoreOfChip(sengine >> 2) + 2 * (sengine & 3);
  return [first, first + 1];
};

/** The height at which a path attaches to a chip body: just above its NeuronCores. */
const chipTop = (box: Box3) => box.center[1] + 0.06 + SCENE.coreHeight / 2;

/**
 * The polyline of a link in the 3D scene. Links inside a chip and tray lines are straight;
 * switched paths bow out of the side of the rack their plane's chips are on; cables run behind
 * the racks.
 */
export function linkPolyline3D(layout: Layout3D, entry: TopologyLink): Vec3[] {
  const { cores, chips } = layout;
  if (entry.class === 'seng') return [lifted(cores[entry.a]), lifted(cores[entry.b])];
  if (entry.class === 'r' || entry.class === 'tray') {
    // The nearest NeuronCores of the two SEngines, which sit in the same row.
    let best: [Vec3, Vec3] | undefined;
    for (const a of sengineCores(entry.a))
      for (const b of sengineCores(entry.b))
        if (!best || Math.abs(cores[a][0] - cores[b][0]) < Math.abs(best[0][0] - best[1][0]))
          best = [cores[a], cores[b]];
    return facing(best![0], best![1]);
  }
  if (entry.class === 'd2d') {
    const [a0, a1] = sengineCores(entry.a);
    const [b0, b1] = sengineCores(entry.b);
    const x = (cores[a0][0] + cores[a1][0]) / 2;
    const half = SCENE.core / 2;
    const from: Vec3 = [x, cores[a0][1], cores[a0][2] + half];
    const to: Vec3 = [(cores[b0][0] + cores[b1][0]) / 2, cores[b0][1], cores[b0][2] - half];
    return [from, to];
  }
  const [a, b] = [chips[entry.a], chips[entry.b]];
  if (entry.class === 'cable') {
    const depth = CABLE_DEPTH[entry.a & 1];
    const from: Vec3 = [a.center[0], chipTop(a), 0];
    const to: Vec3 = [b.center[0], chipTop(b), 0];
    return quadratic(
      from,
      [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2 + 0.5, -2 * depth],
      to,
      24,
    );
  }
  // Even chips sit on the left of their tray and odd chips on the right: the plane side.
  const side = entry.a & 1 ? 1 : -1;
  const from: Vec3 = [a.center[0] + (side * a.size[0]) / 2, chipTop(a), 0];
  const to: Vec3 = [b.center[0] + (side * b.size[0]) / 2, chipTop(b), 0];
  const span = Math.abs(to[1] - from[1]);
  const bulge = PLANE_BULGE.base + PLANE_BULGE.perUnit * span;
  return quadratic(
    from,
    [(from[0] + to[0]) / 2 + side * 2 * bulge, (from[1] + to[1]) / 2, 0],
    to,
    Math.max(6, Math.min(20, Math.ceil(span * 1.2))),
  );
}

/** A chord between two NeuronCores with no direct link, bowed toward the viewer. */
export function pairChord3D(layout: Layout3D, a: number, b: number): Vec3[] {
  const from = lifted(layout.cores[a]);
  const to = lifted(layout.cores[b]);
  const length = Math.hypot(to[0] - from[0], to[1] - from[1], to[2] - from[2]);
  return quadratic(
    from,
    [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2, (from[2] + to[2]) / 2 + 0.8 + 0.3 * length],
    to,
    Math.max(8, Math.min(28, Math.ceil(length))),
  );
}

// ---- picking -----------------------------------------------------------------------------------

/**
 * The closest approach of a ray (origin + t * direction, t >= 0, unit direction) to a segment:
 * the distance between them and how far along the ray it happens.
 */
export function raySegmentDistance(
  origin: Vec3,
  direction: Vec3,
  p0: Vec3,
  p1: Vec3,
): { distance: number; along: number } {
  const ux = p1[0] - p0[0];
  const uy = p1[1] - p0[1];
  const uz = p1[2] - p0[2];
  const wx = origin[0] - p0[0];
  const wy = origin[1] - p0[1];
  const wz = origin[2] - p0[2];
  const a = ux * ux + uy * uy + uz * uz;
  const b = ux * direction[0] + uy * direction[1] + uz * direction[2];
  const d = ux * wx + uy * wy + uz * wz;
  const e = direction[0] * wx + direction[1] * wy + direction[2] * wz;
  // Minimise |p0 + s u - origin - t direction| over s in [0, 1] and t >= 0.
  const denominator = a - b * b;
  let s = denominator > 1e-12 ? (d - b * e) / denominator : 0;
  s = Math.max(0, Math.min(1, s));
  let t = b * s - e;
  if (t < 0) {
    t = 0;
    s = a > 1e-12 ? Math.max(0, Math.min(1, d / a)) : 0;
  }
  const dx = p0[0] + s * ux - origin[0] - t * direction[0];
  const dy = p0[1] + s * uy - origin[1] - t * direction[1];
  const dz = p0[2] + s * uz - origin[2] - t * direction[2];
  return { distance: Math.hypot(dx, dy, dz), along: t };
}

/**
 * The polyline a ray passes closest to, within a tolerance that grows with distance from the
 * eye, so a thin line stays as easy to hit when the camera is far away.
 * `segments` holds x, y, z of both ends of every segment; `owners[i]` names segment i's line.
 */
export function pickSegment(
  origin: Vec3,
  direction: Vec3,
  segments: ArrayLike<number>,
  owners: ArrayLike<number>,
  tolerancePerUnit: number,
  skip?: (owner: number) => boolean,
): { owner: number; along: number } | null {
  let best: { owner: number; along: number; miss: number } | null = null;
  for (let index = 0; index < owners.length; index++) {
    const owner = owners[index];
    if (skip?.(owner)) continue;
    const base = index * 6;
    const hit = raySegmentDistance(
      origin,
      direction,
      [segments[base], segments[base + 1], segments[base + 2]],
      [segments[base + 3], segments[base + 4], segments[base + 5]],
    );
    // How far the ray misses the line, as a share of what the tolerance allows at that depth.
    const miss = hit.distance / (tolerancePerUnit * Math.max(hit.along, 1e-6));
    if (miss <= 1 && (!best || miss < best.miss)) best = { owner, along: hit.along, miss };
  }
  return best && { owner: best.owner, along: best.along };
}

// ---- 2D schematic, in SVG user units -----------------------------------------------------------

export const SCHEMATIC = {
  core: 8,
  /** x of the eight tray columns: a gap between SEngines, a wider one between the two chips. */
  columns: [0, 12, 34, 46, 104, 116, 138, 150],
  rowPitch: 11,
  trayPitch: 30,
  /** Extra height between the two nodes of a rack, where the switch trays are. */
  nodeGap: 34,
  rackPitch: 398,
  /** Room on each side of a rack for its switched paths to bow into. */
  left: 118,
  top: 44,
} as const;

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface Layout2D {
  width: number;
  height: number;
  /** Top-left corner of each NeuronCore square, by id. */
  cores: readonly Vec2[];
  chips: readonly Rect[];
  trays: readonly Rect[];
  labels: readonly { key: string; kind: 'rack' | 'node'; index: number; x: number; y: number }[];
}

const trayTop = (slot: number, tray: number) =>
  SCHEMATIC.top +
  (15 - rackLevel(slot, tray)) * SCHEMATIC.trayPitch +
  (slot === 0 ? SCHEMATIC.nodeGap : 0);

export function buildLayout2D(structure: TopologyStructure): Layout2D {
  const cores: Vec2[] = [];
  for (let id = 0; id < coreCount(structure); id++) {
    const info = coreInfo(structure, id);
    cores.push([
      SCHEMATIC.left +
        info.rack * SCHEMATIC.rackPitch +
        SCHEMATIC.columns[trayColumn(info.parity, info.core)],
      trayTop(info.slot, info.tray) + dieRow(info.core) * SCHEMATIC.rowPitch,
    ]);
  }
  const chips: Rect[] = [];
  for (let chip = 0; chip < chipCount(structure); chip++) {
    const own = cores.slice(firstCoreOfChip(chip), firstCoreOfChip(chip) + 8);
    const xs = own.map((position) => position[0]);
    const ys = own.map((position) => position[1]);
    const pad = 3;
    chips.push({
      x: Math.min(...xs) - pad,
      y: Math.min(...ys) - pad,
      width: Math.max(...xs) - Math.min(...xs) + SCHEMATIC.core + 2 * pad,
      height: Math.max(...ys) - Math.min(...ys) + SCHEMATIC.core + 2 * pad,
    });
  }
  const trays: Rect[] = [];
  for (let node = 0; node < structure.nodes; node++)
    for (let tray = 0; tray < structure.chips_per_node / 2; tray++) {
      const [left, right] = [chips[16 * node + 2 * tray], chips[16 * node + 2 * tray + 1]];
      trays.push({
        x: left.x - 2,
        y: left.y - 2,
        width: right.x + right.width - left.x + 4,
        height: left.height + 4,
      });
    }
  const trayWidth = SCHEMATIC.columns[7] + SCHEMATIC.core;
  const labels: Layout2D['labels'][number][] = [];
  for (let rack = 0; rack < structure.racks; rack++)
    labels.push({
      key: `rack-${rack}`,
      kind: 'rack',
      index: rack,
      x: SCHEMATIC.left + rack * SCHEMATIC.rackPitch + trayWidth / 2,
      y: 14,
    });
  for (let node = 0; node < structure.nodes; node++) {
    const slot = structure.slot_of_node[node];
    labels.push({
      key: `node-${node}`,
      kind: 'node',
      index: node,
      x: SCHEMATIC.left + structure.rack_of_node[node] * SCHEMATIC.rackPitch + trayWidth / 2,
      y: trayTop(slot, 7) - 9,
    });
  }
  return {
    width: SCHEMATIC.left * 2 + SCHEMATIC.rackPitch * (structure.racks - 1) + trayWidth,
    height: trayTop(0, 0) + 2 * SCHEMATIC.rowPitch + 16,
    cores,
    chips,
    trays,
    labels,
  };
}

const round = (value: number) => Math.round(value * 100) / 100;

/** The SVG path of a link in the 2D schematic: the front view of the 3D arrangement. */
export function linkPath2D(layout: Layout2D, entry: TopologyLink): string {
  const { cores, chips } = layout;
  const half = SCHEMATIC.core / 2;
  const centre = (id: number): Vec2 => [cores[id][0] + half, cores[id][1] + half];
  const line = (from: Vec2, to: Vec2) =>
    `M${round(from[0])} ${round(from[1])}L${round(to[0])} ${round(to[1])}`;
  if (entry.class === 'seng') return line(centre(entry.a), centre(entry.b));
  if (entry.class === 'r' || entry.class === 'tray') {
    let best: [Vec2, Vec2] | undefined;
    for (const a of sengineCores(entry.a))
      for (const b of sengineCores(entry.b))
        if (!best || Math.abs(cores[a][0] - cores[b][0]) < Math.abs(best[0][0] - best[1][0]))
          best = [centre(a), centre(b)];
    const [from, to] = best!;
    const sign = Math.sign(to[0] - from[0]) || 1;
    return line([from[0] + sign * half, from[1]], [to[0] - sign * half, to[1]]);
  }
  if (entry.class === 'd2d') {
    const [a0, a1] = sengineCores(entry.a);
    const [b0] = sengineCores(entry.b);
    const x = (centre(a0)[0] + centre(a1)[0]) / 2;
    return line([x, centre(a0)[1] + half], [x, centre(b0)[1] - half]);
  }
  const [a, b] = [chips[entry.a], chips[entry.b]];
  if (entry.class === 'cable') {
    // Even chips leave from their top edge and odd chips from their bottom edge, so the two
    // cables of a tray run in different gaps between trays.
    const up = (entry.a & 1) === 0;
    const edge = (box: Rect) => (up ? box.y : box.y + box.height);
    const lane = edge(a) + (up ? -3.2 : 3.2);
    const [x0, x1] = [a.x + a.width / 2, b.x + b.width / 2];
    return `M${round(x0)} ${round(edge(a))}V${round(lane)}H${round(x1)}V${round(edge(b))}`;
  }
  const side = entry.a & 1 ? 1 : -1;
  const anchor = (box: Rect): Vec2 => [
    side > 0 ? box.x + box.width : box.x,
    box.y + box.height / 2,
  ];
  const [from, to] = [anchor(a), anchor(b)];
  const bulge = 6 + 0.2 * Math.abs(to[1] - from[1]);
  return `M${round(from[0])} ${round(from[1])}Q${round((from[0] + to[0]) / 2 + side * 2 * bulge)} ${round((from[1] + to[1]) / 2)} ${round(to[0])} ${round(to[1])}`;
}

/** A chord between two NeuronCores of the schematic, bowed so it does not hide a row of cores. */
export function pairChord2D(layout: Layout2D, a: number, b: number): string {
  const half = SCHEMATIC.core / 2;
  const from: Vec2 = [layout.cores[a][0] + half, layout.cores[a][1] + half];
  const to: Vec2 = [layout.cores[b][0] + half, layout.cores[b][1] + half];
  const [dx, dy] = [to[0] - from[0], to[1] - from[1]];
  const length = Math.hypot(dx, dy) || 1;
  const bow = Math.min(26, 4 + 0.12 * length);
  // Perpendicular to the chord, on the side that points up or to the right.
  const sign = dx >= 0 ? 1 : -1;
  const control: Vec2 = [
    (from[0] + to[0]) / 2 + (sign * dy * bow) / length,
    (from[1] + to[1]) / 2 - (sign * dx * bow) / length,
  ];
  return `M${round(from[0])} ${round(from[1])}Q${round(control[0])} ${round(control[1])} ${round(to[0])} ${round(to[1])}`;
}
