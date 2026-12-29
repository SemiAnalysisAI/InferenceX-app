import {
  ADVANTAGE_GROUPINGS,
  advantageBars,
  advantageSeries,
} from '@/components/operatorx/compare/advantage';
import { comparisonValues } from '@/components/operatorx/compare/model';
import { caseIntensity, rooflineBound } from '@/components/operatorx/compare/roofline-bound';
import { binTokens, sizeBin } from '@/components/operatorx/model-view/OpBars';
import {
  hardwareLabel,
  measuredHardware,
  peakBandwidthTBs,
  peakTflops,
  scaleUpTBs,
} from '@/components/operatorx/compare/hardware';
import { metricById, METRICS, type MetricId } from '@/components/operatorx/compare/metrics';
import type { NextRequest } from 'next/server';

import { cachedJson, operatorXCacheTag } from '@/lib/cache/api-cache';
import { withholdsLayout } from '@/lib/benchmarks/partner-preview';
import { distributionView } from '@/lib/operatorx/distribution-view';
import { kernelTimes } from '@/lib/operatorx/kernel-times';
import { modelBreakdown, modelDiagram, modelScope } from '@/lib/operatorx/model-breakdown';
import { rooflineSummary } from '@/lib/operatorx/roofline-summary';
import {
  getComparison,
  getComparisonScope,
  getTimelines,
  isPartialComparison,
  listRuns,
} from '@/lib/operatorx/service';
import { DEFAULT_OPERATORX_MODEL, operatorXCategoryPath } from '@/lib/routing/operatorx-category';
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
  type ComparisonCase,
  comparisonModels,
  type ComparisonOp,
  comparisonView,
  type ComparisonView,
} from '@semianalysisai/inferencex-db/operatorx/compare';
import { rankedSlices, sliceKey } from '@semianalysisai/inferencex-db/operatorx/visualization';
import { KERNEL_CATEGORIES } from '@semianalysisai/inferencex-db/operatorx/timeline';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
export const maxDuration = 300;

const OPS = ['gemm', 'moe', 'attention'] as const satisfies readonly ComparisonOp[];
const STATUSES = ['ok', 'unsupported', 'error', 'missing', 'all'] as const;
const PRECISIONS = ['bf16', 'fp8', 'fp4'] as const;

/** Case filters: the model view's compute precision and half-octave token bin, and a slice. */
interface CaseFilter {
  /** `sliceKey`: the shape Metric vs size sweeps over the token count. */
  slice: string | null;
  precision: (typeof PRECISIONS)[number] | null;
  bin: number | null;
}
const NO_FILTER: CaseFilter = { precision: null, bin: null, slice: null };
const PAGE_SIZE = 100;
const VIEWS = ['rows', 'compare', 'model', 'timeline'] as const;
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
    'slice',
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
    'baseline',
    'groupBy',
    'matchedOnly',
    'normalized',
    'summaryPrecision',
    'summaryNormalized',
    'summarySharedOnly',
    'format',
  ],
  model: [
    'view',
    'model',
    'parallel',
    'hardware',
    'metric',
    'precision',
    'bin',
    'sweep',
    'unfold',
    'format',
  ],
  timeline: ['view', 'op', 'run', 'index', 'revision', 'format'],
};
const METRIC_IDS = METRICS.map((m) => m.id);
/** Run ids and revisions as the page-owned timelines route accepts them. */
const REF_PART = /^[\w.-]{1,128}$/;
/** The `parallel` value for one device, which has the empty split key. */
const ONE_DEVICE = '1';

/** Whether only models published without their layout contribute the case. */
const withheldCase = (view: ComparisonView, c: ComparisonCase) =>
  c.sources.length > 0 && c.sources.every((s) => withholdsLayout(view.models[s.model]));

/** The shapes Metric vs size offers, most cases first, and the one it opens on. */
function viewSlices(view: ComparisonView) {
  const slices = rankedSlices(
    view.op,
    view.cases.filter((c) => !withheldCase(view, c)),
  ).map(([key, indices]) => ({ key, cases: indices.length }));
  const picked = view.defaults.metricVsSizeSlice;
  return {
    slices,
    // Without withheld cases the default may be gone; the page needs two sizes for a line.
    slice: slices.some((s) => s.key === picked)
      ? picked
      : (slices.find((s) => s.cases > 1)?.key ?? null),
  };
}

