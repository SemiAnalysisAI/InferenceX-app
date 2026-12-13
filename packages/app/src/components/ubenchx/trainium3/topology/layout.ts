/**
 * Where everything is drawn, as pure geometry, for the 3D scene and for the 2D schematic. In
 * both, two racks stand side by side, and in each the slot-0 node is below the slot-1 node. A
 * tray holds an even chip and an odd chip, mirrored, so the SEngines that own the tray ports
 * face each other and the ones that own the plane ports face outward. A chip is two rows of four
 * NeuronCores: one row per die, two NeuronCores per SEngine.
 *
 * The two drawings arrange a node differently. The 3D scene lays the eight trays of a node side
 * by side on one flat board and stacks plates to show the hierarchy (see below). The 2D
 * schematic is a front view of the rack as it is built: a node is eight trays one above another,
 * with an empty gap between the two nodes where the switch trays are (they are not drawn).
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

// ---- 3D scene, in world units (one unit = the pitch of the two NeuronCores of an SEngine) -----
//
// The scene stacks flat plates to show what holds what: two NeuronCores stand on the plate of
// their SEngine, four SEngine plates lie on the plate of their chip, and the sixteen chip plates
// of a node lie on the node's board. On a board the eight trays stand side by side; the even chip
// of a tray is at the back and the odd chip, mirrored, at the front, so the SEngines that own the
// tray ports face each other across the middle and those that own the plane ports are at the two
// long edges of the board. Every chip so touches an edge, where its paths to other chips attach.

export const SCENE = {
  core: 0.6,
  coreHeight: 0.34,
  /**
   * z of the eight NeuronCore columns of a tray, from the back of the board to its front: a gap
   * between SEngines, a wider one between the two chips.
   */
  columns: [-5.3, -4.3, -2.6, -1.6, 1.6, 2.6, 4.3, 5.3],
  /** x of the two dies of a chip, about the middle of its tray. */
  rows: [-0.95, 0.95],
  /** x from one tray to the next on a board. */
  trayPitch: 3.6,
  /** Height from the board of a node to the board of the node above it in the rack. */
  storey: 11,
  rackPitch: 35,
  /** How thick the plates are: a node's board, a chip on it, an SEngine on the chip. */
  board: 0.18,
  chip: 0.2,
  sengine: 0.2,
  /** How far a plate reaches beyond what lies on it. */
  margin: { sengine: 0.15, chip: 0.2, board: 0.6 },
} as const;

/** Where the paths between chips run, outside the long edges of the boards. */
const WIRING = {
  /** z from a board's edge to the first cable lane, and from one lane to the next. */
  lane: { first: 0.9, pitch: 0.34 },
  /** How far a switched path between two chips of a node bows out, by the x it spans. */
  bulge: { base: 0.7, perUnit: 0.16, max: 4.6 },
  /** How far a switched path between the two nodes of a rack bows out, by the x it spans. */
  rise: { base: 1.6, perUnit: 0.08 },
} as const;

/** The top face of a node's board. */
const boardTop = (slot: number) => slot * SCENE.storey;
/** How far above its board the middle of a NeuronCore is. */
const CORE_LIFT = SCENE.chip + SCENE.sengine + SCENE.coreHeight / 2;

const TOP = SCENE.coreHeight / 2 + 0.03;

export interface Layout3D {
  /** Centre of each NeuronCore, by id. */
  cores: readonly Vec3[];
  /** One plate per SEngine, by 4 * chip id + pair: under its two NeuronCores. */
  sengines: readonly Box3[];
  /** One plate per chip, by chip id (16 * node + chip): under its four SEngines. */
  chips: readonly Box3[];
  /** One board per node: under its sixteen chips. */
  boards: readonly Box3[];
  labels: readonly SceneLabel[];
  center: Vec3;
  /** Radius of the sphere around `center` that holds the scene. */
  radius: number;
}

/** The box around some boxes or points in x and z, grown by a margin; y is set by the caller. */
const footprint = (
  items: readonly { center: Vec3; size: Vec3 }[],
  margin: number,
): { minX: number; maxX: number; minZ: number; maxZ: number } => ({
  minX: Math.min(...items.map((item) => item.center[0] - item.size[0] / 2)) - margin,
  maxX: Math.max(...items.map((item) => item.center[0] + item.size[0] / 2)) + margin,
  minZ: Math.min(...items.map((item) => item.center[2] - item.size[2] / 2)) - margin,
  maxZ: Math.max(...items.map((item) => item.center[2] + item.size[2] / 2)) + margin,
});

const plate = (
  items: readonly { center: Vec3; size: Vec3 }[],
  margin: number,
  bottom: number,
  thickness: number,
): Box3 => {
  const { minX, maxX, minZ, maxZ } = footprint(items, margin);
  return {
    center: [(minX + maxX) / 2, bottom + thickness / 2, (minZ + maxZ) / 2],
    size: [maxX - minX, thickness, maxZ - minZ],
  };
};

