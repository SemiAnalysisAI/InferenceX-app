import { type NextRequest, NextResponse } from 'next/server';
import { SITE_URL } from '@semianalysisai/inferencex-constants';
import { loadFixture } from '@/lib/testing/test-fixtures';
import { localVideoReplayResponse } from '@/lib/video/video-replay';
import { bearerMatches } from '@/lib/api/bearer-auth';
import {
  HISTORY_INCOMPLETE_HEADER,
  VIDEO_HISTORY_MAX_PAGES,
  type VideoHistoryPage,
} from '@/components/video-benchmark/history';
import { isWithdrawnVideoArtifact, visibleVideoEntry } from '@/components/video-benchmark/points';
import { backfillClips, recordClips } from '@/lib/video/video-clips-store';
import { recordVideoHistory } from '@/lib/video/video-history-store';
import {
  liveVideoArtifact,
  liveVideoRunPage,
  VIDEO_RUNS_DEADLINE_MS,
} from '@/lib/video/video-live-run';
import {
  firstArtifactPage,
  inferenceXGithub as github,
  limitedZip,
  MAX_ARTIFACT_BYTES,
  mergeSelection,
  runArtifacts,
} from '@/lib/video/video-provenance';
import { liveTrustedQuality, publishVideoQuality } from '@/lib/video/video-quality';
import { withQuality, type StoredArtifact } from '@/components/video-benchmark/stored';
import {
  approveVideoPublication,
  readStoredArtifact,
  readVideoPublication,
  requireSelectedSource,
  storedArtifacts,
  storeVideoArtifact,
  videoStorageEnabled,
  type VideoPublicationReceipt,
} from '@/lib/video/video-storage';
import { purgeVideo } from '@/lib/cache/api-cache';
import {
  cachedPublishedArtifact,
  cachedPublishedClips,
  cachedVideoHistory,
  publishedScans,
  publishedVideoReadable,
} from '@/lib/video/video-read-cache';

export const dynamic = 'force-dynamic';
export const maxDuration = 300;
const headers = { 'Cache-Control': 'private, no-store' };
const id = (value: string) => /^[1-9]\d{0,19}$/u.test(value) && Number.isSafeInteger(Number(value));
/** What a read of one published artifact returns, by `format`: its documents, or a part of them. */
const PUBLISHED_READS = {
  published: cachedPublishedArtifact,
  clips: cachedPublishedClips,
  scans: publishedScans,
};
const isPublishedFormat = (format: string | null): format is keyof typeof PUBLISHED_READS =>
  format !== null && Object.hasOwn(PUBLISHED_READS, format);

// Apply withdrawals after the cache read so previously stored pages stay intact.
function visibleHistory(page: VideoHistoryPage): VideoHistoryPage {
  const entries = page.entries.filter(visibleVideoEntry);
  if (entries.length === page.entries.length) return page;
  if (page.nextPage !== null) return { ...page, entries };
  return { ...page, entries, sourceEntryCount: page.entries.length };
}