const COMPUTE_UTIL = metricById('computeUtil');
const BANDWIDTH_UTIL = metricById('bandwidthUtil');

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
    const withheld = withheldCase(view, c);
    const slice = withheld ? null : sliceKey(view.op, c);
    if (filter.slice !== null && slice !== filter.slice) continue;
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
      // The link part would tell a withheld model's split.
      const parts = withheld ? null : bound;
      const intensity = withheld ? null : caseIntensity(c, hw);
      const share = (metric: typeof COMPUTE_UTIL) =>
        !withheld && latencyUs ? metric.value(c, latencyUs, hw) : null;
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
        roofline_compute_us: parts?.compute ?? null,
        roofline_memory_us: parts?.memory ?? null,
        roofline_link_us: parts?.link ?? null,
        flop_per_byte: intensity?.flopPerByte ?? null,
        effective_flop_per_byte: intensity?.effective ?? null,
        ridge_fraction: intensity?.ridge ?? null,
        peak_fraction: share(COMPUTE_UTIL),
        peak_bandwidth_fraction: share(BANDWIDTH_UTIL),
        slice,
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
  const baseline = s.get('baseline')?.trim().toLowerCase() || null;
  if (baseline && !hardware.includes(baseline))
    throw new ViewsApiParamError('baseline', `Unknown baseline: ${baseline}`, hardware);
  const groupBy = parseEnumParam(s.get('groupBy'), 'groupBy', ADVANTAGE_GROUPINGS, 'none');
  if (s.has('groupBy') && !baseline)
    throw new ViewsApiParamError('groupBy', 'groupBy needs baseline', hardware);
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
  // Only the op tabs have a baseline.
  if (baseline && !view.model) q.set('baseline', baseline);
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
        baseline,
        groupBy: baseline ? groupBy : null,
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
      advantage: baseline
        ? {
            baseline,
            metric,
            groupBy,
            hardware: advantageSeries(hardware, baseline, groupBy),
            bars: advantageBars(
              comparisonValues(view, metricById(metric), hardware),
              baseline,
              groupBy,
            ).map(({ hw, ...bar }) => ({ hardware: hw, ...bar })),
          }
        : null,
    },
    cache,
  );
}

const loadScopes = (model: string) =>
  Promise.all(OPS.map((op) => getComparisonScope(op, null, model)));

/** The three op views the model view reads, and the name `requested` resolves to. */
async function loadModel(requested: string | null) {
  try {
    const first = requested ?? DEFAULT_OPERATORX_MODEL;
    let scopes = await loadScopes(first);
    const models = [...new Set(scopes.flatMap(comparisonModels))].filter(
      (m) => !withholdsLayout(m),
    );
    const model = requested
      ? models.find((m) => m.toLowerCase() === requested.toLowerCase())
      : models.includes(first)
        ? first
        : (models[0] ?? first);
    // Scopes are keyed by the exact name.
    if (model && model !== first) scopes = await loadScopes(model);
    return { scopes, models, model };
  } catch (error) {
    console.error('OperatorX model view', error);
    throw new ViewsUpstreamError(503);
  }
}