export function buildLayout3D(structure: TopologyStructure): Layout3D {
  const cores: Vec3[] = [];
  const slots: number[] = [];
  for (let id = 0; id < coreCount(structure); id++) {
    const info = coreInfo(structure, id);
    slots.push(info.slot);
    cores.push([
      info.rack * SCENE.rackPitch + info.tray * SCENE.trayPitch + SCENE.rows[dieRow(info.core)],
      boardTop(info.slot) + CORE_LIFT,
      SCENE.columns[trayColumn(info.parity, info.core)],
    ]);
  }
  const coreBox = (id: number) => ({
    center: cores[id],
    size: [SCENE.core, SCENE.coreHeight, SCENE.core] as Vec3,
  });
  const sengines: Box3[] = [];
  const chips: Box3[] = [];
  for (let chip = 0; chip < chipCount(structure); chip++) {
    const first = firstCoreOfChip(chip);
    const top = boardTop(slots[first]);
    const own: Box3[] = [];
    for (let pair = 0; pair < 4; pair++)
      own.push(
        plate(
          [coreBox(first + 2 * pair), coreBox(first + 2 * pair + 1)],
          SCENE.margin.sengine,
          top + SCENE.chip,
          SCENE.sengine,
        ),
      );
    sengines.push(...own);
    chips.push(plate(own, SCENE.margin.chip, top, SCENE.chip));
  }
  const boards: Box3[] = [];
  for (let node = 0; node < structure.nodes; node++) {
    const own = chips.slice(structure.chips_per_node * node, structure.chips_per_node * (node + 1));
    boards.push(
      plate(
        own,
        SCENE.margin.board,
        boardTop(structure.slot_of_node[node]) - SCENE.board,
        SCENE.board,
      ),
    );
  }
  const all = footprint(boards, 0);
  const minY = Math.min(...boards.map((board) => board.center[1] - board.size[1] / 2));
  const maxY = Math.max(...cores.map((position) => position[1])) + SCENE.coreHeight / 2;
  const labels: SceneLabel[] = [];
  for (let rack = 0; rack < structure.racks; rack++) {
    const own = boards.filter((_, node) => structure.rack_of_node[node] === rack);
    const { minX, maxX, minZ } = footprint(own, 0);
    labels.push({
      key: `rack-${rack}`,
      kind: 'rack',
      index: rack,
      // Above the back edge of the rack's top board.
      position: [(minX + maxX) / 2, maxY + 4.6, minZ],
    });
  }
  for (let node = 0; node < structure.nodes; node++) {
    const { minX, minZ } = footprint([boards[node]], 0);
    labels.push({
      key: `node-${node}`,
      kind: 'node',
      index: node,
      // Over the back left corner of the node's board.
      position: [minX + 2.2, boardTop(structure.slot_of_node[node]) + 2.1, minZ],
    });
  }
  const center: Vec3 = [(all.minX + all.maxX) / 2, (minY + maxY) / 2, 0];
  const reach = all.maxZ + WIRING.lane.first + 8 * WIRING.lane.pitch + WIRING.bulge.max;
  return {
    cores,
    sengines,
    chips,
    boards,
    labels,
    center,
    radius: Math.hypot(all.maxX - all.minX, maxY - minY, 2 * reach) / 2,
  };
}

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

/** The facing sides of two NeuronCores in one die row, which a tray runs along from back to front. */
const facing = (a: Vec3, b: Vec3): [Vec3, Vec3] => {
  const sign = Math.sign(b[2] - a[2]) || 1;
  const half = SCENE.core / 2;
  return [
    [a[0], a[1], a[2] + sign * half],
    [b[0], b[1], b[2] - sign * half],
  ];
};

/** The two NeuronCores of an SEngine (4 * chip id + pair). */
const sengineCores = (sengine: number): [number, number] => {
  const first = firstCoreOfChip(sengine >> 2) + 2 * (sengine & 3);
  return [first, first + 1];
};

/** The side of its board a chip is on: even chips at the back (-1), odd chips at the front (+1). */
const edgeSide = (chip: number) => (chip & 1 ? 1 : -1);

/**
 * Where a path to another chip attaches to a chip: the middle of the plate's outer edge, which is
 * at the edge of the board, on the plate's top face. No path so crosses a NeuronCore.
 */
const chipPort = (box: Box3, side: number): Vec3 => [
  box.center[0],
  box.center[1] + box.size[1] / 2 + 0.02,
  box.center[2] + (side * box.size[2]) / 2,
];

/**
 * The polyline of a link in the 3D scene. Links inside a chip and tray lines are straight and lie
 * on the NeuronCores they join. Paths between chips leave from the edge of the board: a switched
 * path bows out of the edge its plane's chips are on, and a rack-to-rack cable runs along that
 * edge in a lane of its own, outside the board, to the same chip of the other rack.
 */
