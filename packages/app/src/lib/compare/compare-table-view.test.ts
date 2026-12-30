import { describe, expect, it } from 'bun:test';

import { buildGpuGroups } from '@/components/calculator/throughput-data';
import type { GPUDataPoint } from '@/components/calculator/types';
import type { BenchmarkRow } from '@/lib/api/api';
import { Scenario } from '@/lib/catalog/data-mappings';
import {
  type CompareTableData,
  type CompareTableViewInput,
  compareTableDataFromPoints,
  fmtCost,
  pinTablePrecisions,
  resolveCompareTableView,
  resultAtTarget,
  splitPointsByGpu,
  splitPointsByPrecision,
  splitPointsBySpecMethod,
} from '@/lib/compare/compare-table-view';

function makePoint(interactivity: number, throughput: number): GPUDataPoint {
  return {
    hwKey: 'h100',
    interactivity,
    throughput,
    outputThroughput: throughput,
    inputThroughput: 0,
    concurrency: 64,
    tp: 8,
    precision: 'fp8',
    costh: 1.5,
    costr: 1.2,
    costhi: 0.8,
    costri: 0.6,
    costhOutput: 2.2,
    costrOutput: 1.8,
    tpPerMw: 1200,
    inputTpPerMw: 300,
    outputTpPerMw: 1100,
  };
}

const seriesPoint = (hwKey: string, precision: string) => ({
  ...makePoint(20, 100),
  hwKey,
  precision,
});

describe('splitting points into sides', () => {
  it('pools engines per chip without matching chips that share a prefix', () => {
    const points = [
      seriesPoint('gb200_vllm', 'fp4'),
      seriesPoint('gb200_sglang', 'fp8'),
      seriesPoint('gb200', 'fp4'),
      seriesPoint('gb2000_vllm', 'fp4'),
      seriesPoint('h100_vllm', 'fp4'),
    ];
    const { pointsA, pointsB } = splitPointsByGpu(points, 'gb200', 'h100');
    expect(pointsA).toEqual(points.slice(0, 3));
    expect(pointsB).toEqual([points[4]]);
  });

  it('separates two precisions on one chip', () => {
    const points = [
      seriesPoint('b200_vllm', 'fp4'),
      seriesPoint('b200_sglang', 'fp8'),
      seriesPoint('b200_vllm', 'bf16'),
      seriesPoint('h100_vllm', 'fp4'),
    ];
    const { pointsA, pointsB } = splitPointsByPrecision(points, 'b200', 'fp4', 'fp8');
    expect(pointsA).toEqual([points[0]]);
    expect(pointsB).toEqual([points[1]]);
  });
});

describe('fmtCost', () => {
  it('does not print a price for a chip without a published rate', () => {
    expect(fmtCost(0)).toBe('N/A');
  });

  it('keeps costs below a cent apart', () => {
    expect(fmtCost(0.00038)).toBe('$0.00038');
    expect(fmtCost(0.0014)).toBe('$0.0014');
    expect(fmtCost(0.25)).toBe('$0.25');
  });
});

function agenticRun(overrides: Partial<BenchmarkRow>): BenchmarkRow {
  return {
    hardware: 'b200',
    framework: 'dynamo-vllm',
    model: 'kimik3',
    precision: 'fp4',
    spec_method: 'none',
    disagg: false,
    benchmark_type: 'agentic_traces',
    isl: null,
    osl: null,
    conc: 16,
    metrics: { tput_per_gpu: 100, p90_itl: 0.1 },
    ...overrides,
  } as BenchmarkRow;
}

describe('splitPointsBySpecMethod', () => {
  it('separates AgentX runs that share one series', () => {
    const withMethod = agenticRun({ spec_method: 'mtp' });
    const without = agenticRun({});
    const { grouped } = buildGpuGroups(
      [withMethod, without, agenticRun({ precision: 'fp8' }), agenticRun({ hardware: 'b300' })],
      {
        sequence: Scenario.AgenticTraces,
        precisions: ['fp4', 'fp8'],
        classify: (hwKey) => ({ key: hwKey, meta: { hwKey } }),
      },
    );
    expect(grouped['b200_dynamo-vllm']).toHaveLength(3);

    const { pointsA, pointsB } = splitPointsBySpecMethod(
      Object.values(grouped).flat(),
      'b200',
      'fp4',
      'mtp',
    );
    expect(pointsA.map((point) => point.sourceRow)).toEqual([withMethod]);
    expect(pointsB.map((point) => point.sourceRow)).toEqual([without]);
  });
});

describe('pinTablePrecisions', () => {
  it('keeps only the pinned precision when the controls include it', () => {
    expect(pinTablePrecisions(['fp8', 'fp4'], 'fp8')).toEqual(['fp8']);
  });

  it('keeps the control precisions when the pinned one is deselected or absent', () => {
    expect(pinTablePrecisions(['fp4'], 'fp8')).toEqual(['fp4']);
    expect(pinTablePrecisions(['fp8', 'fp4'], null)).toEqual(['fp8', 'fp4']);
  });
});

