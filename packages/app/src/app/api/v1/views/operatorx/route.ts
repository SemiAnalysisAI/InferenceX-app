import { rooflineBound } from '@/components/operatorx/compare/roofline-bound';
import { sizeBin } from '@/components/operatorx/model-view/OpBars';
import {
  hardwareLabel,
  measuredHardware,
  peakBandwidthTBs,
  peakTflops,
  scaleUpTBs,
} from '@/components/operatorx/compare/hardware';
import { METRICS, type MetricId } from '@/components/operatorx/compare/metrics';
import type { NextRequest } from 'next/server';

import { cachedJson, operatorXCacheTag } from '@/lib/cache/api-cache';
import { distributionView } from '@/lib/operatorx/distribution-view';
import { rooflineSummary } from '@/lib/operatorx/roofline-summary';
import {
  getComparison,
  getTimelines,
  isPartialComparison,
  listRuns,
} from '@/lib/operatorx/service';
import { operatorXCategoryPath } from '@/lib/routing/operatorx-category';
import { csvResponse } from '@/lib/views-api/csv';
import { runViewsRoute, ViewsApiParamError, ViewsUpstreamError } from '@/lib/views-api/errors';
import {
  parseBoolParam,
  parseEnumParam,
  parseFormatParam,
  parseFreeListParam,
  parseNumberParam,
  validateParams,
} from '@/lib/views-api/params';
import { VIEW_QUERY_PARAMS } from '@/lib/views-api/registry';
import {
  type Comparison,
  comparisonModels,
  type ComparisonOp,
  comparisonView,
  type ComparisonView,
} from '@semianalysisai/inferencex-db/operatorx/compare';
import { KERNEL_CATEGORIES } from '@semianalysisai/inferencex-db/operatorx/timeline';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
export const maxDuration = 300;

const OPS = ['gemm', 'moe', 'attention'] as const satisfies readonly ComparisonOp[];
const STATUSES = ['ok', 'unsupported', 'error', 'missing', 'all'] as const;
const PRECISIONS = ['bf16', 'fp8', 'fp4'] as const;

/** Model-view case filters: compute precision and the half-octave token bin it shows. */
interface CaseFilter {
  precision: (typeof PRECISIONS)[number] | null;
  bin: number | null;
}
const NO_FILTER: CaseFilter = { precision: null, bin: null };
const PAGE_SIZE = 100;
const VIEWS = ['rows', 'compare', 'timeline'] as const;
type ViewKind = (typeof VIEWS)[number];
/** Parameters each view reads; any other allowlisted parameter is rejected for that view. */
const VIEW_PARAMS: Record<ViewKind, readonly string[]> = {
  rows: [
    'view',
    'op',
    'workload',
    'model',
    'parallel',
    'hardware',
    'status',
    'precision',
    'bin',
    'page',
    'format',
  ],
  compare: [
    'view',
    'op',
    'workload',
    'model',
    'parallel',
    'hardware',
    'metric',
    'matchedOnly',
    'normalized',
    'summaryPrecision',
    'summaryNormalized',
    'summarySharedOnly',
    'format',
  ],
  timeline: ['view', 'op', 'run', 'index', 'revision', 'format'],
};
const METRIC_IDS = METRICS.map((m) => m.id);
/** Run ids and revisions as the page-owned timelines route accepts them. */
const REF_PART = /^[\w.-]{1,128}$/;
/** The `parallel` value for one device, which has the empty split key. */
const ONE_DEVICE = '1';

/** One case on one GPU: the case as described once, plus that GPU's newest result. */
function flatten(
  view: ComparisonView,
  hardware: readonly string[],
  status: (typeof STATUSES)[number],
  filter: CaseFilter = NO_FILTER,
  from = 0,
  to = Infinity,
) {
  const rows = [];
  let total = 0;
  for (let i = 0; i < view.cases.length; i++) {
    const c = view.cases[i];
    if (filter.precision !== null && c.computePrecision !== filter.precision) continue;
    if (filter.bin !== null && !(c.x !== null && c.x > 0 && sizeBin(c.x) === filter.bin)) continue;
    for (const hw of hardware) {
      const col = view.measurements[hw];
      const result = col?.status[i];
      // A GPU with no result for the case never ran it.
      if (!col || !result || (status !== 'all' && result !== status)) continue;
      if (total++ < from || total > to) continue;
      const latencyUs = col.latencyUs[i];
      const per = (v: number | null) =>
        v !== null && latencyUs !== null && latencyUs > 0 ? v / (latencyUs * 1e6) : null;
      const kernel = col.kernel[i];
      const bound = rooflineBound(c, hw);
      rows.push({
        case_key: c.key,
        op_type: c.opType,
        parallel: view.parallel || ONE_DEVICE,
        testlist: c.testlist,
        sources: c.sources.map((s) => ({ model: view.models[s.model], roles: s.roles })),
        shape: c.shape,
        precision: c.precision,
        compute_precision: c.computePrecision,
        x: c.x,
        dims: c.dims,
        flops: c.flops,
        bytes: c.bytes,
        hardware: hw,
        status: result,
        latency_us: latencyUs,
        tflops: per(c.flops),
        tb_s: per(c.bytes),
        roofline_us: bound?.us ?? null,
        roofline_share: bound && latencyUs ? bound.us / latencyUs : null,
        kernel: kernel === null ? null : view.kernels[kernel],
        cuda_graph: col.cudaGraph[i],
        run_id: col.runId[i],
        result_index: col.resultIndex[i],
        revision: col.revision[i],
      });
    }
  }
  return { rows, total };
}

