import { afterEach, describe, expect, it, vi, mock } from 'bun:test';

mock.module('next/cache', () => ({
  revalidateTag: vi.fn(),
  unstable_cache: (fn: (...args: unknown[]) => unknown) => fn,
}));
import type { BenchmarkRow } from '../api/api';
import { DISPLAY_MODEL_TO_DB } from '@semianalysisai/inferencex-constants';

import { Model, Precision } from '../catalog/data-mappings';
import type { OverviewPageData } from './overview-data';
import type * as OverviewDataServer from './overview-data.server';

// Each test mocks the connection, benchmark and fixture modules, then loads a new copy of the
// module under test, so the copy binds those mocks and its derived caches start empty. bun caches
// modules per specifier, so the query string selects the copy.
let instances = 0;
function freshOverviewData(): Promise<typeof OverviewDataServer> {
  instances += 1;
  return import(`./overview-data.server?instance=${instances}`);
}

function row(
  hardware: string,
  framework: string,
  throughput: number,
  date = '2026-07-20',
): BenchmarkRow {
  return {
    id: throughput,
    hardware,
    framework,
    model: 'glm5.2',
    precision: Precision.FP4,
    spec_method: 'mtp',
    disagg: false,
    is_multinode: false,
    prefill_tp: 8,
    prefill_ep: 1,
    prefill_dp_attention: false,
    prefill_num_workers: 1,
    decode_tp: 8,
    decode_ep: 1,
    decode_dp_attention: false,
    decode_num_workers: 1,
    num_prefill_gpu: 8,
    num_decode_gpu: 8,
    benchmark_type: 'agentic_traces',
    isl: null,
    osl: null,
    conc: 1,
    offload_mode: 'off',
    image: null,
    metrics: {
      p90_itl: 1 / 50,
      p90_ttlt: 10,
      tput_per_gpu: throughput,
      output_tput_per_gpu: 123,
    },
    date,
    run_url: null,
  };
}

const rows = [
  row('mi355x', 'dynamo-vllm', 1000),
  row('b200', 'llmd-vllm', 800),
  row('mi355x', 'atom', 1400),
  row('b200', 'trtllm', 1200),
];

function selectedFrameworks(page: OverviewPageData) {
  const summary = page.models.find(
    (model) => model.model === Model.GLM_5_2 && model.scenario === 'agentx',
  );
  return {
    candidate: summary?.platforms.find(({ hardware }) => hardware === 'mi355x')?.read.config
      ?.framework,
    baseline: summary?.platforms.find(({ hardware }) => hardware === 'b200')?.read.config
      ?.framework,
  };
}

afterEach(() => {
  vi.clearAllMocks();
});

