import { describe, expect, it } from 'bun:test';

import {
  type Box3,
  buildLayout2D,
  buildLayout3D,
  dieRow,
  linkPath2D,
  linkPolyline3D,
  pairChord2D,
  pairChord3D,
  pickSegment,
  rackLevel,
  raySegmentDistance,
  SCENE,
  SCHEMATIC,
  seeThrough,
  trayColumn,
  type Vec3,
} from './layout';
import { TOPOLOGY_STRUCTURE, topologyLinks } from './measure';
import { coreId } from './structure';

const structure = TOPOLOGY_STRUCTURE;
const scene = buildLayout3D(structure);
const flat = buildLayout2D(structure);
const links = topologyLinks();
const link = (id: string) => links.find((entry) => entry.id === id)!;
const distance = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

describe('tray arrangement', () => {
  it('mirrors the odd chip so the tray-port SEngines face each other', () => {
    // Even chip, left to right: NC0 NC1 NC2 NC3 (and NC4 to NC7 in the other row).
    expect([0, 1, 2, 3].map((core) => trayColumn(0, core))).toEqual([0, 1, 2, 3]);
    expect([4, 5, 6, 7].map((core) => trayColumn(0, core))).toEqual([0, 1, 2, 3]);
    // Odd chip, mirrored: its SEngine {2,3} is next to the even chip's SEngine {2,3}.
    expect([0, 1, 2, 3].map((core) => trayColumn(1, core))).toEqual([7, 6, 5, 4]);
    expect([0, 3, 4, 7].map(dieRow)).toEqual([0, 0, 1, 1]);
    expect(rackLevel(0, 0)).toBe(0);
    expect(rackLevel(1, 7)).toBe(15);
  });
});

/** The first NeuronCore of a chip in the 3D scene. */
const at = (node: number, chip: number) => scene.cores[coreId(node, chip, 0)];
/** Whether a point is over a box, seen from above. */
const over = (point: Vec3, box: Box3, slack = 0) =>
  Math.abs(point[0] - box.center[0]) <= box.size[0] / 2 + slack &&
  Math.abs(point[2] - box.center[2]) <= box.size[2] / 2 + slack;
const top = (box: Box3) => box.center[1] + box.size[1] / 2;
const bottom = (box: Box3) => box.center[1] - box.size[1] / 2;