type Row = ReturnType<typeof flatten>['rows'][number];

/** CSV cells are scalars: nested fields are flattened to readable text. */
function csvRow(row: Row): Record<string, unknown> {
  return {
    ...row,
    sources: row.sources.map((s) => `${s.model}: ${s.roles.join(' ')}`).join('; '),
    dims: Object.entries(row.dims)
      .map(([k, v]) => `${k}=${v}`)
      .join(' '),
  };
}

/** The dashboard page showing this selection, GPU picks included when narrowed. */
function pageUrl(
  op: ComparisonOp,
  view: ComparisonView,
  picked: readonly string[],
  filter: CaseFilter,
): string {
  const q = new URLSearchParams(
    view.model ? { model: view.model } : { workload: view.workload ?? '' },
  );
  if (view.parallel) q.set('parallel', view.parallel);
  if (picked.length > 0) q.set('hardware', picked.join(','));
  if (view.model && filter.precision) q.set('modelPrecision', filter.precision);
  if (view.model && filter.bin !== null) q.set('modelBin', String(filter.bin));
  return `${operatorXCategoryPath(view.model ? 'model' : op)}?${q}`;
}

/** The selectable workloads, models, splits and GPUs of a comparison. */
function viewOptions(comparison: Comparison, view: ComparisonView, models: string[]) {
  return {
    ops: OPS,
    workloads: comparison.workloads.map((w) => ({
      id: w.id,
      label: w.label,
      cases: w.cases,
      hardware: w.hardware,
    })),
    models,
    parallel: view.parallelOptions.map((o) => ({
      key: o.key || ONE_DEVICE,
      label: o.label,
      cases: o.cases,
    })),
    hardware: view.hardware.map((h) => ({ id: h.id, runner: h.runner, runs: h.runs })),
  };
}

/** Peak references the page normalizes against; null where no reference is documented. */
function hardwareReference(h: ComparisonView['hardware'][number]) {
  return {
    id: h.id,
    label: hardwareLabel(h.id),
    runner: h.runner,
    peakTflops: {
      bf16: peakTflops(h.id, 'bf16'),
      fp8: peakTflops(h.id, 'fp8'),
      fp4: peakTflops(h.id, 'fp4'),
    },
    memoryBandwidthTBs: peakBandwidthTBs(h.id),
    scaleUpTBs: scaleUpTBs(h.id),
    reference: h.reference
      ? {
          memoryBandwidthAssumed: h.reference.memoryBandwidthAssumed,
          source: h.reference.source,
          qualification: h.reference.qualification,
        }
      : null,
  };
}

interface CompareSelection {
  op: ComparisonOp;
  comparison: Comparison;
  view: ComparisonView;
  models: string[];
  picked: string[];
}

/**
 * `view=compare`: the /opx comparison panels. Box quantiles come from the same
 * distributionView and the median/best roofline bars from the same rooflineSummary the
 * page and its page-owned compare route use; caseIndices index the returned `cases`.
 */
