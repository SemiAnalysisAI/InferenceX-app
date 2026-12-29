import {
  collectiveXKnownSupport,
  collectiveXKnownVersions,
  COLLECTIVEX_KNOWN_FOOTNOTES,
  COLLECTIVEX_KNOWN_WORKLOADS,
  COLLECTIVEX_UNQUALIFIED_SUPPORT,
} from '@/components/collectivex/known-support';
import { GET as run } from '@/app/api/v1/collectivex/runs/[runId]/route';
import { GET as runs } from '@/app/api/v1/collectivex/runs/route';
import {
  chartPoints,
  collectiveXCoverageLabels,
  collectiveXRangeBands,
  fitAlphaBeta,
  workloadsWithVariants,
} from '@/components/collectivex/data';
import { CX_CHOICES, epOperation, resolveEpControls } from '@/components/collectivex/selection';
import { swapChartPoints, swapRangeBands, swapRooflines } from '@/components/collectivex/swap-data';
import { cachedJson, collectiveXCacheTag } from '@/lib/cache/api-cache';
import { runViewsRoute, ViewsApiParamError } from '@/lib/views-api/errors';
import {
  assertRunIdList,
  parseEnumParam,
  parseListParam,
  parseNumberParam,
  parseRunIdListParam,
  validateParams as validateViewParams,
} from '@/lib/views-api/params';
import { VIEW_QUERY_PARAMS } from '@/lib/views-api/registry';
import { readResponse, sourceRequest } from '@/lib/views-api/source';
import {
  COLLECTIVEX_DEFAULT_VERSION,
  COLLECTIVEX_VERSIONS,
  type CollectiveXDataset,
  type CollectiveXRunSummary,
} from '@semianalysisai/inferencex-db/collectivex/types';
import type { NextRequest } from 'next/server';
export const dynamic = 'force-dynamic';
export const maxDuration = 300;
export function GET(request: NextRequest) {
  return runViewsRoute('collectivex', async () => {
    const s = request.nextUrl.searchParams;
    validateViewParams(s, VIEW_QUERY_PARAMS.collectivex);
    // The reader revision partitions HTTP caches only. Keep it out of the filters.
    parseNumberParam(s.get('v'), 'v', 1, { integer: true, min: 1 });
    const requestedWorkload = s.get('workload');
    if (requestedWorkload !== null && !requestedWorkload.trim())
      throw new ViewsApiParamError('workload', 'Expected a nonempty workload / 模型键不能为空');
    const version = parseNumberParam(s.get('version'), 'version', COLLECTIVEX_DEFAULT_VERSION, {
      integer: true,
    });
    if (!(COLLECTIVEX_VERSIONS as readonly number[]).includes(version))
      throw new ViewsApiParamError('version', 'Unknown version', COLLECTIVEX_VERSIONS.map(String));
    const source = sourceRequest(request, '/api/v1/collectivex/runs', { version: String(version) });
    const list = await readResponse<{ runs: CollectiveXRunSummary[]; discovery_complete: boolean }>(
      await runs(source),
    );
    const suite = parseEnumParam(s.get('suite'), 'suite', ['all', ...CX_CHOICES.cx_suite], 'all');
    const runIds = s.has('runs')
      ? parseRunIdListParam(s.get('runs'), 'runs')
      : [list.runs.find((r) => r.measured_cases > 0)?.run_id ?? list.runs[0]?.run_id].filter(
          (id): id is string => Boolean(id),
        );
    // The discovered default is validated too: a malformed run id in the run
    // list must fail loudly rather than fan out to an odd upstream path.
    assertRunIdList(runIds, 'runs');
    const datasets = await Promise.all(
      runIds.map(async (runId) =>
        readResponse<CollectiveXDataset>(await run(source, { params: Promise.resolve({ runId }) })),
      ),
    );
    // Empty enum/number values use the data-dependent defaults. Empty lists
    // select nothing, and SKU/backend are literal strings (including '').
    const choice = <T extends string>(
      key: string,
      options: readonly [T, ...T[]],
      fallback = options[0],
    ) => parseEnumParam(s.get(key), key, options, fallback);
    const rawModes = s.get('modes');
    const {
      workloads: runWorkloads,
      workload: runWorkload,
      combined,
      epDatasets,
      epSizes,
      epSize,
      phases,
      phase,
      availableModes,
      modes,
      precisions: availablePrecisions,
      precision,
      sku,
      skuOptions,
      backend,
      backendOptions,
      selected,
      hasPairPeriod,
      visibleSeries: series,
    } = resolveEpControls(datasets, {
      activeSeries: s.get('activeSeries')?.split(','),
      workload: requestedWorkload,
      epSize: s.get('epSize')
        ? parseNumberParam(s.get('epSize'), 'epSize', 8, { integer: true, min: 1 })
        : undefined,
      phase: s.get('phase') ? choice('phase', CX_CHOICES.cx_phase) : undefined,
      modes:
        rawModes === null || rawModes.trim().toLowerCase() === 'all'
          ? undefined
          : parseListParam(rawModes, 'modes', CX_CHOICES.cx_mode),
      precision: s.get('precision') ? choice('precision', CX_CHOICES.cx_precision) : undefined,
      sku: s.get('sku') ?? undefined,
      backend: s.get('backend') ?? undefined,
    });
    // Only the explicit runs= sentinel selects from the curated tables. A
    // selected swap-only run (or an empty run list) still has no EP models.
    const supportOnly = s.has('runs') && runIds.length === 0;
    const workloads = supportOnly ? COLLECTIVEX_KNOWN_WORKLOADS : runWorkloads;
    const workload = supportOnly ? requestedWorkload : runWorkload;
    if (requestedWorkload !== null && !workloads.includes(requestedWorkload)) {
      throw new ViewsApiParamError(
        'workload',
        'Unknown EP workload / 当前运行中没有该 EP 模型',
        workloads,
      );
    }
    const variants = workloadsWithVariants([
      ...combined,
      ...epDatasets.flatMap(({ coverage }) => coverage),
    ]);
    const operation = choice(
      'operation',
      CX_CHOICES.cx_operation,
      epOperation(CX_CHOICES.cx_operation[0], hasPairPeriod),
    );
    const percentile = choice('percentile', CX_CHOICES.cx_percentile);
    const requestedYAxis = choice('yAxis', CX_CHOICES.cx_axis);
    // Token rate exists for the round trip only; fold to latency as the EP chart does.
    const yAxis =
      requestedYAxis === 'tokens-per-second' && operation !== 'roundtrip'
        ? 'latency'
        : requestedYAxis;
    const swapSeries = s.has('swapSeries') ? new Set(s.get('swapSeries')!.split(',')) : null;
    const swapDirection = choice('swapDirection', CX_CHOICES.cx_swap_direction);
    const swapLayout = choice('swapLayout', CX_CHOICES.cx_swap_layout);
    const swapMetric = choice('swapMetric', CX_CHOICES.cx_swap_metric);
    const swapPercentile = choice('swapPercentile', CX_CHOICES.cx_swap_percentile);
    const swapView = choice('swapView', CX_CHOICES.cx_swap_view);
    const swapPoints = swapChartPoints(datasets, {
      direction: swapDirection,
      layout: swapLayout,
      metric: swapMetric,
      percentile: swapPercentile,
    }).filter((p) => !swapSeries || swapSeries.has(p.seriesId) || swapSeries.has(p.seedSeriesId));
    const support = collectiveXKnownSupport(workload);
    const payload = {
      apiVersion: 'v1',
      view: 'collectivex',
      knownSupport: support ?? COLLECTIVEX_UNQUALIFIED_SUPPORT,
      knownSupportFootnotes: COLLECTIVEX_KNOWN_FOOTNOTES,
      knownVersions: Object.fromEntries(collectiveXKnownVersions(combined)),
      params: {
        version,
        runs: runIds,
        suite,
        workload,
        epSize,
        phase,
        modes,
        precision,
        operation,
        percentile,
        yAxis,
        sku,
        backend,
        activeSeries: series.map((item) => item.series_id),
        swapDirection,
        swapLayout,
        swapMetric,
        swapPercentile,
        swapView,
        swapSeries: [...new Set(swapPoints.map((p) => p.seriesId))],
        swapSeedSeries: [...new Set(swapPoints.map((p) => p.seedSeriesId))],
      },
      runs: list.runs.filter(
        (r) =>
          suite === 'all' ||
          (suite === 'swap'
            ? (r.swap_cases?.requested ?? 0) > 0
            : r.requested_cases - (r.kv_cases?.requested ?? 0) - (r.swap_cases?.requested ?? 0) >
              0),
      ),
      discoveryComplete: list.discovery_complete,
      coverage: collectiveXCoverageLabels(epDatasets, combined, variants),
      ep: {
        series,
        points: chartPoints(series, operation, percentile, yAxis, 'en', variants),
        ranges:
          backend === 'all'
            ? collectiveXRangeBands(selected, operation, percentile, yAxis, 'en', variants)
            : [],
        fits: series.map((item) => ({
          seriesId: item.series_id,
          fit: fitAlphaBeta(item, operation, percentile),
        })),
      },
      swap: {
        points: swapPoints,
        // Best and Range by SKU share the bands: best is members[0], range is lo/mid/hi.
        ranges: swapView === 'series' ? [] : swapRangeBands(swapPoints, swapMetric),
        rooflines: swapRooflines(swapPoints, swapDirection),
      },
      options: {
        workloads,
        epSizes,
        phases,
        modes: availableModes,
        precisions: availablePrecisions,
        skus: skuOptions,
        backends: backendOptions,
      },
    };
    // The CollectiveX tag, so an upload's purge (`/api/v1/invalidate?scope=collectivex`) clears it.
    return cachedJson(request, payload, { tag: collectiveXCacheTag() });
  });
}
