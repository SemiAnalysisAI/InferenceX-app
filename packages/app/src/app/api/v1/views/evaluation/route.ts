import {
  validateParams as validateViewParams,
  matchesHardware,
  parseDateParam,
  parseFormatParam,
  parseFreeListParam,
  parsePrecisionsParam,
  resolveModelParam,
} from '@/lib/views-api/params';
import { VIEW_QUERY_PARAMS } from '@/lib/views-api/registry';
import { unofficialRunPayload } from '@/lib/views-api/source';
import type { NextRequest } from 'next/server';

import { FIXTURES_MODE } from '@semianalysisai/inferencex-db/connection';
import { readEachDb } from '@semianalysisai/inferencex-db/lib/payload-db';

import { mergeEvalResults } from '@semianalysisai/inferencex-db/queries/across-dbs';
import { getAllEvalResults, type EvalRow } from '@semianalysisai/inferencex-db/queries/evaluations';

import {
  aggregateEvaluationChartRows,
  buildEvalChangelogEntries,
  buildEvaluationChartRows,
} from '@/components/evaluation/chart-data';
import { resolveEvaluationDate } from '@/components/evaluation/date-resolution';
import type { EvaluationChartData } from '@/components/evaluation/types';
import { withholdsLayout, withoutLayout } from '@/lib/benchmarks/partner-preview';
import { cachedJson, cachedQuery } from '@/lib/cache/api-cache';
import { loadFixture } from '@/lib/testing/test-fixtures';
import { csvResponse } from '@/lib/views-api/csv';
import { runViewsRoute, ViewsApiParamError } from '@/lib/views-api/errors';

export const dynamic = 'force-dynamic';

/**
 * GET /api/v1/views/evaluation
 *
 * Aggregated evaluation chart rows for a model, benchmark, and run date — the
 * same latest-per-config, retry-averaged bars the `/infx/evaluation` dashboard
 * renders, computed by the shared `buildEvaluationChartRows` +
 * `aggregateEvaluationChartRows` (components/evaluation/chart-data).
 *
 * Query params:
 * - model      — required; display name (case-insensitive) or compare slug.
 * - benchmark  — eval task key; default: first available benchmark for the
 *                model (alphabetical). Unknown values are a 400 listing the
 *                model's available benchmarks.
 * - date       — `YYYY-MM-DD`; resolved to the nearest available eval date
 *                like the dashboard (`resolveEvaluationDate`). Default:
 *                latest available date.
 * - precisions — comma list (`fp4,fp8,...`); default: every precision present
 *                in the model's eval rows.
 * - format     — `json` (default) or `csv` (one flat row per config).
 *
 * JSON also returns `availableDates` (what the page's date picker offers) and
 * `changelog` (the configs measured on the resolved date, per benchmark).
 */

// Same cache key as /api/v1/evaluations: both routes read the identical raw
// eval_results rows, so they intentionally share one cached payload.
const getCachedEvalRows = cachedQuery(
  async () => mergeEvalResults(await readEachDb(getAllEvalResults)),
  'evaluations',
);

interface EvaluationBar {
  source: string;
  hwKey: string;
  label: string;
  score: EvaluationChartData['score'];
  stderr: EvaluationChartData['scoreError'];
  n: number;
  precision: EvaluationChartData['precision'];
  framework: EvaluationChartData['framework'];
  date: EvaluationChartData['date'];
  min: number | null;
  max: number | null;
  errorMin: number | null;
  errorMax: number | null;
  conc: number | null;
  engine: string;
  specMethod: string;
  chips: number | null;
  layout: EvaluationLayout | null;
  evalResultId: number | null;
  runUrl: string | null;
  samplesPath: string | null;
}

interface EvaluationPool {
  tp: number;
  ep: number;
  dpAttention: boolean;
  workers: number | null;
  chips: number | null;
}

