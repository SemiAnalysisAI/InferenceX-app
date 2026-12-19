/**
 * Live GitHub Actions artifacts for unofficial-run overlays. CDN caching follows
 * run state (`unofficialRunCacheControl`): artifacts keep changing while a run
 * is queued or in progress, so those responses are cached for seconds only.
 * There is no Blob or unstable_cache layer.
 */
import { type NextRequest, NextResponse } from 'next/server';

import { artifactRunId } from '@semianalysisai/inferencex-db/etl/tpu-normalization';
import {
  mapBenchmarkRow,
  requiredPowerFailure,
} from '@semianalysisai/inferencex-db/etl/benchmark-mapper';
import { mapAggEvalRow, type EvalParams } from '@semianalysisai/inferencex-db/etl/eval-mapper';
import {
  evalPointKey,
  mapEvalArtifact,
  newerEval,
  type EvalArtifactRow,
} from '@semianalysisai/inferencex-db/etl/eval-artifacts';
import { createSkipTracker } from '@semianalysisai/inferencex-db/etl/skip-tracker';
import {
  hasAppendOnlyFlag,
  parseChangelogEntries,
} from '@semianalysisai/inferencex-db/etl/changelog-ingest';

import {
  localArtifactPreviewEnabled,
  readLocalArtifactPreview,
} from '@/lib/github/local-artifact-preview';
import type { BenchmarkRow, EvalRow } from '@/lib/api/api';
import type { UnofficialRunUnavailableCode } from '@/lib/api/unofficial-run-unavailable';
import { stitchAppendOnlyPreview } from '@/lib/benchmarks/append-only-preview';
import { getCachedBenchmarks } from '@/lib/benchmarks/benchmark-query-cache.server';
import { cachedJson } from '@/lib/cache/api-cache';
import {
  downloadGithubArtifact,
  extractZipEntries,
  listGithubRunArtifacts,
  fetchGithubWorkflowRun,
  getGithubToken,
  getRunDate,
  normalizeGithubRunInfo,
  type GithubArtifact,
  type GithubWorkflowRun,
} from '@/lib/github/github-artifacts';

/**
 * Batch size for downloading per-config `bmk_*` artifacts. Big agentic sweeps
 * upload one artifact per config (dozens per run); a bounded batch keeps us
 * clear of GitHub's secondary rate limits while still parallelizing.
 */
const PER_CONFIG_DOWNLOAD_BATCH_SIZE = 8;

/**
 * Every run has completed, so its artifacts no longer change. The CDN keeps the
 * response for an hour and then refreshes it in the background for up to a
 * day, so a re-run of failed jobs shows up within the hour. The response
 * carries the default dashboard CDN tag, so an ingest also refreshes it:
 * append-only previews stitch in the published curve.
 */
export const COMPLETED_RUN_CACHE_CONTROL =
  'public, max-age=60, s-maxage=3600, stale-while-revalidate=86400';
/** A run is still queued or in progress, so artifacts can appear at any moment. */
export const ACTIVE_RUN_CACHE_CONTROL = 'public, max-age=0, s-maxage=30';
/** GitHub has no such run, or the artifact expired. Absorbs repeated polling of a dead id. */
export const MISSING_RUN_CACHE_CONTROL = 'public, max-age=0, s-maxage=300';
/** Transient failures (rate limits, GitHub or server errors) are never cached. */
export const UNCACHED = 'no-store';

/** Cache policy for a successful response: long only when every run has completed. */
export function unofficialRunCacheControl(runInfos: readonly { status: string | null }[]): string {
  return runInfos.length > 0 && runInfos.every((run) => run.status === 'completed')
    ? COMPLETED_RUN_CACHE_CONTROL
    : ACTIVE_RUN_CACHE_CONTROL;
}

