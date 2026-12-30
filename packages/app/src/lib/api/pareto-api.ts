import {
  DISPLAY_MODEL_TO_DB,
  POWER_METRIC_KEYS,
  isScenarioKey,
  rowToScenario,
} from '@semianalysisai/inferencex-constants';
import type { BenchmarkRow } from '@semianalysisai/inferencex-db/queries/benchmarks';

import { globalParetoFrontier } from '../charts/pareto-frontier';
import { toBenchmarkApiRow, type BenchmarkApiRow } from '../benchmarks/benchmark-api-row';
import { isRunId } from '../benchmarks/benchmark-request-params';
import { publicPreviewRow } from '../benchmarks/partner-preview';

export const PARETO_DIRECTIONS = ['min', 'max'] as const;
export const PARETO_PARAMETERS = [
  'model',
  'rawModel',
  'scenario',
  'sequence',
  'xMetric',
  'yMetric',
  'xDirection',
  'yDirection',
  'hardware',
  'framework',
  'precision',
  'date',
  'exact',
  'runId',
  'exactRun',
  'powerValid',
  'engine',
] as const;
const SOURCE_PARAMETERS = [
  'model',
  'date',
  'exact',
  'runId',
  'exactRun',
  'powerValid',
  'engine',
] as const;
const metricPattern = /^[a-z][a-z0-9_.]{0,99}$/u;

/**
 * AgentX (agentic-traces) defaults when an axis is omitted: the dashboard's
 * default chart, P90 interactivity (higher is better) against throughput per
 * GPU (higher is better). Fixed-sequence scenarios still require both axes.
 */
export const AGENTIC_PARETO_DEFAULTS = {
  xMetric: 'p90_intvty',
  xDirection: 'max',
  yMetric: 'tput_per_gpu',
  yDirection: 'max',
} as const;

export interface ParetoSelection {
  model: string;
  rawModel: string;
  scenario: string;
  /** The older name of `scenario`, kept in the response for existing clients. */
  sequence: string;
  xMetric: string;
  yMetric: string;
  xDirection: 'min' | 'max';
  yDirection: 'min' | 'max';
  hardware: string | null;
  framework: string | null;
  precision: string | null;
}

/** Reject ignored/ambiguous selectors rather than silently widening an analysis. */
export function parseParetoRequest(params: URLSearchParams): {
  selection: ParetoSelection;
  sourceParams: URLSearchParams;
} {
  for (const key of params.keys()) {
    if (
      !(PARETO_PARAMETERS as readonly string[]).includes(key) ||
      params.getAll(key).length !== 1
    ) {
      throw new Error(`Unknown or repeated parameter: ${key}`);
    }
    if (!params.get(key)) throw new Error(`Empty parameter: ${key}`);
  }
  const model = params.get('model') ?? '';
  const rawModel = params.get('rawModel') ?? '';
  if (!Object.hasOwn(DISPLAY_MODEL_TO_DB, model)) throw new Error('Unknown model');
  if (!DISPLAY_MODEL_TO_DB[model].includes(rawModel)) throw new Error('Unknown rawModel for model');
  const scenario = params.get('scenario') ?? params.get('sequence') ?? '';
  if (!isScenarioKey(scenario)) {
    throw new Error(
      params.has('sequence') && !params.has('scenario') ? 'Unknown sequence' : 'Unknown scenario',
    );
  }
  const agentic = scenario === 'agentic-traces';
  const xDefault = agentic && !params.has('xMetric');
  const yDefault = agentic && !params.has('yMetric');
  const xMetric = xDefault ? AGENTIC_PARETO_DEFAULTS.xMetric : (params.get('xMetric') ?? '');
  const yMetric = yDefault ? AGENTIC_PARETO_DEFAULTS.yMetric : (params.get('yMetric') ?? '');
  if (!metricPattern.test(xMetric) || !metricPattern.test(yMetric))
    throw new Error('Invalid metric key');
  const xDirection =
    xDefault && !params.has('xDirection')
      ? AGENTIC_PARETO_DEFAULTS.xDirection
      : params.get('xDirection');
  const yDirection =
    yDefault && !params.has('yDirection')
      ? AGENTIC_PARETO_DEFAULTS.yDirection
      : params.get('yDirection');
  if (xDirection !== 'min' && xDirection !== 'max') throw new Error('Invalid xDirection');
  if (yDirection !== 'min' && yDirection !== 'max') throw new Error('Invalid yDirection');
  const date = params.get('date');
  if (
    date &&
    (!/^\d{4}-\d{2}-\d{2}$/u.test(date) ||
      !Number.isFinite(Date.parse(date)) ||
      new Date(date).toISOString().slice(0, 10) !== date)
  ) {
    throw new Error('Invalid date');
  }
  for (const key of ['exact', 'exactRun']) {
    if (params.has(key) && !['true', 'false'].includes(params.get(key)!))
      throw new Error(`Invalid ${key}`);
  }
  if (params.get('exact') === 'true' && !date) throw new Error('exact=true requires date');
  const runId = params.get('runId');
  if (runId && !isRunId(runId)) throw new Error('Invalid runId');
  if (params.get('exactRun') === 'true' && !runId) throw new Error('exactRun=true requires runId');
  if (params.get('exactRun') === 'true' && (date || params.has('exact')))
    throw new Error('exactRun cannot be combined with date or exact');
  if (params.has('powerValid') && params.get('powerValid') !== 'strictV2')
    throw new Error('Unknown powerValid filter');
  if (
    [xMetric, yMetric].some((key) => (POWER_METRIC_KEYS as readonly string[]).includes(key)) &&
    params.get('powerValid') !== 'strictV2'
  )
    throw new Error('Power axes require powerValid=strictV2');
  const sourceParams = new URLSearchParams();
  for (const key of SOURCE_PARAMETERS) {
    if (params.has(key)) sourceParams.set(key, params.get(key)!);
  }
  return {
    selection: {
      model,
      rawModel,
      scenario,
      sequence: scenario,
      xMetric,
      yMetric,
      xDirection,
      yDirection,
      hardware: params.get('hardware'),
      framework: params.get('framework'),
      precision: params.get('precision'),
    },
    sourceParams,
  };
}