const CLIENT_A = [makePoint(40, 900), makePoint(60, 700), makePoint(80, 500)];
const CLIENT_B = [makePoint(50, 800), makePoint(70, 600), makePoint(90, 400)];

const SSR_TABLE: CompareTableData = {
  defaultTargets: [13, 15, 18],
  ssrRows: [13, 15, 18].map((target) => ({ target, a: null, b: null })),
  interactivityRange: { min: 10, max: 20 },
};

function input(overrides: Partial<CompareTableViewInput> = {}): CompareTableViewInput {
  return {
    ssrTableData: SSR_TABLE,
    ssrScenario: '1k1k',
    ssrModel: 'dsr1',
    ssrPrecisions: ['fp8'],
    selectedScenario: '1k1k',
    effectiveScenario: '1k1k',
    scenarioResolved: true,
    selectedModel: 'dsr1',
    selectedPrecisions: ['fp8'],
    effectivePrecisions: ['fp8'],
    latestRun: true,
    pointsA: [],
    pointsB: [],
    clientInteractivityRange: null,
    loading: false,
    error: null,
    ...overrides,
  };
}

const line = (hwKey: string, precision: string, runs: [number, number][]) =>
  runs.map(([interactivity, throughput]) => ({
    ...makePoint(interactivity, throughput),
    hwKey,
    precision,
  }));

describe('resultAtTarget', () => {
  // DeepSeek V4 Pro on Vera Rubin NVL72, AgentX, where the TRT-LLM runs lie between those of Dynamo.
  const dynamo = line('vr200_dynamo-trt', 'fp4', [
    [214.6, 48_385],
    [229.9, 12_002],
    [309.6, 1385],
  ]);
  const trt = line('vr200_trt', 'fp4', [
    [202.8, 21_505],
    [232, 5731],
    [276.2, 1372],
  ]);

  it('reads the best engine off its own line, whatever another engine measured in between', () => {
    const alone = resultAtTarget(dynamo, 243);
    expect(alone?.value).toBeGreaterThan(8900);
    for (const points of [
      [...dynamo, ...trt],
      [...trt, ...dynamo],
    ]) {
      expect(resultAtTarget(points, 243)).toEqual(alone);
    }
  });

  it('moves on to the engine that still reaches the target', () => {
    const faster = line('vr200_sglang', 'fp4', [
      [150, 900],
      [320, 700],
    ]);
    const points = [...dynamo, ...faster];
    expect(resultAtTarget(points, 243)?.hwKey).toBe('vr200_dynamo-trt');
    expect(resultAtTarget(points, 320)?.hwKey).toBe('vr200_sglang');
    expect(resultAtTarget(points, 321)).toBeNull();
  });

  it('names the precision whose line it read', () => {
    const fp8 = line('vr200_dynamo-trt', 'fp8', [
      [200, 9000],
      [300, 5000],
    ]);
    const points = [...fp8, ...dynamo];
    expect(resultAtTarget(points, 220)?.precision).toBe('fp4');
    expect(resultAtTarget(points, 295)).toEqual(resultAtTarget(fp8, 295));
  });
});

describe('compareTableDataFromPoints', () => {
  it('places targets across the overlap of both sides', () => {
    const data = compareTableDataFromPoints(CLIENT_A, CLIENT_B);
    expect(data.interactivityRange).toEqual({ min: 50, max: 80 });
    expect(data.defaultTargets).toEqual([58, 65, 73]);
    expect(data.ssrRows.every((row) => row.a !== null && row.b !== null)).toBe(true);
  });

  it('compares sides without a common speed at the top speed of the slower one', () => {
    const slow = [makePoint(2, 90), makePoint(5.5, 70)];
    const fast = [makePoint(9, 10_000), makePoint(186, 900)];
    const data = compareTableDataFromPoints(slow, fast);
    expect(data.interactivityRange).toEqual({ min: 2, max: 186 });
    expect(data.defaultTargets).toEqual([6, 66, 126]);
    expect(data.ssrRows.map((row) => row.a?.value ?? null)).toEqual([70, null, null]);
    expect(data.ssrRows.every((row) => row.b !== null)).toBe(true);
  });

  it('keeps the only run of a side whose speed rounds up to the target', () => {
    const data = compareTableDataFromPoints([makePoint(28.6, 700)], []);
    expect(data.ssrRows.map((row) => [row.target, row.a?.value])).toEqual([[29, 700]]);
  });

  it('returns no targets without points', () => {
    expect(compareTableDataFromPoints([], []).defaultTargets).toEqual([]);
  });
});