function errorJson(error: string, status: number, cacheControl: string, retryAfter?: string) {
  return NextResponse.json(
    { error },
    {
      status,
      headers: {
        'Cache-Control': cacheControl,
        ...(retryAfter ? { 'Retry-After': retryAfter } : {}),
      },
    },
  );
}

const UNAVAILABLE_MESSAGES: Record<UnofficialRunUnavailableCode, (runId: string) => string> = {
  RUN_NOT_FOUND: (runId) => `Workflow run ${runId} was not found`,
  ARTIFACTS_EXPIRED: (runId) => `The result artifacts of run ${runId} have expired`,
  NO_RESULTS: (runId) => `Run ${runId} produced no benchmark or evaluation results`,
  RUN_IN_PROGRESS: (runId) => `Run ${runId} has not uploaded results yet`,
};

function unavailableJson(
  code: UnofficialRunUnavailableCode,
  runId: string,
  cacheControl: string,
): NextResponse {
  return NextResponse.json(
    { error: UNAVAILABLE_MESSAGES[code](runId), code, runId },
    {
      status: code === 'ARTIFACTS_EXPIRED' ? 410 : 404,
      headers: { 'Cache-Control': cacheControl },
    },
  );
}

/**
 * GitHub keeps run artifacts this long, then drops them from the listing (it answers an empty
 * list, not entries marked expired), so a successful empty listing of an older run means expiry.
 */
const ARTIFACT_RETENTION_MS = 90 * 24 * 60 * 60 * 1000;

/** Why a successfully listed run has no result artifacts. `listed` includes expired artifacts. */
export function missingResultsCode(
  run: Pick<GithubWorkflowRun, 'created_at' | 'status'>,
  listed: readonly GithubArtifact[],
  now = Date.now(),
): UnofficialRunUnavailableCode {
  if (
    listed.some((artifact) => artifact.expired) ||
    (listed.length === 0 && now - Date.parse(run.created_at) > ARTIFACT_RETENTION_MS)
  ) {
    return 'ARTIFACTS_EXPIRED';
  }
  return run.status === 'completed' ? 'NO_RESULTS' : 'RUN_IN_PROGRESS';
}

/** Seconds until GitHub accepts requests again, or null when the failure is not a rate limit. */
export function githubRateLimitRetryAfter(response: Response): string | null {
  const header = (name: string) => response.headers?.get?.(name) ?? null;
  const retryAfter = header('retry-after');
  const remaining = header('x-ratelimit-remaining');
  if (response.status !== 429 && !(response.status === 403 && (retryAfter || remaining === '0'))) {
    return null;
  }
  if (retryAfter && /^\d+$/u.test(retryAfter)) return retryAfter;
  const reset = Number(header('x-ratelimit-reset'));
  if (Number.isFinite(reset) && reset > 0) {
    return String(Math.max(1, Math.ceil(reset - Date.now() / 1000)));
  }
  return '60';
}

/**
 * Map a failed GitHub response. A rate limit is the server token's problem,
 * not the caller's, so it becomes an uncached 503 with Retry-After. A missing
 * run or expired artifact is cached briefly. Anything else passes through uncached.
 */
function githubFailure(response: Response, message: string): NextResponse {
  const retryAfter = githubRateLimitRetryAfter(response);
  if (retryAfter) {
    return errorJson('GitHub API rate limit exceeded; retry later', 503, UNCACHED, retryAfter);
  }
  const missing = response.status === 404 || response.status === 410;
  return errorJson(message, response.status, missing ? MISSING_RUN_CACHE_CONTROL : UNCACHED);
}

/**
 * Normalize raw artifact rows into the BenchmarkRow shape the frontend expects. Rows that are not
 * JSON objects are skipped, as in ingest. `withheld` collects the points left out for failed
 * required power, which still hold their point against an older aggregate copy.
 */