export function linkPolyline3D(layout: Layout3D, entry: TopologyLink): Vec3[] {
  const { cores, chips, boards } = layout;
  if (entry.class === 'seng') return [lifted(cores[entry.a]), lifted(cores[entry.b])];
  if (entry.class === 'r' || entry.class === 'tray') {
    // The nearest NeuronCores of the two SEngines, which sit in the same die row.
    let best: [Vec3, Vec3] | undefined;
    for (const a of sengineCores(entry.a))
      for (const b of sengineCores(entry.b))
        if (!best || Math.abs(cores[a][2] - cores[b][2]) < Math.abs(best[0][2] - best[1][2]))
          best = [cores[a], cores[b]];
    return facing(best![0], best![1]);
  }
  if (entry.class === 'd2d') {
    // Across the two dies, between the middles of the two SEngines.
    const [a0, a1] = sengineCores(entry.a);
    const [b0, b1] = sengineCores(entry.b);
    const sign = Math.sign(cores[b0][0] - cores[a0][0]) || 1;
    const half = SCENE.core / 2;
    return [
      [cores[a0][0] + sign * half, cores[a0][1], (cores[a0][2] + cores[a1][2]) / 2],
      [cores[b0][0] - sign * half, cores[b0][1], (cores[b0][2] + cores[b1][2]) / 2],
    ];
  }
  const side = edgeSide(entry.a);
  const from = chipPort(chips[entry.a], side);
  const to = chipPort(chips[entry.b], side);
  if (entry.class === 'cable') {
    const board = boards[entry.a >> 4];
    const tray = (entry.a & 15) >> 1;
    const lane =
      board.center[2] + side * (board.size[2] / 2 + WIRING.lane.first + tray * WIRING.lane.pitch);
    return [from, [from[0], from[1], lane], [to[0], to[1], lane], to];
  }
  const span = Math.abs(to[0] - from[0]);
  if (entry.class === 'plane-node') {
    const bulge = Math.min(WIRING.bulge.max, WIRING.bulge.base + WIRING.bulge.perUnit * span);
    return quadratic(
      from,
      [(from[0] + to[0]) / 2, from[1] + bulge / 2, from[2] + side * 2 * bulge],
      to,
      Math.max(6, Math.min(20, Math.ceil(span * 0.8))),
    );
  }
  // Between the two nodes of a rack: from one board's edge up to the other's.
  const rise = WIRING.rise.base + WIRING.rise.perUnit * span;
  return quadratic(
    from,
    [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2, from[2] + side * 2 * rise],
    to,
    16,
  );
}

/** A chord between two NeuronCores with no direct link, raised over what lies between them. */
export function pairChord3D(layout: Layout3D, a: number, b: number): Vec3[] {
  const from = lifted(layout.cores[a]);
  const to = lifted(layout.cores[b]);
  const flat = Math.hypot(to[0] - from[0], to[2] - from[2]);
  const height = Math.abs(to[1] - from[1]);
  return quadratic(
    from,
    // Up for two NeuronCores on one level; toward the front as well for two on different
    // levels, so the chord passes in front of the board between them.
    [
      (from[0] + to[0]) / 2,
      (from[1] + to[1]) / 2 + 0.8 + 0.3 * flat,
      (from[2] + to[2]) / 2 + 0.7 * height,
    ],
    to,
    Math.max(8, Math.min(28, Math.ceil(flat + height))),
  );
}

/** What the scene draws see-through, so that the selection under it can be seen. */
export interface SeeThrough {
  /** The nodes that stand over a selected component, in ascending order. */
  nodes: readonly number[];
  /** Whether a chip, with its SEngine plates, is drawn see-through. */
  chip: (id: number) => boolean;
  /** Whether a NeuronCore is drawn see-through. */
  core: (id: number) => boolean;
}

/**
 * What stands over a selection: in the rack of a node that holds a selected component, every
 * node in a higher slot. Such a node is drawn see-through, board and all, except for the
 * selected components it holds itself: a selected chip keeps its plates and its NeuronCores,
 * a selected NeuronCore keeps itself.
 */
export function seeThrough(
  structure: TopologyStructure,
  selected: { cores: Iterable<number>; chips: Iterable<number> },
): SeeThrough {
  const cores = new Set(selected.cores);
  const chips = new Set(selected.chips);
  const nodeOfChip = (id: number) => Math.floor(id / structure.chips_per_node);
  const chipOfCore = (id: number) => Math.floor(id / structure.cores_per_chip);
  const holding = new Set([
    ...[...chips].map(nodeOfChip),
    ...[...cores].map((id) => nodeOfChip(chipOfCore(id))),
  ]);
  const nodes: number[] = [];
  for (let node = 0; node < structure.nodes; node++)
    if (
      [...holding].some(
        (other) =>
          structure.rack_of_node[other] === structure.rack_of_node[node] &&
          structure.slot_of_node[other] < structure.slot_of_node[node],
      )
    )
      nodes.push(node);
  const over = new Set(nodes);
  const chip = (id: number) => over.has(nodeOfChip(id)) && !chips.has(id);
  return {
    nodes,
    chip,
    core: (id) => chip(chipOfCore(id)) && !cores.has(id),
  };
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
