import { describe, expect, it } from 'bun:test';

import type { InferenceSeriesEntry } from '@/lib/views-api/series';

import { buildInferencePngLines, topologyKeyParallelism } from './inference-png';

const SINGLE = 'Single|GPU=8|DP=?|TP=8|EP=1|PP=?|DCP=?|PCP=?|DPA=0|offload=off';

function entry(
  label: string,
  points: { x: number; y: number; concurrency: number; frontier?: boolean; runId?: number }[],
): InferenceSeriesEntry {
  return {
    hwKey: 'h200_trt',
    gpu: 'h200',
    framework: 'trt',
    specMethod: 'none',
    label,
    deployment: 'single-node',
    kvOffload: false,
    bestPerSku: true,
    points: points.map((point) => ({
      id: null,
      precision: 'fp8',
      tp: 8,
      date: '2026-03-01',
      bestPerSku: true,
      metrics: {},
      topologyKey: SINGLE,
      frontier: true,
      ...point,
    })),
  };
}

describe('topologyKeyParallelism', () => {
  it.each([
    [SINGLE, 'TP8'],
    ['Multi|GPU=8|DP=?|TP=8|EP=8|PP=?|DCP=?|PCP=?|DPA=1|offload=dram', 'DEP8'],
    ['Single|GPU=4|DP=2|TP=2|EP=1|PP=?|DCP=?|PCP=?|DPA=0|offload=off', 'TP2/DP2'],
    [
      'PD|GPU=8|DP=?|TP=2|EP=1|PP=?|DCP=?|PCP=?|DPA=0|P-GPU=4|D-GPU=4|P-workers=1|D-workers=2' +
        '|P-TP=4|P-EP=1|P-PP=?|P-DCP=?|P-PCP=?|P-DPA=0|offload=off',
      '1xTP4+2xTP2',
    ],
  ])('labels %s as %s', (key, label) => {
    expect(topologyKeyParallelism(key)).toBe(label);
  });
});

describe('buildInferencePngLines', () => {
  it('draws one line per series per scope, sorted by x, for official, compared and unofficial runs', () => {
    const lines = buildInferencePngLines([
      {
        source: 'official',
        series: [
          entry('H200 (TRTLLM)', [
            { x: 40, y: 200, concurrency: 16, frontier: false },
            { x: 12.5, y: 450.5, concurrency: 64 },
          ]),
          entry('B200 (vLLM)', [{ x: 5, y: 6, concurrency: 2, runId: 555 }]),
          entry('Empty', []),
        ],
      },
      {
        source: '2026-03-01~r777',
        series: [entry('H200 (TRTLLM)', [{ x: 1, y: 2, concurrency: 4 }])],
      },
      {
        source: 'https://github.com/org/repo/actions/runs/888',
        series: [entry('H200 (TRTLLM)', [{ x: 3, y: 4, concurrency: 8 }])],
      },
    ]);

    expect(lines.map((line) => line.label)).toEqual([
      'H200 (TRTLLM) · official',
      'B200 (vLLM) · official run 555',
      'H200 (TRTLLM) · run 777',
      'H200 (TRTLLM) · run 888',
    ]);
    expect(lines[0].points).toEqual([
      { x: 12.5, y: 450.5, label: 'c64 TP8', frontier: true },
      { x: 40, y: 200, label: 'c16 TP8', frontier: false },
    ]);
  });
});
