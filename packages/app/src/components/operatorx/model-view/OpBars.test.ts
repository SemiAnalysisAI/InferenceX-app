import type { ComparisonOp, ComparisonView } from '@semianalysisai/inferencex-db/operatorx/compare';
import { expect, it } from 'bun:test';

import { metricById } from '../compare/metrics';
import { buildModel } from '../compare/model';

import { casesBySize, gpuSweep, gpuValues, sizeBin } from './OpBars';

interface Shape {
  x: number;
  shape: string;
  dims?: Record<string, number>;
}

const gemm = (m: number, n: number, k: number): Shape => ({
  x: m,
  shape: `${m}×${n}×${k}`,
  dims: { m, n, k },
});

const none = () => {};

function modelOf(op: ComparisonOp, shapes: Shape[], latencyUs: Record<string, (number | null)[]>) {
  const hardware = Object.keys(latencyUs);
  const view = {
    op,
    cases: shapes.map((s) => ({ dims: {}, ...s })),
    measurements: Object.fromEntries(
      Object.entries(latencyUs).map(([hw, us]) => [
        hw,
        { status: us.map((v) => (v === null ? null : 'ok')), latencyUs: us },
      ]),
    ),
  } as unknown as ComparisonView;
  return buildModel(
    view,
    metricById('latency'),
    { hardware, available: hardware, toggle: none, remove: none, reset: none },
    {},
    null,
    { inspect: none, preview: none },
  );
}

const compared = (model: ReturnType<typeof modelOf>) =>
  casesBySize(
    model,
    model.view.cases.map((_, i) => i),
  );
const latencies = (model: ReturnType<typeof modelOf>, tokens: number) =>
  Object.fromEntries(
    gpuValues(model, compared(model).get(sizeBin(tokens))!).map((v) => [v.hardware, v.value]),
  );

it('stays on one shard size across token counts and takes the next where it has no results', () => {
  // DeepSeek-R1 kv_b_proj: the H100 only ran the tensor-parallel shard
  const model = modelOf(
    'gemm',
    [
      gemm(128, 32768, 512),
      gemm(128, 4096, 512),
      gemm(256, 32768, 512),
      gemm(256, 4096, 512),
      gemm(512, 32768, 512),
    ],
    { b200: [16.4, 12.3, 24.6, 13.3, 43.8], h100: [null, 11.5, null, 14.2, null] },
  );
  const bySize = compared(model);
  expect([...bySize.values()].map((s) => s.shard)).toEqual([
    'N=4096 K=512',
    'N=4096 K=512',
    'N=32768 K=512',
  ]);
  expect(gpuSweep(model, bySize)).toEqual([
    {
      hardware: 'b200',
      points: [
        expect.objectContaining({ bin: sizeBin(128), value: 12.3 }),
        expect.objectContaining({ bin: sizeBin(256), value: 13.3 }),
        expect.objectContaining({ bin: sizeBin(512), value: 43.8 }),
      ],
    },
    {
      hardware: 'h100',
      points: [
        expect.objectContaining({ bin: sizeBin(128), value: 11.5 }),
        expect.objectContaining({ bin: sizeBin(256), value: 14.2 }),
      ],
    },
  ] as never);
});

it('takes the largest shard size when all have the same results', () => {
  const model = modelOf('gemm', [gemm(128, 3072, 1536), gemm(128, 3072, 6144)], {
    b200: [8, 21],
    h100: [9, 27],
  });
  expect(latencies(model, 128)).toEqual({ b200: 21, h100: 27 });
});

it('matches a shape across number formats when the GPUs share no case', () => {
  // MiniMax-M3 MoE: the B300 runs NVFP4 only, the MI355X MXFP4 only
  const shape = 'T=128 H=6144 E=128/top4 I=3072';
  const model = modelOf(
    'moe',
    [
      { x: 128, shape },
      { x: 128, shape },
    ],
    { b300: [631, null], mi355x: [null, 814] },
  );
  expect(latencies(model, 128)).toEqual({ b300: 631, mi355x: 814 });
});

it('prefers cases every GPU ran over others of the same shape', () => {
  const shape = 'V4 attention ÷1 · 64×q1 ctx1024';
  const model = modelOf(
    'attention',
    [
      { x: 64, shape },
      { x: 64, shape },
      { x: 64, shape: 'V4 attention ÷1 · 64×q1 ctx16384' },
    ],
    { b200: [100, 300, 900], h100: [120, null, null] },
  );
  expect(latencies(model, 64)).toEqual({ b200: 100, h100: 120 });
});

it('leaves out the GPU that shares no shape with the others', () => {
  const model = modelOf(
    'gemm',
    [gemm(120, 7168, 768), gemm(128, 7168, 768), gemm(134, 7168, 768)],
    {
      b200: [11, 12, 13],
      h100: [null, 14, 15],
      ascend950pr: [10, null, null],
    },
  );
  expect(latencies(model, 128)).toEqual({ b200: 12.5, h100: 14.5 });
});
