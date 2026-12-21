/**
 * PowerX telemetry for one GitHub Actions run, answered from one source per run.
 *
 * A run with stored telemetry (migration 016: series, samples, per-GPU
 * statistics, point links) is read from the database only. A run without it
 * (not yet ingested, still in progress, or unofficial) is read from its live
 * GitHub artifacts only.
 *
 * DO NOT ADD CACHING (blob, CDN, or unstable_cache) to this route. Live
 * GitHub Actions artifacts change while a run is in progress, and stored
 * telemetry must reflect a successful re-ingest immediately. The precomputed
 * `series=power` rows below are not a cache in that sense: each row is keyed by
 * the versions of the series it was computed from and is ignored the moment a
 * re-ingest or point change makes the key differ.
 *
 * Two telemetry collectors publish GPU power for a run:
 * - single-node runners (nvidia-smi / amd-smi) publish one `gpu_metrics_<RESULT_FILENAME>`
 *   CSV artifact per benchmark config;
 * - Slurm / Dynamo disaggregated runners (DCGM) publish one `power_audit_<RESULT_FILENAME>`
 *   bundle per concurrency sweep, holding the sweep's samples plus one
 *   `power_validation_*.json` window per config
 *   (`components/gpu-power/power-audit-bundle.ts`).
 *
 * Two response shapes:
 * - default: parsed metric rows for the public GPU metrics view, from storage
 *   when the run is ingested, else from GitHub; native bundle samples provide
 *   per-host temperature when no CSV sibling exists;
 * - `series=power`: compact per-GPU watt series bucketed to one second
 *   (`components/gpu-power/power-series.ts`) for the PowerX timeline, from
 *   CSV artifacts and from bundles cut per validation window. The timeline
 *   joins them to chart points by `source` (bundle) or artifact name (CSV).
 *   Persisted samples and validation windows use the same bucketing/cut
 *   transform as artifacts, so historical runs survive artifact expiry.
 *   Ingest stores that transform's output per artifact (`gpu_power_series`,
 *   migration 019); the route reads it first and buckets the samples itself
 *   only when a scoped artifact has no current row.
 * `prefix=<RESULT_FILENAME prefix>` narrows either shape to the artifacts of
 * one model / workload / precision so a full nightly sweep is not downloaded
 * for one chart. A bundle names a whole sweep, so it also matches when the
 * prefix extends past its name into the per-concurrency suffix.
 * Timeline POSTs sorted validation basenames in `{ sources: [...] }` to read
 * only the windows its points need. `sourceCoverage` describes those requested
 * identities, not full-run completeness.
 */
import { type NextRequest, NextResponse } from 'next/server';

import { readRun } from '@semianalysisai/inferencex-db/lib/payload-db';
import {
  getGpuMetricsForRun,
  type GpuMetricsRunPayload,
  type GpuMetricsRunSelection,
} from '@semianalysisai/inferencex-db/queries/gpu-metrics';
import { getPrecomputedPowerSeries } from '@semianalysisai/inferencex-db/queries/gpu-power-series';
import {
  storedPowerSeries,
  StoredTelemetryIncompleteError,
} from '@semianalysisai/inferencex-db/power-series/stored-power-series';

import type { GpuPowerRunInfo, GpuPowerApiResponse } from '@/components/gpu-power/types';
import { bucketPowerFiles, type GpuPowerSeries } from '@/components/gpu-power/power-series';
import { ARTIFACT_PREFIX } from './artifact-selection';
import { fetchGpuMetricsFromGithub, GpuTelemetryError } from './github-telemetry';

/** Bundle downloads are latency-bound; match the other artifact routes' budget. */
export const maxDuration = 300;
/** RESULT_FILENAME characters: model, workload, precision, framework, parallelism, host, hash. */
const PREFIX_PATTERN = /^[A-Za-z0-9._-]{1,200}$/u;
const SOURCE_PATTERN = /^power_validation_[A-Za-z0-9._-]{1,200}\.json$/u;
const MAX_REQUEST_BYTES = 256 * 1024;

export type GpuMetricsSource = 'database' | 'github';

export interface GpuMetricsRouteResponse extends GpuPowerApiResponse {
  source: GpuMetricsSource;
  artifactNames?: string[];
  coverage?: GpuMetricsRunPayload['coverage'];
}

function storedRunInfo(run: GpuMetricsRunPayload['workflowRun']): GpuPowerRunInfo {
  return {
    id: run.githubRunId,
    name: run.name,
    branch: run.headBranch ?? '',
    sha: run.headSha ?? '',
    createdAt: run.createdAt ?? `${run.date}T00:00:00Z`,
    url:
      run.htmlUrl ?? `https://github.com/SemiAnalysisAI/InferenceX/actions/runs/${run.githubRunId}`,
    conclusion: run.conclusion ?? '',
    status: run.status ?? '',
  };
}

