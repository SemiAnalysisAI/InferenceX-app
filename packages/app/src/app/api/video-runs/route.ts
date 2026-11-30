import { videoArtifactIdentity } from '@/components/video-benchmark/artifact-identity';
import type { CIArtifact } from '@/components/video-benchmark/archive';
import { type NextRequest, NextResponse } from 'next/server';
import {
  GITHUB_API_BASE,
  GITHUB_OWNER,
  GITHUB_REPO,
  SITE_URL,
} from '@semianalysisai/inferencex-constants';
import { getGithubToken } from '@/lib/github/github-artifacts';
import { loadFixture } from '@/lib/testing/test-fixtures';
import { localVideoReplayResponse } from '@/lib/video/video-replay';
import { bearerMatches } from '@/lib/api/bearer-auth';
import {
  VIDEO_HISTORY_MAX_PAGES,
  type VideoHistoryPage,
} from '@/components/video-benchmark/history';
import { recordVideoHistory } from '@/lib/video/video-history-store';
import { liveVideoArtifact, liveVideoRunPage } from '@/lib/video/video-live-run';
import { mergeSelection } from '@/lib/video/video-provenance';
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
import { cachedPublishedArtifact, cachedVideoHistory } from '@/lib/video/video-read-cache';

export const dynamic = 'force-dynamic';
export const maxDuration = 300;
const ROOT = `${GITHUB_API_BASE}/repos/${GITHUB_OWNER}/${GITHUB_REPO}`;
const MAX_BYTES = 256 * 1024 ** 2;
const headers = { 'Cache-Control': 'private, no-store' };
const id = (value: string) => /^[1-9]\d{0,19}$/u.test(value) && Number.isSafeInteger(Number(value));

function limitedZip(response: Response) {
  let bytes = 0;
  return response.body!.pipeThrough(
    new TransformStream<Uint8Array, Uint8Array>({
      transform(chunk, controller) {
        bytes += chunk.byteLength;
        if (bytes > MAX_BYTES) throw new Error('Artifact exceeds viewer limit');
        controller.enqueue(chunk);
      },
    }),
  );
}