describe('3D scene layout', () => {
  it('places 512 NeuronCores, 256 SEngine plates, 64 chip plates, 4 boards and 6 labels', () => {
    expect(scene.cores).toHaveLength(512);
    expect(scene.sengines).toHaveLength(256);
    expect(scene.chips).toHaveLength(64);
    expect(scene.boards).toHaveLength(4);
    expect(scene.labels.map((label) => label.key)).toEqual([
      'rack-0',
      'rack-1',
      'node-0',
      'node-1',
      'node-2',
      'node-3',
    ]);
    expect(new Set(scene.cores.map((position) => position.join(','))).size).toBe(512);
    for (const position of scene.cores)
      expect(distance(position, scene.center)).toBeLessThan(scene.radius);
  });

  it('stacks the plates of the hierarchy: NeuronCores on their SEngine, SEngines on their chip, chips on their node', () => {
    for (let chip = 0; chip < 64; chip++) {
      const chipPlate = scene.chips[chip];
      const board = scene.boards[chip >> 4];
      // A chip lies on its node's board, inside it.
      expect(bottom(chipPlate)).toBeCloseTo(top(board), 9);
      expect(chipPlate.size[0]).toBeLessThan(board.size[0]);
      for (const corner of [-1, 1])
        expect(
          over(
            [
              chipPlate.center[0] + (corner * chipPlate.size[0]) / 2,
              0,
              chipPlate.center[2] + (corner * chipPlate.size[2]) / 2,
            ],
            board,
          ),
        ).toBe(true);
      for (let pair = 0; pair < 4; pair++) {
        const plate = scene.sengines[4 * chip + pair];
        // An SEngine lies on its chip, inside it, and its two NeuronCores stand on it.
        expect(bottom(plate)).toBeCloseTo(top(chipPlate), 9);
        expect(over(plate.center, chipPlate, -plate.size[0] / 2)).toBe(true);
        for (const core of [8 * chip + 2 * pair, 8 * chip + 2 * pair + 1]) {
          const position = scene.cores[core];
          expect(position[1] - SCENE.coreHeight / 2).toBeCloseTo(top(plate), 9);
          expect(over(position, plate, -SCENE.core / 2)).toBe(true);
        }
      }
    }
    // Every plate is wider than what lies on it, so each level of the stack shows.
    expect(scene.sengines[0].size[0]).toBeGreaterThan(SCENE.core);
    expect(scene.chips[0].size[0]).toBeGreaterThan(2 * scene.sengines[0].size[0]);
    // No two plates of one kind overlap.
    for (const plates of [scene.sengines, scene.chips, scene.boards])
      for (const [index, a] of plates.entries())
        for (const b of plates.slice(index + 1))
          expect(
            a.center[1] === b.center[1] &&
              Math.abs(a.center[0] - b.center[0]) < (a.size[0] + b.size[0]) / 2 - 1e-9 &&
              Math.abs(a.center[2] - b.center[2]) < (a.size[2] + b.size[2]) / 2 - 1e-9,
          ).toBe(false);
    // The two NeuronCores of an SEngine are one unit apart, more than a NeuronCore is wide.
    expect(distance(scene.cores[0], scene.cores[1])).toBeCloseTo(1, 9);
    expect(SCENE.core).toBeLessThan(1);
  });

  it('lays a node flat: its trays side by side, even chips at the back and odd chips at the front', () => {
    // All sixteen chips of a node are on one level.
    for (let node = 0; node < 4; node++)
      expect(
        new Set(Array.from({ length: 16 }, (_, chip) => scene.chips[16 * node + chip].center[1]))
          .size,
      ).toBe(1);
    // Trays of a node are one pitch apart along the board.
    expect(at(0, 2)[0] - at(0, 0)[0]).toBeCloseTo(SCENE.trayPitch, 9);
    expect(at(0, 14)[0] - at(0, 0)[0]).toBeCloseTo(7 * SCENE.trayPitch, 9);
    // The two chips of a tray share its place along the board; the odd one is in front.
    for (let tray = 0; tray < 8; tray++) {
      const [even, odd] = [scene.chips[2 * tray], scene.chips[2 * tray + 1]];
      expect(odd.center[0]).toBeCloseTo(even.center[0], 9);
      expect(odd.center[2]).toBeGreaterThan(even.center[2]);
      expect(odd.center[2]).toBeCloseTo(-even.center[2], 9);
    }
    // Every chip reaches to within the board's margin of a long edge of its board.
    for (let chip = 0; chip < 64; chip++) {
      const [plate, board] = [scene.chips[chip], scene.boards[chip >> 4]];
      const side = chip & 1 ? 1 : -1;
      expect(
        Math.abs(
          board.center[2] +
            (side * board.size[2]) / 2 -
            (plate.center[2] + (side * plate.size[2]) / 2),
        ),
      ).toBeCloseTo(SCENE.margin.board, 9);
    }
  });

  it('stacks the slot-1 node above the slot-0 node, the racks side by side', () => {
    // Node 0 (slot 0) is below node 1 (slot 1) in rack 0; node 3 below node 2 in rack 1.
    expect(at(1, 0)[1] - at(0, 0)[1]).toBe(SCENE.storey);
    expect(at(2, 0)[1] - at(3, 0)[1]).toBe(SCENE.storey);
    expect(at(0, 0)[1]).toBe(at(3, 0)[1]);
    expect(at(3, 0)[0] - at(0, 0)[0]).toBe(SCENE.rackPitch);
    // The upper board is straight above the lower one, and the two racks do not touch.
    expect(scene.boards[1].center[0]).toBe(scene.boards[0].center[0]);
    expect(scene.boards[1].center[2]).toBe(scene.boards[0].center[2]);
    expect(scene.boards[3].center[0] - scene.boards[0].center[0]).toBeGreaterThan(
      scene.boards[0].size[0],
    );
  });

  it('draws every link as a polyline between its two ends', () => {
    for (const entry of links) {
      const points = linkPolyline3D(scene, entry);
      expect(points.length).toBeGreaterThanOrEqual(2);
      for (const point of points)
        for (const value of point) expect(Number.isFinite(value)).toBe(true);
      const [first, last] = [points[0], points.at(-1)!];
      if (entry.endKind === 'chip') {
        // A path between chips starts and ends on the outer edge of the two chip plates.
        for (const [point, chip] of [
          [first, entry.a],
          [last, entry.b],
        ] as const) {
          const plate = scene.chips[chip];
          const side = chip & 1 ? 1 : -1;
          expect(point[0]).toBeCloseTo(plate.center[0], 9);
          expect(point[2]).toBeCloseTo(plate.center[2] + (side * plate.size[2]) / 2, 9);
          expect(point[1]).toBeGreaterThan(top(plate));
          expect(point[1]).toBeLessThan(top(plate) + 0.1);
        }
      } else {
        // A link inside a chip or a tray line ends on NeuronCores of its two ends.
        const near = (point: Vec3) =>
          Math.min(...entry.cores.map((core) => distance(point, scene.cores[core])));
        expect(near(first)).toBeLessThan(2.2);
        expect(near(last)).toBeLessThan(2.2);
      }
    }
    expect(linkPolyline3D(scene, link('seng:0-1'))).toHaveLength(2);
    // Switched paths are curves.
    expect(linkPolyline3D(scene, link('plane-node:0-2')).length).toBeGreaterThan(4);
    expect(linkPolyline3D(scene, link('plane-rack:0-16')).length).toBeGreaterThan(4);
  });

  it('keeps every path between chips off the NeuronCores: it runs outside the long edges of the boards', () => {
    const between = links.filter((entry) => entry.endKind === 'chip');
    expect(between).toHaveLength(32 + 224 + 256);
    for (const entry of between) {
      const side = entry.a & 1 ? 1 : -1;
      const points = linkPolyline3D(scene, entry);
      const edge = scene.chips[entry.a].center[2] + (side * scene.chips[entry.a].size[2]) / 2;
      // Even chips at the back, odd chips at the front: no point comes back in over the chips.
      for (const point of points) expect(side * (point[2] - edge)).toBeGreaterThanOrEqual(-1e-9);
      // Between its ends the path is clear of the edge.
      for (const point of points.slice(1, -1))
        expect(side * (point[2] - edge)).toBeGreaterThan(0.1);
    }
  });

  it('runs a rack-to-rack cable along the board edge in a lane of its own', () => {
    const cables = links.filter((entry) => entry.class === 'cable');
    const lanes = new Map<string, number[]>();
    for (const entry of cables) {
      const points = linkPolyline3D(scene, entry);
      expect(points).toHaveLength(4);
      const [from, out, along, to] = points;
      const board = scene.boards[entry.a >> 4];
      const side = entry.a & 1 ? 1 : -1;
      // Out of the board at the chip, along the edge to the same chip of the other rack, and in.
      expect(out[0]).toBe(from[0]);
      expect(along[0]).toBe(to[0]);
      expect(out[2]).toBe(along[2]);
      expect(Math.abs(to[0] - from[0])).toBe(SCENE.rackPitch);
      expect(new Set(points.map((point) => point[1])).size).toBe(1);
      // The lane is outside the board.
      expect(side * (out[2] - board.center[2]) - board.size[2] / 2).toBeGreaterThan(0.5);
      // Cables that leave the same edge of the same level never share a lane.
      const key = `${side}:${from[1]}`;
      lanes.set(key, [...(lanes.get(key) ?? []), out[2]]);
    }
    expect(lanes.size).toBe(4);
    for (const used of lanes.values()) {
      expect(used).toHaveLength(8);
      expect(new Set(used.map((lane) => lane.toFixed(6))).size).toBe(8);
    }
  });

  it('bows even-chip paths out of the back of the board and odd-chip paths out of the front', () => {
    const reach = (id: string) => {
      const zs = linkPolyline3D(scene, link(id)).map((point) => point[2]);
      return [Math.min(...zs), Math.max(...zs)];
    };
    const board = scene.boards[0];
    const [back, front] = [
      board.center[2] - board.size[2] / 2,
      board.center[2] + board.size[2] / 2,
    ];
    expect(reach('plane-node:0-2')[0]).toBeLessThan(back);
    expect(reach('plane-node:1-3')[1]).toBeGreaterThan(front);
    expect(reach('plane-rack:0-16')[0]).toBeLessThan(back);
    expect(reach('plane-rack:1-17')[1]).toBeGreaterThan(front);
    // A longer span bows farther, so the paths of one edge do not lie on each other.
    expect(reach('plane-node:0-14')[0]).toBeLessThan(reach('plane-node:0-2')[0]);
  });

  it('joins a pair without a direct link by a raised chord', () => {
    const chord = pairChord3D(scene, 0, 139);
    expect(chord.length).toBeGreaterThan(8);
    expect(distance(chord[0], scene.cores[0])).toBeLessThan(1);
    expect(distance(chord.at(-1)!, scene.cores[139])).toBeLessThan(1);
    // On one level the chord rises over the NeuronCores between its ends.
    const level = pairChord3D(scene, 0, 100);
    expect(Math.max(...level.map((point) => point[1]))).toBeGreaterThan(scene.cores[0][1] + 1);
  });
});