describe('getOverviewPageData engine scope forwarding', () => {
  it('returns a renderable empty history payload when no current snapshot exists', async () => {
    const getCachedBenchmarks = vi.fn(() => Promise.resolve([]));
    const getCachedBenchmarksAsOf = vi.fn();
    mock.module('@semianalysisai/inferencex-db/connection', () => ({ FIXTURES_MODE: false }));
    mock.module('@/lib/benchmarks/benchmark-data.server', () => ({
      getCachedBenchmarks,
      getCachedBenchmarksAsOf,
    }));
    mock.module('@/lib/testing/test-fixtures', () => ({ loadFixture: vi.fn() }));

    const { getOverviewPageData } = await freshOverviewData();

    await expect(
      getOverviewPageData(75, 'all', '30d', 'b300', 'all', 'changed', 'priced'),
    ).resolves.toEqual({
      models: [],
      tier: 75,
      engineScope: 'all',
      comparisonMode: '30d',
      referenceHardware: 'b300',
      modelScope: 'all',
      rowScope: 'changed',
      hardwareRowScope: 'priced',
      unchangedRowCount: 0,
      emptyRowCount: 0,
      historicalWindow: null,
    });
    expect(getCachedBenchmarksAsOf).not.toHaveBeenCalled();
  });

  it('keeps hardware mode valid when every platform is missing', async () => {
    const getCachedBenchmarks = vi.fn(() => Promise.resolve([]));
    const getCachedBenchmarksAsOf = vi.fn();
    mock.module('@semianalysisai/inferencex-db/connection', () => ({ FIXTURES_MODE: false }));
    mock.module('@/lib/benchmarks/benchmark-data.server', () => ({
      getCachedBenchmarks,
      getCachedBenchmarksAsOf,
    }));
    mock.module('@/lib/testing/test-fixtures', () => ({ loadFixture: vi.fn() }));

    const { getOverviewPageData } = await freshOverviewData();
    const page = await getOverviewPageData(50, 'community', 'hardware');

    expect(page.comparisonMode).toBe('hardware');
    expect(page.models.length).toBeGreaterThan(0);
    expect(
      page.models.every((model) =>
        model.platforms.every((platform) => platform.costPerMtok === null),
      ),
    ).toBe(true);
    expect(getCachedBenchmarksAsOf).not.toHaveBeenCalled();
  });

  it('forwards the selected hardware reference through fixture mode', async () => {
    mock.module('@semianalysisai/inferencex-db/connection', () => ({ FIXTURES_MODE: true }));
    mock.module('@/lib/benchmarks/benchmark-data.server', () => ({ getCachedBenchmarks: vi.fn() }));
    mock.module('@/lib/testing/test-fixtures', () => ({
      loadFixture: vi.fn(() => ({ [Model.GLM_5_2]: rows })),
    }));

    const { getOverviewPageData } = await freshOverviewData();
    const page = await getOverviewPageData(50, 'community', 'hardware', 'b300');

    expect(page.referenceHardware).toBe('b300');
  });

  it('forwards community scope through fixture mode', async () => {
    const getCachedBenchmarks = vi.fn();
    mock.module('@semianalysisai/inferencex-db/connection', () => ({ FIXTURES_MODE: true }));
    mock.module('@/lib/benchmarks/benchmark-data.server', () => ({ getCachedBenchmarks }));
    mock.module('@/lib/testing/test-fixtures', () => ({
      loadFixture: vi.fn(() => ({ [Model.GLM_5_2]: rows })),
    }));

    const { getOverviewPageData } = await freshOverviewData();
    const page = await getOverviewPageData(50, 'community');

    expect(page.engineScope).toBe('community');
    expect(selectedFrameworks(page)).toEqual({
      candidate: 'dynamo-vllm',
      baseline: 'llmd-vllm',
    });
    expect(getCachedBenchmarks).not.toHaveBeenCalled();
  });

  it('forwards community scope through live benchmark queries', async () => {
    const getCachedBenchmarks = vi.fn(() => Promise.resolve(rows));
    const getCachedBenchmarksAsOf = vi.fn();
    mock.module('@semianalysisai/inferencex-db/connection', () => ({ FIXTURES_MODE: false }));
    mock.module('@/lib/benchmarks/benchmark-data.server', () => ({
      getCachedBenchmarks,
      getCachedBenchmarksAsOf,
    }));
    mock.module('@/lib/testing/test-fixtures', () => ({ loadFixture: vi.fn() }));

    const { getOverviewPageData } = await freshOverviewData();
    const page = await getOverviewPageData(50, 'community', 'hardware');

    expect(page.engineScope).toBe('community');
    expect(selectedFrameworks(page)).toEqual({
      candidate: 'dynamo-vllm',
      baseline: 'llmd-vllm',
    });
    expect(getCachedBenchmarks).toHaveBeenCalled();
    expect(getCachedBenchmarksAsOf).not.toHaveBeenCalled();
  });

  it('loads an as-of snapshot for history mode and rejects baselines older than 60 days', async () => {
    const currentRows = [...rows, row('b300', 'vllm', 1100)];
    const historicalRows = [
      row('mi355x', 'dynamo-vllm', 800, '2026-06-15'),
      row('b200', 'llmd-vllm', 700, '2026-06-15'),
      row('b300', 'vllm', 900, '2026-05-20'),
    ];
    const getCachedBenchmarks = vi.fn(() => Promise.resolve(currentRows));
    const getCachedBenchmarksAsOf = vi.fn((_keys: string[], _date: string) =>
      Promise.resolve(historicalRows),
    );
    mock.module('@semianalysisai/inferencex-db/connection', () => ({ FIXTURES_MODE: false }));
    mock.module('@/lib/benchmarks/benchmark-data.server', () => ({
      getCachedBenchmarks,
      getCachedBenchmarksAsOf,
    }));
    mock.module('@/lib/testing/test-fixtures', () => ({ loadFixture: vi.fn() }));

    const { getOverviewPageData } = await freshOverviewData();
    const page = await getOverviewPageData(50, 'community', '30d');
    const glm = page.models.find(
      (model) => model.model === Model.GLM_5_2 && model.scenario === 'agentx',
    );
    const mi355x = glm?.platforms.find(({ hardware }) => hardware === 'mi355x');
    const b300 = glm?.platforms.find(({ hardware }) => hardware === 'b300');

    expect(page.comparisonMode).toBe('30d');
    expect(page.historicalWindow).toEqual({
      key: '30d',
      snapshotDate: '2026-07-20',
      targetDate: '2026-06-20',
      earliestDate: '2026-05-21',
    });
    expect(getCachedBenchmarksAsOf).toHaveBeenCalled();
    expect(getCachedBenchmarksAsOf.mock.calls.every(([, date]) => date === '2026-06-20')).toBe(
      true,
    );
    expect(mi355x?.historicalComparison?.status).toBe('comparable');
    expect(mi355x?.historicalComparison?.baselineDate).toBe('2026-06-15');
    expect(b300?.historicalComparison?.status).toBe('no_baseline');
  });

  it('loads separate current and historical fixtures in history mode', async () => {
    const loadFixture = vi.fn((name: string) =>
      name === 'overview-history-rows'
        ? { [Model.GLM_5_2]: [row('mi355x', 'dynamo-vllm', 800, '2026-06-15')] }
        : { [Model.GLM_5_2]: rows },
    );
    const getCachedBenchmarks = vi.fn();
    const getCachedBenchmarksAsOf = vi.fn();
    mock.module('@semianalysisai/inferencex-db/connection', () => ({ FIXTURES_MODE: true }));
    mock.module('@/lib/benchmarks/benchmark-data.server', () => ({
      getCachedBenchmarks,
      getCachedBenchmarksAsOf,
    }));
    mock.module('@/lib/testing/test-fixtures', () => ({ loadFixture }));

    const { getOverviewPageData } = await freshOverviewData();
    const page = await getOverviewPageData(50, 'community', '30d');

    expect(page.comparisonMode).toBe('30d');
    expect(loadFixture).toHaveBeenCalledWith('overview-rows');
    expect(loadFixture).toHaveBeenCalledWith('overview-history-rows');
    expect(getCachedBenchmarks).not.toHaveBeenCalled();
    expect(getCachedBenchmarksAsOf).not.toHaveBeenCalled();
  });
});