export async function GET(request: NextRequest) {
  const query = request.nextUrl.searchParams;
  const runId = query.get('run');
  const artifactId = query.get('artifact');
  const page = query.get('page') ?? '1';
  const pages = query.get('pages') ?? '1';
  const format = query.get('format');
  const history = format === 'history';
  const live = format === 'live';
  const published = isPublishedFormat(format);
  // Without a format the read is one run's artifact catalog, which the publication workflow lists.
  const catalog = format === null;
  if (
    (runId && !id(runId)) ||
    (artifactId && (!runId || !id(artifactId))) ||
    !id(page) ||
    (history && (runId || artifactId)) ||
    (live && !runId) ||
    (published && !artifactId) ||
    (catalog && (!runId || artifactId)) ||
    !(history || live || published || catalog || format === 'replay-asset') ||
    !/^[1-9]$/u.test(pages) ||
    Number(pages) > VIDEO_HISTORY_MAX_PAGES ||
    (pages !== '1' && !history)
  )
    return NextResponse.json(
      { error: 'Invalid CI run, artifact or page' },
      { status: 400, headers },
    );
  const localReplay = await localVideoReplayResponse(request);
  if (localReplay) return localReplay;
  if (format === 'replay-asset') return new Response(null, { status: 404, headers });
  if (runId && artifactId && isWithdrawnVideoArtifact(runId, Number(artifactId)))
    return new Response(null, { status: 204, headers });
  if (
    process.env.NODE_ENV === 'development' &&
    process.env.E2E_FIXTURES === '1' &&
    (history || published || live)
  ) {
    // The committed History fixture has metadata only; media needs an explicit local replay.
    if (published) return new Response(null, { status: 204, headers });
    // Fixture runs stay hermetic: an unknown named run never reaches GitHub.
    if (live && artifactId) return new Response(null, { status: 204, headers });
    if (live)
      return NextResponse.json({ schemaVersion: 1, entries: [], nextPage: null }, { headers });
    const fixture = loadFixture<VideoHistoryPage>('video-history');
    return NextResponse.json(
      Number(page) === 1
        ? visibleHistory(fixture)
        : { schemaVersion: 1, entries: [], nextPage: null },
      { headers: { ...headers, 'X-VideoGenX-Replay': '1' } },
    );
  }
  const deadline = AbortSignal.timeout(VIDEO_RUNS_DEADLINE_MS);
  try {
    if (process.env.NODE_ENV === 'development' && !publishedVideoReadable() && !live) {
      // Read production's published results; a local read must never publish on a cache miss.
      const url = new URL('/api/video-runs', SITE_URL);
      if (history) url.searchParams.set('format', 'history');
      if (runId) url.searchParams.set('run', runId);
      if (published) {
        url.searchParams.set('artifact', artifactId!);
        url.searchParams.set('format', format);
      } else if (!runId) url.searchParams.set('page', page);
      if (pages !== '1') url.searchParams.set('pages', pages);
      const response = await fetch(url, {
        cache: 'no-store',
        credentials: 'omit',
        redirect: 'error',
        signal: AbortSignal.timeout(30000),
      });
      if (response.status === 204) return new Response(null, { status: 204, headers });
      if (!response.headers.get('content-type')?.includes('application/json')) {
        await response.body?.cancel();
        throw new Error('Published result unavailable');
      }
      const data = await response.json();
      if (response.ok) {
        if (published) {
          if (
            format === 'clips'
              ? data.runId !== runId || data.artifactId !== Number(artifactId)
              : format === 'published' &&
                (data.storageVersion !== 1 ||
                  data.runId !== runId ||
                  data.artifact?.id !== Number(artifactId) ||
                  !Array.isArray(data.sources) ||
                  data.sources.length === 0)
          )
            throw new Error('Published artifact identity mismatch');
        } else if (
          history
            ? data.schemaVersion !== 1 || !Array.isArray(data.entries)
            : String(data.run?.id) !== runId || !Array.isArray(data.artifacts)
        ) {
          throw new Error('Published run identity mismatch');
        }
      }
      return NextResponse.json(history && response.ok ? visibleHistory(data) : data, {
        status: response.status,
        headers,
      });
    }
    if (history) {
      const read = await cachedVideoHistory(Number(page), Number(pages));
      return NextResponse.json(visibleHistory(read.page), {
        headers: read.complete ? headers : { ...headers, [HISTORY_INCOMPLETE_HEADER]: '1' },
      });
    }
    if (live && runId) {
      const artifacts = await runArtifacts(runId, await firstArtifactPage(runId));
      if (!artifacts)
        return NextResponse.json({ error: 'Cannot list CI artifacts' }, { status: 502, headers });
      if (artifactId) {
        const saved = await liveVideoArtifact(
          runId,
          Number(artifactId),
          artifacts,
          github,
          deadline,
        );
        if (!saved) return new Response(null, { status: 204, headers });
        // PSNR without media: an unstored run has no published candidate or reference clips.
        const quality = await liveTrustedQuality(saved, github, deadline);
        return NextResponse.json(quality ? withQuality(saved, quality) : saved, { headers });
      }
      return NextResponse.json(await liveVideoRunPage(runId, artifacts, github, deadline), {
        headers,
      });
    }
    if (published) {
      if (!publishedVideoReadable()) return new Response(null, { status: 204, headers });
      const result = await PUBLISHED_READS[format](runId!, artifactId!);
      if (result) return NextResponse.json(result, { headers });
      return new Response(null, { status: 204, headers });
    }
    const [runResponse, listing, saved] = await Promise.all([
      github(`/actions/runs/${runId}`),
      firstArtifactPage(runId!),
      storedArtifacts(runId!),
    ]);
    if (!runResponse.ok)
      return NextResponse.json(
        { error: 'CI run unavailable' },
        { status: runResponse.status, headers },
      );
    const artifacts = await runArtifacts(runId!, listing);
    if (!artifacts)
      return NextResponse.json({ error: 'Cannot list CI artifacts' }, { status: 502, headers });
    for (const stored of saved) {
      const index = artifacts.findIndex((a: { id: number }) => a.id === stored.id);
      if (index === -1) artifacts.push(stored);
      else artifacts[index] = { ...artifacts[index], expired: false, stored: true };
    }
    return NextResponse.json({ run: await runResponse.json(), artifacts }, { headers });
  } catch {
    if (format === 'scans')
      return NextResponse.json({ error: 'Frame scan read unavailable' }, { status: 503, headers });
    return NextResponse.json(
      {
        error: history
          ? 'Published video history is unavailable; retry shortly'
          : 'GitHub is unavailable; retry shortly',
      },
      { status: 502, headers },
    );
  }
}

