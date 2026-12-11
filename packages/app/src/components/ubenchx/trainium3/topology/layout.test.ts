import { describe, expect, it } from 'bun:test';

import {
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
  trayColumn,
  type Vec3,
} from './layout';
import { TOPOLOGY_STRUCTURE, topologyLinks } from './measure';
import { coreId, coreInfo } from './structure';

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

describe('3D scene layout', () => {
  it('places 512 NeuronCores, 64 chips, 32 trays and 6 labels', () => {
    expect(scene.cores).toHaveLength(512);
    expect(scene.chips).toHaveLength(64);
    expect(scene.trays).toHaveLength(32);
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

  it('keeps NeuronCores apart and inside their chip', () => {
    for (let chip = 0; chip < 64; chip++) {
      const box = scene.chips[chip];
      for (let core = 0; core < 8; core++) {
        const position = scene.cores[8 * chip + core];
        expect(Math.abs(position[0] - box.center[0])).toBeLessThan(box.size[0] / 2);
        expect(Math.abs(position[2] - box.center[2])).toBeLessThan(box.size[2] / 2);
        expect(position[1]).toBeGreaterThan(box.center[1]);
      }
    }
    // The two NeuronCores of an SEngine are one unit apart, more than a NeuronCore is wide.
    expect(distance(scene.cores[0], scene.cores[1])).toBeCloseTo(1, 9);
    expect(SCENE.core).toBeLessThan(1);
  });

  it('stacks the slot-1 node above the slot-0 node, the racks side by side', () => {
    // Node 0 (slot 0) is below node 1 (slot 1) in rack 0; node 3 below node 2 in rack 1.
    expect(at(1, 0)[1]).toBeGreaterThan(at(0, 15)[1]);
    expect(at(2, 0)[1]).toBeGreaterThan(at(3, 15)[1]);
    expect(at(0, 0)[1]).toBe(at(3, 0)[1]);
    expect(at(3, 0)[0] - at(0, 0)[0]).toBe(SCENE.rackPitch);
    // The gap between the two nodes of a rack is where the switch trays would be.
    expect(at(1, 0)[1] - at(0, 14)[1]).toBeCloseTo(SCENE.trayPitch + SCENE.nodeGap, 9);
    // The two chips of a tray share a level; trays of a node are one pitch apart.
    expect(at(0, 1)[1]).toBe(at(0, 0)[1]);
    expect(at(0, 2)[1] - at(0, 0)[1]).toBeCloseTo(SCENE.trayPitch, 9);
  });

  it('draws every link as a polyline between its two ends', () => {
    for (const entry of links) {
      const points = linkPolyline3D(scene, entry);
      expect(points.length).toBeGreaterThanOrEqual(2);
      for (const point of points)
        for (const value of point) expect(Number.isFinite(value)).toBe(true);
      const [first, last] = [points[0], points.at(-1)!];
      if (entry.endKind === 'chip') {
        expect(distance(first, scene.chips[entry.a].center)).toBeLessThan(7);
        expect(distance(last, scene.chips[entry.b].center)).toBeLessThan(7);
      } else {
        // A link inside a chip or a tray line ends on NeuronCores of its two ends.
        const near = (point: Vec3) =>
          Math.min(...entry.cores.map((core) => distance(point, scene.cores[core])));
        expect(near(first)).toBeLessThan(2.2);
        expect(near(last)).toBeLessThan(2.2);
      }
    }
    expect(linkPolyline3D(scene, link('seng:0-1'))).toHaveLength(2);
    // Switched paths and cables are curves; cables run behind the racks.
    const plane = linkPolyline3D(scene, link('plane-node:0-2'));
    expect(plane.length).toBeGreaterThan(4);
    const cable = linkPolyline3D(scene, link('cable:0-48'));
    expect(Math.min(...cable.map((point) => point[2]))).toBeLessThan(-1);
  });

  it('bows even-chip paths out of one side of the rack and odd-chip paths out of the other', () => {
    const outermost = (id: string) => {
      const xs = linkPolyline3D(scene, link(id)).map((point) => point[0]);
      return [Math.min(...xs), Math.max(...xs)];
    };
    const rackLeft = scene.cores[0][0];
    const rackRight = scene.cores[coreId(0, 1, 0)][0];
    expect(outermost('plane-node:0-2')[0]).toBeLessThan(rackLeft);
    expect(outermost('plane-node:1-3')[1]).toBeGreaterThan(rackRight);
  });

  it('joins a pair without a direct link by a raised chord', () => {
    const chord = pairChord3D(scene, 0, 139);
    expect(chord.length).toBeGreaterThan(8);
    expect(distance(chord[0], scene.cores[0])).toBeLessThan(1);
    expect(distance(chord.at(-1)!, scene.cores[139])).toBeLessThan(1);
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

  it('is the front view of the 3D arrangement', () => {
    for (let core = 0; core < 512; core += 37) {
      const info = coreInfo(structure, core);
      const other = coreId(info.node, info.chip, info.core ^ 1);
      // Left and right agree between the two drawings; up in the scene is up on the page.
      expect(Math.sign(flat.cores[other][0] - flat.cores[core][0])).toBe(
        Math.sign(scene.cores[other][0] - scene.cores[core][0]),
      );
    }
    const top = flat.cores[coreId(1, 14, 0)][1];
    const bottom = flat.cores[coreId(0, 0, 0)][1];
    expect(top).toBeLessThan(bottom);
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
