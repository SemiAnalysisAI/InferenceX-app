import { NextRequest } from 'next/server';
import { describe, expect, it, vi, mock } from 'bun:test';
import { buildDatasetFromNeutral } from '@semianalysisai/inferencex-db/collectivex/reader';
import {
  makeSwapDoc,
  makeSwapRequestedCase,
  swapMatrix,
  swapMeta,
} from '@semianalysisai/inferencex-db/collectivex/swap-test-fixture';
import {
  chartPoints,
  collectiveXRangeBands,
  collectiveXSeriesForRun,
} from '@/components/collectivex/data';
import {
  buildDataset,
  makeCollectiveXDataset,
  makeCollectiveXSeries,
  makeMixedWorkloadDataset,
  makeRawShard,
  makeSwapWithPendingEp,
} from '@/components/collectivex/test-fixture';
import { dashboardEpControls, pinEpControls } from '@/components/collectivex/selection';
import { swapChartPoints, swapRangeBands, swapRooflines } from '@/components/collectivex/swap-data';
import { VIEW_QUERY_PARAMS } from '@/lib/views-api/registry';

const { cachedJson } = {
  cachedJson: vi.fn((_request: Request, data: unknown, _options?: { tag?: string }) =>
    Response.json(data),
  ),
};

const h200 = buildDatasetFromNeutral(swapMatrix, [makeSwapDoc()], swapMeta);
const older = buildDataset({ meta: { run_id: '159' } });
let dataset = h200;

mock.module('@/app/api/v1/collectivex/runs/route', () => ({
  GET: () =>
    Response.json({
      runs: [{ run_id: dataset.run.run_id, measured_cases: 1, requested_cases: 1 }],
      discovery_complete: true,
    }),
}));
mock.module('@/app/api/v1/collectivex/runs/[runId]/route', () => ({
  GET: async (_request: Request, { params }: { params: Promise<{ runId: string }> }) => {
    const { runId } = await params;
    return Response.json(runId === older.run.run_id ? older : dataset);
  },
}));
mock.module('@/lib/cache/api-cache', () => ({
  cachedJson,
  cachedQuery: (fn: (...args: unknown[]) => unknown) => fn,
  collectiveXCacheTag: () => 'collectivex',
}));

// Imported lazily: the mocks above read `dataset`, which a hoisted static import would precede.
const get = async (query: string) => {
  const { GET } = await import('./route');
  return GET(new NextRequest(new URL(`/api/v1/views/collectivex${query}`, 'http://localhost')));
};

async function readView(query: string) {
  const response = await get(query);
  expect(response.status).toBe(200);
  return response.json();
}