export function normalizeArtifactRows(
  rawRows: Record<string, unknown>[],
  date: string,
  runUrl: string | null = null,
  withheld?: BenchmarkRow[],
): BenchmarkRow[] {
  const tracker = createSkipTracker();
  const results: BenchmarkRow[] = [];
  for (const raw of rawRows) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) continue;
    const params = mapBenchmarkRow(
      raw as Record<string, any>,
      tracker,
      undefined,
      artifactRunId(runUrl),
      { allowUnregistered: true },
    );
    if (!params) continue;
    // A required point without valid power failed; ingest withholds it, so the overlay does too.
    const target = requiredPowerFailure(raw, params) ? withheld : results;
    const { config } = params;
    target?.push({
      // Synthetic id — overlay rows aren't persisted, so trace_replay lookups
      // (keyed on benchmark_results.id) will always miss, which is the
      // intended behaviour: overlays never have stored trace_replay blobs.
      id: 0,
      hardware: config.hardware,
      framework: config.framework,
      model: config.model,
      precision: config.precision,
      spec_method: config.specMethod,
      disagg: config.disagg,
      is_multinode: config.isMultinode,
      prefill_tp: config.prefillTp,
      prefill_ep: config.prefillEp,
      prefill_dp_attention: config.prefillDpAttn,
      prefill_num_workers: config.prefillNumWorkers,
      decode_tp: config.decodeTp,
      decode_ep: config.decodeEp,
      decode_dp_attention: config.decodeDpAttn,
      decode_num_workers: config.decodeNumWorkers,
      num_prefill_gpu: config.numPrefillGpu,
      num_decode_gpu: config.numDecodeGpu,
      benchmark_type: params.benchmarkType,
      offload_mode: params.offloadMode,
      isl: params.isl,
      osl: params.osl,
      conc: params.conc,
      image: params.image,
      recipe_fingerprint: params.recipeFingerprint,
      metrics: params.metrics,
      // Surface the same per-worker payload the DB path emits so unofficial
      // overlays carry the multinode measured-power breakdown too.
      workers: params.workers,
      power_invalid_reasons: params.powerInvalidReasons,
      power_audit: params.powerAudit,
      active_token_weight_source: params.activeTokenWeightSource,
      date,
      run_url: runUrl,
    });
  }
  return results;
}

function evalConfigKey(config: EvalParams['config']): string {
  return [
    config.hardware,
    config.framework,
    config.model,
    config.precision,
    config.specMethod,
    config.disagg ? '1' : '0',
    config.prefillTp,
    config.prefillEp,
    config.prefillDpAttn ? '1' : '0',
    config.prefillNumWorkers,
    config.decodeTp,
    config.decodeEp,
    config.decodeDpAttn ? '1' : '0',
    config.decodeNumWorkers,
    config.numPrefillGpu,
    config.numDecodeGpu,
  ].join('|');
}

type ConfigColumns = Pick<
  EvalRow,
  | 'hardware'
  | 'framework'
  | 'model'
  | 'precision'
  | 'spec_method'
  | 'disagg'
  | 'prefill_tp'
  | 'prefill_ep'
  | 'prefill_dp_attention'
  | 'prefill_num_workers'
  | 'decode_tp'
  | 'decode_ep'
  | 'decode_dp_attention'
  | 'decode_num_workers'
  | 'num_prefill_gpu'
  | 'num_decode_gpu'
>;

const configColumnsKey = (row: ConfigColumns): string =>
  [
    row.hardware,
    row.framework,
    row.model,
    row.precision,
    row.spec_method,
    row.disagg,
    row.prefill_tp,
    row.prefill_ep,
    row.prefill_dp_attention,
    row.prefill_num_workers,
    row.decode_tp,
    row.decode_ep,
    row.decode_dp_attention,
    row.decode_num_workers,
    row.num_prefill_gpu,
    row.num_decode_gpu,
  ].join('|');

/** Identity of a benchmark point, matching `benchmarkPointKey` in the ingest ETL. */
const benchmarkRowPointKey = (row: BenchmarkRow): string =>
  JSON.stringify([
    configColumnsKey(row),
    row.is_multinode,
    row.benchmark_type,
    row.isl,
    row.osl,
    row.conc,
    row.offload_mode,
    row.recipe_fingerprint,
  ]);

