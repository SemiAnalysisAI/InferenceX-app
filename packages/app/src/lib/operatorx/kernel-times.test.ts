import { expect, it } from 'bun:test';
import type { OperatorXTimeline } from '@semianalysisai/inferencex-db/operatorx/timeline';

import { kernelTimes } from './kernel-times';

const kernel = (name: number, usPerCall: number) =>
  ({ name, usPerCall, countPerCall: 1 }) as OperatorXTimeline['kernels'][number];
/** Kernel 0 replays 2 + 1 µs on rank 0 but averages 30 µs over every replay. */
const timeline = (over: Partial<OperatorXTimeline>) =>
  ({
    names: ['gemm', 'all_reduce', 'idle'],
    events: [
      [0, 0, 0, 2],
      [1, 0, 2, 1],
      [0, 0, 3, 1],
    ],
    kernels: [kernel(0, 30), kernel(1, 10), kernel(2, 0)],
    truncated: false,
    ranks: null,
    ...over,
  }) as OperatorXTimeline;
const ranks = { world: 8, latencyUsMin: 1, skewUs: 0, latencyUs: [1] };

it('reads a split case off the replay, 0 for a kernel it never ran', () => {
  expect(kernelTimes(timeline({ ranks }))).toEqual([
    { name: 0, usPerCall: 3, share: 0.75 },
    { name: 1, usPerCall: 1, share: 0.25 },
    { name: 2, usPerCall: 0, share: 0 },
  ]);
});

it('uses the profile average on one device or when the trace is truncated', () => {
  const average = [
    { name: 0, usPerCall: 30, share: 0.75 },
    { name: 1, usPerCall: 10, share: 0.25 },
    { name: 2, usPerCall: 0, share: 0 },
  ];
  expect(kernelTimes(timeline({}))).toEqual(average);
  expect(kernelTimes(timeline({ ranks, truncated: true }))).toEqual(average);
});

it('has no share when no kernel took time', () => {
  expect(kernelTimes(timeline({ kernels: [kernel(0, 0)] }))).toEqual([
    { name: 0, usPerCall: 0, share: null },
  ]);
});