describe('GET /api/v1/views/collectivex EP workloads', () => {
  it.each([...VIEW_QUERY_PARAMS.collectivex])('rejects an explicitly empty %s', async (key) => {
    dataset = makeMixedWorkloadDataset();
    try {
      const query = new URLSearchParams({ workload: 'kimi-k3.1-pro' });
      for (const blank of ['', '  ']) {
        query.set(key, blank);
        const response = await get(`?${query}`);
        expect(response.status).toBe(400);
        expect(await response.json()).toMatchObject({ param: key });
      }
    } finally {
      dataset = h200;
    }
  });

  it('accepts the dashboard all-modes sentinel and preserves explicit mode lists on reopen', async () => {
    dataset = makeMixedWorkloadDataset();
    try {
      for (const modes of ['ALL', 'Normal,normal', 'LOW-LATENCY, Normal']) {
        const params = new URLSearchParams({ cx_workload: 'deepseek-v4-pro', cx_mode: modes });
        const ui = dashboardEpControls([dataset], params);
        expect(ui.invalidFilters).toEqual([]);
        const api = await readView(`?workload=deepseek-v4-pro&modes=${encodeURIComponent(modes)}`);
        expect(api.params.modes).toEqual(
          modes.includes('LOW') ? ['low-latency', 'normal'] : ['normal'],
        );
        expect(ui.modes).toEqual(api.params.modes);
        const reopened = dashboardEpControls([dataset], pinEpControls([dataset], params, ui));
        expect(reopened.modes).toEqual(ui.modes);
        expect(reopened.selected).toEqual(api.ep.series);
      }
    } finally {
      dataset = h200;
    }
  });

  it('rejects empty or repeated constraints instead of sharing a broader selection', async () => {
    dataset = makeMixedWorkloadDataset();
    try {
      for (const [uiKey, apiKey, value] of [
        ['cx_sku', 'sku', ''],
        ['cx_backend', 'backend', ''],
        ['cx_mode', 'modes', ''],
        ['cx_phase', 'phase', 'decode'],
        ['cx_precision', 'precision', 'FP8'],
      ]) {
        const params = new URLSearchParams({ cx_workload: 'deepseek-v4-pro', [uiKey]: value });
        const query = new URLSearchParams({ workload: 'deepseek-v4-pro', [apiKey]: value });
        if (value) {
          params.append(uiKey, value);
          query.append(apiKey, value);
        }
        expect(dashboardEpControls([dataset], params).invalidFilters).toEqual([uiKey]);
        const rejected = await get(`?${query}`);
        expect(rejected.status).toBe(400);
      }
    } finally {
      dataset = h200;
    }
  });

  it('matches mixed-case EP enums and rejects malformed values on both surfaces', async () => {
    dataset = makeMixedWorkloadDataset();
    try {
      const workload = 'deepseek-v4-pro';
      const ui = dashboardEpControls(
        [dataset],
        new URLSearchParams(
          `cx_workload=${workload}&cx_precision=FP8&cx_phase=DECODE&cx_mode=Normal`,
        ),
      );
      const api = await readView(`?workload=${workload}&precision=FP8&phase=DECODE&modes=Normal`);
      expect(api.params).toMatchObject({
        epSize: 16,
        precision: 'fp8',
        phase: 'decode',
        modes: ['normal'],
      });
      expect(ui.selected).toEqual(api.ep.series);
      expect(ui.selected).toHaveLength(1);
      for (const [dashboard, param] of [
        ['cx_phase', 'phase'],
        ['cx_mode', 'modes'],
        ['cx_precision', 'precision'],
        ['cx_ep', 'epSize'],
      ]) {
        const rejected = await get(`?${param}=typo`);
        expect(rejected.status).toBe(400);
        const invalid = dashboardEpControls([dataset], new URLSearchParams(`${dashboard}=typo`));
        expect(invalid.selected).toEqual([]);
        expect(invalid.invalidFilters).toEqual([dashboard]);
      }
    } finally {
      dataset = h200;
    }
  });

  it('exposes discarded legacy values, including a backend whose removal restores ranges', async () => {
    dataset = makeCollectiveXDataset();
    try {
      const stale = await readView(
        '?sku=h200&epSize=16&backend=deepep-v2&phase=prefill&modes=low-latency&precision=FP8',
      );
      expect(stale.params.discardedFilters).toEqual({
        phase: 'prefill',
        modes: ['low-latency'],
        precision: 'fp8',
        sku: 'h200',
        backend: 'deepep-v2',
      });
      expect(stale.params).toMatchObject({ epSize: 16, sku: 'all', backend: 'all' });
      expect(stale.ep.ranges).toHaveLength(1);
      const unavailable = await readView('?epSize=32');
      expect(unavailable.params.discardedFilters).toEqual({ epSize: 32 });
      for (const query of [
        '',
        '?epSize=16&backend=mori',
        '?workload=deepseek-v4-pro&epSize=16&sku=h200',
      ]) {
        const api = await readView(query);
        expect(api.params.discardedFilters).toEqual({});
        if (query) expect(api.ep.ranges).toEqual([]);
      }
    } finally {
      dataset = h200;
    }
  });

  it('accepts the Stage and p90 chart choices', async () => {
    dataset = makeMixedWorkloadDataset();
    try {
      const api = await readView('?operation=STAGE&percentile=P90');
      expect(api.params).toMatchObject({ operation: 'stage', percentile: 'p90' });
      expect(api.ep.points).toEqual(chartPoints(api.ep.series, 'stage', 'p90', 'latency'));
    } finally {
      dataset = h200;
    }
  });

  it('resolves legacy filters in cascade order even when only another model matches', async () => {
    dataset = makeMixedWorkloadDataset();
    try {
      for (const [filter, backend] of [
        ['backend=deepep-v2', 'deepep-v2'],
        ['percentile=p95', 'all'],
        ['backend=deepep-v26', 'all'],
        ['precision=fp8', 'all'],
      ]) {
        const ui = dashboardEpControls([dataset], new URLSearchParams(`cx_${filter}`));
        const api = await readView(`?${filter}`);
        const expected = { workload: 'deepseek-v4-pro', epSize: 8, precision: 'bf16', backend };
        expect(api.params).toMatchObject(expected);
        expect(ui).toMatchObject(expected);
        expect(api.ep.series).toHaveLength(1);
        expect(api.ep.series).toEqual(ui.selected);
      }
      dataset = makeCollectiveXDataset();
      dataset.series.push(makeCollectiveXSeries({ workload: 'kimi-k3.1-pro' }));
      const stale = await readView('?sku=h200&epSize=16');
      expect(stale.params).toMatchObject({ workload: 'deepseek-v4-pro', epSize: 16, sku: 'all' });
      expect(stale.ep.series).toEqual(collectiveXSeriesForRun([dataset.series[1]], '160'));
      const visible = await readView(
        `?sku=h200&epSize=16&activeSeries=${stale.params.activeSeries[0]}`,
      );
      expect(visible.ep).toEqual(stale.ep);
    } finally {
      dataset = h200;
    }
  });

  it('only reports a bilingual legacy fallback when DeepSeek has no EP cases', async () => {
    dataset = buildDataset({ shards: [makeRawShard({ workload: 'kimi-k3.1-pro' })] });
    try {
      const legacy = await readView('?epSize=16');
      expect(legacy.params).toMatchObject({ workload: 'kimi-k3.1-pro', epSize: 8 });
      expect(legacy.legacyWorkloadNotice.en).toContain('DeepSeek V4 Pro');
      expect(legacy.legacyWorkloadNotice.zh).toContain('没有');
      const bare = await readView('');
      expect(bare.legacyWorkloadNotice).toBeNull();
      dataset = makeSwapWithPendingEp();
      const pending = await readView('?suite=ep');
      expect(pending.legacyWorkloadNotice).toBeNull();
      expect(pending.options.workloads).toEqual(['kimi-k3.1-pro', 'deepseek-v4-pro']);
      expect(pending.params.workload).toBe('deepseek-v4-pro');
      expect(pending.coverage[0].coverage).toMatchObject([{ outcome: 'pending' }]);
      expect(pending.ep.series).toEqual([]);
    } finally {
      dataset = h200;
    }
  });

  it('keeps unmatched explicit constraints empty on the page and in the API', async () => {
    dataset = makeMixedWorkloadDataset();
    try {
      for (const [model, filter, param] of [
        ['kimi-k3.1-pro', 'cx_ep=16', 'epSize=16'],
        ['deepseek-v4-pro', 'cx_backend=deepep-v26', 'backend=deepep-v26'],
      ]) {
        const ui = dashboardEpControls(
          [dataset],
          new URLSearchParams(`cx_workload=${model}&${filter}`),
        );
        const api = await readView(`?workload=${model}&${param}`);
        expect(api.ep).toEqual({ series: [], points: [], ranges: [], fits: [] });
        expect(ui.selected).toEqual(api.ep.series);
        expect(ui).toMatchObject({ epSize: api.params.epSize, backend: api.params.backend });
      }
    } finally {
      dataset = h200;
    }
  });

  it('distinguishes pools sharing a case ID and backend within one SKU range', async () => {
    dataset = buildDataset({
      shards: ['b200-nscale', 'b200-dgxc'].map((sku, index) =>
        makeRawShard({ sku, caseId: 'shared', rows: [{ tokensPerRank: 1, pairUs: 100 + index }] }),
      ),
    });
    try {
      const { ep } = await readView('');
      expect(ep.ranges).toHaveLength(1);
      const range = ep.ranges[0].points[0];
      expect(range.mid).toBe(100.5);
      expect(ep.points[0].colorKey).not.toBe(ep.points[1].colorKey);
      for (const [index, pool] of ['b200-nscale', 'b200-dgxc'].entries()) {
        expect(ep.points[index].seriesLabel).toContain(pool);
        expect(range.members[index].label).toContain(pool);
        expect(range.members[index].y).toBe(100 + index);
      }
    } finally {
      dataset = h200;
    }
  });

  it('keeps repeated case IDs separate in points, fits, range members and visibility', async () => {
    dataset = makeMixedWorkloadDataset();
    try {
      const [, first, second] = dataset.series;
      first.series_id = 'shared';
      second.series_id = 'shared';
      second.system.sku = 'h200-dgxc';
      const body = await readView('');
      const ids = body.params.activeSeries;
      expect(new Set(ids).size).toBe(2);
      expect(body.ep.fits.map((fit: { seriesId: string }) => fit.seriesId)).toEqual(ids);
      expect(body.ep.fits[0].fit.alphaUs).toBeCloseTo(400);
      expect(body.ep.fits[1].fit.alphaUs).toBeCloseTo(300);
      expect(new Set(body.ep.points.map((p: { seriesId: string }) => p.seriesId))).toEqual(
        new Set(ids),
      );
      expect(
        body.ep.ranges.map(
          (r: { points: { members: { seriesId: string }[] }[] }) => r.points[0].members[0].seriesId,
        ),
      ).toEqual(ids);
      const single = await readView(`?activeSeries=${encodeURIComponent(ids[1])}`);
      expect(single.params.activeSeries).toEqual([ids[1]]);
      expect(single.ep.series[0].system.sku).toBe('h200-dgxc');
      const ambiguous = await readView('?workload=kimi-k3.1-pro&activeSeries=160:shared');
      expect(ambiguous.params.activeSeries).toEqual([]);
      const legacy = await readView('?sku=h200&activeSeries=160:shared');
      expect(legacy.params).toMatchObject({ workload: 'deepseek-v4-pro', activeSeries: [] });
      const scoped = await readView('?workload=kimi-k3.1-pro&sku=h200&activeSeries=160:shared');
      expect(scoped.params.activeSeries).toEqual([ids[1]]);
    } finally {
      dataset = h200;
    }
  });

  it('uses active IDs to choose precision within the pinned EP degree unless constrained', async () => {
    dataset = makeCollectiveXDataset();
    try {
      const id = `160:${dataset.series[0].series_id}`;
      const query = `?workload=deepseek-v4-pro&epSize=8&activeSeries=${id}`;
      const inferred = await readView(query);
      expect(inferred.params).toMatchObject({ precision: 'bf16', activeSeries: [id] });
      const constrained = await readView(`${query}&precision=fp8`);
      expect(constrained.params).toMatchObject({ precision: 'fp8', activeSeries: [] });
      expect(constrained.ep.series).toEqual([]);
    } finally {
      dataset = h200;
    }
  });

  it('falls back to ten round trips for EP8 even when EP16 measures pair period', async () => {
    dataset = makeMixedWorkloadDataset();
    try {
      for (const p of dataset.series[0].points) p.components.pair_period = null;
      const ep8 = await readView('?workload=deepseek-v4-pro');
      expect(ep8.params.operation).toBe('roundtrip');
      const stale = await readView('?workload=deepseek-v4-pro&operation=pair_period');
      expect(stale.params.operation).toBe('roundtrip');
      expect(stale.ep.points).toEqual(ep8.ep.points);
      expect(ep8.ep.points).toHaveLength(10);
      expect(ep8.ep.points[0].y).toBe(
        dataset.series[0].points[0].components.roundtrip!.latency_us.p50,
      );
      const ep16 = await readView('?workload=deepseek-v4-pro&epSize=16');
      expect(ep16.params.operation).toBe('pair_period');
    } finally {
      dataset = h200;
    }
  });

  it('keeps the best library and median in range bands even when only the slower series is visible', async () => {
    dataset = makeMixedWorkloadDataset();
    try {
      const selected = collectiveXSeriesForRun(dataset.series.slice(1, 3), dataset.run.run_id);
      const body = await readView(`?activeSeries=${encodeURIComponent(selected[0].series_id)}`);
      expect(body.ep.series).toEqual([selected[0]]);
      expect(body.ep.points).toEqual(chartPoints([selected[0]], 'pair_period', 'p50', 'latency'));
      expect(body.ep.fits).toHaveLength(1);
      expect(body.ep.ranges).toEqual(
        collectiveXRangeBands(selected, 'pair_period', 'p50', 'latency'),
      );
      const first = body.ep.ranges[0].points[0];
      expect(first).toMatchObject({ x: 1, lo: 300.5, mid: 350.75, hi: 401, libraries: 2 });
      expect(first.members[0].backend).toBe('deepep-v26');
      const oneBackend = await readView('?backend=deepep-v2');
      expect(oneBackend.ep.ranges).toEqual([]);
    } finally {
      dataset = h200;
    }
  });

  it('resolves EP16 and keeps per-model latency, payload and fit values separate', async () => {
    dataset = makeMixedWorkloadDataset();
    try {
      for (const query of ['?epSize=16', '?workload=deepseek-v4-pro&precision=fp8']) {
        const resolved = await readView(query);
        expect(resolved.params).toMatchObject({
          workload: 'deepseek-v4-pro',
          epSize: 16,
          precision: 'fp8',
        });
        expect(resolved.ep.series).toHaveLength(1);
      }
      const kimi = await readView('?workload=kimi-k3.1-pro&backend=deepep-v2');
      const deepseek = await readView('?workload=deepseek-v4-pro&backend=deepep-v2');
      for (const [view, alpha, beta, first, payload] of [
        [kimi, 400, 64, 401, 512000],
        [deepseek, 800, 96, 802, 1536000],
      ] as const) {
        expect(view.ep.points[0].y).toBe(first);
        expect(view.ep.points[0].point.components.pair_period.payload_bytes).toBe(payload);
        expect(view.ep.fits[0].fit.alphaUs).toBeCloseTo(alpha, 8);
        expect(view.ep.fits[0].fit.betaGbps).toBeCloseTo(beta, 8);
        expect(view.ep.fits[0].fit.pointCount).toBe(10);
      }
    } finally {
      dataset = h200;
    }
  });

  it('uses one model across runs even when only the second run contains Kimi', async () => {
    dataset = makeMixedWorkloadDataset();
    try {
      const body = await readView('?runs=159,160');
      expect(body.params.workload).toBe('kimi-k3.1-pro');
      expect(body.coverage[0]).toEqual({ runId: '159', coverage: [] });
      expect(body.ep.series).toEqual(collectiveXSeriesForRun(dataset.series.slice(1, 3), '160', 1));
      const shared = await readView('?runs=159,160&workload=deepseek-v4-pro');
      expect(shared.ep.series).toEqual([
        ...collectiveXSeriesForRun(older.series, '159'),
        ...collectiveXSeriesForRun(dataset.series.slice(0, 1), '160', 1),
      ]);
    } finally {
      dataset = h200;
    }
  });

  it('scopes defaults, options, points, ranges, fits and coverage before applying EP controls', async () => {
    dataset = makeMixedWorkloadDataset();
    try {
      const body = await readView('');
      const selected = collectiveXSeriesForRun(dataset.series.slice(1, 3), dataset.run.run_id);
      expect(body.params).toMatchObject({
        workload: 'kimi-k3.1-pro',
        precision: 'bf16',
        activeSeries: selected.map((s) => s.series_id),
      });
      expect(body.options).toMatchObject({
        workloads: ['kimi-k3.1-pro', 'deepseek-v4-pro'],
        epSizes: [8],
        precisions: ['bf16'],
      });
      expect(body.ep.series).toEqual(selected);
      expect(body.ep.points).toEqual(chartPoints(selected, 'pair_period', 'p50', 'latency'));
      expect(body.ep.ranges).toEqual(
        collectiveXRangeBands(selected, 'pair_period', 'p50', 'latency'),
      );
      expect(body.ep.fits.map((fit: { seriesId: string }) => fit.seriesId)).toEqual(
        body.params.activeSeries,
      );
      expect(body.coverage[0].coverage).toEqual(
        dataset.coverage.filter((row) => row.workload === 'kimi-k3.1-pro'),
      );
      expect(body.knownSupport.normal.b200['deepep-v26'].ep16.status).toBe('works');

      const other = await readView('?workload=deepseek-v4-pro');
      expect(other.params.workload).toBe('deepseek-v4-pro');
      expect(other.options.epSizes).toEqual([8, 16]);
      expect(other.ep.series).toEqual(
        collectiveXSeriesForRun(dataset.series.slice(0, 1), dataset.run.run_id),
      );
      expect(other.coverage[0].coverage).toEqual(
        dataset.coverage.filter((row) => row.workload === 'deepseek-v4-pro'),
      );
      expect(other.knownSupport.normal.b200['deepep-v26'].ep8.status).toBe('na');
      const excluded = await readView('?workload=deepseek-v4-pro&backend=deepep-v26');
      expect(excluded.ep).toMatchObject({ series: [], points: [], ranges: [], fits: [] });
      const bad = await get('?workload=typo');
      expect(bad.status).toBe(400);
      expect(await bad.json()).toMatchObject({
        param: 'workload',
        allowed: body.options.workloads,
      });
    } finally {
      dataset = h200;
    }
  });
});