/** What stands over these selected NeuronCores and chips of the UltraServer. */
const standsOver = (cores: number[], chips: number[]) => seeThrough(structure, { cores, chips });

describe('what stands over a selection', () => {
  // Rack 0 holds node 0 (slot 0) under node 1; rack 1 holds node 3 (slot 0) under node 2.
  // A node is 16 chips of 8 NeuronCores: chip 16 and NeuronCore 128 are the first of node 1.
  it('is the node above a selected component in the same rack', () => {
    expect(standsOver([], [5]).nodes).toEqual([1]);
    expect(standsOver([400], []).nodes).toEqual([2]);
    expect(standsOver([], [0, 48]).nodes).toEqual([1, 2]);
  });

  it('is nothing for a selection in a top node, or for none', () => {
    expect(standsOver([139], []).nodes).toEqual([]);
    expect(standsOver([], [32]).nodes).toEqual([]);
    expect(standsOver([], []).nodes).toEqual([]);
    expect(standsOver([], []).chip(16)).toBe(false);
    expect(standsOver([], []).core(128)).toBe(false);
  });

  it('takes every chip and NeuronCore of that node, and none of another', () => {
    const veil = standsOver([], [5]);
    for (let chip = 0; chip < 64; chip++) expect(veil.chip(chip)).toBe(chip >= 16 && chip < 32);
    for (let core = 0; core < 512; core++) expect(veil.core(core)).toBe(core >= 128 && core < 256);
  });

  it('keeps a selected chip of the node above solid, with its NeuronCores', () => {
    // Chip 2 of node 0 and chip 2 of node 1 (chip 18): node 1 stands over the first.
    const veil = standsOver([], [2, 18]);
    expect(veil.nodes).toEqual([1]);
    expect(veil.chip(18)).toBe(false);
    for (let core = 144; core < 152; core++) expect(veil.core(core)).toBe(false);
    expect(veil.chip(17)).toBe(true);
    expect(veil.core(143)).toBe(true);
    expect(veil.core(152)).toBe(true);
  });

  it('keeps a selected NeuronCore of the node above solid, and no more of its chip', () => {
    // NeuronCore 0 of node 0 and NeuronCore 139 of node 1 (chip 17).
    const veil = standsOver([0, 139], []);
    expect(veil.nodes).toEqual([1]);
    expect(veil.core(139)).toBe(false);
    expect(veil.core(138)).toBe(true);
    expect(veil.chip(17)).toBe(true);
  });
});