export function computeParetoResponse(
  rows: readonly BenchmarkRow[],
  selection: ParetoSelection,
  sourceUrl: string,
) {
  const selected = rows.filter(
    (row) =>
      row.model === selection.rawModel &&
      rowToScenario(row) === selection.scenario &&
      row.benchmark_type ===
        (selection.scenario === 'agentic-traces' ? 'agentic_traces' : 'single_turn') &&
      (!selection.hardware || row.hardware === selection.hardware) &&
      (!selection.framework || row.framework === selection.framework) &&
      (!selection.precision || row.precision === selection.precision),
  );
  const coordinates = new Map<string, { x: number; y: number; observations: BenchmarkRow[] }>();
  let eligible = 0;
  for (const row of selected) {
    const x = Object.hasOwn(row.metrics, selection.xMetric)
      ? row.metrics[selection.xMetric]
      : undefined;
    const y = Object.hasOwn(row.metrics, selection.yMetric)
      ? row.metrics[selection.yMetric]
      : undefined;
    if (
      typeof x !== 'number' ||
      typeof y !== 'number' ||
      !Number.isFinite(x) ||
      !Number.isFinite(y)
    )
      continue;
    eligible++;
    const key = `${x},${y}`;
    const existing = coordinates.get(key);
    if (existing) existing.observations.push(row);
    else coordinates.set(key, { x, y, observations: [row] });
  }
  const points = [...coordinates.values()];
  // Observations carry the same additive fields as /api/v1/benchmarks rows.
  const apiRows = new Map<BenchmarkRow, BenchmarkApiRow | Record<string, unknown>>();
  const withApiRows = (boundary: typeof points) =>
    boundary.map((point) => ({
      ...point,
      observations: point.observations.map((row) => {
        let apiRow = apiRows.get(row);
        if (!apiRow) {
          apiRow = publicPreviewRow(toBenchmarkApiRow(row));
          apiRows.set(row, apiRow);
        }
        return apiRow;
      }),
    }));
  return {
    source_url: sourceUrl,
    selection,
    counts: {
      returned: rows.length,
      selected: selected.length,
      eligible,
      missing_or_nonfinite: selected.length - eligible,
    },
    frontier: withApiRows(
      globalParetoFrontier(points, selection.xDirection === 'max', selection.yDirection === 'max'),
    ),
    hinterland: withApiRows(
      globalParetoFrontier(points, selection.xDirection !== 'max', selection.yDirection !== 'max'),
    ),
  };
}
