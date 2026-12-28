import { GET as videoRuns } from '@/app/api/video-runs/route';
import { clipSide, type ArtifactClips } from '@/components/video-benchmark/artifact-clips';
import { deadlineChoices } from '@/components/video-benchmark/deadline-choices';
import {
  publishedResultsSide,
  resultsClipEvidence,
  resultsClipPoints,
  type ResultsClipSide,
} from '@/components/video-benchmark/results-clips';
import {
  VIDEO_HISTORY_MAX_PAGES,
  VIDEO_HISTORY_PAGE_SIZE,
  type VideoHistoryPage,
} from '@/components/video-benchmark/history';
import { enginesView } from '@/components/video-benchmark/engine-rows';
import { cardMemoryGb, enginePeakMemoryMb } from '@/components/video-benchmark/peak-memory';
import type { VideoPoint } from '@/components/video-benchmark/metrics';
import { namedRunPoints } from '@/components/video-benchmark/points';
import { dashboardPoints } from '@/components/video-benchmark/preview-points';
import {
  parseResultsState,
  resultProjection,
  workloadIdentity,
  type ResultCell,
  type ResultsState,
} from '@/components/video-benchmark/results';
import {
  chartedCells,
  resultsDetailCell,
  resultsPointKey,
} from '@/components/video-benchmark/results-chart';
import { RESULT_CSV_COLUMNS, resultCsvRows } from '@/components/video-benchmark/results-csv';
import { videoPowerChips } from '@/components/video-benchmark/power-telemetry';
import { powerTrace } from '@/components/video-benchmark/results-evidence';
import { repeatability } from '@/components/video-benchmark/repeatability';
import { scalingView } from '@/components/video-benchmark/scaling';
import { deploymentSettings, gpuLayout, launchArgv } from '@/components/video-benchmark/settings';
import { videoReproduce } from '@/components/video-benchmark/reproduce';
import { pointCell, type StoredArtifact } from '@/components/video-benchmark/stored';
import { timeSplit } from '@/components/video-benchmark/time-split';
import type { FrameScans } from '@/components/video-benchmark/visual-checks';
import { runViewsRoute, ViewsApiParamError } from '@/lib/views-api/errors';
import {
  assertRunIdList,
  parseEnumParam,
  parsePueParam,
  validateParams as validateViewParams,
} from '@/lib/views-api/params';
import { VIEW_QUERY_PARAMS } from '@/lib/views-api/registry';
import { readResponse, sourceRequest } from '@/lib/views-api/source';
import { toCsv } from '@/lib/views-api/csv';
import { publishedHistoryPage } from '@/lib/video/video-runs-read';
import {
  isVideoPowerXXMetric,
  VIDEO_POWERX_DEFAULT_X,
  VIDEO_X_FIELDS,
  videoPowerXCells,
  videoPowerXData,
  videoPowerXView,
} from '@/lib/power/video-powerx';
import {
  buildPowerBreakdowns,
  powerBreakdownInteractivity,
} from '@/components/inference/utils/power-breakdown';
import { SYSTEM_POWER_MODEL_REVISION } from '@/lib/power/system-power-categories';
import { type NextRequest, NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';
export const maxDuration = 300;
const headers = { 'Cache-Control': 'private, no-store' };

type Projection = ReturnType<typeof resultProjection>;

const compactPoint = (keys: Projection['compactWorkloadKeys'], point: VideoPoint): VideoPoint => ({
  ...point,
  workloadKey: point.workloadKey ? (keys.get(point.workloadKey) ?? null) : null,
});

/**
 * Names each workload by its compact key, the options.workloads key, and carries its canonical
 * identity once, on that option. /vgx keeps canonical keys on its points: cell metadata and clip
 * pairing are read from them.
 */
function compactOverview({ compactWorkloadKeys: keys, ...projection }: Projection) {
  const cells = (list: ResultCell[]) =>
    list.map((cell) => ({ ...cell, point: compactPoint(keys, cell.point) }));
  const canonicalKeys = new Map([...keys].map(([canonical, key]) => [key, canonical]));
  return {
    ...projection,
    cells: cells(projection.cells),
    overlayCells: cells(projection.overlayCells),
    workloadMix: cells(projection.workloadMix),
    history: cells(projection.history),
    chipConfigs: projection.chipConfigs.map(({ key, point }) => ({
      key,
      point: compactPoint(keys, point),
    })),
    workloadKey: projection.workloadKey && (keys.get(projection.workloadKey) ?? null),
    options: {
      ...projection.options,
      workloads: projection.options.workloads.map((workload) => ({
        ...workload,
        identity: workloadIdentity(canonicalKeys.get(workload.key)),
      })),
    },
  };
}

const VIEWS = ['overview', 'scaling', 'engines', 'repeatability', 'detail', 'powerx'] as const;
type View = (typeof VIEWS)[number];

type ArtifactPoint = Pick<VideoPoint, 'runId' | 'artifactId' | 'preview'>;

/** One read of a point's artifact as /vgx makes it; null without one, as for a preview point. */
async function readPoint<T>(
  request: NextRequest,
  point: ArtifactPoint,
  format: 'published' | 'clips' | 'scans' | 'live',
): Promise<T | null> {
  if (point.preview) return null;
  const response = await videoRuns(
    sourceRequest(request, '/api/video-runs', {
      run: point.runId,
      artifact: String(point.artifactId),
      format,
    }),
  );
  return response.status === 204 ? null : readResponse<T>(response);
}

/** Like the UI, an unstored named run is read live and carries PSNR without media. */
const readLive = (request: NextRequest, point: ArtifactPoint, unofficialRun: string | null) =>
  point.runId === unofficialRun ? readPoint<StoredArtifact>(request, point, 'live') : null;

async function readSide(
  request: NextRequest,
  point: VideoPoint,
  unofficialRun: string | null,
): Promise<ResultsClipSide | null> {
  const [clips, scans] = await Promise.all([
    readPoint<ArtifactClips>(request, point, 'clips'),
    readPoint<FrameScans>(request, point, 'scans'),
  ]);
  if (clips) return { ...clipSide(clips, point), visual: new Map(scans?.[point.id]) };
  const live = await readLive(request, point, unofficialRun);
  return live && publishedResultsSide(live, point);
}

/** The History pages after `first`, which /vgx reads after it for repeatability only. */
async function laterPages(request: NextRequest, first: VideoHistoryPage) {
  const read: VideoHistoryPage[] = [];
  for (let page = first.nextPage; page !== null;) {
    const data = await publishedHistoryPage(
      await videoRuns(
        sourceRequest(request, '/api/video-runs', {
          format: 'history',
          page: String(page),
          pages: String(VIDEO_HISTORY_MAX_PAGES),
        }),
      ),
    );
    read.push(data);
    page = data.nextPage !== null && data.nextPage > page ? data.nextPage : null;
  }
  return read;
}

/**
 * Scaling, Engines, repeatability and deployment detail through the helpers /vgx calls, on the
 * projection it makes: hidden hardware kept in, each view leaving it out. Cells name their workload
 * by compact key, as the overview's do.
 */
async function projectedView(
  request: NextRequest,
  view: Exclude<View, 'overview'>,
  history: VideoHistoryPage,
  state: ResultsState,
  points: VideoPoint[],
  named: VideoPoint[],
  projection: Projection,
) {
  const keys = projection.compactWorkloadKeys;
  const cell = (item: ResultCell) => ({ ...item, point: compactPoint(keys, item.point) });
  if (view === 'scaling')
    return {
      lines: scalingView(projection, state).map(({ series, line: { baseline, steps } }) => ({
        key: series.key,
        hardwareKey: series.hardwareKey,
        engine: series.engine,
        optimizations: series.optimizations,
        precision: series.precision,
        lossy: series.lossy,
        overlay: series.overlay,
        baseline: cell(baseline),
        steps: steps.map((step) => ({ ...step, cell: cell(step.cell) })),
      })),
    };
  if (view === 'engines') {
    const table = enginesView(projection, state, points, named);
    return {
      engines: table?.engines ?? [],
      rows: (table?.rows ?? []).map((row) => ({
        ...row,
        cells: Object.fromEntries([...row.cells].map(([engine, item]) => [engine, cell(item)])),
        measured: [...row.measured],
      })),
    };
  }
  if (view === 'detail') {
    // History carries none of these; the artifact read the detail page makes supplies them all.
    const opened = resultsDetailCell(projection, state);
    const artifact =
      opened &&
      ((await readPoint<StoredArtifact>(request, opened.point, 'published')) ??
        (await readLive(request, opened.point, state.unofficialRun)));
    const stored = opened && artifact ? pointCell(artifact, opened.point) : null;
    const settings =
      opened && stored && deploymentSettings(stored.bundle, stored.cell, opened.point);
    return {
      cell: opened ? cell(opened) : null,
      detail:
        opened && stored && settings
          ? {
              settings,
              gpuLayout: gpuLayout(settings),
              launchArgv: launchArgv(stored.cell.spec),
              reproduce: videoReproduce(stored.bundle, stored.cell),
              timeSplit: timeSplit(stored.cell),
              peakMemoryMb: enginePeakMemoryMb(stored.bundle, stored.cell),
              cardMemoryGb: cardMemoryGb(opened.point.hardwareKey ?? ''),
              powerTrace: powerTrace(stored.bundle, stored.cell).map(
                ({ seconds, watts, perGpuWatts }) => ({ seconds, watts, perGpuWatts }),
              ),
              powerChips: videoPowerChips(stored.bundle, stored.cell),
            }
          : null,
    };
  }
  const published = dashboardPoints([history, ...(await laterPages(request, history))]);
  const withRepeatability = (list: ResultCell[]) =>
    list
      .filter((item) => !state.hidden.includes(item.point.hardwareKey ?? ''))
      .map((item) => ({
        ...cell(item),
        repeatability: repeatability(item.point, published),
      }));
  return {
    cells: withRepeatability(projection.cells),
    overlayCells: withRepeatability(projection.overlayCells),
    history: withRepeatability(projection.history),
  };
}

async function viewResponse(
  request: NextRequest,
  view: View,
  format: 'json' | 'csv',
  pue: number | undefined,
) {
  const historyRead = await videoRuns(
    sourceRequest(request, '/api/video-runs', {
      format: 'history',
      page: '1',
      pages: String(VIDEO_HISTORY_MAX_PAGES),
    }),
  );
  const history = await publishedHistoryPage(historyRead);
  const { nextPage } = history;
  const pagesRead =
    nextPage === null
      ? Math.max(1, Math.ceil(history.entries.length / VIDEO_HISTORY_PAGE_SIZE))
      : nextPage - 1;
  const state = parseResultsState(request.nextUrl.search);
  let named = namedRunPoints([history], state.unofficialRun);
  if (named.length === 0 && state.unofficialRun)
    // Like the UI, an unstored run is read live from its artifacts.
    named = namedRunPoints(
      [
        history,
        await readResponse<VideoHistoryPage>(
          await videoRuns(
            sourceRequest(request, '/api/video-runs', { run: state.unofficialRun, format: 'live' }),
          ),
        ),
      ],
      state.unofficialRun,
    );
  const coverage = {
    pagesRead,
    maxPages: VIDEO_HISTORY_MAX_PAGES,
    nextPage,
    truncated: nextPage !== null,
  };
  const points = dashboardPoints([history]);
  if (view === 'powerx') {
    const x = request.nextUrl.searchParams.get('r_x');
    const selection = {
      model: state.model!,
      workload: state.workload,
      precisions: state.precisions,
      x: isVideoPowerXXMetric(x) ? x : VIDEO_POWERX_DEFAULT_X,
    };
    const data = videoPowerXView(points, selection, pue);
    // The Breakdown stack, as the inference view returns it for token rows.
    const powerBreakdowns = buildPowerBreakdowns(
      videoPowerXData(videoPowerXCells(points, selection).cells, selection.x, pue).points,
      'en',
      powerBreakdownInteractivity(VIDEO_X_FIELDS[selection.x]),
    ).map(({ points: entries, ...series }) => ({
      ...series,
      modelRevision: SYSTEM_POWER_MODEL_REVISION,
      points: entries.map(
        ({ point, configKey: _key, configLabel: _label, concurrency: _gpus, ...entry }) => ({
          key: point.video!.key,
          gpus: point.tp,
          ...entry,
        }),
      ),
    }));
    return NextResponse.json(
      {
        view: 'video',
        apiVersion: 'v1',
        ...data,
        powerBreakdowns,
        params: {
          view,
          r_model: data.model,
          r_workload: data.workload,
          r_x: data.x.metric,
          // Echoed only when given, so responses without it are unchanged.
          ...(pue === undefined ? {} : { pue }),
        },
        coverage,
      },
      { headers },
    );
  }
  if (view !== 'overview') {
    const all = resultProjection(points, { ...state, hidden: [] }, named);
    const data = await projectedView(request, view, history, state, points, named, all);
    const params = {
      ...all.state,
      hidden: state.hidden,
      precisions: all.precisions,
      view,
    };
    return NextResponse.json(
      { view: 'video', apiVersion: 'v1', ...data, params, coverage },
      { headers },
    );
  }
  const projection = resultProjection(points, state, named);
  const overview = compactOverview(projection);
  if (format === 'csv')
    return new Response(toCsv(resultCsvRows(overview), RESULT_CSV_COLUMNS), {
      headers: {
        ...headers,
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': 'attachment; filename="videogenx-results.csv"',
      },
    });
  const selected = resultsClipPoints(chartedCells(projection, state));
  const reads = await Promise.allSettled(
    selected.map((point) =>
      readSide(request, compactPoint(projection.compactWorkloadKeys, point), state.unofficialRun),
    ),
  );
  const sides = reads.flatMap((read) =>
    read.status === 'fulfilled' && read.value ? [read.value] : [],
  );
  const clipQuality = {
    status:
      sides.length === selected.length ? 'ready' : sides.length > 0 ? 'partial' : 'unavailable',
    groups: resultsClipEvidence(sides),
  };
  const choices = deadlineChoices(projection.cells, state.deadlineSeconds, state.costTier);
  return NextResponse.json(
    {
      view: 'video',
      apiVersion: 'v1',
      ...overview,
      deadlineChoices: {
        ...choices,
        byTime: choices.byTime.map(resultsPointKey),
        participating: choices.participating.map(resultsPointKey),
        allocated: choices.allocated.map(resultsPointKey),
      },
      clipQuality,
      params: {
        ...overview.state,
        precisions: overview.precisions,
        view: 'overview',
      },
      coverage,
    },
    { headers },
  );
}

/** Published CI evidence only. Never accepts URLs, local bundles, or credentials. */
export function GET(request: NextRequest) {
  return runViewsRoute('video', () => {
    const s = request.nextUrl.searchParams;
    validateViewParams(s, VIEW_QUERY_PARAMS['video']);
    const view = parseEnumParam(s.get('view'), 'view', VIEWS, 'overview');
    const format = parseEnumParam(s.get('format'), 'format', ['json', 'csv'], 'json');
    if (format === 'csv' && view !== 'overview')
      throw new ViewsApiParamError('format', 'CSV is only available for view=overview');
    if (view === 'powerx') {
      if (!s.get('r_model'))
        throw new ViewsApiParamError('r_model', 'view=powerx needs r_model, a video model id');
      if (s.has('unofficialrun') || s.has('unofficialruns'))
        throw new ViewsApiParamError('unofficialruns', 'view=powerx charts published runs only');
    }
    // Facility PUE for the modeled facility values view=powerx returns; no other view models it.
    const pue = parsePueParam(s.get('pue'));
    if (pue !== undefined && view !== 'powerx')
      throw new ViewsApiParamError('pue', 'pue applies to view=powerx only', ['powerx']);
    if (view === 'detail' && !s.get('r_point'))
      throw new ViewsApiParamError('r_point', 'view=detail needs r_point=runId:pointId');
    if (s.has('unofficialrun') && s.has('unofficialruns'))
      throw new ViewsApiParamError('unofficialruns', 'Use one overlay parameter alias, not both');
    for (const key of ['unofficialrun', 'unofficialruns']) {
      const overlay = s.get(key);
      if (overlay) assertRunIdList([overlay], key);
    }
    return viewResponse(request, view, format, pue);
  });
}