export async function POST(request: Request) {
  const secret = process.env.INVALIDATE_SECRET;
  if (!secret)
    return NextResponse.json({ error: 'INVALIDATE_SECRET is not set' }, { status: 500, headers });
  if (!bearerMatches(request.headers.get('Authorization') ?? '', secret))
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401, headers });
  if (!videoStorageEnabled())
    return NextResponse.json(
      { error: 'Video storage is not configured' },
      { status: 503, headers },
    );
  let input: unknown;
  try {
    input = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid publication request' }, { status: 400, headers });
  }
  const body = input && typeof input === 'object' && !Array.isArray(input) ? input : {};
  const { runId, artifactId, mergeRunId, selectionArtifactId, history } = body as Record<
    string,
    unknown
  >;
  if (history === 'backfill' && Object.keys(body).length === 1) {
    try {
      const recorded = await recordVideoHistory(null, null);
      return NextResponse.json({ ...recorded, clips: await backfillClips() }, { headers });
    } catch {
      return NextResponse.json(
        { error: 'Video history backfill failed, retry shortly' },
        { status: 502, headers },
      );
    } finally {
      // A failed backfill may already have written a snapshot.
      purgeVideo();
    }
  }
  // A merge run approves the artifact when the selection it uploaded, and that dispatched this
  // request, names it. Without a merge run nothing is approved: the request republishes an
  // artifact that already holds an approval.
  const merge =
    mergeRunId === null && (selectionArtifactId ?? null) === null
      ? null
      : typeof mergeRunId === 'string' &&
          id(mergeRunId) &&
          typeof selectionArtifactId === 'string' &&
          id(selectionArtifactId)
        ? { mergeRunId, selectionArtifactId }
        : undefined;
  if (
    typeof runId !== 'string' ||
    !id(runId) ||
    typeof artifactId !== 'string' ||
    !id(artifactId) ||
    merge === undefined
  )
    return NextResponse.json({ error: 'Invalid publication identity' }, { status: 400, headers });
  const deadline = AbortSignal.timeout(VIDEO_RUNS_DEADLINE_MS);
  try {
    let saved: StoredArtifact | null;
    let receipt: VideoPublicationReceipt | null;
    let selectedArtifactIds: number[] | null = null;
    if (merge === null) {
      // A republish reads storage alone, so it outlives the GitHub copy of the artifact.
      const stored = await storedArtifacts(runId);
      const artifact = stored.find((item) => item.id === Number(artifactId));
      saved = artifact ? await readStoredArtifact(runId, artifact) : null;
      receipt = saved ? await readVideoPublication(runId, saved.artifact, saved) : null;
      if (!saved || !receipt)
        return NextResponse.json(
          { error: 'Artifact has no approval to republish' },
          { status: 409, headers },
        );
    } else {
      const catalog = await runArtifacts(runId, await firstArtifactPage(runId));
      if (!catalog)
        return NextResponse.json({ error: 'Cannot list CI artifacts' }, { status: 502, headers });
      const selection = await mergeSelection(
        merge.mergeRunId,
        merge.selectionArtifactId,
        runId,
        catalog,
        github,
        deadline,
      );
      if (!selection)
        return NextResponse.json(
          { error: 'Merge run does not authorize publishing this run' },
          { status: 403, headers },
        );
      selectedArtifactIds = selection.artifacts.map((item) => item.artifact.id);
      const selected = selection.artifacts.find((item) => item.artifact.id === Number(artifactId));
      if (!selected)
        return NextResponse.json(
          { error: 'Artifact is not in the merge selection' },
          { status: 409, headers },
        );
      const { artifact } = selected;
      saved = await readStoredArtifact(runId, artifact);
      if (saved) requireSelectedSource(saved, selected);
      else {
        if (artifact.size_in_bytes > MAX_ARTIFACT_BYTES)
          return NextResponse.json(
            { error: 'Artifact exceeds the 256 MiB viewer limit' },
            { status: 413, headers },
          );
        const zip = await github(`/actions/artifacts/${artifactId}/zip`, deadline);
        if (!zip.ok || !zip.body)
          return NextResponse.json(
            { error: `Artifact download failed (${zip.status})` },
            { status: 502, headers },
          );
        saved = await storeVideoArtifact(
          runId,
          artifact,
          await new Response(limitedZip(zip)).blob(),
          deadline,
          selected,
        );
      }
      receipt = await approveVideoPublication(saved, merge.mergeRunId, selected, deadline);
    }
    await recordVideoHistory(saved, receipt);
    // Quality arrives from a separate workflow, often after publication; it never blocks it.
    const quality = await publishVideoQuality(saved, github, deadline).then(
      (stored) => stored?.pairs.length ?? null,
      () => 'failed' as const,
    );
    // After the quality, which the clips carry.
    const [unwritten] = await recordClips([{ runId, artifact: saved.artifact }]);
    if (unwritten) throw new Error(`Clips not stored for ${unwritten}`);
    // The publication job checks that it published every artifact the selection names.
    return NextResponse.json({ ...receipt, quality, selectedArtifactIds }, { headers });
  } catch {
    return NextResponse.json(
      { error: 'Video publication failed; retry the exact source artifact' },
      { status: 502, headers },
    );
  } finally {
    // A publication that fails after its index or approval write has still changed what reads see.
    purgeVideo();
  }
}