/**
 * Per-job rows first, then the rows of a legacy `results_bmk` aggregate whose point no per-job
 * artifact holds, as ingest does. A per-job point that was withheld still holds its point.
 */
export function mergeAggregateRows(
  perJob: readonly BenchmarkRow[],
  perJobWithheld: readonly BenchmarkRow[],
  aggregate: readonly BenchmarkRow[],
): BenchmarkRow[] {
  if (perJob.length + perJobWithheld.length === 0) return [...aggregate];
  const held = new Set([...perJob, ...perJobWithheld].map(benchmarkRowPointKey));
  return [...perJob, ...aggregate.filter((row) => !held.has(benchmarkRowPointKey(row)))];
}

export function withRunSpeculation(
  evaluations: EvalRow[],
  benchmarks: BenchmarkRow[],
  runUrl: string | null,
): EvalRow[] {
  const byConfig = new Map<string, Pick<EvalRow, 'spec_algorithm' | 'spec_draft_model'>>();
  for (const row of benchmarks) {
    const { spec_algorithm, spec_draft_model } = row.metrics as Record<string, unknown>;
    if (row.run_url !== runUrl || typeof spec_algorithm !== 'string') continue;
    const key = configColumnsKey(row);
    if (byConfig.has(key)) continue;
    byConfig.set(key, {
      spec_algorithm,
      spec_draft_model: typeof spec_draft_model === 'string' ? spec_draft_model : null,
    });
  }
  if (byConfig.size === 0) return evaluations;
  return evaluations.map((row) =>
    row.spec_method === 'none' ? row : { ...row, ...byConfig.get(configColumnsKey(row)) },
  );
}

/**
 * Normalize aggregate eval rows into the EvalRow shape the frontend expects.
 *
 * When merging rows from multiple runs, pass `configIdOffset` so synthetic config
 * ids from this batch don't collide with ids already emitted by earlier batches.
 * Returns the rows and the maximum config id assigned, so the caller can advance
 * the offset for the next batch.
 */
export function normalizeEvalArtifactRows(
  rawRows: Record<string, unknown>[],
  date: string,
  timestamp: string,
  runUrl: string,
  configIdOffset = 0,
): { rows: EvalRow[]; maxConfigId: number } {
  const tracker = createSkipTracker();
  const params = rawRows.flatMap((raw) => {
    const mapped = mapAggEvalRow(raw, tracker, artifactRunId(runUrl));
    return mapped ? [mapped] : [];
  });
  return renderEvalRows(params, date, timestamp, runUrl, configIdOffset);
}

function renderEvalRows(
  points: EvalParams[],
  date: string,
  timestamp: string,
  runUrl: string,
  configIdOffset: number,
) {
  const configIds = new Map<string, number>();
  let nextLocalId = 1;
  const rows: EvalRow[] = [];

  for (const params of points) {
    const key = evalConfigKey(params.config);
    let localId = configIds.get(key);
    if (!localId) {
      localId = nextLocalId;
      configIds.set(key, localId);
      nextLocalId += 1;
    }

    rows.push({
      // Synthetic id — unofficial rows are never persisted to eval_results, so
      // there's no real PK to surface. -1 signals "no DB-side row" to the
      // samples drawer (it'll skip the DB lookup and fall back to live fetch).
      id: -1,
      config_id: configIdOffset + localId,
      hardware: params.config.hardware,
      framework: params.config.framework,
      model: params.config.model,
      precision: params.config.precision,
      spec_method: params.config.specMethod,
      spec_algorithm: null,
      spec_draft_model: null,
      disagg: params.config.disagg,
      is_multinode: params.config.isMultinode,
      prefill_tp: params.config.prefillTp,
      prefill_ep: params.config.prefillEp,
      prefill_dp_attention: params.config.prefillDpAttn,
      prefill_num_workers: params.config.prefillNumWorkers,
      decode_tp: params.config.decodeTp,
      decode_ep: params.config.decodeEp,
      decode_dp_attention: params.config.decodeDpAttn,
      decode_num_workers: params.config.decodeNumWorkers,
      num_prefill_gpu: params.config.numPrefillGpu,
      num_decode_gpu: params.config.numDecodeGpu,
      task: params.task,
      date,
      conc: params.conc,
      metrics: params.metrics,
      timestamp,
      run_url: runUrl,
    });
  }

  return { rows, maxConfigId: configIdOffset + (nextLocalId - 1) };
}

