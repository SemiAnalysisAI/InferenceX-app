import { GET as videoRuns } from '@/app/api/video-runs/route';
import {
  publishedResultsSide,
  resultsClipEvidence,
  resultsClipPoints,
} from '@/components/video-benchmark/results-clips';
import {
  VIDEO_HISTORY_MAX_PAGES,
  VIDEO_HISTORY_PAGE_SIZE,
  type VideoHistoryPage,
} from '@/components/video-benchmark/history';
import type { VideoPoint } from '@/components/video-benchmark/metrics';
import { namedRunPoints, videoPoints } from '@/components/video-benchmark/points';
import {
  parseResultsState,
  resultProjection,
  workloadIdentity,
  type ResultCell,
} from '@/components/video-benchmark/results';
import { chartedCells } from '@/components/video-benchmark/results-chart';
import { resultsRaceBoard } from '@/components/video-benchmark/race-board';
import { RESULT_CSV_COLUMNS, resultCsvRows } from '@/components/video-benchmark/results-csv';
import type { StoredArtifact } from '@/components/video-benchmark/stored';
import { runViewsRoute, ViewsApiParamError } from '@/lib/views-api/errors';
import {
  parseEnumParam,
  parseRunIdParam,
  validateParams as validateViewParams,
} from '@/lib/views-api/params';
import { VIEW_QUERY_PARAMS } from '@/lib/views-api/registry';
import { readResponse, sourceRequest } from '@/lib/views-api/source';
import { toCsv } from '@/lib/views-api/csv';
import { publishedHistoryPage } from '@/lib/video/video-runs-read';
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

async function overviewResponse(request: NextRequest) {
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
  const projection = resultProjection(videoPoints([history]), state, named);
  const overview = compactOverview(projection);
  if (request.nextUrl.searchParams.get('format') === 'csv')
    return new Response(toCsv(resultCsvRows(overview), RESULT_CSV_COLUMNS), {
      headers: {
        ...headers,
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': 'attachment; filename="videogenx-results.csv"',
      },
    });
  const selected = resultsClipPoints(chartedCells(projection, state));
  const stored = new Map<string, Promise<StoredArtifact | null>>();
  const reads = await Promise.allSettled(
    selected.map(async (point) => {
      const key = JSON.stringify([point.runId, point.artifactId]);
      if (!stored.has(key))
        stored.set(
          key,
          (async () => {
            const read = (format: 'published' | 'live') =>
              videoRuns(
                sourceRequest(request, '/api/video-runs', {
                  run: point.runId,
                  artifact: String(point.artifactId),
                  format,
                }),
              );
            let response = await read('published');
            // Like the UI, an unstored named run carries PSNR without media.
            if (response.status === 204 && point.runId === state.unofficialRun)
              response = await read('live');
            return response.status === 204 ? null : readResponse<StoredArtifact>(response);
          })(),
        );
      const artifact = await stored.get(key)!;
      return artifact === null
        ? null
        : publishedResultsSide(artifact, compactPoint(projection.compactWorkloadKeys, point));
    }),
  );
  const sides = reads.flatMap((read) =>
    read.status === 'fulfilled' && read.value ? [read.value] : [],
  );
  const clipQuality = {
    status:
      sides.length === selected.length ? 'ready' : sides.length > 0 ? 'partial' : 'unavailable',
    groups: resultsClipEvidence(sides),
  };
  return NextResponse.json(
    {
      view: 'video',
      apiVersion: 'v1',
      ...overview,
      raceBoard: resultsRaceBoard(projection, state),
      clipQuality,
      params: { ...overview.state, precisions: overview.precisions, view: 'overview' },
      coverage: {
        pagesRead,
        maxPages: VIDEO_HISTORY_MAX_PAGES,
        nextPage,
        truncated: nextPage !== null,
      },
    },
    { headers },
  );
}

/** Published CI evidence only. Never accepts URLs, local bundles, or credentials. */
export function GET(request: NextRequest) {
  return runViewsRoute('video', () => {
    const s = request.nextUrl.searchParams;
    validateViewParams(s, VIEW_QUERY_PARAMS['video']);
    parseEnumParam(s.get('view'), 'view', ['overview'], 'overview');
    parseEnumParam(s.get('format'), 'format', ['json', 'csv'], 'json');
    if (s.has('unofficialrun') && s.has('unofficialruns'))
      throw new ViewsApiParamError('unofficialruns', 'Use one overlay parameter alias, not both');
    for (const key of ['unofficialrun', 'unofficialruns'])
      if (s.has(key)) parseRunIdParam(s.get(key), key);
    return overviewResponse(request);
  });
}
