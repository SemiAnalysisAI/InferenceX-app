/**
 * API client functions for the v1 endpoints.
 * Each function is a thin fetch wrapper returning typed data.
 */

import {
  COLLECTIVEX_DEFAULT_VERSION,
  COLLECTIVEX_READER_VERSION,
  type CollectiveXDataset,
  type CollectiveXRunSummary,
  type CollectiveXVersion,
} from '@/components/collectivex/types';
import type { CompactEvalRows } from '@/components/evaluation/compact-rows';
import type { CompactTrendHistory } from '@/components/inference/hooks/trend-history-rows';
import type { CompactAvailability } from '@/lib/benchmarks/compact-availability';
import type { BenchmarkRow } from '@semianalysisai/inferencex-db/queries/benchmarks';
import type { EvalRow } from '@semianalysisai/inferencex-db/queries/evaluations';
import type { ChangelogLinkRow } from '@semianalysisai/inferencex-db/collectivex/changelog';

import type { SubmissionsResponse } from '../submissions/submissions-types';

import { ApiRequestError } from './api-request-error';
import { takeEarlyResponse } from './early-response';

export type { BenchmarkRow, EvalRow };

export interface WorkflowRunRow {
  github_run_id: number;
  name: string;
  conclusion: string | null;
  run_attempt: number;
  html_url: string | null;
  created_at: string;
  date: string;
}

export interface ChangelogRow {
  workflow_run_id: number;
  date: string;
  base_ref: string;
  head_ref: string;
  config_keys: string[];
  description: string;
  pr_link: string | null;
  append_only?: boolean;
}

export interface DateConfigRow {
  model: string;
  isl: number;
  osl: number;
  precision: string;
  hardware: string;
  framework: string;
  spec_method: string;
  disagg: boolean;
}

/**
 * Per-(run, config) coverage for a date — which workflow runs produced benchmark
 * data for which configs. Data-driven, so a run that shipped data without a
 * changelog entry still appears (used to enumerate every run on a date).
 */
export interface RunConfigRow {
  github_run_id: number;
  run_started_at: string | null;
  html_url: string | null;
  head_sha: string | null;
  model: string;
  precision: string;
  hardware: string;
  framework: string;
  spec_method: string;
  disagg: boolean;
}

export interface WorkflowInfoResponse {
  runs: WorkflowRunRow[];
  changelogs: ChangelogRow[];
  configs: DateConfigRow[];
  runConfigs: RunConfigRow[];
}

export interface ReliabilityRow {
  hardware: string;
  date: string;
  n_success: number;
  total: number;
}

async function fetchJson<T>(url: string, signal?: AbortSignal, cache?: RequestCache): Promise<T> {
  const parsed = globalThis.__infxEarlyFetch?.[url]?.json;
  const early = cache ? undefined : takeEarlyResponse(url, signal);
  const claimed = early && (await early);
  if (claimed && parsed) return parsed as Promise<T>;
  const res = claimed ?? (await fetch(url, { signal, cache }));
  if (!res.ok)
    throw new ApiRequestError(`API error: ${res.status} ${res.statusText}`, res.status, url);
  return res.json();
}

export function benchmarksUrl(
  model: string,
  date?: string,
  exact?: boolean,
  runId?: string,
  /** When true with a runId, fetch exactly that run's results (GPU comparison). */
  exactRun?: boolean,
  view?: { type: 'calculator'; sequence: string },
): string {
  const params = new URLSearchParams({ model });
  if (date) params.set('date', date);
  if (exact) params.set('exact', 'true');
  if (runId) params.set('runId', runId);
  if (exactRun) params.set('exactRun', 'true');
  if (view) {
    params.set('view', view.type);
    params.set('scenario', view.sequence);
  }
  return `/api/v1/benchmarks?${params}`;
}

export function fetchBenchmarks(
  model: string,
  date?: string,
  exact?: boolean,
  signal?: AbortSignal,
  runId?: string,
  /** When true with a runId, fetch exactly that run's results (GPU comparison). */
  exactRun?: boolean,
  view?: { type: 'calculator'; sequence: string },
) {
  return fetchJson<BenchmarkRow[]>(
    benchmarksUrl(model, date, exact, runId, exactRun, view),
    signal,
  );
}

export function fetchBenchmarkHistory(
  model: string,
  isl: number,
  osl: number,
  signal?: AbortSignal,
  benchmarkType?: 'agentic_traces',
  /**
   * Trims the response to the calculator's metric allowlist — a ~24% smaller
   * payload. Callers that plot measured power must leave this off; those
   * metrics are not in the allowlist.
   */
  view?: 'calculator',
) {
  const params = new URLSearchParams({
    model,
    isl: String(isl),
    osl: String(osl),
  });
  if (benchmarkType) params.set('benchmarkType', benchmarkType);
  if (view) params.set('view', view);
  return fetchJson<BenchmarkRow[]>(`/api/v1/benchmarks/history?${params}`, signal);
}