function compareResponse(
  request: NextRequest,
  s: URLSearchParams,
  { op, comparison, view, models, picked }: CompareSelection,
) {
  const metric = parseEnumParam(s.get('metric'), 'metric', METRIC_IDS, 'tflops') as MetricId;
  const matchedOnly = parseBoolParam(s.get('matchedOnly'), 'matchedOnly', true);
  const normalized = parseBoolParam(s.get('normalized'), 'normalized', false);
  const summaryPrecision = s.has('summaryPrecision')
    ? parseEnumParam(s.get('summaryPrecision'), 'summaryPrecision', PRECISIONS, 'bf16')
    : view.defaults.rooflinePrecision;
  const summaryNormalized = parseBoolParam(
    s.get('summaryNormalized'),
    'summaryNormalized',
    view.defaults.rooflineNormalized,
  );
  const summarySharedOnly = parseBoolParam(s.get('summarySharedOnly'), 'summarySharedOnly', true);
  // The page charts GPUs with at least one successful result, narrowed by its GPU picks.
  const measured = measuredHardware([view]);
  const hardware = picked.length > 0 ? measured.filter((h) => picked.includes(h)) : measured;
  const distribution = distributionView(view, { metric, hardware, matchedOnly, normalized });
  const roofline = rooflineSummary(view, {
    precision: summaryPrecision,
    hardware,
    normalized: summaryNormalized,
    sharedOnly: summarySharedOnly,
  });
  const q = new URLSearchParams(
    view.model ? { model: view.model } : { workload: view.workload ?? '' },
  );
  if (view.parallel) q.set('parallel', view.parallel);
  if (picked.length > 0) q.set('hardware', picked.join(','));
  if (s.has('metric')) q.set('metric', metric);
  if (s.has('summaryPrecision') && summaryPrecision) q.set('summaryPrecision', summaryPrecision);
  if (s.has('summaryNormalized')) q.set('summaryNormalized', String(summaryNormalized));
  if (s.has('summarySharedOnly')) q.set('summarySharedOnly', String(summarySharedOnly));
  const cache = isPartialComparison(comparison)
    ? { cacheControl: 'no-store' }
    : { tag: operatorXCacheTag() };
  return cachedJson(
    request,
    {
      view: 'operatorx',
      apiVersion: 'v1',
      params: {
        view: 'compare',
        op,
        workload: view.workload,
        model: view.model,
        parallel: view.parallel || ONE_DEVICE,
        hardware,
        metric,
        matchedOnly,
        normalized,
        summaryPrecision,
        summaryNormalized,
        summarySharedOnly,
        format: 'json',
      },
      options: viewOptions(comparison, view, models),
      url: `${operatorXCategoryPath(view.model ? 'model' : op)}?${q}`,
      hardware: view.hardware.map(hardwareReference),
      cases: view.cases.map((c) => ({
        case_key: c.key,
        op_type: c.opType,
        shape: c.shape,
        precision: c.precision,
        compute_precision: c.computePrecision,
        x: c.x,
        flops: c.flops,
        bytes: c.bytes,
      })),
      distribution,
      rooflineSummary: roofline,
    },
    cache,
  );
}

/**
 * `view=timeline`: the kernel timeline CaseDetail draws for one stored result, read
 * through the same getTimelines as the page. `revision` defaults to the run's current
 * revision; a result that is gone, replaced or of another op family is a 404.
 */
async function timelineResponse(request: NextRequest, s: URLSearchParams, op: ComparisonOp) {
  const run = s.get('run');
  if (!run) throw new ViewsApiParamError('run', 'view=timeline needs run');
  if (!REF_PART.test(run)) throw new ViewsApiParamError('run', `Invalid run: ${run}`);
  if (!s.has('index')) throw new ViewsApiParamError('index', 'view=timeline needs index');
  const index = parseNumberParam(s.get('index'), 'index', 0, { min: 0, integer: true });
  let revision = s.get('revision');
  if (revision !== null && !REF_PART.test(revision))
    throw new ViewsApiParamError('revision', `Invalid revision: ${revision}`);
  let result;
  try {
    if (revision === null) {
      const runs = await listRuns();
      const ref = runs.find((r) => r.run_id === run);
      if (!ref) throw new ViewsUpstreamError(404, `Unknown run: ${run}`, 'run_not_found');
      revision = ref.revision ?? String(ref.run_attempt);
    }
    result = await getTimelines(op, [`${run}:${index}:${revision}`]);
  } catch (error) {
    if (error instanceof ViewsUpstreamError) throw error;
    console.error('OperatorX timeline view', error);
    throw new ViewsUpstreamError(503);
  }
  const ref = `${run}:${index}:${revision}`;
  if (!result.known)
    throw new ViewsUpstreamError(
      404,
      `No ${op} result ${index} at revision ${revision} of run ${run}`,
      'result_not_found',
    );
  return cachedJson(
    request,
    {
      view: 'operatorx',
      apiVersion: 'v1',
      params: { view: 'timeline', op, run, index, revision, format: 'json' },
      ref,
      categories: KERNEL_CATEGORIES,
      timeline: result.timelines[ref] ?? null,
    },
    { tag: operatorXCacheTag() },
  );
}