/** Shape stored series like the GitHub payload so readers are source-agnostic. */
export function databasePayloadToResponse(payload: GpuMetricsRunPayload): GpuMetricsRouteResponse {
  const filesPerArtifact = new Map<string, number>();
  for (const series of payload.series) {
    filesPerArtifact.set(series.artifactName, (filesPerArtifact.get(series.artifactName) ?? 0) + 1);
  }
  return {
    source: 'database',
    coverage: payload.coverage,
    ...(payload.artifactNames ? { artifactNames: payload.artifactNames } : {}),
    runInfo: storedRunInfo(payload.workflowRun),
    artifacts: payload.series.map(({ data, ...series }) => ({
      // Multinode uploads carry one CSV per node; keep them distinguishable.
      name:
        (filesPerArtifact.get(series.artifactName) ?? 1) > 1 ||
        payload.artifactNames?.includes(`${series.artifactName}/${series.fileName}`)
          ? `${series.artifactName}/${series.fileName}`
          : series.artifactName,
      data,
      series,
    })),
  };
}

/** Validation basenames identify individual windows, including siblings in one bundle. */
function seriesSource(series: GpuPowerSeries): string | null {
  return (
    series.source ??
    (series.artifact.startsWith(ARTIFACT_PREFIX)
      ? `power_validation_${series.artifact.slice(ARTIFACT_PREFIX.length)}.json`
      : null)
  );
}

function sourceCoverage(series: GpuPowerSeries[], sources: string[] | null) {
  const available = new Set(series.map(seriesSource));
  const missingSources = sources?.filter((source) => !available.has(source)) ?? [];
  return {
    status: sources === null ? 'unknown' : missingSources.length > 0 ? 'incomplete' : 'complete',
    missingSources,
  };
}

function powerSeriesResponse(
  source: GpuMetricsSource,
  runInfo: GpuPowerRunInfo,
  allSeries: GpuPowerSeries[],
  sources: string[] | null,
) {
  const series = allSeries.filter(
    (entry) => sources === null || sources.includes(seriesSource(entry) ?? ''),
  );
  return NextResponse.json(
    { source, runInfo, series, sourceCoverage: sourceCoverage(series, sources) },
    { headers: { 'Cache-Control': 'no-store' } },
  );
}

async function fetchGpuMetricsFromDatabase(
  runId: number,
  selection: GpuMetricsRunSelection,
): Promise<GpuMetricsRouteResponse | null> {
  if (!process.env.DATABASE_READONLY_URL) return null;
  const payload = await readRun(runId, (sql) => getGpuMetricsForRun(sql, runId, selection));
  return payload ? databasePayloadToResponse(payload) : null;
}

/**
 * Precomputed timeline series, or null to use the samples path. A failure here
 * is logged and falls through: the samples path re-reads the database and
 * reports its own errors.
 */
async function fetchPrecomputedPowerSeries(
  runId: number,
  selection: GpuMetricsRunSelection,
  sources: string[] | null,
) {
  if (!process.env.DATABASE_READONLY_URL) return null;
  try {
    const stored = await readRun(runId, (sql) => getPrecomputedPowerSeries(sql, runId, selection));
    if (!stored) return null;
    return powerSeriesResponse(
      'database',
      storedRunInfo(stored.workflowRun),
      stored.series,
      sources,
    );
  } catch (error) {
    console.error(`gpu-metrics: precomputed power series unavailable for run ${runId}:`, error);
    return null;
  }
}

export function GET(request: NextRequest) {
  return readGpuMetrics(request, null);
}

/** Selecting a host must not discard the view's sibling artifact choices. */
export function readGpuMetricsForView(request: NextRequest, artifact: string | null) {
  return readGpuMetrics(request, null, artifact);
}

/** Read-only Timeline transport; the body avoids URL limits for a run's point identities. */
export async function POST(request: NextRequest) {
  const reader = request.body?.getReader();
  const chunks: Uint8Array[] = [];
  let bytes = 0;
  try {
    if (reader) {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        bytes += value.byteLength;
        if (bytes > MAX_REQUEST_BYTES) {
          await reader.cancel();
          return NextResponse.json({ error: 'Request body exceeds 256 KiB' }, { status: 413 });
        }
        chunks.push(value);
      }
    }
    const body: unknown = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    const sources =
      body && typeof body === 'object' && !Array.isArray(body) && 'sources' in body
        ? body.sources
        : null;
    if (
      !Array.isArray(sources) ||
      sources.length === 0 ||
      sources.length > 1000 ||
      !sources.every(
        (source): source is string => typeof source === 'string' && SOURCE_PATTERN.test(source),
      )
    ) {
      return NextResponse.json(
        { error: 'sources must contain 1–1000 power_validation_<RESULT_FILENAME>.json basenames' },
        { status: 400 },
      );
    }
    if (request.nextUrl.searchParams.get('series') !== 'power') {
      return NextResponse.json({ error: 'POST requires series=power' }, { status: 400 });
    }
    const prefix = request.nextUrl.searchParams.get('prefix');
    if (
      prefix !== null &&
      sources.some((source) => !source.startsWith(`power_validation_${prefix}`))
    ) {
      return NextResponse.json({ error: 'Every source must match prefix' }, { status: 400 });
    }
    return readGpuMetrics(request, [...new Set(sources)].sort());
  } catch {
    return NextResponse.json({ error: 'Request body must be valid JSON' }, { status: 400 });
  } finally {
    reader?.releaseLock();
  }
}

