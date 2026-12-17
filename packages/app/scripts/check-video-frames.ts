import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createAdminSql, type Sql } from '@semianalysisai/inferencex-db/etl/db-utils';
import { storedVideoDocuments } from '@semianalysisai/inferencex-db/queries/videogenx';
import {
  claimVisual,
  enrollVisual,
  failVisualMedia,
  finishVisual,
  visualPublications,
  visualRunCoverage,
} from '@semianalysisai/inferencex-db/queries/video-visual';
import { limitedZip } from '@/lib/video/video-provenance';
import { visualCandidates } from '@/lib/video/video-visual';
import {
  judgeFrames,
  VisualJudgeError,
  VISUAL_MODEL,
  VISUAL_REVISION,
} from '@/lib/video/video-visual-judge';

const hash = (data: string | Buffer) => createHash('sha256').update(data).digest('hex');

class InvalidOriginalError extends Error {
  override name = 'InvalidOriginalError';
}

export async function sampleOriginal(data: Buffer, sha: string) {
  if (hash(data) !== sha) throw new InvalidOriginalError('Original digest mismatch');
  const dir = await mkdtemp(join(tmpdir(), 'vgx-'));
  try {
    await writeFile(join(dir, 'original.mp4'), data);
    const options = {
      cwd: dir,
      env: { PATH: process.env.PATH, NODE_ENV: process.env.NODE_ENV },
      timeout: 45_000,
      stdio: 'pipe' as const,
    };
    const input = ['-v', 'error', '-protocol_whitelist', 'file', '-f', 'mov', '-i', 'original.mp4'];
    const probe = execFileSync(
      'ffprobe',
      [
        ...input,
        '-select_streams',
        'v:0',
        '-show_entries',
        'frame=best_effort_timestamp_time',
        '-of',
        'json',
      ],
      options,
    );
    const { frames } = JSON.parse(probe.toString()) as {
      frames: { best_effort_timestamp_time: string }[];
    };
    if (frames.length < 11 || frames.length > 1024)
      throw new InvalidOriginalError('Unexpected frame count');
    const indices = Array.from({ length: 11 }, (_, i) =>
      Math.round(((frames.length - 1) * i) / 10),
    );
    const times = frames.map((f) => Number(f.best_effort_timestamp_time));
    if (
      times[0] !== 0 ||
      times.some((v, i) => !Number.isFinite(v) || v > 15 || (i > 0 && v <= times[i - 1]))
    )
      throw new InvalidOriginalError('Unexpected frame timestamps');
    const select = indices.map((n) => `eq(n,${n})`).join('+');
    // Inspect 8-bit luma before sampling. Every pixel must be <=16 (limited-range
    // black, or very dark in full range). The scan does not reformat the JPEG branch.
    const scan =
      'blackframe=amount=100:threshold=17,metadata=print:key=lavfi.blackframe.pblack:file=dark.txt';
    execFileSync(
      'ffmpeg',
      [
        '-nostdin',
        ...input,
        '-map',
        '0:v:0',
        '-map_metadata',
        '-1',
        '-vf',
        `split[scan][samples];[scan]${scan},nullsink;[samples]select='${select}',scale=640:640:force_original_aspect_ratio=decrease`,
        '-fps_mode',
        'passthrough',
        '-q:v',
        '4',
        '%d.jpg',
      ],
      options,
    );
    const log = await readFile(join(dir, 'dark.txt'), 'utf8');
    const dark = [...log.matchAll(/^frame:(?<index>\d+).*\nlavfi\.blackframe\.pblack=100$/gmu)];
    const first = dark[0]?.groups?.index;
    const darkFrames =
      first === undefined ? null : { count: dark.length, first: times[Number(first)] };
    const samples = await Promise.all(
      indices.map(async (n, i) => ({
        seconds: times[n],
        jpeg: await readFile(join(dir, `${i + 1}.jpg`), 'base64'),
      })),
    );
    return { frames: samples, darkFrames };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

function settings() {
  const { VGX_VISUAL_RUNS: scope, VGX_VISUAL_LIMIT: limit, NEUROSPARK_API_KEY: key } = process.env;
  if (!scope || !limit || !/^[1-9]\d{0,5}$/u.test(limit) || !key?.trim())
    throw new Error('A scope, total request ceiling and provider key are required');
  return { scope, limit: Number(limit), key };
}

export async function checkVideoFrames(
  sql: Sql,
  { scope, limit, key }: ReturnType<typeof settings>,
) {
  const publications = await visualPublications(sql, VISUAL_REVISION, scope, limit);
  const work = new Map<string, ReturnType<typeof visualCandidates>>();
  const counts = {
    publications: publications.length,
    eligible: 0,
    attempted: 0,
    completed: 0,
    retry: 0,
    failed: 0,
  };
  for (const pub of publications) {
    const docs = await storedVideoDocuments(sql, pub.runId, pub.artifactId);
    let clips;
    try {
      if (!docs.index || !docs.approval) throw new Error('Missing publication');
      clips = visualCandidates(JSON.parse(docs.index), pub, JSON.parse(docs.approval));
    } catch {
      console.error('Invalid publication', pub.runId, pub.artifactId);
      counts.failed++;
      continue;
    }
    counts.eligible += clips.length;
    const ready = new Set(
      await enrollVisual(
        sql,
        pub.id,
        VISUAL_REVISION,
        clips.map((c) => c.input),
        limit,
      ),
    );
    const queue = work.get(pub.runId) ?? [];
    queue.push(...clips.filter((c) => ready.has(c.input)));
    work.set(pub.runId, queue);
  }

  if (!scope.startsWith('from:')) {
    const coverage = await visualRunCoverage(sql, VISUAL_REVISION, VISUAL_MODEL, scope.split(','));
    for (const row of coverage) console.log('named_run_enrollment', row);
    if (coverage.some((row) => row.enrolled === 0))
      throw new Error('Named run has no qualifying enrolled input');
  }

  // Round-robin so a two-request canary can cover two different runs.
  const seen = new Set<string>();
  const deadline = Date.now() + 12 * 60_000;
  while (work.size > 0) {
    for (const [run, queue] of work) {
      const clip = queue.shift();
      if (!clip) {
        work.delete(run);
        continue;
      }
      if (seen.has(clip.input)) continue;
      if (seen.size >= 20 || counts.attempted >= limit || Date.now() >= deadline) return counts;
      seen.add(clip.input);
      let sampled;
      try {
        const response = await fetch(clip.url, {
          redirect: 'error',
          signal: AbortSignal.timeout(60_000),
        });
        if (!response.ok) {
          await response.body?.cancel();
          if (response.status === 404 || response.status === 410)
            throw new InvalidOriginalError('Original missing');
          throw new Error('Original unavailable');
        }
        const data = Buffer.from(await new Response(limitedZip(response)).arrayBuffer());
        sampled = await sampleOriginal(data, clip.mediaSha);
      } catch (error) {
        // Missing tools or temporary storage are worker failures, not bad clips.
        if (
          error instanceof Error &&
          'code' in error &&
          ['ENOENT', 'EACCES', 'ENOSPC'].includes(String(error.code))
        )
          throw error;
        const retry = await failVisualMedia(
          sql,
          clip.input,
          !(error instanceof InvalidOriginalError),
        );
        counts[retry ? 'retry' : 'failed']++;
        continue;
      }
      const { frames, darkFrames } = sampled;
      const framesSha = hash(JSON.stringify(frames));
      const attempt = await claimVisual(sql, clip.artifact, VISUAL_REVISION, clip.input, limit);
      if (attempt === null) return counts;
      counts.attempted++;
      const responseData = await judgeFrames(clip.caseId, clip.prompt, frames, key).catch(
        async (error: unknown) => {
          const retry = error instanceof VisualJudgeError && error.retryable && attempt < 2;
          const usage = error instanceof VisualJudgeError ? error.usage : {};
          const halt = error instanceof VisualJudgeError && error.halt;
          await finishVisual(
            sql,
            clip.input,
            attempt,
            halt ? 'blocked' : retry ? 'pending' : 'failed',
            null,
            { ...usage, framesSha, reason: 'provider' },
          );
          counts[retry ? 'retry' : 'failed']++;
          return null;
        },
      );
      if (!responseData) return counts;
      const { items, ...usage } = responseData;
      const result = {
        status: 'complete',
        model: VISUAL_MODEL,
        revision: VISUAL_REVISION,
        checkedAt: new Date().toISOString(),
        items,
        ...(darkFrames && { darkFrames }),
      };
      const stored = await finishVisual(sql, clip.input, attempt, 'complete', result, {
        ...usage,
        framesSha,
      });
      if (stored === 'complete') counts.completed++;
    }
  }
  return counts;
}

if (import.meta.main) {
  const config = settings();
  const sql = createAdminSql({
    envVar: 'DATABASE_VIDEOGENX_WRITE_URL',
    max: 1,
    onnotice: () => {},
  });
  try {
    const counts = await checkVideoFrames(sql, config);
    console.log(VISUAL_REVISION, counts);
    if (counts.failed || counts.retry) process.exitCode = 1;
    if (!config.scope.startsWith('from:')) {
      const coverage = await visualRunCoverage(
        sql,
        VISUAL_REVISION,
        VISUAL_MODEL,
        config.scope.split(','),
      );
      for (const row of coverage) console.log('named_run_coverage', row);
      if (coverage.some((row) => row.completed === 0)) process.exitCode = 1;
    }
  } catch {
    console.error('VideoGenX visual checks stopped. Inspect the publication and job ledger.');
    process.exitCode = 1;
  } finally {
    await sql.end();
  }
}
