import { clipSide, type ArtifactClips } from '@/components/video-benchmark/artifact-clips';
import { VIDEO_HISTORY_MAX_PAGES } from '@/components/video-benchmark/history';
import {
  videoClipSourceKey,
  type VideoInitialData,
} from '@/components/video-benchmark/initial-data';
import { namedRunPoints } from '@/components/video-benchmark/points';
import { dashboardPoints } from '@/components/video-benchmark/preview-points';
import { parseResultsState, resultProjection } from '@/components/video-benchmark/results';
import { chartedCells, stageOpenings } from '@/components/video-benchmark/results-chart';
import { resultsClipPoints } from '@/components/video-benchmark/results-clips';
import { publishedHistoryPage, videoRunsRead } from './video-runs-read';
import { publishedVideoReadable } from './video-read-cache';

export type VideoPageSearchParams = Record<string, string | string[] | undefined>;

/** Preserve the first value of repeated keys, as URLSearchParams.get does in the browser. */
export function videoPageSearch(params: VideoPageSearchParams) {
  const search = new URLSearchParams();
  for (const [key, values] of Object.entries(params))
    for (const value of Array.isArray(values) ? values : values === undefined ? [] : [values])
      search.append(key, value);
  return search.toString();
}

/** Reuse the read-only transport in process, including its replay gate. */
export async function loadVideoPageData(params: VideoPageSearchParams): Promise<VideoInitialData> {
  const state = parseResultsState(videoPageSearch(params));
  const initial: VideoInitialData = { state, history: null, sides: {} };
  // A seed stops the client read, and without a published source the transport has only an
  // empty History; local fixture and replay data reach the browser through that client read.
  if (!publishedVideoReadable()) return initial;

  try {
    const historyResponse = await videoRunsRead({
      format: 'history',
      page: '1',
      pages: String(VIDEO_HISTORY_MAX_PAGES),
    });
    // The shared cache serves a degraded read without retaining it; a seed would retain it
    // for this document and stop the browser's own read.
    const data = await publishedHistoryPage(historyResponse);
    const pages = [data];
    initial.history = { pages, replay: historyResponse.headers.get('x-videogenx-replay') === '1' };
    const projection = resultProjection(
      dashboardPoints(pages),
      state,
      namedRunPoints(pages, state.unofficialRun),
    );
    const leads = resultsClipPoints(chartedCells(projection, state));
    // The stage opens on its own deployment, which the first render must not fetch again.
    const points = [...new Set([...leads, ...stageOpenings(projection, state, leads)])];
    const sides = await Promise.allSettled(
      points.map(async (point) => {
        const response = await videoRunsRead({
          format: 'clips',
          run: point.runId,
          artifact: String(point.artifactId),
        });
        const key = videoClipSourceKey(point);
        if (response.status === 204) return [key, null] as const;
        if (!response.ok) throw new Error('Published media unavailable');
        const clips: ArtifactClips = await response.json();
        return [key, clipSide(clips, point)] as const;
      }),
    );
    initial.sides = Object.fromEntries(
      sides.flatMap((side) => (side.status === 'fulfilled' ? [side.value] : [])),
    );
  } catch {
    // Keep the page's existing client retry path available when its initial read fails.
  }
  return initial;
}