async function readGpuMetrics(
  request: NextRequest,
  sources: string[] | null,
  selectedArtifact?: string | null,
) {
  const params = request.nextUrl.searchParams;
  const runId = params.get('runId');
  const numericRunId = Number(runId);

  if (!runId || !/^\d+$/u.test(runId) || !Number.isSafeInteger(numericRunId) || numericRunId <= 0) {
    return NextResponse.json({ error: 'runId must be a numeric workflow run ID' }, { status: 400 });
  }
  const prefix = params.get('prefix');
  if (prefix !== null && !PREFIX_PATTERN.test(prefix)) {
    return NextResponse.json(
      { error: 'prefix must be a RESULT_FILENAME prefix (letters, digits, . _ -)' },
      { status: 400 },
    );
  }
  const series = params.get('series');
  if (series !== null && series !== 'power') {
    return NextResponse.json({ error: 'series must be "power" when present' }, { status: 400 });
  }

  const selection: GpuMetricsRunSelection = {
    prefix,
    sourceResults:
      sources?.map((source) => source.slice('power_validation_'.length, -'.json'.length)) ?? null,
    ...(selectedArtifact === undefined ? {} : { artifact: selectedArtifact }),
  };
  if (series === 'power') {
    const precomputed = await fetchPrecomputedPowerSeries(numericRunId, selection, sources);
    if (precomputed) return precomputed;
  }

  let stored: GpuMetricsRouteResponse | null;
  try {
    stored = await fetchGpuMetricsFromDatabase(numericRunId, selection);
  } catch (error) {
    // Missing data may use live artifacts; a failed read cannot establish absence.
    console.error(`gpu-metrics: database lookup failed for run ${runId}:`, error);
    return NextResponse.json(
      {
        error: 'Stored telemetry is temporarily unavailable. Retry the request.',
        code: 'DATABASE_UNAVAILABLE',
      },
      { status: 503, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  try {
    if (stored) {
      // The query already scoped series to `prefix` and the requested artifacts;
      // only the window cut below is finer than an artifact.
      if (series !== 'power')
        return NextResponse.json(stored, { headers: { 'Cache-Control': 'no-store' } });
      const storedSeries = storedPowerSeries(
        stored.artifacts.flatMap((artifact) =>
          artifact.series ? [{ ...artifact.series, data: artifact.data }] : [],
        ),
      );
      return powerSeriesResponse('database', stored.runInfo, storedSeries, sources);
    }
    if (series === 'power') {
      const { runInfo, artifacts, bundleSeries } = await fetchGpuMetricsFromGithub(
        runId,
        prefix,
        true,
        sources,
      );
      const powerSeries = artifacts
        .map((artifact) => bucketPowerFiles(artifact.name, artifact.files))
        .filter((entry): entry is GpuPowerSeries => entry !== null);
      const seenSources = new Set<string>();
      const liveSeries: GpuPowerSeries[] = [];
      for (const entry of [...powerSeries, ...bundleSeries]) {
        const source = seriesSource(entry);
        if (source !== null && seenSources.has(source)) continue;
        liveSeries.push(entry);
        if (source !== null) seenSources.add(source);
      }
      return powerSeriesResponse('github', runInfo, liveSeries, sources);
    }
    const live = await fetchGpuMetricsFromGithub(runId, prefix, false);
    return NextResponse.json(
      {
        source: live.source,
        runInfo: live.runInfo,
        artifacts: live.artifacts.flatMap(({ name, files }) =>
          files.map((file) => ({
            name: files.length > 1 ? `${name}/${file.name}` : name,
            data: file.data,
          })),
        ),
      },
      { headers: { 'Cache-Control': 'no-store' } },
    );
  } catch (error) {
    if (error instanceof GpuTelemetryError) {
      return NextResponse.json(
        { error: error.message, code: error.code },
        { status: error.status, headers: { 'Cache-Control': 'no-store' } },
      );
    }
    console.error('Error fetching GPU power data:', error);
    const missing = error instanceof StoredTelemetryIncompleteError ? error : null;
    return NextResponse.json(
      missing
        ? {
            error: missing.message,
            code: 'STORED_TELEMETRY_INCOMPLETE',
            artifact: missing.artifact,
          }
        : { error: error instanceof Error ? error.message : 'Unknown error occurred' },
      { status: missing ? 503 : 500, headers: { 'Cache-Control': 'no-store' } },
    );
  }
}
