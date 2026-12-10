import { describe, expect, it } from 'bun:test';

import { HW_REGISTRY } from '@semianalysisai/inferencex-constants';

import { buildLadder, decodeLadderHardware, LADDER_HARDWARE, loadSweep } from './ladder';

describe('buildLadder', () => {
  it('keeps the Bianca board together at the start of an NVL72 ladder', () => {
    const ladder = buildLadder('gb200', 700)!;
    const categories = ladder.segments.map((segment) => segment.category);
    expect(categories.slice(0, 3)).toEqual(['gpu', 'cpu', 'memory']);
    expect(ladder.board?.categories).toEqual(['gpu', 'cpu', 'memory']);
    const boardWatts = ladder.segments.slice(0, 3).reduce((sum, segment) => sum + segment.watts, 0);
    expect(ladder.board?.watts).toBeCloseTo(boardWatts, 9);
    const rest = ladder.segments.slice(3).map((segment) => segment.watts);
    expect(rest).toEqual(rest.toSorted((a, b) => b - a));
  });

  it('leaves eight-GPU chassis without a board and sorts every modeled part by size', () => {
    for (const hardware of ['b200', 'mi355x'] as const) {
      const ladder = buildLadder(hardware, 700)!;
      expect(ladder.board).toBeNull();
      const modeled = ladder.segments.slice(1).map((segment) => segment.watts);
      expect(modeled).toEqual(modeled.toSorted((a, b) => b - a));
    }
  });

  it('builds a ladder and a load sweep for every chip the hero offers', () => {
    for (const hardware of LADDER_HARDWARE) {
      const ladder = buildLadder(hardware, HW_REGISTRY[hardware].tdp! * 0.6);
      expect(ladder, hardware).not.toBeNull();
      expect(ladder!.itWatts).toBeGreaterThan(ladder!.gpuWatts);
      expect(ladder!.facilityWatts).toBeGreaterThan(ladder!.itWatts);
      expect(ladder!.allInWatts).toBe(HW_REGISTRY[hardware].power! * 1000);
      expect(loadSweep(hardware).tracks.length).toBeGreaterThan(1);
      expect(decodeLadderHardware(hardware)).toBe(hardware);
    }
  });

  it('gives both NVL72 racks the Bianca board and no HGX or AMD chassis one', () => {
    for (const hardware of LADDER_HARDWARE) {
      const rack = hardware === 'gb200' || hardware === 'gb300';
      expect(buildLadder(hardware, 700)!.board !== null, hardware).toBe(rack);
    }
  });
});