/** Extract all valid JSON files from a ZIP buffer; malformed JSON entries are skipped. */
function extractJsonFromZip(buffer: Buffer): Record<string, unknown>[] {
  return extractZipEntries(buffer, '.json', (_entryName, contents) => {
    const data = JSON.parse(contents) as Record<string, unknown> | Record<string, unknown>[];
    return Array.isArray(data) ? data : [data];
  });
}

async function downloadRows<T>(
  archiveUrl: string,
  githubToken: string,
  runId: string,
  parse: (buffer: Buffer) => T[],
) {
  const response = await downloadGithubArtifact(archiveUrl, githubToken);
  if (!response.ok) {
    return {
      rows: [] as T[],
      errorResponse:
        response.status === 410
          ? unavailableJson('ARTIFACTS_EXPIRED', runId, MISSING_RUN_CACHE_CONTROL)
          : githubFailure(
              response,
              `Artifact download failed with GitHub status ${response.status}`,
            ),
    };
  }

  const rows = parse(Buffer.from(await response.arrayBuffer()));
  return { rows, errorResponse: null };
}

function downloadArtifactRows(archiveUrl: string, githubToken: string, runId: string) {
  return downloadRows(archiveUrl, githubToken, runId, extractJsonFromZip);
}

// Keep files from different jobs separate. They all use the same metadata filename.
function evalPoints(buffer: Buffer, runId: string): EvalArtifactRow[] {
  const files = new Map(
    extractZipEntries(buffer, '.json', (name, data) => [
      [name.split('/').at(-1)!, JSON.parse(data) as unknown] as const,
    ]),
  );
  return mapEvalArtifact(files, createSkipTracker(), runId);
}

function rawBundle(buffer: Buffer, runId: string) {
  const jobs = new Map<string, Map<string, unknown>>();
  const benchmarks: Record<string, unknown>[] = [];
  const members = new Set<string>();
  extractZipEntries(buffer, '.json', (path, data) => {
    const [job, ...parts] = path.split('/');
    if (!job || parts.length === 0 || parts.includes('..')) return [];
    const name = parts.at(-1)!;
    const parsed = JSON.parse(data);
    if (job.startsWith('bmk_')) {
      if (Array.isArray(parsed)) benchmarks.push(...parsed);
      else benchmarks.push(parsed);
    } else if (/^eval_(?!server_logs_|results_)/.test(job)) {
      const files = jobs.get(job) ?? new Map<string, unknown>();
      files.set(name, parsed);
      jobs.set(job, files);
    } else return [];
    members.add(job);
    return [];
  });
  const tracker = createSkipTracker();
  const evaluations = [...jobs.values()].flatMap((files) => mapEvalArtifact(files, tracker, runId));
  return { benchmarks, evaluations, members };
}

function latestEvals(rows: EvalArtifactRow[]) {
  const points = new Map<string, EvalArtifactRow>();
  for (const point of rows) {
    const key = evalPointKey(point.params);
    const previous = points.get(key);
    if (!previous || newerEval(point, previous)) points.set(key, point);
  }
  return [...points.values()].map((point) => point.params);
}

