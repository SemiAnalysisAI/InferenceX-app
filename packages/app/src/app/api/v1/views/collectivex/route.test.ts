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
  makeMixedWorkloadDataset,
  makeRawShard,
  makeSwapWithPendingEp,
} from '@/components/collectivex/test-fixture';
import {
  COLLECTIVEX_KNOWN_FOOTNOTES,
  COLLECTIVEX_KNOWN_SKUS,
  COLLECTIVEX_KNOWN_LIBRARIES,
  collectiveXKnownSupport,
} from '@/components/collectivex/known-support';
import { measuredStates, selectionRuns } from '@/components/collectivex/selection-fixtures';
import {
  dashboardEpControls,
  epOperation,
  pinEpControls,
} from '@/components/collectivex/selection';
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
  it('returns full English labels, source identities, ranked members and selected-percentile fits', async () => {
    dataset = makeMixedWorkloadDataset();
    try {
      const { ep, params } = await readView('?percentile=p99');
      expect(params).toMatchObject({
        phase: 'decode',
        precision: 'bf16',
        modes: ['normal'],
        workload: 'kimi-k3.1-pro',
      });
      expect(ep.series[0].backend).toBe('deepep-v2');
      expect(ep.points[0].seriesId).toBe(`160:${dataset.series[1].series_id}`);
      expect(ep.points[0].seriesLabel).toBe(
        'B200 · DeepEP V2 · EP8 · Normal · Decode · BF16 · Kimi K3.1 Pro',
      );
      expect(ep.points[0].colorKey).toContain('b200_deepep-v2_ep8_normal_decode_bf16');
      expect(ep.ranges[0].points[0].members[0]).toMatchObject({
        backend: 'deepep-v26',
        label: 'DeepEP V2.6 † · Normal',
      });
      expect(ep.fits[0].fit.betaGbps).toBeCloseTo(64 / 1.2, 8);
      expect(ep.fits[0].fit.alphaUs).toBeCloseTo(480, 8);
      dataset.coverage.find((item) => item.outcome === 'pending')!.routing = 'uniform';
      const variant = await readView('');
      expect(variant.ep.points[0].seriesLabel).toContain(
        'SPEED-Bench coding · 896 experts · top-16 · Token width 3584',
      );
      expect(variant.ep.ranges[0].label).toContain('SPEED-Bench coding');
    } finally {
      dataset = h200;
    }
  });

  it('does not apply DeepSeek qualifications to uncurated models or accept display names as keys', async () => {
    dataset = makeMixedWorkloadDataset();
    try {
      for (const key of ['sku=B200', 'sku=b200-nscale', 'backend=DeepEP%20V2']) {
        const result = await readView(`?${key}`);
        expect(result.ep.series).toHaveLength(0);
      }
      const unknown = await get('?workload=KIMI-K3.1-PRO');
      expect(unknown.status).toBe(400);
      for (const workload of [null, 'future']) {
        for (const item of [...dataset.series, ...dataset.coverage]) item.workload = workload;
        const view = await readView('');
        expect(view).not.toHaveProperty('knownSupportAvailable');
        expect(view.knownSupportFootnotes['unqualified-model'].zh).toContain('尚未验证');
        for (const mode of ['normal', 'low-latency']) {
          for (const sku of COLLECTIVEX_KNOWN_SKUS) {
            for (const backend of COLLECTIVEX_KNOWN_LIBRARIES) {
              for (const degree of ['ep8', 'ep16']) {
                expect(view.knownSupport[mode][sku][backend][degree]).toEqual({
                  status: 'na',
                  note: 'unqualified-model',
                });
              }
            }
          }
        }
        expect(view.ep.points.length).toBeGreaterThan(0);
      }
    } finally {
      dataset = h200;
    }
  });

  it.each(selectionRuns)(
    'matches the dashboard series and bands for every explicit state (%s)',
    async (_name, run) => {
      dataset = run;
      try {
        for (const state of measuredStates(run)) {
          const ui = dashboardEpControls([run], new URLSearchParams(state));
          const operation = epOperation('pair_period', ui.hasPairPeriod);
          const query = new URLSearchParams({
            runs: run.run.run_id,
            workload: ui.workload!,
            epSize: String(ui.epSize),
            phase: ui.phase,
            modes: ui.modes.join(','),
            precision: ui.precision,
            sku: ui.sku,
            backend: ui.backend,
            operation,
            percentile: 'p50',
            yAxis: 'latency',
          });
          const api = await readView(`?${query}`);
          const ids = ui.selected.map((row) => row.series_id);
          expect(ids.length).toBeGreaterThan(0);
          expect(api.params.workload).toBe(state.cx_workload);
          expect(api.params.activeSeries).toEqual(ids);
          expect(api.options.skus).toEqual(ui.skuOptions);
          expect(api.options.backends).toEqual(ui.backendOptions);
          expect(api.ep.series.map((row: { series_id: string }) => row.series_id)).toEqual(ids);
          expect(api.ep.ranges).toEqual(
            ui.backend === 'all'
              ? collectiveXRangeBands(ui.selected, operation, 'p50', 'latency')
              : [],
          );
        }
      } finally {
        dataset = h200;
      }
    },
  );

  it.each([
    ['kimi-k3.1-pro', 'works'],
    ['deepseek-v4-pro', 'na'],
  ])(
    'serves curated %s support without selecting runs or measurements',
    async (workload, status) => {
      const view = await readView(`?runs=&workload=${workload}`);
      expect(view.params).toMatchObject({ runs: [], workload, activeSeries: [], swapSeries: [] });
      expect(view.options.workloads).toEqual(['kimi-k3.1-pro', 'deepseek-v4-pro']);
      expect(view.knownSupport).toEqual(collectiveXKnownSupport(workload));
      expect(view.params).toMatchObject({ phase: 'decode', precision: 'fp8' });
      expect(view.options).toMatchObject({ skus: ['all'], backends: ['all'] });
      expect(view.knownSupportFootnotes).toEqual(COLLECTIVEX_KNOWN_FOOTNOTES);
      expect(view.knownSupport.normal.b200['deepep-v26'].ep16.status).toBe(status);
      expect(view.knownSupport['low-latency'].b200['deepep-v26'].ep8.status).toBe('na');
      expect(view.coverage).toEqual([]);
      expect(view.ep).toEqual({ series: [], points: [], ranges: [], fits: [] });
      expect(view.swap).toEqual({ points: [], ranges: [], rooflines: [] });
      // The selected swap-only run still has no EP workloads.
      const swapOnly = await get(`?workload=${workload}`);
      expect(swapOnly.status).toBe(400);
    },
  );

  it.each(['', '%20', 'unknown', 'typo'])(
    'rejects unsupported support-only workload=%s',
    async (value) => {
      const rejected = await get(`?runs=&workload=${value}`);
      expect(rejected.status).toBe(400);
    },
  );

  it('preserves main’s empty values, including the support-only runs= sentinel', async () => {
    dataset = makeCollectiveXDataset();
    try {
      const defaults = await readView('');
      const literal = ['activeSeries', 'swapSeries', 'backend', 'modes', 'runs', 'sku'];
      for (const key of VIEW_QUERY_PARAMS.collectivex) {
        if (key === 'workload') {
          for (const value of ['', '%20%20']) {
            const rejected = await get(`?workload=${value}`);
            expect(rejected.status).toBe(400);
          }
        } else if (!literal.includes(key)) {
          expect(await readView(`?${key}=`)).toEqual(defaults);
          const rejected = await get(`?${key}=%20%20`);
          expect(rejected.status).toBe(400);
        }
      }
      for (const value of ['', '%20%20', ',']) {
        const none = await readView(`?runs=${value}`);
        expect(none.params).toMatchObject({
          runs: [],
          workload: null,
          activeSeries: [],
          swapSeries: [],
        });
        expect(none.coverage).toEqual([]);
        expect(none.ep).toEqual({ series: [], points: [], ranges: [], fits: [] });
        expect(none.swap.points).toEqual([]);
        expect(none.knownSupport.normal.h200['deepep-v2'].ep8.status).toBe('works');
        expect(none.knownSupportFootnotes).toEqual(defaults.knownSupportFootnotes);
        for (const key of ['sku', 'backend', 'modes', 'activeSeries']) {
          const empty = await readView(`?${key}=${value}`);
          expect(empty.ep.series).toEqual([]);
          expect(empty.params[key]).toEqual(
            ['sku', 'backend'].includes(key) ? decodeURIComponent(value) : [],
          );
        }
      }
      const ep16 = await readView('?epSize=16&precision=');
      expect(ep16.params.precision).toBe('bf16');
      expect(ep16.ep.series).toHaveLength(1);
    } finally {
      dataset = h200;
    }
    const swap = await readView('');
    expect(swap.swap.points.length).toBeGreaterThan(0);
    for (const value of ['', '%20%20']) {
      const empty = await readView(`?swapSeries=${value}`);
      expect(empty.swap.points).toEqual([]);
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

  it('rejects repeated constraints', async () => {
    for (const param of ['phase=decode', 'precision=FP8', 'workload=kimi-k3.1-pro']) {
      const rejected = await get(`?${param}&${param}`);
      expect(rejected.status).toBe(400);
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
      const api = await readView(
        `?workload=${workload}&epSize=16&precision=FP8&phase=DECODE&modes=Normal`,
      );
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

  it('applies every EP filter strictly, with or without a workload', async () => {
    dataset = makeCollectiveXDataset();
    try {
      for (const suffix of ['', '&workload=deepseek-v4-pro']) {
        for (const [query, constraints] of [
          ['phase=prefill', { phase: 'prefill' }],
          ['epSize=16&sku=h200', { epSize: 16, sku: 'h200' }],
          ['epSize=32', { epSize: 32 }],
          ['modes=low-latency', { modes: ['low-latency'] }],
          ['epSize=16&precision=FP8', { epSize: 16, precision: 'fp8' }],
          ['epSize=8&backend=mori', { epSize: 8, backend: 'mori' }],
          ['epSize=8&sku=mi355x', { epSize: 8, sku: 'mi355x' }],
        ] as const) {
          const body = await readView(`?${query}${suffix}`);
          expect(body.params).toMatchObject(constraints);
          expect(body.params).not.toHaveProperty('discardedFilters');
          expect(body).not.toHaveProperty('legacyWorkloadNotice');
          expect(body.ep).toEqual({ series: [], points: [], ranges: [], fits: [] });
        }
        for (const query of ['backend=mori', 'sku=mi355x', 'epSize=16&backend=mori']) {
          const matched = await readView(`?${query}${suffix}`);
          expect(matched.params).toMatchObject({ epSize: 16, precision: 'bf16' });
          expect(matched.ep.series).toEqual(collectiveXSeriesForRun([dataset.series[1]], '160'));
          if (query.includes('backend=')) expect(matched.ep.ranges).toEqual([]);
        }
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

  it('uses the bare-page workload for every unpinned API read, including pending cases', async () => {
    dataset = makeMixedWorkloadDataset();
    try {
      for (const query of [
        '?backend=deepep-v2',
        '?percentile=p95',
        '?backend=deepep-v26',
        '?precision=fp8',
        '?epSize=16',
      ]) {
        const body = await readView(query);
        expect(body.params.workload).toBe('kimi-k3.1-pro');
        const pinned = await readView(`${query}&workload=kimi-k3.1-pro`);
        expect(body.ep).toEqual(pinned.ep);
      }
      const unavailable = await readView('?epSize=16');
      expect(unavailable.ep.series).toEqual([]);
      dataset = makeSwapWithPendingEp();
      const pending = await readView('?suite=ep');
      expect(pending.options.workloads).toEqual(['kimi-k3.1-pro', 'deepseek-v4-pro']);
      expect(pending.params.workload).toBe('kimi-k3.1-pro');
      expect(pending.coverage[0].coverage).toMatchObject([
        { workload: 'kimi-k3.1-pro', outcome: 'pending' },
      ]);
      expect(pending.ep.series).toEqual([]);
    } finally {
      dataset = h200;
    }
  });

  it('requires the implied dashboard model to reproduce an unavailable backend link in the API', async () => {
    const link = new URLSearchParams('cx_backend=deepep-v26');
    const page = dashboardEpControls([older], link);
    expect(page).toMatchObject({
      workload: null,
      unavailableWorkload: 'kimi-k3.1-pro',
      backend: 'deepep-v26',
      selected: [],
    });
    expect(page.dropped.size).toBe(0);
    expect(pinEpControls([older], link, page).toString()).toBe(link.toString());
    const query = `?runs=${older.run.run_id}&backend=${page.backend}`;
    const implicit = await readView(query);
    expect(implicit.params.workload).toBe('deepseek-v4-pro');
    expect(implicit.ep.series).toEqual([]);
    const explicit = await get(`${query}&workload=${page.unavailableWorkload}`);
    expect(explicit.status).toBe(400);
    expect(await explicit.json()).toMatchObject({
      param: 'workload',
      allowed: ['deepseek-v4-pro'],
    });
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

  it.each([undefined, 'shared'])(
    'distinguishes pools within one SKU range (case ID override %s)',
    async (caseId) => {
      dataset = buildDataset({
        shards: ['b200-nscale', 'b200-dgxc'].map((sku, index) =>
          makeRawShard({ sku, caseId, rows: [{ tokensPerRank: 1, pairUs: 100 + index }] }),
        ),
      });
      try {
        const { ep } = await readView('');
        expect(ep.ranges).toHaveLength(1);
        if (!caseId) {
          const ids = dataset.series.map((row) => `160:${row.series_id}`);
          expect(new Set(ids).size).toBe(2);
          expect(ep.series.map((row: { series_id: string }) => row.series_id)).toEqual(ids);
          const single = await readView(`?activeSeries=${ids[0]}`);
          expect(single.params.activeSeries).toEqual([ids[0]]);
          expect(single.ep.points).toEqual([ep.points[0]]);
        }
        const range = ep.ranges[0].points[0];
        expect(range.mid).toBe(100.5);
        expect(ep.points[0].colorKey).not.toBe(ep.points[1].colorKey);
        for (const [index, pool] of ['b200-nscale', 'b200-dgxc'].entries()) {
          expect(ep.series[index].display_pool).toBe(pool);
          expect(ep.points[index].seriesLabel).toContain(pool);
          expect(range.members[index].label).toContain(pool);
          expect(range.members[index].y).toBe(100 + index);
        }
      } finally {
        dataset = h200;
      }
    },
  );

  it('distinguishes matching configurations on different pools across requested runs', async () => {
    dataset = buildDataset({ shards: [makeRawShard({ sku: 'h200-alt' })] });
    try {
      const { ep } = await readView('?runs=159,160');
      expect(ep.series.map((s: { display_pool: string }) => s.display_pool)).toEqual([
        'h200-dgxc',
        'h200-alt',
      ]);
      expect(new Set(ep.points.map((p: { colorKey: string }) => p.colorKey)).size).toBe(2);
      expect(ep.ranges).toHaveLength(2);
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
      expect(legacy.params).toMatchObject({ workload: 'kimi-k3.1-pro', activeSeries: [ids[1]] });
      const scoped = await readView('?workload=kimi-k3.1-pro&sku=h200&activeSeries=160:shared');
      expect(scoped.params.activeSeries).toEqual([ids[1]]);
    } finally {
      dataset = h200;
    }
  });

  it('never disambiguates a short ID by an inferred workload', async () => {
    dataset = buildDataset({
      shards: [
        makeRawShard({ caseId: 'shared' }),
        makeRawShard({ caseId: 'shared', sku: 'b200-nscale', workload: 'kimi-k3.1-pro' }),
      ],
    });
    try {
      const query = '?activeSeries=160:shared';
      const ambiguous = await readView(query);
      expect(ambiguous.params).toMatchObject({ workload: 'kimi-k3.1-pro', activeSeries: [] });
      expect(ambiguous.ep).toMatchObject({ series: [], points: [], fits: [] });
      const all = await readView('');
      expect(ambiguous.ep.ranges).toEqual(all.ep.ranges);
      for (const [filter, pool] of [
        ['workload=kimi-k3.1-pro', 'b200-nscale'],
        ['workload=deepseek-v4-pro', 'h200-dgxc'],
        ['sku=b200', 'b200-nscale'],
      ]) {
        const scoped = await readView(`${query}&${filter}`);
        expect(scoped.params.activeSeries).toEqual([`160@${pool}:shared`]);
        expect(scoped.ep.series[0].system.sku).toBe(pool);
      }
      const other = await readView(`${query}&sku=h200`);
      expect(other.params).toMatchObject({ workload: 'kimi-k3.1-pro', activeSeries: [] });
    } finally {
      dataset = h200;
    }
  });

  it('never disambiguates a repeated ID by an inferred EP degree', async () => {
    dataset = buildDataset({
      shards: [
        makeRawShard({ caseId: 'shared' }),
        makeRawShard({ caseId: 'shared', sku: 'b200-nscale', ep: 16, nodes: 2 }),
      ],
    });
    try {
      const ambiguous = await readView('?activeSeries=160:shared');
      expect(ambiguous.params).toMatchObject({ epSize: 8, activeSeries: [] });
      const scoped = await readView('?activeSeries=160:shared&epSize=8');
      expect(scoped.params.activeSeries).toEqual(['160@h200-dgxc:shared']);
    } finally {
      dataset = h200;
    }
  });

  it('limits visibility after choosing defaults, without inferring a precision from IDs', async () => {
    dataset = makeCollectiveXDataset();
    try {
      const id = `160:${dataset.series[0].series_id}`;
      const query = `?epSize=8&activeSeries=${id}`;
      const hidden = await readView(query);
      expect(hidden.params).toMatchObject({ precision: 'fp8', activeSeries: [] });
      expect(hidden.ep.series).toEqual([]);
      const all = await readView('?epSize=8');
      expect(hidden.ep.ranges).toEqual(all.ep.ranges);
      const explicit = await readView(`${query}&precision=bf16`);
      expect(explicit.params.activeSeries).toEqual([id]);
    } finally {
      dataset = h200;
    }
  });

  it('preserves main’s DeepSeek defaults and source order when both modes have data', async () => {
    dataset = buildDataset({
      shards: [
        makeRawShard({ mode: 'low-latency', precision: 'fp8' }),
        makeRawShard({ precision: 'fp8' }),
        makeRawShard(),
      ],
    });
    try {
      const api = await readView('');
      expect(api.params).toMatchObject({
        version: 1,
        runs: ['160'],
        suite: 'all',
        epSize: 8,
        phase: 'decode',
        modes: ['low-latency', 'normal'],
        precision: 'fp8',
        sku: 'all',
        backend: 'all',
        operation: 'pair_period',
        percentile: 'p50',
        yAxis: 'latency',
      });
      const ui = dashboardEpControls([dataset], new URLSearchParams());
      expect(ui.modes).toEqual(['normal', 'low-latency']);
      expect(api.ep.series).toEqual(ui.selected);
      expect(api.ep.points).toEqual(chartPoints(ui.selected, 'pair_period', 'p50', 'latency'));
    } finally {
      dataset = h200;
    }
  });

  it.each(
    selectionRuns.filter(([, run]) => run.series.some((item) => item.backend === 'deepep-v26')),
  )(
    'infers BF16 for the Kimi-only backend while keeping explicit FP8 strict (%s)',
    async (_, run) => {
      dataset = run;
      try {
        for (const precision of ['', 'fp8']) {
          const params = new URLSearchParams('cx_backend=deepep-v26');
          if (precision) params.set('cx_precision', precision);
          const ui = dashboardEpControls([run], params);
          const query = `?backend=deepep-v26${precision ? '&precision=fp8' : ''}`;
          const api = await readView(query);
          const explicitModel = await readView(`${query}&workload=kimi-k3.1-pro`);
          expect(api.ep).toEqual(explicitModel.ep);
          expect(api.params.precision).toBe(ui.precision);
          expect(ui).toMatchObject({
            workload: 'kimi-k3.1-pro',
            backend: 'deepep-v26',
            precision: precision || 'bf16',
          });
          expect(ui.selected).toHaveLength(precision ? 0 : 1);
          expect(ui.selected).toEqual(api.ep.series);
          expect(api.ep.points).toEqual(chartPoints(ui.selected, 'pair_period', 'p50', 'latency'));
          const pinned = pinEpControls([run], params, ui);
          expect(pinned.get('cx_workload')).toBe(api.params.workload);
          expect(pinned.get('cx_backend')).toBe(api.params.backend);
          expect(dashboardEpControls([run], pinned).selected).toEqual(ui.selected);
        }
      } finally {
        dataset = h200;
      }
    },
  );

  it('defaults to the dashboard operation for the selection before legend visibility', async () => {
    dataset = makeCollectiveXDataset();
    try {
      for (const series of dataset.series.filter((s) => s.system.ep_size === 8))
        for (const point of series.points) point.components.pair_period = null;
      const ep8 = await readView('?epSize=8');
      const ui = dashboardEpControls([dataset], new URLSearchParams('cx_ep=8'));
      expect(ep8.params.operation).toBe(epOperation('pair_period', ui.hasPairPeriod));
      expect(ep8.ep.points).toEqual(chartPoints(ui.selected, 'roundtrip', 'p50', 'latency'));
      expect(ep8.ep.points).toHaveLength(10);
      const explicit = await readView('?epSize=8&operation=pair_period');
      expect(explicit.params.operation).toBe('pair_period');
      expect(explicit.ep.points).toEqual([]);
      const ep16 = await readView('?epSize=16&activeSeries=');
      expect(ep16.params.operation).toBe('pair_period');
      expect(ep16.ep.points).toEqual([]);
      expect(ep16.ep.ranges).toEqual(
        collectiveXRangeBands(
          collectiveXSeriesForRun([dataset.series[1]], '160'),
          'pair_period',
          'p50',
          'latency',
        ),
      );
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
      for (const query of [
        '?workload=deepseek-v4-pro&epSize=16',
        '?workload=deepseek-v4-pro&epSize=16&precision=fp8',
      ]) {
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
        expect(view.ep.fits[0].fit.r2).toBeCloseTo(1, 8);
        expect(view.ep.fits[0].fit.bandwidthShare).toBeGreaterThan(0);
        expect(view.ep.fits[0].fit.betaReliable).toBe(view.ep.fits[0].fit.bandwidthShare >= 0.25);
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

  it('keeps full source identities while the EP legend follows positive finite points at the selected percentile', async () => {
    dataset = buildDataset({ shards: [makeRawShard(), makeRawShard({ backend: 'nccl-ep' })] });
    try {
      for (const p of dataset.series[1].points) p.components.pair_period!.latency_us.p99 = null;
      const { ep, params } = await readView('?percentile=p99');
      const selected = collectiveXSeriesForRun(dataset.series, dataset.run.run_id);
      expect(params.activeSeries).toEqual(selected.map((s) => s.series_id));
      expect(ep.series).toEqual(selected);
      expect(ep.points).toEqual(chartPoints(selected, 'pair_period', 'p99', 'latency'));
      expect([...new Set(ep.points.map((p: { seriesId: string }) => p.seriesId))]).toEqual([
        selected[0].series_id,
      ]);
    } finally {
      dataset = h200;
    }
  });

  it('excludes omitted percentiles from projected fits and preserves an empty selection', async () => {
    dataset = makeMixedWorkloadDataset();
    try {
      const points = dataset.series[1].points;
      Reflect.deleteProperty(points[2].components.pair_period!.latency_us, 'p99');
      const view = await readView('?percentile=p99&backend=deepep-v2');
      expect(view.ep.points).toHaveLength(points.length - 1);
      const fit = view.ep.fits[0].fit;
      expect(fit.pointCount).toBe(view.ep.points.length);
      expect(fit.alphaUs).toBeCloseTo(480, 8);
      expect(fit.betaGbps).toBeCloseTo(64 / 1.2, 8);
      expect(Number.isFinite(fit.bandwidthShare)).toBe(true);
      const empty = await readView('?epSize=16');
      expect(empty.params).toMatchObject({ phase: 'decode', precision: 'fp8' });
      expect(empty.options).toMatchObject({
        precisions: [],
        phases: [],
        skus: ['all'],
        backends: ['all'],
      });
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
      expect(body.options).toMatchObject({
        skus: ['all', 'b200'],
        backends: ['all', 'deepep-v2', 'deepep-v26'],
      });
      expect(body.coverage[0].coverage[1]).toMatchObject({
        label: dataset.coverage[2].label,
        displayLabel: 'B200 · DeepEP V2.6 † · EP8 · Normal · Decode · BF16 · Kimi K3.1 Pro',
      });
      expect(body.coverage[0].coverage.at(-1).displayLabel).toContain('Kimi K3.1 Pro');
      expect(dataset.coverage[2]).not.toHaveProperty('displayLabel');
      expect(body.coverage[0].coverage).toMatchObject(
        dataset.coverage.filter((row) => row.workload === 'kimi-k3.1-pro'),
      );
      expect(body.knownSupport.normal.b200['deepep-v26'].ep16.status).toBe('works');

      const other = await readView('?workload=deepseek-v4-pro');
      expect(other.params.workload).toBe('deepseek-v4-pro');
      expect(other.options.epSizes).toEqual([8, 16]);
      expect(other.ep.series).toEqual(
        collectiveXSeriesForRun(dataset.series.slice(0, 1), dataset.run.run_id),
      );
      expect(other.coverage[0].coverage).toMatchObject(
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
  it('keeps full swap labels after visibility filtering without changing pool or series IDs', async () => {
    const pools = ['mi300x', 'mi300x-tw'];
    dataset = buildDatasetFromNeutral(
      { version: 1, requested_cases: pools.map((sku) => makeSwapRequestedCase(sku)) },
      pools.map((sku) => makeSwapDoc(sku)),
      swapMeta,
    );
    try {
      const all = await readView('');
      const point = all.swap.points.find((p: { sku: string }) => p.sku === 'mi300x-tw');
      expect(point.seriesLabel).toBe('MI300X (mi300x-tw) · 1 block');
      const filtered = await readView(`?swapSeries=${encodeURIComponent(point.seriesId)}`);
      expect(filtered.swap.points[0]).toEqual(point);
      expect(filtered.swap.ranges[0]).toMatchObject({
        label: 'MI300X (mi300x-tw)',
        sku: 'mi300x-tw',
      });
      expect(filtered.params.swapSeries).toEqual([point.seriesId]);
    } finally {
      dataset = h200;
    }
  });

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
  it('isolates the model-aware view URL without changing workload selection', async () => {
    dataset = makeMixedWorkloadDataset();
    try {
      const current = await readView('?v=2');
      expect(current.params.workload).toBe('kimi-k3.1-pro');
      expect(current).toEqual(await readView(''));
    } finally {
      dataset = h200;
    }
  });

  it('carries the CollectiveX cache tag, so an upload purge clears it with the run routes', async () => {
    const res = await get('');
    expect(res.status).toBe(200);
    expect(cachedJson).toHaveBeenLastCalledWith(expect.anything(), expect.anything(), {
      tag: 'collectivex',
    });
  });
});

it('keeps colliding swap seeds distinct through API selection, rankings and labels', async () => {
  const doc = makeSwapDoc();
  const row = doc.cases[0];
  doc.cases.push({
    ...row,
    seed: 7,
    latency: { ...row.latency, percentiles_us: { ...row.latency.percentiles_us, p50: 1 } },
  });
  dataset = buildDatasetFromNeutral(swapMatrix, [doc], swapMeta);
  try {
    const view = await readView('');
    const id = '170__swap-h200-dgxc-contiguous-0__1';
    expect(view.params.swapSeries).toEqual([id]);
    expect(view.params.swapSeedSeries).toEqual([`${id}__seed_0`, `${id}__seed_7`]);
    const legacy = await readView('?swapSeries=170__swap-h200-dgxc-contiguous-0__1');
    expect(legacy.swap).toEqual(view.swap);
    const [a, b] = view.params.swapSeedSeries;
    expect(a).not.toBe(b);
    const points = swapChartPoints([dataset], {
      direction: 'h2d',
      layout: 'contiguous',
      metric: 'bandwidth',
      percentile: 'p50',
    });
    expect(view.swap.points).toEqual(points);
    expect(new Set(points.map((p) => p.seriesId))).toEqual(new Set([id]));
    expect(new Set(points.map((p) => p.colorKey))).toEqual(new Set(['h200-dgxc:1']));
    expect(new Set(points.map((p) => p.seedColorKey)).size).toBe(2);
    expect(points[0].seriesLabel).toBe('H200 · 1 block · seed 0');
    expect(view.swap.ranges[0].points[0].members).toMatchObject([
      { seriesId: id, seedSeriesId: b, seed: 7, y: 1.024 },
      { seriesId: id, seedSeriesId: a, seed: 0, y: 0.512 },
    ]);
    const filtered = await readView(`?swapSeries=${encodeURIComponent(b)}`);
    expect(filtered.params.swapSeries).toEqual([id]);
    expect(filtered.params.swapSeedSeries).toEqual([b]);
    expect(filtered.swap.points).toHaveLength(1);
    expect(filtered.swap.points[0].seriesLabel).toBe('H200 · 1 block · seed 7');
    expect(filtered.swap.ranges[0].points[0].mid).toBe(1.024);
    doc.cases.pop();
    dataset = buildDatasetFromNeutral(swapMatrix, [doc], swapMeta);
    const single = await readView('');
    expect(single.params.swapSeedSeries).toEqual([a]);
  } finally {
    dataset = h200;
  }
});
