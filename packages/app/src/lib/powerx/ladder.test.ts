import { describe, expect, it } from 'bun:test';

import { HW_REGISTRY } from '@semianalysisai/inferencex-constants';

import { create_power_model } from '@/lib/power/power_model';
import type { PowerComponentBreakdown } from '@/lib/power/power_model/base';

import { buildLadder, decodeLadderHardware, LADDER_HARDWARE, loadSweep } from './ladder';

/** Watts per GPU of one Bianca board as the pinned model's own board node reports it. */
function modelBoardWattsPerGpu(hardware: 'gb200' | 'gb300', gpuWatts: number): number {
  const estimate = create_power_model({
    system: `${hardware}-nvl72`,
    workload_state: 'agentic',
    using_scale_out: false,
  }).estimate_breakdown(gpuWatts);
  const boards: PowerComponentBreakdown[] = [];
  const visit = (node: PowerComponentBreakdown) => {
    if (node.name.endsWith('BiancaBoard')) boards.push(node);
    else node.children.forEach(visit);
  };
  estimate.components.forEach(visit);
  return boards[0].power_w / boards[0].quantity / 2;
}

describe('buildLadder', () => {
  it('keeps the Bianca board together at the start of an NVL72 ladder at the model board power', () => {
    for (const hardware of ['gb200', 'gb300'] as const) {
      const ladder = buildLadder(hardware, 700)!;
      const categories = ladder.segments.map((segment) => segment.category);
      expect(categories.slice(0, 4)).toEqual(['gpu', 'cpu', 'memory', 'other']);
      expect(ladder.board?.categories).toEqual(['gpu', 'cpu', 'memory', 'other']);
      expect(ladder.board?.watts).toBeCloseTo(modelBoardWattsPerGpu(hardware, 700), 9);
      const rest = ladder.segments.slice(4).map((segment) => segment.watts);
      expect(rest).toEqual(rest.toSorted((a, b) => b - a));
    }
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
