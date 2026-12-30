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
  finishScan,
  finishVisual,
  scanCoverage,
  visualPublications,
  visualRunCoverage,
  visualScope,
  visualSpending,
} from '@semianalysisai/inferencex-db/queries/video-visual';
import { withdrawnVideoArtifacts } from '@/components/video-benchmark/points';
import { limitedZip } from '@/lib/video/video-provenance';
import { SCAN_REVISION, visualCandidates } from '@/lib/video/video-visual';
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

function observation(events: number[]) {
  return events.length > 0 ? { count: events.length, first: events[0] } : null;
}

export function scanFrameSignals(log: string, times: number[], end: number) {
  const blocks = log.split(/(?=^frame:)/mu).filter(Boolean);
  if (blocks.length !== times.length || !Number.isFinite(end) || end <= times.at(-1)! || end > 15)
    throw new InvalidOriginalError('Incomplete frame scan');
  const frames = blocks.map((block, index) => {
    const [header, ...lines] = block.trim().split(/\r?\n/u);
    const match = /^frame:(?<index>\d+)\s+pts:\S+\s+pts_time:(?<time>\d+(?:\.\d+)?)$/u.exec(
      header,
    )?.groups;
    if (
      !match ||
      Number(match.index) !== index ||
      Math.abs(Number(match.time) - times[index]) > 0.0001
    )
      throw new InvalidOriginalError('Incomplete frame scan');
    const values = new Map<string, string>();
    for (const line of lines) {
      const equals = line.indexOf('=');
      if (equals !== -1) values.set(line.slice(0, equals), line.slice(equals + 1));
    }
    const get = (name: string) => {
      const raw = values.get(`lavfi.signalstats.${name}`);
      const value = Number(raw);
      if (!raw?.trim() || !Number.isFinite(value) || value < 0 || value > 255)
        throw new InvalidOriginalError('Incomplete frame scan');
      return value;
    };
    return {
      seconds: times[index],
      yAvg: get('YAVG'),
      yDiff: get('YDIF'),
      uDiff: get('UDIF'),
      vDiff: get('VDIF'),
      yMax: get('YMAX'),
    };
  });
  const dark = frames.filter((f) => f.yMax <= 16).map((f) => f.seconds);

  // Close the last interval at the end of the video stream, including the last frame.
  const holds: number[] = [];
  let stillStart: number | null = null;
  for (let i = 1; i <= frames.length; i++) {
    const f = frames[i];
    const same = f !== undefined && f.yDiff <= 0.255 && f.uDiff <= 0.255 && f.vDiff <= 0.255;
    if (same && stillStart === null) stillStart = i - 1;
    if (!same && stillStart !== null) {
      const start = frames[stillStart].seconds;
      const stop = f?.seconds ?? end;
      if (stop - start >= 0.5 - 0.000001) holds.push(start);
      stillStart = null;
    }
  }

  // Compare change in mean luma to mean absolute pixel change to screen for coherent jumps.
  const jumps: { seconds: number; sign: number }[] = [];
  for (let i = 1; i < frames.length; i++) {
    const f = frames[i];
    const delta = f.yAvg - frames[i - 1].yAvg;
    if (
      f.seconds - frames[i - 1].seconds <= 0.125 + 0.000001 &&
      Math.abs(delta) >= 20 &&
      Math.abs(delta) >= 0.75 * f.yDiff
    )
      jumps.push({ seconds: f.seconds, sign: Math.sign(delta) });
  }
  const bursts: number[] = [];
  let episodeEnd = -Infinity;
  for (let i = 0; i < jumps.length; i++) {
    let j = i;
    while (
      j + 1 < jumps.length &&
      jumps[j + 1].seconds - jumps[i].seconds <= 0.5 + 0.000001 &&
      jumps[j + 1].seconds - jumps[j].seconds <= 0.125 + 0.000001
    )
      j++;
    if (j - i + 1 < 6 || jumps[j].seconds - jumps[i].seconds < 0.375 - 0.000001) continue;
    let flips = 0;
    for (let k = i + 1; k <= j; k++) if (jumps[k].sign !== jumps[k - 1].sign) flips++;
    if (flips < 4) continue;
    if (jumps[i].seconds > episodeEnd + 0.000001) bursts.push(jumps[i].seconds);
    episodeEnd = jumps[j].seconds;
  }
  return {
    darkFrames: observation(dark),
    stillSpans: observation(holds),
    brightnessAlternation: observation(bursts),
  };
}