export function fetchTrendHistory(
  model: string,
  isl: number,
  osl: number,
  signal?: AbortSignal,
  benchmarkType?: 'agentic_traces',
) {
  const params = new URLSearchParams({ model, isl: String(isl), osl: String(osl) });
  if (benchmarkType) params.set('benchmarkType', benchmarkType);
  return fetchJson<CompactTrendHistory>(`/api/v1/benchmarks/history/trends?${params}`, signal);
}

export function fetchWorkflowInfo(
  date: string,
  signal?: AbortSignal,
  benchmarkType?: 'agentic_traces',
) {
  const params = new URLSearchParams({ date });
  if (benchmarkType) params.set('benchmarkType', benchmarkType);
  return fetchJson<WorkflowInfoResponse>(`/api/v1/workflow-info?${params}`, signal);
}

export interface WorkflowChangelogDate {
  date: string;
  runs: WorkflowRunRow[];
  changelogs: ChangelogRow[];
  runConfigs: RunConfigRow[];
}

export function fetchWorkflowChangelogs(
  from: string,
  to: string,
  signal?: AbortSignal,
  benchmarkType?: 'agentic_traces',
) {
  const params = new URLSearchParams({ from, to });
  if (benchmarkType) params.set('benchmarkType', benchmarkType);
  return fetchJson<{ dates: WorkflowChangelogDate[] }>(
    `/api/v1/workflow-changelogs?${params}`,
    signal,
  );
}

export interface AvailabilityRow {
  model: string;
  isl: number | null;
  osl: number | null;
  precision: string;
  hardware: string;
  framework: string;
  spec_method: string;
  disagg: boolean;
  benchmark_type: string;
  date: string;
}

export const DASHBOARD_AVAILABILITY_URL = '/api/v1/availability/compact';

export function fetchDashboardAvailability(signal?: AbortSignal) {
  return fetchJson<CompactAvailability>(DASHBOARD_AVAILABILITY_URL, signal);
}

export function fetchReliability(signal?: AbortSignal) {
  return fetchJson<ReliabilityRow[]>('/api/v1/reliability', signal);
}

export function fetchReliabilityDaily(signal?: AbortSignal) {
  return fetchJson<ReliabilityRow[]>('/api/v1/reliability/daily', signal);
}

export function fetchEvaluations(signal?: AbortSignal) {
  return fetchJson<EvalRow[]>('/api/v1/evaluations', signal);
}

export function fetchDashboardEvaluations(signal?: AbortSignal) {
  return fetchJson<CompactEvalRows>('/api/v1/evaluations/compact', signal);
}

export interface EvalSampleRow {
  docId: number;
  prompt: string | null;
  target: string | null;
  /** Filtered answer that was actually scored against `target`. */
  response: string | null;
  /**
   * Full unfiltered model output. Often identical to `response`, but for failed
   * samples (degenerate output, control bytes, repetition loops) this is where
   * the real signal lives — the filter may strip it down to nothing.
   */
  rawResponse: string | null;
  /**
   * Few-shot demonstrations parsed server-side from lm-eval `arguments.gen_args_0.arg_0`.
   * Handles both the multi-turn chat-array shape and the pre-concatenated
   * single-message shape. `null` when the task isn't 5-shot or the prompt format
   * doesn't match either known shape — the bare `prompt` field is sufficient there.
   */
  demonstrations: { question: string; answer: string }[] | null;
  passed: boolean | null;
  score: number | null;
  metrics: Record<string, number>;
}

export interface EvalSamplesResponse {
  samples: EvalSampleRow[];
  total: number;
  passedTotal: number;
  failedTotal: number;
  source: 'db' | 'github_artifact';
  /** Actual page offset; present when the server resolves a shared doc id. */
  offset?: number;
}

export type EvalSamplesFilter = 'all' | 'passed' | 'failed';

export function fetchEvalSamples(
  evalResultId: number,
  filter: EvalSamplesFilter,
  offset: number,
  limit: number,
  docId?: number | null,
  signal?: AbortSignal,
) {
  const params = new URLSearchParams({
    eval_result_id: String(evalResultId),
    filter,
    offset: String(offset),
    limit: String(limit),
  });
  if (docId !== null && docId !== undefined) params.set('doc_id', String(docId));
  return fetchJson<EvalSamplesResponse>(`/api/v1/eval-samples?${params}`, signal);
}

/** Identifying fields used by the live route to locate the right eval artifact. */
export interface EvalSamplesLiveContext {
  runId: string;
  task: string;
  model: string;
  framework: string;
  hardware: string;
  precision: string;
  specMethod: string;
  disagg: boolean;
  conc: number | null;
}