function github(
  path: string,
  signal = AbortSignal.timeout(30000),
  { redirect }: { redirect?: RequestRedirect } = {},
) {
  const token = getGithubToken();
  return fetch(`${ROOT}${path}`, {
    headers: {
      Accept: 'application/vnd.github+json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    cache: 'no-store',
    redirect,
    signal,
  });
}

const firstArtifactPage = (runId: string) =>
  github(`/actions/runs/${runId}/artifacts?per_page=100`);

/** Every H3 artifact of the run across all listing pages; null when GitHub cannot list them. */
async function runArtifacts(runId: string, response: Response): Promise<CIArtifact[] | null> {
  const artifacts: CIArtifact[] = [];
  const seen = new Set<number>();
  for (let artifactPage = 1; ; artifactPage++) {
    if (!response.ok) return null;
    const data: { artifacts: CIArtifact[] } = await response.json();
    for (const artifact of data.artifacts ?? []) {
      if (videoArtifactIdentity(artifact.name)?.run !== runId || seen.has(artifact.id)) continue;
      seen.add(artifact.id);
      artifacts.push(artifact);
    }
    if ((data.artifacts?.length ?? 0) < 100) return artifacts;
    response = await github(
      `/actions/runs/${runId}/artifacts?per_page=100&page=${artifactPage + 1}`,
    );
  }
}

export async function GET(request: NextRequest) {
  const query = request.nextUrl.searchParams;
  const runId = query.get('run');
  const artifactId = query.get('artifact');
  const page = query.get('page') ?? '1';
  const pages = query.get('pages') ?? '1';
  const history = query.get('format') === 'history';
  const live = query.get('format') === 'live';
  const publishedOnly = query.get('format') === 'published';
  const media = query.get('format') === 'media' || publishedOnly;
  if (
    (runId && !id(runId)) ||
    (artifactId && (!runId || !id(artifactId))) ||
    !id(page) ||
    (history && (runId || artifactId)) ||
    (live && !runId) ||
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
  if (query.get('format') === 'replay-asset') return new Response(null, { status: 404, headers });
  if (
    process.env.NODE_ENV === 'development' &&
    process.env.E2E_FIXTURES === '1' &&
    (history || media || live)
  ) {
    // The committed History fixture has metadata only; media needs an explicit local replay.
    if (media) return new Response(null, { status: 204, headers });
    // Fixture runs stay hermetic: an unknown named run never reaches GitHub.
    if (live && artifactId) return new Response(null, { status: 204, headers });
    if (live)
      return NextResponse.json({ schemaVersion: 1, entries: [], nextPage: null }, { headers });
    const fixture = loadFixture<VideoHistoryPage>('video-history');
    return NextResponse.json(
      Number(page) === 1 ? fixture : { schemaVersion: 1, entries: [], nextPage: null },
      { headers: { ...headers, 'X-VideoGenX-Replay': '1' } },
    );
  }
  const deadline = AbortSignal.timeout(270000);
  try {
    if (
      process.env.NODE_ENV === 'development' &&
      !videoStorageEnabled() &&
      !live &&
      (!artifactId || media)
    ) {
      // Read production's published results; a local read must never publish on a cache miss.
      const url = new URL('/api/video-runs', SITE_URL);
      if (history) url.searchParams.set('format', 'history');
      if (runId) url.searchParams.set('run', runId);
      if (artifactId) {
        url.searchParams.set('artifact', artifactId);
        url.searchParams.set('format', 'published');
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
        if (artifactId) {
          if (
            data.storageVersion !== 1 ||
            data.runId !== runId ||
            data.artifact?.id !== Number(artifactId) ||
            !Array.isArray(data.sources) ||
            data.sources.length === 0
          )
            throw new Error('Published artifact identity mismatch');
        } else if (
          history
            ? data.schemaVersion !== 1 || !Array.isArray(data.entries)
            : runId
              ? String(data.run?.id) !== runId || !Array.isArray(data.artifacts)
              : !Array.isArray(data.runs)
        ) {
          throw new Error('Published run identity mismatch');
        }
      }
      return NextResponse.json(data, { status: response.status, headers });
    }
    if (history) {
      const read = await cachedVideoHistory(Number(page), Number(pages));
      return NextResponse.json(read.page, {
        headers: read.complete ? headers : { ...headers, 'X-VideoGenX-Incomplete': '1' },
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
    if (artifactId) {
      if (media && !videoStorageEnabled()) return new Response(null, { status: 204, headers });
      if (media) {
        const result = await cachedPublishedArtifact(runId!, artifactId);
        if (result) return NextResponse.json(result, { headers });
        return new Response(null, { status: 204, headers });
      }
      const metaResponse = await github(`/actions/artifacts/${artifactId}`);
      if (!metaResponse.ok)
        return NextResponse.json(
          { error: 'Artifact unavailable' },
          { status: metaResponse.status, headers },
        );
      const artifact = await metaResponse.json();
      const name = videoArtifactIdentity(artifact.name ?? '');
      if (!name || name.run !== runId || String(artifact.workflow_run?.id) !== runId)
        return NextResponse.json(
          { error: 'Artifact does not belong to this H3 run' },
          { status: 404, headers },
        );
      if (artifact.expired)
        return NextResponse.json(
          { error: 'This GitHub artifact has expired' },
          { status: 410, headers },
        );
      if (artifact.size_in_bytes > MAX_BYTES)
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
      return new Response(limitedZip(zip), {
        headers: { ...headers, 'Content-Type': 'application/zip' },
      });
    }
    if (runId) {
      const [runResponse, listing, saved] = await Promise.all([
        github(`/actions/runs/${runId}`),
        firstArtifactPage(runId),
        storedArtifacts(runId),
      ]);
      if (!runResponse.ok)
        return NextResponse.json(
          { error: 'CI run unavailable' },
          { status: runResponse.status, headers },
        );
      const artifacts = await runArtifacts(runId, listing);
      if (!artifacts)
        return NextResponse.json({ error: 'Cannot list CI artifacts' }, { status: 502, headers });
      for (const stored of saved) {
        const index = artifacts.findIndex((a: { id: number }) => a.id === stored.id);
        if (index === -1) artifacts.push(stored);
        else artifacts[index] = { ...artifacts[index], expired: false, stored: true };
      }
      return NextResponse.json({ run: await runResponse.json(), artifacts }, { headers });
    }
    const response = await github(`/actions/runs?per_page=100&page=${page}`);
    if (!response.ok)
      return NextResponse.json(
        { error: `GitHub run listing failed (${response.status})` },
        { status: 502, headers },
      );
    const data = await response.json();
    const runs = data.workflow_runs ?? [];
    return NextResponse.json(
      {
        runs: runs.filter(
          (run: { name: string; display_title: string; path: string }) =>
            (run.path === '.github/workflows/e2e-tests.yml' && /\bh3\b/iu.test(run.name)) ||
            run.path === '.github/workflows/run-sweep.yml' ||
            run.path === '.github/workflows/h3-video.yml' ||
            run.path === '.github/workflows/h3-fidelity.yml',
        ),
        nextPage: runs.length === 100 ? Number(page) + 1 : null,
      },
      { headers },
    );
  } catch {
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
      return NextResponse.json(await recordVideoHistory(null, null), { headers });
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
  const deadline = AbortSignal.timeout(270000);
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
      selectedArtifactIds = selection.map((item) => item.artifact.id);
      const selected = selection.find((item) => item.artifact.id === Number(artifactId));
      if (!selected)
        return NextResponse.json(
          { error: 'Artifact is not in the merge selection' },
          { status: 409, headers },
        );
      const { artifact } = selected;
      saved = await readStoredArtifact(runId, artifact);
      if (saved) requireSelectedSource(saved, selected);
      else {
        if (artifact.size_in_bytes > MAX_BYTES)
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