describe('getOverviewPageData model scope forwarding', () => {
  it('queries deprecated and maintenance models only under the all scope', async () => {
    const getCachedBenchmarks = vi.fn(() => Promise.resolve(rows));
    mock.module('@semianalysisai/inferencex-db/connection', () => ({ FIXTURES_MODE: false }));
    mock.module('@/lib/benchmarks/benchmark-data.server', () => ({
      getCachedBenchmarks,
      getCachedBenchmarksAsOf: vi.fn(),
    }));
    mock.module('@/lib/testing/test-fixtures', () => ({ loadFixture: vi.fn() }));

    const { getOverviewPageData } = await freshOverviewData();
    const gptOssKeys = DISPLAY_MODEL_TO_DB[Model.GptOss] ?? [];
    expect(gptOssKeys.length).toBeGreaterThan(0);

    const defaultPage = await getOverviewPageData(50, 'community', 'hardware', 'b200', 'default');
    const queriedByDefault = getCachedBenchmarks.mock.calls.flat(2);
    expect(defaultPage.modelScope).toBe('default');
    expect(defaultPage.models.some((m) => m.model === Model.GptOss)).toBe(false);
    expect(queriedByDefault).not.toEqual(expect.arrayContaining(gptOssKeys));

    getCachedBenchmarks.mockClear();
    const allPage = await getOverviewPageData(50, 'community', 'hardware', 'b200', 'all');
    const queriedByAll = getCachedBenchmarks.mock.calls.flat(2);
    expect(allPage.modelScope).toBe('all');
    expect(allPage.models.some((m) => m.model === Model.GptOss)).toBe(true);
    expect(queriedByAll).toEqual(expect.arrayContaining(gptOssKeys));
  });

  it('anchors the history window to default models even under the all scope', async () => {
    const gptOssKeys = DISPLAY_MODEL_TO_DB[Model.GptOss] ?? [];
    const getCachedBenchmarks = vi.fn((keys: string[]) =>
      Promise.resolve(
        keys.some((key) => gptOssKeys.includes(key))
          ? [row('b200', 'sglang', 900, '2026-07-28')]
          : rows,
      ),
    );
    mock.module('@semianalysisai/inferencex-db/connection', () => ({ FIXTURES_MODE: false }));
    mock.module('@/lib/benchmarks/benchmark-data.server', () => ({
      getCachedBenchmarks,
      getCachedBenchmarksAsOf: vi.fn(() => Promise.resolve([])),
    }));
    mock.module('@/lib/testing/test-fixtures', () => ({ loadFixture: vi.fn() }));

    const { getOverviewPageData } = await freshOverviewData();
    const page = await getOverviewPageData(50, 'community', '30d', 'b200', 'all');

    expect(page.historicalWindow?.snapshotDate).toBe('2026-07-20');
  });

  it('forwards the all scope through history mode', async () => {
    mock.module('@semianalysisai/inferencex-db/connection', () => ({ FIXTURES_MODE: false }));
    mock.module('@/lib/benchmarks/benchmark-data.server', () => ({
      getCachedBenchmarks: vi.fn(() => Promise.resolve(rows)),
      getCachedBenchmarksAsOf: vi.fn(() => Promise.resolve([])),
    }));
    mock.module('@/lib/testing/test-fixtures', () => ({ loadFixture: vi.fn() }));

    const { getOverviewPageData } = await freshOverviewData();
    const page = await getOverviewPageData(50, 'community', '30d', 'b200', 'all');

    expect(page.comparisonMode).toBe('30d');
    expect(page.modelScope).toBe('all');
    expect(page.models.some((m) => m.model === Model.GptOss)).toBe(true);
  });
});