/**
 * Live-fetch variant for unofficial runs — same response shape as `fetchEvalSamples`,
 * but the server reads samples from the workflow's GHA artifact rather than the DB.
 */
export function fetchEvalSamplesLive(
  ctx: EvalSamplesLiveContext,
  filter: EvalSamplesFilter,
  offset: number,
  limit: number,
  signal?: AbortSignal,
) {
  const params = new URLSearchParams({
    run_id: ctx.runId,
    task: ctx.task,
    model: ctx.model,
    framework: ctx.framework,
    hardware: ctx.hardware,
    precision: ctx.precision,
    spec_method: ctx.specMethod,
    disagg: String(ctx.disagg),
    filter,
    offset: String(offset),
    limit: String(limit),
  });
  if (ctx.conc !== null) params.set('conc', String(ctx.conc));
  return fetchJson<EvalSamplesResponse>(`/api/v1/eval-samples-live?${params}`, signal);
}

export function fetchSubmissions(signal?: AbortSignal) {
  return fetchJson<SubmissionsResponse>('/api/v1/submissions', signal);
}

// Older readers omitted EP identity keys altogether. A current reader returns
// null for genuinely unrecorded values. Never cache an old body as a new query.
async function fetchCollectiveX<T>(
  path: string,
  version: CollectiveXVersion,
  signal: AbortSignal | undefined,
  hasIdentity: (data: T) => boolean,
): Promise<T> {
  const url = `/api/v1/collectivex/${path}?version=${version}&v=${COLLECTIVEX_READER_VERSION}`;
  const data = await fetchJson<T>(url, signal);
  if (hasIdentity(data)) return data;
  const fresh = await fetchJson<T>(url, signal, 'reload');
  if (!hasIdentity(fresh)) throw new Error('Stale CollectiveX reader response');
  return fresh;
}

export function fetchCollectiveXChangelog(version: CollectiveXVersion, signal?: AbortSignal) {
  return fetchCollectiveX<{ version: CollectiveXVersion; entries: ChangelogLinkRow[] }>(
    'changelog',
    version,
    signal,
    ({ entries }) =>
      entries.every(({ changes }) => changes.every((change) => 'workload' in change)),
  );
}

/** Stored CollectiveX run summaries, one per results upload; `discovery_complete` is always true. */
export function fetchCollectiveXRunList(
  version: CollectiveXVersion = COLLECTIVEX_DEFAULT_VERSION,
  signal?: AbortSignal,
) {
  return fetchJson<{
    version: CollectiveXVersion;
    runs: CollectiveXRunSummary[];
    discovery_complete: boolean;
  }>(`/api/v1/collectivex/runs?version=${version}`, signal);
}

/** Resolve a CollectiveX run's neutral view dataset by run_id. */
export function fetchCollectiveXRun(
  version: CollectiveXVersion,
  runId: string,
  signal?: AbortSignal,
) {
  return fetchCollectiveX<CollectiveXDataset>(
    `runs/${runId}`,
    version,
    signal,
    ({ series, coverage }) =>
      [...series, ...coverage].every((row) =>
        ['workload', 'routing', 'hidden', 'topk', 'experts'].every((key) => key in row),
      ),
  );
}

export interface FeedbackListRow {
  id: string;
  created_at: string;
  doing_well_ciphertext: string | null;
  doing_poorly_ciphertext: string | null;
  want_to_see_ciphertext: string | null;
  user_agent_ciphertext: string | null;
  page_path_ciphertext: string | null;
}

export function fetchFeedbackList(signal?: AbortSignal) {
  return fetchJson<{ rows: FeedbackListRow[] }>('/api/v1/feedback/list', signal);
}

export interface LatestImageRow {
  model: string;
  hardware: string;
  framework: string;
  precision: string;
  spec_method: string;
  disagg: boolean;
  /** Null for agentic (AgentX) rows — the trace replay has no fixed sequence lengths. */
  isl: number | null;
  osl: number | null;
  /** `single_turn` for fixed-sequence rows, `agentic_traces` for AgentX rows. */
  benchmark_type: string;
  image: string;
  date: string;
}

export function fetchLatestImages(signal?: AbortSignal) {
  return fetchJson<LatestImageRow[]>('/api/v1/latest-images', signal);
}

/** GitHub compare status of a benchmarked commit against the release tag. */
export type CommitStatus = 'ahead' | 'behind' | 'diverged' | 'identical';

export interface FrameworkRelease {
  tag: string;
  publishedAt: string;
  /** Unversioned nightly commits from active benchmark images that GitHub resolved. */
  commits: Record<string, CommitStatus>;
}

export type FrameworkReleases = Record<string, FrameworkRelease | null>;

export function fetchFrameworkReleases(signal?: AbortSignal) {
  return fetchJson<FrameworkReleases>('/api/v1/framework-releases', signal);
}