/** Parse the runId query param into a list of unique numeric ids. */
function parseRunIds(raw: string | null): {
  ids: string[];
  error: string | null;
} {
  if (!raw) return { ids: [], error: 'runId must be provided' };
  const ids = [
    ...new Set(
      raw
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
    ),
  ];
  if (ids.length === 0 || !ids.every((id) => /^\d+$/u.test(id))) {
    return {
      ids: [],
      error: 'runId must be a comma-separated list of numeric values',
    };
  }
  return { ids, error: null };
}

/** Fetch, download, and normalize data for a single run. Errors bubble as NextResponse. */
async function processSingleRun(
  runId: string,
  githubToken: string,
  evalConfigIdOffset: number,
  localPreview = false,
): Promise<
  | { errorResponse: NextResponse }
  | {
      errorResponse: null;
      runInfo: ReturnType<typeof normalizeGithubRunInfo> & {
        isNonMainBranch: boolean;
      };
      benchmarks: BenchmarkRow[];
      evaluations: EvalRow[];
      nextEvalConfigIdOffset: number;
    }
> {
  const preview = localPreview ? await readLocalArtifactPreview(runId) : null;
  if (preview) {
    const { run } = preview;
    const date = getRunDate(run);
    const normalized = normalizeEvalArtifactRows(
      preview.evaluations,
      date,
      run.created_at,
      run.html_url,
      evalConfigIdOffset,
    );
    return {
      errorResponse: null,
      runInfo: { ...normalizeGithubRunInfo(run), isNonMainBranch: true },
      benchmarks: normalizeArtifactRows(preview.benchmarks, date, run.html_url),
      evaluations: normalized.rows,
      nextEvalConfigIdOffset: normalized.maxConfigId,
    };
  }
  if (!githubToken)
    return { errorResponse: errorJson('GitHub token not configured', 500, UNCACHED) };
  const runResp = await fetchGithubWorkflowRun(runId, githubToken);
  if (runResp.status === 404) {
    return { errorResponse: unavailableJson('RUN_NOT_FOUND', runId, MISSING_RUN_CACHE_CONTROL) };
  }
  if (!runResp.ok) {
    return {
      // HTTP/2 responses carry no statusText, so name the status code.
      errorResponse: githubFailure(
        runResp,
        `GitHub API returned ${runResp.status} for workflow run ${runId}`,
      ),
    };
  }
  const run = (await runResp.json()) as GithubWorkflowRun;

  const listed = await listGithubRunArtifacts(runId, githubToken);
  if (!listed) {
    return {
      errorResponse: NextResponse.json(
        {
          error: `The artifact list of run ${runId} could not be read from GitHub; retry later`,
          code: 'GITHUB_UNAVAILABLE',
          runId,
        },
        { status: 503, headers: { 'Cache-Control': UNCACHED } },
      ),
    };
  }
  const artifacts = listed.filter((artifact) => !artifact.expired);
  // A previous attempt's bundle must not hide new points while a rerun is live.
  const bundle =
    run.status === 'completed'
      ? artifacts.filter((a) => a.name === 'benchmark-points-v1').toSorted((a, b) => b.id - a.id)[0]
      : undefined;
  const bmkArtifact = artifacts
    .filter((a) => a.name === 'results_bmk')
    .toSorted((a, b) => b.id - a.id)[0];
  const evalArtifact = artifacts
    .filter((a) => a.name === 'eval_results_all')
    .toSorted((a, b) => b.id - a.id)[0];
  // Legacy aggregates already resolve retries. For new runs read newest uploads first.
  const evalJobs = evalArtifact
    ? []
    : artifacts
        .filter((a) => /^eval_(?!server_logs_|results_)/.test(a.name))
        .toSorted((a, b) => b.id - a.id);
  const changelogArtifact = artifacts
    .filter((a) => a.name === 'changelog-metadata')
    .toSorted((a, b) => b.id - a.id)[0];

  // Each benchmark job uploads its own `bmk_<config>` artifact, and those are
  // the source of truth: a run needs no merged `results_bmk`. Runs from before
  // the collect-results job was removed also carry `results_bmk`, a copy of the
  // same rows. It is read only to fill points that no per-job artifact holds
  // (`mergeAggregateRows`), so a run with both never double-counts.
  // Same-name re-uploads keep only the newest (highest id), mirroring the
  // merged-artifact selection above.
  const perConfigBmkArtifacts: GithubArtifact[] = [
    ...artifacts
      .filter((a) => a.name.startsWith('bmk_'))
      .reduce((byName, a) => {
        const prev = byName.get(a.name);
        if (!prev || a.id > prev.id) byName.set(a.name, a);
        return byName;
      }, new Map<string, GithubArtifact>())
      .values(),
  ];

  if (
    !bundle &&
    !bmkArtifact &&
    perConfigBmkArtifacts.length === 0 &&
    !evalArtifact &&
    evalJobs.length === 0
  ) {
    const code = missingResultsCode(run, listed);
    return {
      errorResponse: unavailableJson(
        code,
        runId,
        code === 'RUN_IN_PROGRESS' ? ACTIVE_RUN_CACHE_CONTROL : MISSING_RUN_CACHE_CONTROL,
      ),
    };
  }

  const date = getRunDate(run);
  const runUrl = run.html_url ?? '';
  const timestamp = run.created_at ?? `${date}T00:00:00Z`;
  let benchmarks: BenchmarkRow[] = [];
  let evaluations: EvalRow[] = [];
  let nextEvalConfigIdOffset = evalConfigIdOffset;

  const perJobWithheld: BenchmarkRow[] = [];
  let bundledEvals: EvalArtifactRow[] = [];
  if (bundle) {
    const result = await downloadRows(bundle.archive_download_url, githubToken, runId, (buffer) => [
      rawBundle(buffer, runId),
    ]);
    if (result.errorResponse) return { errorResponse: result.errorResponse };
    const [raw] = result.rows;
    if (
      raw.members.size === 0 ||
      [...perConfigBmkArtifacts, ...evalJobs].some(
        (job) => job.id > bundle.id || !raw.members.has(job.name),
      )
    ) {
      return {
        errorResponse: errorJson(
          'Incomplete result bundle. Rebuild the bundle for this run.',
          503,
          UNCACHED,
        ),
      };
    }
    benchmarks = normalizeArtifactRows(raw.benchmarks, date, runUrl || null, perJobWithheld);
    bundledEvals = raw.evaluations;
  } else if (perConfigBmkArtifacts.length > 0) {
    const rawRows: Record<string, unknown>[] = [];
    for (let i = 0; i < perConfigBmkArtifacts.length; i += PER_CONFIG_DOWNLOAD_BATCH_SIZE) {
      const batch = perConfigBmkArtifacts.slice(i, i + PER_CONFIG_DOWNLOAD_BATCH_SIZE);
      const results = await Promise.all(
        batch.map((a) => downloadArtifactRows(a.archive_download_url, githubToken, runId)),
      );
      for (const result of results) {
        if (result.errorResponse) return { errorResponse: result.errorResponse };
        rawRows.push(...result.rows);
      }
    }
    benchmarks = normalizeArtifactRows(rawRows, date, runUrl || null, perJobWithheld);
  }
  if (!bundle && bmkArtifact) {
    const { rows, errorResponse } = await downloadArtifactRows(
      bmkArtifact.archive_download_url,
      githubToken,
      runId,
    );
    if (errorResponse) return { errorResponse };
    benchmarks = mergeAggregateRows(
      benchmarks,
      perJobWithheld,
      normalizeArtifactRows(rows, date, runUrl || null),
    );
  }

  if (benchmarks.length > 0 && changelogArtifact) {
    const { rows, errorResponse } = await downloadArtifactRows(
      changelogArtifact.archive_download_url,
      githubToken,
      runId,
    );
    if (errorResponse) return { errorResponse };
    if (hasAppendOnlyFlag(rows.map((row) => ({ entries: parseChangelogEntries(row.entries) })))) {
      const latest = await getCachedBenchmarks([...new Set(benchmarks.map((row) => row.model))]);
      benchmarks = stitchAppendOnlyPreview(benchmarks, latest, {
        runId,
        date,
        startedAt: timestamp,
        runUrl: runUrl || null,
      });
    }
  }

  if (!bundle && evalArtifact) {
    const { rows, errorResponse } = await downloadArtifactRows(
      evalArtifact.archive_download_url,
      githubToken,
      runId,
    );
    if (errorResponse) return { errorResponse };
    const normalized = normalizeEvalArtifactRows(rows, date, timestamp, runUrl, evalConfigIdOffset);
    evaluations = withRunSpeculation(normalized.rows, benchmarks, runUrl || null);
    nextEvalConfigIdOffset = normalized.maxConfigId;
  } else if (bundle || evalJobs.length > 0) {
    const points = bundledEvals;
    const pendingJobs = bundle ? [] : evalJobs;
    for (let i = 0; i < pendingJobs.length; i += PER_CONFIG_DOWNLOAD_BATCH_SIZE) {
      const batch = pendingJobs.slice(i, i + PER_CONFIG_DOWNLOAD_BATCH_SIZE);
      const results = await Promise.all(
        batch.map((job) =>
          downloadRows(job.archive_download_url, githubToken, runId, (buffer) =>
            evalPoints(buffer, runId),
          ),
        ),
      );
      for (const result of results) {
        if (result.errorResponse) return { errorResponse: result.errorResponse };
        points.push(...result.rows);
      }
    }
    const normalized = renderEvalRows(
      latestEvals(points),
      date,
      timestamp,
      runUrl,
      evalConfigIdOffset,
    );
    evaluations = withRunSpeculation(normalized.rows, benchmarks, runUrl || null);
    nextEvalConfigIdOffset = normalized.maxConfigId;
  }

  return {
    errorResponse: null,
    runInfo: {
      ...normalizeGithubRunInfo(run),
      isNonMainBranch: run.head_branch !== 'main',
    },
    benchmarks,
    evaluations,
    nextEvalConfigIdOffset,
  };
}