interface EvaluationLayout {
  disagg: boolean;
  multinode: boolean;
  dp: number | null;
  prefill: EvaluationPool | null;
  decode: EvaluationPool;
}

/** Labels spell out the layout too, so a withheld one is removed before they are built. */
function withoutEvalLayout(row: EvalRow): EvalRow {
  return { ...withoutLayout(row), metrics: withoutLayout(row.metrics) } as EvalRow;
}

function barLayout(row: EvaluationChartData): EvaluationLayout {
  // Legacy rows store the whole deployment in both pool fields, so neither is a pool size.
  const unsplit = row.disagg && row.physicalChips === row.numDecodeGpu;
  return {
    disagg: row.disagg,
    multinode: row.isMultinode,
    dp: row.dp ?? null,
    prefill: row.disagg
      ? {
          tp: row.prefillTp,
          ep: row.prefillEp,
          dpAttention: row.prefillDpAttention,
          workers: row.prefillNumWorkers || null,
          chips: unsplit ? null : row.numPrefillGpu || null,
        }
      : null,
    decode: {
      tp: row.tp,
      ep: row.ep,
      dpAttention: row.dp_attention,
      workers: row.decodeNumWorkers || null,
      chips: unsplit ? null : row.numDecodeGpu || null,
    },
  };
}

/** The nested layout as flat columns; every column is present and blank when withheld. */
function csvRow({ layout, ...row }: EvaluationBar) {
  return {
    ...row,
    label: row.label.replaceAll('\n', ' '),
    disagg: layout?.disagg,
    multinode: layout?.multinode,
    dp: layout?.dp,
    prefillTp: layout?.prefill?.tp,
    prefillEp: layout?.prefill?.ep,
    prefillDpAttention: layout?.prefill?.dpAttention,
    prefillWorkers: layout?.prefill?.workers,
    prefillChips: layout?.prefill?.chips,
    decodeTp: layout?.decode.tp,
    decodeEp: layout?.decode.ep,
    decodeDpAttention: layout?.decode.dpAttention,
    decodeWorkers: layout?.decode.workers,
    decodeChips: layout?.decode.chips,
  };
}

/**
 * One source's bars: the dashboard's latest-per-config → retry-averaged
 * pipeline over `sourceRows`, narrowed to the `gpus` filter, with `n` = how
 * many repeated runs (retries/reruns) each aggregated bar averages. Official
 * rows pass the resolved snapshot date; an unofficial run is a single snapshot.
 */
function aggregatedBars(
  source: string,
  sourceRows: EvalRow[],
  selection: {
    benchmark: string | undefined;
    model: string;
    precisions: string[];
    gpus: string[];
    withheld: boolean;
  },
  date?: string,
): EvaluationBar[] {
  const chartRows = buildEvaluationChartRows(
    sourceRows,
    selection.benchmark,
    selection.model,
    selection.precisions,
    date,
  );
  // The chart draws a missing standard error as zero; the response keeps it missing.
  const withError = new Set(
    sourceRows
      .filter((row) => (row.metrics.em_strict_se ?? row.metrics.score_se) !== undefined)
      .map((row) => row.id),
  );
  const groupsWithError = new Set<string>();
  const groupSizes = new Map<string, number>();
  for (const row of chartRows) {
    const key = `${row.configId}|${row.conc}`;
    groupSizes.set(key, (groupSizes.get(key) ?? 0) + 1);
    if (withError.has(row.evalResultId)) groupsWithError.add(key);
  }
  const enabled = new Set(
    chartRows.map((row) => String(row.hwKey)).filter((key) => matchesHardware(key, selection.gpus)),
  );
  return aggregateEvaluationChartRows(chartRows, enabled).map((row) => {
    const key = `${row.configId}|${row.conc}`;
    const hasError = groupsWithError.has(key);
    // Database ids arrive as strings. Unofficial rows have no stored result behind their id.
    const id = source === 'official' ? Number(row.evalResultId) : null;
    return {
      source,
      hwKey: String(row.hwKey),
      label: row.configLabel,
      score: row.score,
      stderr: row.scoreError,
      n: groupSizes.get(key) ?? 1,
      precision: row.precision,
      framework: row.framework,
      date: row.date,
      min: row.minScore ?? null,
      max: row.maxScore ?? null,
      errorMin: hasError ? (row.errorMin ?? null) : null,
      errorMax: hasError ? (row.errorMax ?? null) : null,
      conc: row.conc || null,
      engine: row.engineLabel,
      specMethod: row.specDecode,
      chips: selection.withheld ? null : row.physicalChips || null,
      layout: selection.withheld ? null : barLayout(row),
      evalResultId: id,
      runUrl: row.runUrl ?? null,
      samplesPath: id === null ? null : `/api/v1/evaluations/${id}/samples`,
    };
  });
}