/** `view=model`: the per-layer op bars and size lines of the /opx model view. */
async function modelResponse(request: NextRequest, s: URLSearchParams) {
  const metric = parseEnumParam(s.get('metric'), 'metric', METRIC_IDS, 'tflops') as MetricId;
  const sweep = parseBoolParam(s.get('sweep'), 'sweep', false);
  const requested = s.get('model');
  const { scopes, models, model } = await loadModel(requested);
  if (!model) throw new ViewsApiParamError('model', `Unknown model: ${requested}`, models);

  const parallelParam = s.get('parallel');
  const split = parallelParam ? (parallelParam === ONE_DEVICE ? '' : parallelParam) : null;
  const [gemm, moe, attention] = scopes.map((c) => comparisonView(c, null, model, split));
  const scope = modelScope({ gemm, moe, attention }, split);
  const parallel = scope.splits.map((o) => ({ key: o.key || ONE_DEVICE, label: o.label }));
  if (parallelParam && !parallel.some((o) => o.key === parallelParam))
    throw new ViewsApiParamError(
      'parallel',
      `Unknown parallel: ${parallelParam}`,
      parallel.map((o) => o.key),
    );

  const picked = parseFreeListParam(s.get('hardware'));
  const unknown = picked.find((h) => !scope.available.includes(h));
  if (unknown)
    throw new ViewsApiParamError('hardware', `Unknown hardware: ${unknown}`, scope.available);
  const hardware =
    picked.length > 0 ? scope.available.filter((h) => picked.includes(h)) : scope.available;
  const precision = s.get('precision')
    ? parseEnumParam(s.get('precision'), 'precision', scope.precisions, 'bf16')
    : scope.preferred;

  const { layersAt, folds } = modelDiagram(scope, model);
  // Fold keys are case-sensitive.
  const wanted = (s.get('unfold') ?? '')
    .split(',')
    .map((key) => key.trim())
    .filter(Boolean);
  const open = wanted.length === 1 && wanted[0] === 'all' ? folds : [...new Set(wanted)];
  const badFold = open.find((key) => !folds.includes(key));
  if (badFold)
    throw new ViewsApiParamError('unfold', `Unknown unfold: ${badFold}`, ['all', ...folds]);

  const breakdown = modelBreakdown(scope, layersAt, {
    model,
    metric: metricById(metric),
    hardware,
    precision,
    open: new Set(open),
  });
  const bin = s.get('bin')
    ? parseNumberParam(s.get('bin'), 'bin', 0, { min: 0, max: 1023, integer: true })
    : breakdown.defaultBin;
  if (s.get('bin') && !breakdown.bins.includes(bin!))
    throw new ViewsApiParamError('bin', `No case at bin: ${bin}`, breakdown.bins.map(String));

  const q = new URLSearchParams({ model });
  if (scope.split) q.set('parallel', scope.split);
  if (picked.length > 0) q.set('hardware', picked.join(','));
  if (s.get('metric')) q.set('metric', metric);
  if (s.get('precision') && precision) q.set('modelPrecision', precision);
  if (s.get('bin')) q.set('modelBin', String(bin));
  if (sweep) q.set('modelSweep', 'true');
  const { unit } = metricById(metric);
  return cachedJson(
    request,
    {
      view: 'operatorx',
      apiVersion: 'v1',
      params: {
        view: 'model',
        model,
        parallel: scope.split || ONE_DEVICE,
        hardware,
        metric,
        precision,
        bin,
        sweep,
        unfold: open,
        format: 'json',
      },
      options: {
        models,
        parallel,
        hardware: scope.available,
        precisions: scope.precisions,
        bins: breakdown.bins.map((b) => ({ bin: b, tokens: binTokens(b) })),
        folds,
      },
      url: `${operatorXCategoryPath('model')}?${q}`,
      unit: unit === '%' ? 'fraction' : unit,
      tokens: bin === null ? null : binTokens(bin),
      blocks: breakdown.blocks(bin, sweep),
    },
    scopes.some(isPartialComparison) ? { cacheControl: 'no-store' } : { tag: operatorXCacheTag() },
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
  const timeline = result.timelines[ref];
  return cachedJson(
    request,
    {
      view: 'operatorx',
      apiVersion: 'v1',
      params: { view: 'timeline', op, run, index, revision, format: 'json' },
      ref,
      categories: KERNEL_CATEGORIES,
      timeline: timeline ? { ...timeline, kernelTimes: kernelTimes(timeline) } : null,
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
    if (kind === 'model') return modelResponse(request, s);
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
    const { slices, slice: defaultSlice } = viewSlices(view);
    const slice = s.get('slice') || null;
    if (slice !== null && !slices.some((o) => o.key === slice))
      throw new ViewsApiParamError(
        'slice',
        `Unknown slice: ${slice}`,
        slices.map((o) => o.key),
      );
    const filter: CaseFilter = {
      slice,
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
          slice: filter.slice,
          page,
          format,
        },
        options: { ...viewOptions(comparison, view, models), slices },
        defaults: { slice: defaultSlice, rooflinePrecision: view.defaults.rooflinePrecision },
        url: pageUrl(op, view, picked, filter),
        total,
        pageSize: PAGE_SIZE,
        rows,
      },
      cache,
    );
  });
}