describe('GET /api/v1/views/collectivex swap view', () => {
  it('defaults to the Best by SKU view and returns the dashboard bands', async () => {
    const res = await get('?swapPercentile=p90');
    const body = await res.json();
    expect(body.params).toMatchObject({ workload: null, swapView: 'best', swapPercentile: 'p90' });
    expect(body.options.workloads).toEqual([]);
    const points = swapChartPoints([dataset], {
      direction: 'h2d',
      layout: 'contiguous',
      metric: 'bandwidth',
      percentile: 'p90',
    });
    expect(body.swap.points).toHaveLength(points.length);
    expect(body.swap.ranges).toEqual(swapRangeBands(points, 'bandwidth'));
    expect(body.swap.ranges.length).toBeGreaterThan(0);
    // Best and Range by SKU share the same bands; only the plotted value differs.
    const rangeRes = await get('?swapPercentile=p90&swapView=range');
    const range = await rangeRes.json();
    expect(range.params.swapView).toBe('range');
    expect(range.swap.ranges).toEqual(body.swap.ranges);
  });

  it('returns no bands for the series view and rejects an unknown view', async () => {
    const res = await get('?swapView=series');
    const body = await res.json();
    expect(body.params.swapView).toBe('series');
    expect(body.swap.ranges).toEqual([]);
    expect(body.swap.points.length).toBeGreaterThan(0);
    const bad = await get('?swapView=max');
    expect(bad.status).toBe(400);
  });

  it("returns the H100 pool's PCIe 4.0 host roofline, the one the chart draws", async () => {
    dataset = buildDatasetFromNeutral(
      { version: 1, requested_cases: [makeSwapRequestedCase('h100-dgxc')] },
      [makeSwapDoc('h100-dgxc')],
      swapMeta,
    );
    try {
      const res = await get('');
      const body = await res.json();
      const points = swapChartPoints([dataset], {
        direction: 'h2d',
        layout: 'contiguous',
        metric: 'bandwidth',
        percentile: 'p50',
      });
      expect(body.swap.points).toHaveLength(points.length);
      expect(body.swap.rooflines).toEqual(swapRooflines(points, 'h2d'));
      expect(body.swap.rooflines).toEqual([
        { id: 'PCIe-4-0-x16-32', gbps: 32, path: 'PCIe 4.0 x16', devices: ['H100 SXM'] },
      ]);
    } finally {
      dataset = h200;
    }
  });
});

describe('GET /api/v1/views/collectivex caching', () => {
  it('carries the CollectiveX cache tag, so an upload purge clears it with the run routes', async () => {
    const res = await get('');
    expect(res.status).toBe(200);
    expect(cachedJson).toHaveBeenLastCalledWith(expect.anything(), expect.anything(), {
      tag: 'collectivex',
    });
  });
});