export async function sampleOriginal(data: Buffer, sha: string, scanOnly = false) {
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
        'stream=duration:frame=best_effort_timestamp_time',
        '-of',
        'json',
      ],
      options,
    );
    const { frames, streams } = JSON.parse(probe.toString()) as {
      frames: { best_effort_timestamp_time: string }[];
      streams: { duration?: string }[];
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
    const scan = 'format=yuv420p,signalstats,metadata=print:file=signals.txt';
    execFileSync(
      'ffmpeg',
      [
        '-nostdin',
        '-xerror',
        ...input,
        '-map',
        '0:v:0',
        '-map_metadata',
        '-1',
        '-vf',
        ...(scanOnly
          ? [scan, '-f', 'null', '-']
          : [
              `split[scan][samples];[scan]${scan},nullsink;[samples]select='${select}',scale=640:640:force_original_aspect_ratio=decrease`,
              '-fps_mode',
              'passthrough',
              '-q:v',
              '4',
              '%d.jpg',
            ]),
      ],
      options,
    );
    const log = await readFile(join(dir, 'signals.txt'), 'utf8');
    const end = Number(streams[0]?.duration);
    const { darkFrames, stillSpans, brightnessAlternation } = scanFrameSignals(log, times, end);
    const samples = scanOnly
      ? []
      : await Promise.all(
          indices.map(async (n, i) => ({
            seconds: times[n],
            jpeg: await readFile(join(dir, `${i + 1}.jpg`), 'base64'),
          })),
        );
    return {
      frames: samples,
      frameCount: frames.length,
      darkFrames,
      stillSpans,
      brightnessAlternation,
    };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

type Config = { scope: string } & ({ limit: null } | { limit: number; key: string });

function settings(): Config {
  const args = process.argv.slice(2);
  if (args.length === 0 && process.env.VGX_VISUAL_RUNS)
    return { scope: process.env.VGX_VISUAL_RUNS, limit: null };
  if (args.length !== 1 || args[0] !== '--shadow')
    throw new Error('Set VGX_VISUAL_RUNS to scan approved originals');
  const {
    VGX_VISUAL_SHADOW_RUNS: scope,
    VGX_VISUAL_LIMIT: limit,
    NEUROSPARK_API_KEY: key,
  } = process.env;
  if (!scope || !limit || !/^[1-9]\d{0,5}$/u.test(limit) || !key?.trim())
    throw new Error('Private model checks require named runs, a lifetime request limit and a key');
  return { scope, limit: Number(limit), key };
}

export async function checkVideoFrames(sql: Sql, config: Config) {
  const { scope, limit } = config;
  const scanOnly = limit === null;
  const revision = scanOnly ? SCAN_REVISION : VISUAL_REVISION;
  const publications = await visualPublications(
    sql,
    revision,
    scope,
    limit,
    withdrawnVideoArtifacts,
  );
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
      clips = visualCandidates(JSON.parse(docs.index), pub, JSON.parse(docs.approval), scanOnly);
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
        revision,
        clips.map((c) => c.input),
        limit,
      ),
    );
    const queue = work.get(pub.runId) ?? [];
    queue.push(...clips.filter((c) => ready.has(c.input)));
    work.set(pub.runId, queue);
  }

  if (!scanOnly) {
    const coverage = await visualRunCoverage(
      sql,
      revision,
      VISUAL_MODEL,
      scope.split(','),
      withdrawnVideoArtifacts,
    );
    for (const row of coverage) console.log('named_run_enrollment', row);
    if (coverage.some((row) => row.enrolled === 0)) return counts;
  }

  const { reserved } = scanOnly ? { reserved: 0 } : await visualSpending(sql);
  // Round-robin so a two-request canary can cover two different runs.
  const seen = new Set<string>();
  const deadline = Date.now() + 9 * 60_000;
  while (work.size > 0) {
    for (const [run, queue] of work) {
      const clip = queue.shift();
      if (!clip) {
        work.delete(run);
        continue;
      }
      if (seen.has(clip.input)) continue;
      if (
        seen.size >= (scanOnly ? 80 : 20) ||
        (limit !== null && reserved + counts.attempted >= limit) ||
        Date.now() >= deadline
      )
        return counts;
      seen.add(clip.input);
      if (scanOnly) counts.attempted++;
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
        sampled = await sampleOriginal(data, clip.mediaSha, scanOnly);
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
      const { frames, ...measurements } = sampled;
      if (config.limit === null) {
        const saved = await finishScan(sql, clip.input, {
          status: 'complete',
          revision,
          checkedAt: new Date().toISOString(),
          ...measurements,
        });
        if (saved) counts.completed++;
        continue;
      }
      const framesSha = hash(JSON.stringify(frames));
      const attempt = await claimVisual(sql, clip.artifact, revision, clip.input, config.limit);
      if (attempt === null) return counts;
      counts.attempted++;
      const responseData = await judgeFrames(clip.caseId, clip.prompt, frames, config.key).catch(
        async (error: unknown) => {
          const retry = error instanceof VisualJudgeError && error.retryable && attempt < 2;
          const usage = error instanceof VisualJudgeError ? error.usage : {};
          const halt = !(error instanceof VisualJudgeError) || error.halt;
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
        revision,
        checkedAt: new Date().toISOString(),
        items,
        ...(measurements.darkFrames && { darkFrames: measurements.darkFrames }),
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
    const { runs } = visualScope(config.scope, config.limit);
    const counts = await checkVideoFrames(sql, config);
    const revision = config.limit === null ? SCAN_REVISION : VISUAL_REVISION;
    console.log(revision, counts);
    if (counts.failed || counts.retry) process.exitCode = 1;
    if (config.limit === null) {
      const coverage = await scanCoverage(sql, revision, config.scope, withdrawnVideoArtifacts);
      console.log('scan_coverage', coverage);
      if (coverage.outside_scope)
        console.warn(
          `::warning::${coverage.outside_scope} approved VideoGenX publications outside VGX_VISUAL_RUNS`,
        );
      if (coverage.overdue || coverage.failed || coverage.invalid) process.exitCode = 1;
      if (
        config.scope === 'approved' &&
        !coverage.undiscovered &&
        !coverage.complete &&
        !coverage.pending
      ) {
        console.error('No active scans for the approved scope. Check receipts and workload plans.');
        process.exitCode = 1;
      }
    } else {
      const spending = await visualSpending(sql);
      console.log('private_reservations', spending);
      if (spending.blocked) process.exitCode = 1;
    }
    if (runs.length > 0) {
      const coverage = await visualRunCoverage(
        sql,
        revision,
        config.limit === null ? null : VISUAL_MODEL,
        runs,
        withdrawnVideoArtifacts,
      );
      for (const row of coverage) console.log('named_run_coverage', row);
      if (coverage.some((row) => row.enrolled === 0 && row.undiscovered === 0))
        process.exitCode = 1;
      if (
        config.limit !== null &&
        coverage.every((row) => row.enrolled > 0) &&
        coverage.some((row) => row.completed === 0)
      )
        process.exitCode = 1;
    }
  } catch {
    console.error('VideoGenX visual checks stopped. Inspect the publication and job ledger.');
    process.exitCode = 1;
  } finally {
    await sql.end();
  }
}
