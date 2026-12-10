import type { NextRequest } from 'next/server';

import type { InferenceData } from '@/components/inference/types';
import { cachedJson } from '@/lib/cache/api-cache';
import { getCachedBenchmarks } from '@/lib/benchmarks/benchmark-query-cache.server';
import { DEFAULT_MODELS, Percentile, Scenario } from '@/lib/catalog/data-mappings';
import { resolveModelName } from '@/lib/catalog/model-name-resolver';
import {
  buildGpuTypeRatingRows,
  RATING_UNSETTLED_GPUS,
  unratedGpuTypes,
  type PooledRating,
  type PowerxRatingView,
} from '@/lib/power/rating-share';
import { loadFixture } from '@/lib/testing/test-fixtures';
import { csvResponse } from '@/lib/views-api/csv';
import { runViewsRoute, ViewsApiParamError } from '@/lib/views-api/errors';
import {
  parseDateParam,
  parseFormatParam,
  parseFreeListParam,
  parseScenarioParam,
  resolveModelParam,
  validateParams,
} from '@/lib/views-api/params';
import { VIEW_QUERY_PARAMS } from '@/lib/views-api/registry';
import { buildInferenceSeries } from '@/lib/views-api/series';
import { unofficialRunPayload } from '@/lib/views-api/source';

import { FIXTURES_MODE } from '@semianalysisai/inferencex-db/connection';
import type { BenchmarkRow } from '@semianalysisai/inferencex-db/queries/benchmarks';

export const dynamic = 'force-dynamic';

/**
 * GET /api/v1/views/powerx-rating
 *
 * Cross-model Draw vs Rating: every published point with measured GPU power, pooled
 * over the current models, as a share of each GPU type's TDP (lowest, median and
 * highest average, highest P90). GPU types with an unsettled rating are left out, and
 * `excludedGpus` names them, including a measured chip that has no verified TDP.
 *
 * Query params:
 * - sequence — scenario (default `agentic-traces`).
 * - models — optional comma list; default every current (non-deprecated) model.
 * - date — optional snapshot date (YYYY-MM-DD); latest when omitted.
 * - unofficialrun — optional run ids; each run adds an `overlays` entry.
 * - format — `json` (default) or `csv`.
 */

function resolveModels(value: string | null) {
  const names = parseFreeListParam(value);
  if (names.length > 0) return names.map((name) => resolveModelParam(name, 'models'));
  return [...DEFAULT_MODELS].flatMap((model) => resolveModelName(model) ?? []);
}

/** Every published point of the model, without the chart's axis window or frontier pruning. */
function measuredPoints(rows: readonly BenchmarkRow[], sequence: Scenario): InferenceData[] {
  const precisions = [...new Set(rows.map((row) => row.precision))];
  if (precisions.length === 0) return [];
  return [
    ...buildInferenceSeries(rows, {
      sequence,
      percentile: Percentile.P90,
      precisions,
      metricConfigKey: 'y_measuredAvgPower',
      xmode: 'interactivity',
      xmetric: 'p90_ttft',
      gpus: [],
      quickFilters: {
        vendors: [],
        frameworks: [],
        deployment: [],
        spec: [],
        power: [],
        topologies: [],
      },
      optimal: false,
      best: false,
      allPoints: true,
    }).observedPoints,
  ];
}

interface ModelPoints {
  model: string;
  points: InferenceData[];
}

function pool(pointsByModel: readonly ModelPoints[]): PooledRating {
  const gpus = buildGpuTypeRatingRows(pointsByModel);
  const perModel = new Map<string, number>();
  for (const row of gpus)
    for (const { model, points } of row.models)
      perModel.set(model, (perModel.get(model) ?? 0) + points);
  return {
    gpus,
    models: pointsByModel.flatMap(({ model }) =>
      perModel.has(model) ? [{ model, points: perModel.get(model)! }] : [],
    ),
    points: gpus.reduce((sum, row) => sum + row.rating.points, 0),
  };
}

export function GET(request: NextRequest) {
  return runViewsRoute('powerx-rating', async () => {
    const search = request.nextUrl.searchParams;
    validateParams(search, VIEW_QUERY_PARAMS['powerx-rating']);
    const sequence = parseScenarioParam(search, Scenario.AgenticTraces);
    const date = parseDateParam(search.get('date'), 'date');
    const format = parseFormatParam(search.get('format'));
    const models = resolveModels(search.get('models'));
    if (models.length === 0) throw new ViewsApiParamError('models', 'No models selected');

    const fixtures = FIXTURES_MODE ? loadFixture<BenchmarkRow[]>('benchmarks') : null;
    const rowsByModel = await Promise.all(
      models.map(async ({ displayName, dbModelKeys }) => ({
        model: displayName,
        rows: fixtures
          ? fixtures.filter((row) => (dbModelKeys as readonly string[]).includes(row.model))
          : await getCachedBenchmarks([...dbModelKeys], date),
      })),
    );
    const officialPoints: ModelPoints[] = rowsByModel.map(({ model, rows }) => ({
      model,
      points: measuredPoints(rows, sequence),
    }));
    const official = pool(officialPoints);

    const { benchmarks: overlayRows } = await unofficialRunPayload(request);
    const overlayPoints = [...new Set(overlayRows.map((row) => row.run_url))].map((runUrl) => {
      const runRows = overlayRows.filter((row) => row.run_url === runUrl);
      const pointsByModel: ModelPoints[] = models.map(({ displayName, dbModelKeys }) => ({
        model: displayName,
        points: measuredPoints(
          runRows.filter((row) => (dbModelKeys as readonly string[]).includes(row.model)),
          sequence,
        ),
      }));
      return { runUrl, pointsByModel };
    });
    const overlays = overlayPoints.map(({ runUrl, pointsByModel }) => ({
      runUrl,
      ...pool(pointsByModel),
    }));
    const unrated = unratedGpuTypes([
      ...officialPoints,
      ...overlayPoints.flatMap((overlay) => overlay.pointsByModel),
    ]);

    if (format === 'csv') {
      return csvResponse(
        [
          { source: 'official', gpus: official.gpus },
          ...overlays.map((o) => ({ source: o.runUrl ?? '', gpus: o.gpus })),
        ].flatMap(({ source, gpus }) =>
          gpus.map(({ rating, models: gpuModels, ...row }) => ({
            source,
            ...row,
            models: gpuModels.map((entry) => `${entry.model}:${entry.points}`).join(' '),
            ...rating,
          })),
        ),
      );
    }

    const body: PowerxRatingView & { apiVersion: 'v1' } = {
      view: 'powerx-rating',
      apiVersion: 'v1',
      params: {
        sequence,
        date: date ?? null,
        models: models.map((model) => model.displayName),
        unofficialrun: search.get('unofficialrun') ?? null,
      },
      excludedGpus: [...new Set([...RATING_UNSETTLED_GPUS, ...unrated])],
      ...official,
      overlays: overlays.map((overlay) => ({ ...overlay, runUrl: overlay.runUrl ?? '' })),
    };
    return cachedJson(request, body);
  });
}
