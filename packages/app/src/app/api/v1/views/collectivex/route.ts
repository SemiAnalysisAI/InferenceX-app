import {
  collectiveXKnownSupport,
  COLLECTIVEX_KNOWN_FOOTNOTES,
} from '@/components/collectivex/known-support';
import { GET as run } from '@/app/api/v1/collectivex/runs/[runId]/route';
import { GET as runs } from '@/app/api/v1/collectivex/runs/route';
import { chartPoints, collectiveXRangeBands, fitAlphaBeta } from '@/components/collectivex/data';
import {
  CX_CHOICES,
  epOperation,
  parseEpModes,
  resolveEpControls,
} from '@/components/collectivex/selection';
import { swapChartPoints, swapRangeBands, swapRooflines } from '@/components/collectivex/swap-data';
import { cachedJson, collectiveXCacheTag } from '@/lib/cache/api-cache';
import { runViewsRoute, ViewsApiParamError } from '@/lib/views-api/errors';
import {
  assertRunIdList,
  parseEnumParam,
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
    // Shared number and enum parsers treat an empty string as an omitted value.
    for (const [key, value] of s) {
      if (!value.trim())
        throw new ViewsApiParamError(key, 'Expected a nonempty filter / 筛选条件不能为空');
    }
    const version = parseNumberParam(s.get('version'), 'version', COLLECTIVEX_DEFAULT_VERSION, {
      integer: true,
    });
    if (!(COLLECTIVEX_VERSIONS as readonly number[]).includes(version))
      throw new ViewsApiParamError('version', 'Unknown version', COLLECTIVEX_VERSIONS.map(String));
    const requestedModes = parseEpModes(s.get('modes'));
    if (requestedModes === null) {
      throw new ViewsApiParamError('modes', 'Invalid EP modes / EP 模式无效', [
        ...CX_CHOICES.cx_mode,
        'all',
      ]);
    }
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
    const requestedWorkload = s.get('workload');
    const activeSeries = s.get('activeSeries')?.split(',');
    const {
      workloads,
      workload,
      unavailableWorkload,
      legacyWorkloadNotice,
      discardedFilters,
      epDatasets,
      hasPairPeriod,
      epSizes,
      epSize,
      phases,
      phase,
      availableModes,
      modes,
      precisions: availablePrecisions,
      precision,
      sku,
      backend,
      selected,
      visibleSeries: series,
    } = resolveEpControls(
      datasets,
      {
        workload: requestedWorkload,
        epSize: s.has('epSize')
          ? parseNumberParam(s.get('epSize'), 'epSize', 8, { integer: true, min: 1 })
          : undefined,
        phase: s.has('phase')
          ? parseEnumParam(s.get('phase'), 'phase', CX_CHOICES.cx_phase, 'decode')
          : undefined,
        modes: requestedModes,
        precision: s.has('precision')
          ? parseEnumParam(s.get('precision'), 'precision', CX_CHOICES.cx_precision, 'fp8')
          : undefined,
        sku: s.get('sku') ?? undefined,
        backend: s.get('backend') ?? undefined,
      },
      {
        // Run IDs and activeSeries have no cx_* counterpart.
        legacyLink: [...s.keys()].some((key) => key !== 'runs' && key !== 'activeSeries'),
        activeSeries,
      },
    );
    if (unavailableWorkload !== null) {
      throw new ViewsApiParamError(
        'workload',
        'Unknown EP workload / 当前运行中没有该 EP 模型',
        workloads,
      );
    }
    const requestedOperation = parseEnumParam(
      s.get('operation'),
      'operation',
      CX_CHOICES.cx_operation,
      'pair_period',
    );
    const operation = epOperation(requestedOperation, hasPairPeriod);
    const percentile = parseEnumParam(
      s.get('percentile'),
      'percentile',
      CX_CHOICES.cx_percentile,
      'p50',
    );
    const requestedYAxis = parseEnumParam(s.get('yAxis'), 'yAxis', CX_CHOICES.cx_axis, 'latency');
    // Token rate exists for the round trip only; fold to latency as the EP chart does.
    const yAxis =
      requestedYAxis === 'tokens-per-second' && operation !== 'roundtrip'
        ? 'latency'
        : requestedYAxis;
    const swapSeries = s.get('swapSeries')?.split(',');
    const swapDirection = parseEnumParam(
      s.get('swapDirection'),
      'swapDirection',
      CX_CHOICES.cx_swap_direction,
      'h2d',
    );
    const swapLayout = parseEnumParam(
      s.get('swapLayout'),
      'swapLayout',
      CX_CHOICES.cx_swap_layout,
      'contiguous',
    );
    const swapMetric = parseEnumParam(
      s.get('swapMetric'),
      'swapMetric',
      CX_CHOICES.cx_swap_metric,
      'bandwidth',
    );
    const swapPercentile = parseEnumParam(
      s.get('swapPercentile'),
      'swapPercentile',
      CX_CHOICES.cx_swap_percentile,
      'p50',
    );
    const swapView = parseEnumParam(s.get('swapView'), 'swapView', CX_CHOICES.cx_swap_view, 'best');
    const swapPoints = swapChartPoints(datasets, {
      direction: swapDirection,
      layout: swapLayout,
      metric: swapMetric,
      percentile: swapPercentile,
    }).filter((p) => !swapSeries || swapSeries.includes(p.seriesId));
    const payload = {
      apiVersion: 'v1',
      view: 'collectivex',
      legacyWorkloadNotice,
      knownSupport: collectiveXKnownSupport(workload),
      knownSupportFootnotes: COLLECTIVEX_KNOWN_FOOTNOTES,
      params: {
        version,
        runs: runIds,
        suite,
        workload,
        discardedFilters,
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
      coverage: epDatasets.map(({ runId, coverage }) => ({ runId, coverage })),
      ep: {
        series,
        points: chartPoints(series, operation, percentile, yAxis),
        ranges:
          backend === 'all' ? collectiveXRangeBands(selected, operation, percentile, yAxis) : [],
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
      },
    };
    // The CollectiveX tag, so an upload's purge (`/api/v1/invalidate?scope=collectivex`) clears it.
    return cachedJson(request, payload, { tag: collectiveXCacheTag() });
  });
}