export async function GET(request: NextRequest) {
  const { ids: runIds, error: runIdError } = parseRunIds(request.nextUrl.searchParams.get('runId'));
  if (runIdError) {
    return errorJson(runIdError, 400, MISSING_RUN_CACHE_CONTROL);
  }

  const githubToken = getGithubToken();
  const localPreview = localArtifactPreviewEnabled(request.nextUrl.hostname);
  if (!githubToken && !localPreview) {
    return errorJson('GitHub token not configured', 500, UNCACHED);
  }

  try {
    const runInfos: (ReturnType<typeof normalizeGithubRunInfo> & {
      isNonMainBranch: boolean;
    })[] = [];
    const benchmarks: BenchmarkRow[] = [];
    const evaluations: EvalRow[] = [];
    let evalConfigIdOffset = 0;

    for (const runId of runIds) {
      const result = await processSingleRun(
        runId,
        githubToken ?? '',
        evalConfigIdOffset,
        localPreview,
      );
      if (result.errorResponse) return result.errorResponse;

      runInfos.push(result.runInfo);
      benchmarks.push(...result.benchmarks);
      evaluations.push(...result.evaluations);
      evalConfigIdOffset = result.nextEvalConfigIdOffset;
    }

    return cachedJson(
      request,
      { runInfos, benchmarks, evaluations },
      {
        cacheControl: localPreview ? UNCACHED : unofficialRunCacheControl(runInfos),
        compression: 'cdn',
      },
    );
  } catch (error) {
    console.error('Error processing unofficial run:', error);
    return errorJson('Failed to process unofficial run', 500, UNCACHED);
  }
}
