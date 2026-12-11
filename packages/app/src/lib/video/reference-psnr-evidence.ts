import { unstable_rethrow } from 'next/navigation';
import {
  VIDEO_HISTORY_MAX_PAGES,
  type VideoHistoryPage,
} from '@/components/video-benchmark/history';
import { isLossy } from '@/components/video-benchmark/optimizations';
import { videoPoints } from '@/components/video-benchmark/points';
import {
  referencePsnrScores,
  type ReferencePsnrScores,
} from '@/components/video-benchmark/quality-method';
import { publishedResultsSide } from '@/components/video-benchmark/results-clips';
import type { StoredArtifact } from '@/components/video-benchmark/stored';
import { publishedHistoryPage, videoRunsRead } from './video-runs-read';

/**
 * The cells the quality guide plots: lossless SGLang MiniMax-H3 on B200 and H100, four GPUs each,
 * from one release-v2 run. The run also holds another engine, other GPU counts, other GPUs and
 * Wan2.2, which the guide's one-engine comparison leaves out.
 */
export const REFERENCE_PSNR_CELLS = {
  runId: '46727428714',
  model: 'MiniMaxAI/MiniMax-H3',
  engine: 'sglang',
  gpus: 4,
  hardware: ['b200', 'h100'] as readonly string[],
} as const;

export interface ReferencePsnrEvidence {
  runId: string;
  /** Null when a published read failed or the run has no scored lossless clip. */
  hardware: ReferencePsnrScores[] | null;
}

/**
 * Every History page, read until `nextPage` runs out, keeping only `runId`'s entries. The pinned
 * run ages out of the dashboard's newest-first window, so the guide cannot read just that window.
 */
async function runHistory(runId: string): Promise<VideoHistoryPage | null> {
  const entries: VideoHistoryPage['entries'] = [];
  for (let page: number | null = 1; page !== null;) {
    const history = await publishedHistoryPage(
      await videoRunsRead({
        format: 'history',
        page: String(page),
        pages: String(VIDEO_HISTORY_MAX_PAGES),
      }),
    );
    if (history.schemaVersion !== 1 || !Array.isArray(history.entries)) return null;
    entries.push(...history.entries.filter((entry) => entry.runId === runId));
    page = history.nextPage !== null && history.nextPage > page ? history.nextPage : null;
  }
  return { schemaVersion: 1, entries, nextPage: null };
}

async function readScores(): Promise<ReferencePsnrScores[] | null> {
  const { runId, model, engine, gpus, hardware } = REFERENCE_PSNR_CELLS;
  const history = await runHistory(runId);
  if (!history) return null;
  const pinned = videoPoints([history]).filter(
    (point) =>
      point.model === model &&
      point.results?.engine === engine &&
      point.participating === gpus &&
      point.hardwareKey !== null &&
      hardware.includes(point.hardwareKey) &&
      !isLossy(point),
  );
  // One cell per GPU: the strip, the tiles and the table each give a GPU one row.
  const points = [...Map.groupBy(pinned, (point) => point.hardwareKey).values()].map(
    (cells) =>
      cells.toSorted(
        (a, b) =>
          (a.concurrency ?? Infinity) - (b.concurrency ?? Infinity) || a.id.localeCompare(b.id),
      )[0],
  );
  const artifacts = new Map<number, Promise<StoredArtifact>>();
  const leads = await Promise.all(
    points.map(async (point) => {
      let artifact = artifacts.get(point.artifactId);
      if (!artifact) {
        artifact = videoRunsRead({
          format: 'published',
          run: runId,
          artifact: String(point.artifactId),
        }).then((response) => {
          if (response.status !== 200) throw new Error('Published result unavailable');
          return response.json() as Promise<StoredArtifact>;
        });
        artifacts.set(point.artifactId, artifact);
      }
      return { point, side: publishedResultsSide(await artifact, point) };
    }),
  );
  const scored = referencePsnrScores(leads);
  return scored.length > 0 ? scored : null;
}

/**
 * The pinned cells' published reference PSNR, per hardware, read on the server so the page ships
 * the scores instead of the published results they come from.
 */
export async function loadReferencePsnrEvidence(): Promise<ReferencePsnrEvidence> {
  const { runId } = REFERENCE_PSNR_CELLS;
  try {
    return { runId, hardware: await readScores() };
  } catch (error) {
    // Let Next see a dynamic read during prerender instead of baking in the unavailable state.
    unstable_rethrow(error);
    return { runId, hardware: null };
  }
}