describe('picking a thin line with a ray', () => {
  it('measures the distance from a ray to a segment', () => {
    const hit = raySegmentDistance([0, 0, 10], [0, 0, -1], [-1, 0, 0], [1, 0, 0]);
    expect(hit.distance).toBeCloseTo(0, 9);
    expect(hit.along).toBeCloseTo(10, 9);
    // A ray that passes half a unit above the segment.
    expect(
      raySegmentDistance([0, 0.5, 10], [0, 0, -1], [-1, 0, 0], [1, 0, 0]).distance,
    ).toBeCloseTo(0.5, 9);
    // Beyond the end of the segment the nearest point is its end.
    expect(raySegmentDistance([3, 0, 10], [0, 0, -1], [-1, 0, 0], [1, 0, 0]).distance).toBeCloseTo(
      2,
      9,
    );
    // A segment behind the eye is measured from the eye, not along the backwards ray.
    const behind = raySegmentDistance([0, 0, 10], [0, 0, -1], [-1, 0, 20], [1, 0, 20]);
    expect(behind.along).toBe(0);
    expect(behind.distance).toBeCloseTo(10, 9);
  });

  it('picks the nearest line within a tolerance that grows with depth', () => {
    // Two segments: owner 0 at depth 10 on the axis, owner 1 at depth 10 but 0.3 above it.
    const segments = [-1, 0, 0, 1, 0, 0, -1, 0.3, 0, 1, 0.3, 0];
    const owners = [0, 1];
    const origin: Vec3 = [0, 0.1, 10];
    const direction: Vec3 = [0, 0, -1];
    expect(pickSegment(origin, direction, segments, owners, 0.05)).toEqual({ owner: 0, along: 10 });
    // A hidden class is skipped, so the pointer falls through to the line behind it.
    expect(pickSegment(origin, direction, segments, owners, 0.05, (owner) => owner === 0)).toEqual({
      owner: 1,
      along: 10,
    });
    // With a tight tolerance nothing is close enough.
    expect(pickSegment(origin, direction, segments, owners, 0.005)).toBeNull();
    expect(pickSegment(origin, direction, [], [], 0.05)).toBeNull();
  });
});