describe('resolveCompareTableView', () => {
  it('shows the server table while the client selects the server sequence', () => {
    const view = resolveCompareTableView(
      input({ pointsA: CLIENT_A, clientInteractivityRange: { min: 40, max: 90 } }),
    );
    expect(view).toMatchObject({
      status: 'table',
      key: 'ssr',
      data: SSR_TABLE,
      interactivityRange: { min: 40, max: 90 },
      pointsA: CLIENT_A,
    });
  });

  it('keeps the server table during hydration, before availability resolves', () => {
    const view = resolveCompareTableView(
      input({
        effectiveScenario: '8k1k',
        scenarioResolved: false,
        pointsA: CLIENT_A,
        clientInteractivityRange: { min: 40, max: 90 },
      }),
    );
    // Rows fetched for the app default sequence must not fill the server table.
    expect(view).toMatchObject({
      status: 'table',
      key: 'ssr',
      interactivityRange: SSR_TABLE.interactivityRange,
      pointsA: [],
      pointsB: [],
    });
  });

  it('shows the server empty state only for the server sequence', () => {
    const empty = { defaultTargets: [], ssrRows: [], interactivityRange: { min: 0, max: 100 } };
    expect(resolveCompareTableView(input({ ssrTableData: empty })).status).toBe('ssr-empty');
    expect(
      resolveCompareTableView(
        input({
          ssrTableData: empty,
          selectedScenario: '8k1k',
          effectiveScenario: '8k1k',
          pointsA: CLIENT_A,
          pointsB: CLIENT_B,
        }),
      ),
    ).toMatchObject({ status: 'table', key: 'client:dsr1:8k1k:fp8' });
  });

  it('shows loading instead of server cells while a shared sequence is pending', () => {
    expect(
      resolveCompareTableView(
        input({ selectedScenario: '8k1k', effectiveScenario: '8k1k', scenarioResolved: false }),
      ).status,
    ).toBe('loading');
    expect(
      resolveCompareTableView(
        input({ selectedScenario: '8k1k', effectiveScenario: '8k1k', loading: true }),
      ).status,
    ).toBe('loading');
  });

  it('shows the error state when the selected sequence fails to load', () => {
    expect(
      resolveCompareTableView(
        input({
          selectedScenario: '8k1k',
          effectiveScenario: '8k1k',
          loading: true,
          error: 'HTTP 500',
        }),
      ).status,
    ).toBe('error');
  });

  it('shows the selection empty state when the selected sequence has no rows for the pair', () => {
    expect(
      resolveCompareTableView(input({ selectedScenario: '8k1k', effectiveScenario: '8k1k' }))
        .status,
    ).toBe('empty');
  });

  it('builds the table from client rows for another sequence', () => {
    const view = resolveCompareTableView(
      input({
        selectedScenario: '8k1k',
        effectiveScenario: '8k1k',
        pointsA: CLIENT_A,
        pointsB: CLIENT_B,
        clientInteractivityRange: { min: 40, max: 90 },
      }),
    );
    expect(view).toMatchObject({
      status: 'table',
      key: 'client:dsr1:8k1k:fp8',
      data: compareTableDataFromPoints(CLIENT_A, CLIENT_B),
      interactivityRange: { min: 50, max: 80 },
    });
  });

  it('follows availability when it resolves a shared sequence to another one', () => {
    expect(
      resolveCompareTableView(input({ selectedScenario: '8k1k', effectiveScenario: '1k1k' }))
        .status,
    ).toBe('table');
  });

  it('uses client state instead of server cells when the model differs from the server model', () => {
    expect(
      resolveCompareTableView(input({ selectedModel: 'gptoss', scenarioResolved: false })).status,
    ).toBe('loading');
    expect(resolveCompareTableView(input({ selectedModel: 'gptoss', loading: true })).status).toBe(
      'loading',
    );
    expect(
      resolveCompareTableView(
        input({ selectedModel: 'gptoss', pointsA: CLIENT_A, pointsB: CLIENT_B }),
      ),
    ).toMatchObject({
      status: 'table',
      key: 'client:gptoss:1k1k:fp8',
      data: compareTableDataFromPoints(CLIENT_A, CLIENT_B),
    });
  });

  it('uses client state instead of server cells when precisions differ from the server precisions', () => {
    expect(
      resolveCompareTableView(
        input({
          selectedPrecisions: ['fp4'],
          effectivePrecisions: ['fp4'],
          scenarioResolved: false,
        }),
      ).status,
    ).toBe('loading');
    expect(
      resolveCompareTableView(input({ effectivePrecisions: ['fp8', 'fp4'], error: 'HTTP 500' }))
        .status,
    ).toBe('error');
    expect(resolveCompareTableView(input({ effectivePrecisions: ['fp4'] })).status).toBe('empty');
    expect(
      resolveCompareTableView(
        input({ ssrPrecisions: ['fp4', 'fp8'], effectivePrecisions: ['fp8', 'fp4'] }),
      ),
    ).toMatchObject({ status: 'table', key: 'ssr' });
  });

  it('uses client state instead of server cells for an earlier run', () => {
    expect(resolveCompareTableView(input({ latestRun: false, loading: true })).status).toBe(
      'loading',
    );
  });

  it('keeps the server empty state until the client knows its sequence when the server had none', () => {
    const empty = { defaultTargets: [], ssrRows: [], interactivityRange: { min: 0, max: 100 } };
    expect(
      resolveCompareTableView(
        input({ ssrTableData: empty, ssrScenario: null, scenarioResolved: false }),
      ).status,
    ).toBe('ssr-empty');
    expect(
      resolveCompareTableView(input({ ssrTableData: empty, ssrScenario: null, loading: true }))
        .status,
    ).toBe('loading');
  });
});