export function GET(request: NextRequest) {
  return runViewsRoute('evaluation', async () => {
    validateViewParams(request.nextUrl.searchParams, VIEW_QUERY_PARAMS['evaluation']);
    const search = request.nextUrl.searchParams;
    const model = resolveModelParam(search.get('model'));
    const requestedDate = parseDateParam(search.get('date'), 'date');
    const requestedPrecisions = parsePrecisionsParam(search.get('precisions'));
    const format = parseFormatParam(search.get('format'));
    const gpus = parseFreeListParam(search.get('gpus'));

    const withheld = withholdsLayout(model.displayName);
    const publicRows = (source: EvalRow[]) => (withheld ? source.map(withoutEvalLayout) : source);
    const rows = publicRows(
      FIXTURES_MODE ? loadFixture<EvalRow[]>('evaluations') : await getCachedEvalRows(),
    );

    const unofficialrun = search.get('unofficialrun');
    const { evaluations } = await unofficialRunPayload(request);
    const overlayRows = publicRows(evaluations);
    const modelRows = [...rows, ...overlayRows].filter((row) =>
      model.dbModelKeys.includes(row.model),
    );
    const benchmarks = [...new Set(modelRows.map((row) => row.task))].toSorted();

    const requestedBenchmark = search.get('benchmark');
    if (requestedBenchmark && !benchmarks.includes(requestedBenchmark)) {
      throw new ViewsApiParamError(
        'benchmark',
        `Unknown benchmark for ${model.displayName}: ${requestedBenchmark}`,
        benchmarks,
      );
    }
    const benchmark = requestedBenchmark ?? benchmarks[0];

    const availableDates = [
      ...new Set(
        rows
          .filter((row) => model.dbModelKeys.includes(row.model))
          .map((row) => row.date)
          .filter(Boolean),
      ),
    ].toSorted();
    const date = resolveEvaluationDate(requestedDate ?? '', availableDates);

    const precisions =
      requestedPrecisions.length > 0
        ? requestedPrecisions
        : [...new Set(modelRows.map((row) => row.precision))].toSorted();

    const selection = { benchmark, model: model.displayName, precisions, gpus, withheld };
    const outputRows = aggregatedBars('official', rows, selection, date || undefined);
    for (const runUrl of new Set(overlayRows.map((row) => row.run_url))) {
      outputRows.push(
        ...aggregatedBars(
          runUrl ?? 'unofficial',
          overlayRows.filter((row) => row.run_url === runUrl),
          selection,
        ),
      );
    }
    const params = {
      model: model.displayName,
      benchmark: benchmark ?? null,
      date: date || null,
      precisions,
      gpus,
      unofficialrun,
      format,
    };

    if (format === 'csv') {
      return csvResponse(outputRows.map(csvRow));
    }

    return cachedJson(request, {
      view: 'evaluation',
      apiVersion: 'v1',
      params,
      benchmarks,
      availableDates,
      changelog: buildEvalChangelogEntries(rows, date, model.displayName, precisions),
      rows: outputRows,
    });
  });
}