describe('2D schematic layout', () => {
  it('places 512 NeuronCores, 64 chips and 32 trays inside the drawing', () => {
    expect(flat.cores).toHaveLength(512);
    expect(flat.chips).toHaveLength(64);
    expect(flat.trays).toHaveLength(32);
    expect(flat.labels).toHaveLength(6);
    expect(new Set(flat.cores.map((position) => position.join(','))).size).toBe(512);
    for (const [x, y] of flat.cores) {
      expect(x).toBeGreaterThan(0);
      expect(x + SCHEMATIC.core).toBeLessThan(flat.width);
      expect(y).toBeGreaterThan(0);
      expect(y + SCHEMATIC.core).toBeLessThan(flat.height);
    }
    for (let chip = 0; chip < 64; chip++) {
      const box = flat.chips[chip];
      for (let core = 0; core < 8; core++) {
        const [x, y] = flat.cores[8 * chip + core];
        expect(x).toBeGreaterThanOrEqual(box.x);
        expect(x + SCHEMATIC.core).toBeLessThanOrEqual(box.x + box.width);
        expect(y).toBeGreaterThanOrEqual(box.y);
        expect(y + SCHEMATIC.core).toBeLessThanOrEqual(box.y + box.height);
      }
    }
  });

  it('is the front view of the rack as it is built: sixteen trays one above another, two racks side by side', () => {
    // The two chips of a tray are side by side, the even one on the left.
    for (let tray = 0; tray < 8; tray++) {
      expect(flat.cores[coreId(0, 2 * tray + 1, 0)][0]).toBeGreaterThan(
        flat.cores[coreId(0, 2 * tray, 0)][0],
      );
      expect(flat.cores[coreId(0, 2 * tray + 1, 0)][1]).toBe(flat.cores[coreId(0, 2 * tray, 0)][1]);
    }
    // Up in the rack is up on the page: node 1 (slot 1) is drawn above node 0.
    const upper = flat.cores[coreId(1, 14, 0)][1];
    const lower = flat.cores[coreId(0, 0, 0)][1];
    expect(upper).toBeLessThan(lower);
    expect(flat.cores[coreId(3, 0, 0)][0] - flat.cores[coreId(0, 0, 0)][0]).toBe(
      SCHEMATIC.rackPitch,
    );
  });

  it('draws every link as one path inside the drawing', () => {
    for (const entry of links) {
      const path = linkPath2D(flat, entry);
      expect(path).toMatch(/^M-?[\d.]+ -?[\d.]+[LQVH]/u);
      expect(path).not.toContain('NaN');
      const numbers = path.match(/-?\d+(?:\.\d+)?/gu)!.map(Number);
      // A curve's control point may lie outside the drawing; the curve itself, which reaches
      // half-way to it, may not.
      const xs = path.includes('Q')
        ? [numbers[0], 0.25 * numbers[0] + 0.5 * numbers[2] + 0.25 * numbers[4], numbers[4]]
        : numbers;
      for (const value of xs) {
        expect(value).toBeGreaterThanOrEqual(0);
        expect(value).toBeLessThanOrEqual(Math.max(flat.width, flat.height));
      }
    }
    // NC0 and NC1 of chip 0, node 0: the bottom tray of rack 0, centres 12 units apart.
    expect(linkPath2D(flat, link('seng:0-1'))).toBe('M122 532L134 532');
    // A switched path is a curve; a cable is a stepped lane between the racks.
    expect(linkPath2D(flat, link('plane-node:0-2'))).toContain('Q');
    expect(linkPath2D(flat, link('cable:0-48'))).toMatch(/^M[\d.]+ [\d.]+V[\d.]+H[\d.]+V[\d.]+$/u);
  });

  it('joins a pair without a direct link by a bowed chord', () => {
    const chord = pairChord2D(flat, 0, 139);
    expect(chord).toMatch(/^M[\d.]+ [\d.]+Q[\d.]+ [\d.]+ [\d.]+ [\d.]+$/u);
    expect(pairChord2D(flat, 139, 0)).not.toBe(chord);
  });
});