/**
 * GET /api/v1/views/operatorx
 *
 * OperatorX cross-hardware measurements as flat rows: one per case and GPU, each GPU's
 * newest stored result. Cases come from one workload source (default: the best-covered)
 * or every case one model contributes, at one device split.
 */
export function GET(request: NextRequest) {
  return runViewsRoute('operatorx', async () => {
    const s = request.nextUrl.searchParams;
    validateParams(s, VIEW_QUERY_PARAMS.operatorx);
    const kind = parseEnumParam(s.get('view'), 'view', VIEWS, 'rows');
    for (const key of s.keys())
      if (!VIEW_PARAMS[kind].includes(key))
        throw new ViewsApiParamError(
          key,
          `Parameter ${key} does not apply to view=${kind}`,
          VIEW_PARAMS[kind],
        );
    const format = parseFormatParam(s.get('format'));
    if (kind !== 'rows' && format !== 'json')
      throw new ViewsApiParamError('format', `view=${kind} is JSON only`, ['json']);
    const op = parseEnumParam(s.get('op'), 'op', OPS, 'gemm');
    if (kind === 'timeline') return timelineResponse(request, s, op);
    const status = parseEnumParam(s.get('status'), 'status', STATUSES, 'ok');
    if (s.has('workload') && s.has('model'))
      throw new ViewsApiParamError('model', 'Pass workload or model, not both');

    let comparison;
    try {
      comparison = await getComparison(op);
    } catch (error) {
      console.error('OperatorX view', error);
      throw new ViewsUpstreamError(503);
    }
    const models = comparisonModels(comparison);
    const workloadIds = comparison.workloads.map((w) => w.id);
    const workload = s.get('workload');
    if (workload && !workloadIds.includes(workload))
      throw new ViewsApiParamError('workload', `Unknown workload: ${workload}`, workloadIds);
    const modelParam = s.get('model');
    const model = modelParam
      ? models.find((m) => m.toLowerCase() === modelParam.toLowerCase())
      : null;
    if (modelParam && !model)
      throw new ViewsApiParamError('model', `Unknown model: ${modelParam}`, models);

    const parallelParam = s.get('parallel');
    const view = comparisonView(
      comparison,
      workload,
      model ?? null,
      parallelParam ? (parallelParam === ONE_DEVICE ? '' : parallelParam) : null,
    );
    const splits = view.parallelOptions.map((o) => o.key || ONE_DEVICE);
    if (parallelParam && !splits.includes(parallelParam))
      throw new ViewsApiParamError('parallel', `Unknown parallel: ${parallelParam}`, splits);

    const available = view.hardware.map((h) => h.id);
    const picked = parseFreeListParam(s.get('hardware'));
    const unknown = picked.find((h) => !available.includes(h));
    if (unknown)
      throw new ViewsApiParamError('hardware', `Unknown hardware: ${unknown}`, available);
    if (kind === 'compare')
      return compareResponse(request, s, { op, comparison, view, models, picked });
    const hardware = picked.length > 0 ? picked : available;
    const filter: CaseFilter = {
      precision: s.has('precision')
        ? parseEnumParam(s.get('precision'), 'precision', PRECISIONS, 'bf16')
        : null,
      bin: s.has('bin')
        ? parseNumberParam(s.get('bin'), 'bin', 0, { min: 0, max: 1023, integer: true })
        : null,
    };

    const page = parseNumberParam(s.get('page'), 'page', 0, { min: 0, integer: true });
    const { rows, total } =
      format === 'csv'
        ? flatten(view, hardware, status, filter)
        : flatten(view, hardware, status, filter, page * PAGE_SIZE, (page + 1) * PAGE_SIZE);
    const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
    if (page >= pages)
      throw new ViewsApiParamError('page', `page must be below ${pages}`, [String(pages - 1)]);

    // A comparison missing an unreadable run is served but not cached.
    const cache = isPartialComparison(comparison)
      ? { cacheControl: 'no-store' }
      : { tag: operatorXCacheTag() };
    if (format === 'csv') return csvResponse(rows.map(csvRow), cache);
    return cachedJson(
      request,
      {
        view: 'operatorx',
        apiVersion: 'v1',
        params: {
          op,
          workload: view.workload,
          model: view.model,
          parallel: view.parallel || ONE_DEVICE,
          hardware,
          status,
          precision: filter.precision,
          bin: filter.bin,
          page,
          format,
        },
        options: viewOptions(comparison, view, models),
        url: pageUrl(op, view, picked, filter),
        total,
        pageSize: PAGE_SIZE,
        rows,
      },
      cache,
    );
  });
}
