import { createHash } from 'node:crypto';
import { agentxEvidence, responseKeys } from '../agentx-evidence';
import { completedUsageAccumulator } from './agentx-completed-usage';
import { cancellationAccumulator } from './agentx-cancellations';
import type { AgentxPhaseProof } from './agentx-phase-log';
import { agrees, deriveAgentxMeasurement, rolesFor } from './agentx-counters';
import { correctAgentxResponseUsage, readAgentxResponseUsage } from './agentx-response-usage';
import { capacityEngine, deriveAgentxKvCapacity } from './agentx-server-metrics';
import { engineKey, sumStat, type Scrape, type ScrapeSeries } from './agentx-server-metrics/scrape';
import type { BenchmarkParams } from './benchmark-mapper';
import { clientCoverage } from './agentx-coverage';
import { longerAggregateWindow } from './agentx-worker-population';
import { admissionWindowMismatch } from './agentx-admission-window';
export { clientCoverage, endpointRoles } from './agentx-coverage';

export const CACHE_RATE_KEYS = [
  'server_gpu_cache_hit_rate',
  'server_cpu_cache_hit_rate',
  'server_external_cache_hit_rate',
];

// Extra requests with at most this share of the prompt shift a cache rate by under a point.
const MINOR_EXCESS = 0.01;

const matches = (n: number | null | undefined, expected: number | undefined) =>
  expected !== undefined && typeof n === 'number' && agrees(n, expected);
const mismatch = (n: number | null | undefined, expected: number | undefined) =>
  expected !== undefined && typeof n === 'number' && !agrees(n, expected);

interface HistogramEvidence {
  csvPromptTokens: number;
  csvGenerationTokens: number;
  histogramCount: number;
  profilingGenerationTokens?: number;
}

interface ProfileCandidate {
  pendingWindow?: {
    normalFinishes?: number;
    /** vLLM exports finish reasons, even when reconciliation drops them or they cannot bind this window. */
    finishReasons: boolean;
    excess: number;
    prompt: number;
    generation: number;
    cache: Record<string, number>;
  };
  abortWitness?: boolean;
  splitPopulation?: boolean;
  clientPromptTokens: number;
  clientGenerationTokens: number;
  completed: number;
  csvPromptTokens?: number;
  csvGenerationTokens?: number;
  histogram?: HistogramEvidence;
}

function requestHistogram(scrape: Scrape, name: string) {
  const rows = scrape.get(name);
  if (
    !rows?.length ||
    !rows.every(({ stats }) =>
      [stats.count, stats.sum].every((n) => n !== undefined && Number.isSafeInteger(n) && n >= 0),
    )
  )
    return null;
  const count = sumStat(scrape, name, undefined, ['count']);
  const sum = sumStat(scrape, name, undefined, ['sum']);
  if (count === null || sum === null || !Number.isSafeInteger(count) || !Number.isSafeInteger(sum))
    return null;
  return { count, sum };
}

function wholeCounter(scrape: Scrape, name: string) {
  const rows = scrape.get(name);
  if (
    !rows?.length ||
    !rows.every(
      ({ stats }) =>
        stats.total !== undefined && Number.isSafeInteger(stats.total) && stats.total >= 0,
    )
  )
    return null;
  return sumStat(scrape, name, undefined, ['total']);
}

/** Bind aborts to the measured decode window, not to prefill bootstrap work.
 * Reject duplicate engines instead of letting shard copies inflate the count. */
function decodeFinishes(decode: Scrape, completed: number, measured: number) {
  const histograms = decode.get('vllm:request_generation_tokens');
  const generations =
    decode.get('vllm:generation_tokens') ?? decode.get('vllm:generation_tokens_total');
  const finishes = decode.get('vllm:request_success') ?? decode.get('vllm:request_success_total');
  if (
    !histograms?.length ||
    !generations ||
    !finishes ||
    !Number.isSafeInteger(completed) ||
    completed <= 0
  )
    return false;
  const sums = new Map<string, number>();
  for (const row of generations) {
    const key = engineKey(row);
    const n = row.stats.total;
    if (n === undefined || !Number.isSafeInteger(n) || n < 0 || sums.has(key)) return false;
    sums.set(key, n);
  }
  const counts = new Map<string, number>();
  let requests = 0,
    tokens = 0,
    aborted = 0,
    normal = 0;
  for (const row of histograms) {
    const key = engineKey(row);
    const { count, sum } = row.stats;
    if (
      count === undefined ||
      !Number.isSafeInteger(count) ||
      count < 0 ||
      sum === undefined ||
      sums.get(key) !== sum ||
      counts.has(key)
    )
      return false;
    counts.set(key, count);
    requests += count;
    tokens += sum;
  }
  if (
    counts.size !== sums.size ||
    !Number.isSafeInteger(requests) ||
    requests <= completed ||
    tokens !== measured
  )
    return false;
  const seen = new Set<string>();
  for (const row of finishes) {
    const { finished_reason: reason, ...labels } = row.labels;
    const key = engineKey({ ...row, labels });
    const remaining = counts.get(key);
    const n = row.stats.total;
    const id = engineKey(row);
    if (
      !reason ||
      seen.has(id) ||
      remaining === undefined ||
      n === undefined ||
      !Number.isSafeInteger(n) ||
      n < 0 ||
      n > remaining
    )
      return false;
    seen.add(id);
    counts.set(key, remaining - n);
    if (reason === 'abort') aborted += n;
    else if (reason === 'length' || reason === 'stop') normal += n;
  }
  if (normal < completed || ![...counts.values()].every((n) => n === 0)) return false;
  return { abortedWindow: aborted > 0 ? requests : 0, normal };
}

function counterTotal(scope: Scrape, name: string) {
  return wholeCounter(scope, name) ?? wholeCounter(scope, `${name}_total`);
}

// A prefill may finish its one bootstrap token even if decode never
// completes. A transfer counter or the bootstrap histogram binds that debit.
function differentVllmLegs(prefill: Scrape, decode: Scrape, completed: number) {
  const prompt = requestHistogram(prefill, 'vllm:request_prompt_tokens');
  const received = requestHistogram(decode, 'vllm:request_prompt_tokens');
  const output = requestHistogram(decode, 'vllm:request_generation_tokens');
  if (!prompt || !output || received?.count !== output.count) return false;
  if (prompt.count === completed && output.count > completed)
    return output.sum === counterTotal(decode, 'vllm:generation_tokens') && output.count;
  if (prompt.count <= completed || output.count !== completed) return false;
  const bootstrap = requestHistogram(prefill, 'vllm:request_generation_tokens');
  const tokens = counterTotal(prefill, 'vllm:prompt_tokens');
  return (
    tokens !== null &&
    prompt.sum === tokens + prompt.count &&
    counterTotal(prefill, 'vllm:generation_tokens') === prompt.count &&
    (counterTotal(decode, 'vllm:prompt_tokens') === prompt.sum ||
      (bootstrap?.count === prompt.count && bootstrap.sum === prompt.count)) &&
    prompt.count
  );
}

function measuredMoriRequests(leg: Scrape, role: string) {
  const name = 'sglang:e2e_request_latency_seconds';
  const times = leg.get(name);
  const counters = leg.get('sglang:num_requests') ?? leg.get('sglang:num_requests_total');
  if (
    !times?.length ||
    !counters?.length ||
    !times.every(
      (r) =>
        r.labels.engine_type === role && Number.isSafeInteger(r.stats.count) && r.stats.count! >= 0,
    ) ||
    !counters.every((r) => r.labels.engine_type === role)
  )
    return null;
  const n = counterTotal(leg, 'sglang:num_requests');
  return n === sumStat(leg, name, undefined, ['count']) ? n : null;
}

interface ScrapeReview {
  coverageOnly?: boolean;
  prefillBootstrap?: number;
}

function overlongFrontendInput(
  scrape: Scrape,
  completed: number,
  measured: number,
  input: number,
  useFrontend: boolean,
  coverage: ReturnType<typeof clientCoverage>,
  disagg: boolean,
  review?: ScrapeReview,
) {
  const prompt = requestHistogram(scrape, 'dynamo_frontend_input_sequence_tokens');
  if (
    !prompt ||
    prompt.sum !== measured ||
    prompt.count <= completed ||
    measured <= Math.round(input)
  )
    return false;
  if (useFrontend)
    return (
      counterTotal(scrape, 'dynamo_frontend_requests_started') === prompt.count && prompt.count
    );
  if (!disagg || !scrape.has('trtllm_generation_tokens')) return false;
  const role = rolesFor(scrape, 'trtllm_', { ...coverage, disagg });
  const prefill = new Map<string, ScrapeSeries[]>();
  for (const [name, rows] of scrape) {
    if (name.startsWith('trtllm_'))
      prefill.set(
        name,
        rows.filter((r) => role(r) === 'prefill'),
      );
  }
  const bound =
    counterTotal(prefill, 'trtllm_prompt_tokens') === measured &&
    counterTotal(prefill, 'trtllm_generation_tokens') === prompt.count &&
    counterTotal(prefill, 'trtllm_request_success') === prompt.count;
  if (bound && review) review.prefillBootstrap = prompt.count;
  return bound && prompt.count;
}

function holdCache(metrics: Record<string, number>) {
  for (const key of CACHE_RATE_KEYS) delete metrics[key];
  delete metrics.server_cache_tiers_verified;
  delete metrics.server_cache_hit_rate_source;
  delete metrics.server_cache_worker_excess_requests;
  metrics.server_cache_incomplete = 1;
}

/** A longer histogram alone is insufficient: counters can already exclude
 * warmup. Bind both sums to this same measurement before withholding it. */
function longerWindow(
  scrape: Scrape,
  config: Pick<BenchmarkParams['config'], 'framework' | 'disagg'>,
  coverage: ReturnType<typeof clientCoverage>,
  completed: number,
  measuredPrompt: number,
  measuredGeneration: number,
  workerAborts: boolean,
  useFrontend: boolean,
): HistogramEvidence | undefined {
  if (useFrontend) {
    const prompt = requestHistogram(scrape, 'dynamo_frontend_input_sequence_tokens');
    const generation = requestHistogram(scrape, 'dynamo_frontend_output_sequence_tokens');
    if (
      prompt &&
      generation &&
      prompt.count > completed &&
      prompt.count === generation.count &&
      prompt.sum === measuredPrompt &&
      generation.sum === measuredGeneration
    ) {
      return {
        csvPromptTokens: prompt.sum,
        csvGenerationTokens: generation.sum,
        histogramCount: prompt.count,
      };
    }
  }
  if (config.disagg) {
    const split = splitWindow(scrape, config.framework, completed);
    if (
      split?.csvPromptTokens === measuredPrompt &&
      split.csvGenerationTokens === measuredGeneration
    )
      return split;
  }
  // An aborted worker can report the same token sums as an independent
  // frontend. Only the frontend's own histogram can challenge that pair.
  if (workerAborts) return;
  const role = rolesFor(scrape, 'vllm:', {
    ...coverage,
    disagg: config.disagg,
  });
  function scope(leg: 'prefill' | 'decode'): Scrape {
    if (!config.disagg) return scrape;
    const selected = new Map<string, ScrapeSeries[]>();
    for (const [key, rows] of scrape) {
      if (!key.startsWith('vllm:')) continue;
      const matching = rows.filter((row) => role(row) === leg);
      if (matching.length > 0) selected.set(key, matching);
    }
    return selected;
  }
  const prefill = scope('prefill');
  const decode = scope('decode');
  const prompt = requestHistogram(prefill, 'vllm:request_prompt_tokens');
  const generation = requestHistogram(decode, 'vllm:request_generation_tokens');
  if (
    !prompt ||
    !generation ||
    prompt.count <= completed ||
    prompt.count !== generation.count ||
    generation.sum !== measuredGeneration
  )
    return;
  // Some P/D exports debit one bootstrap token per request from prefill
  // prompt. Require independent measurements on both legs, never add it.
  if (
    prompt.sum !== measuredPrompt &&
    !(
      config.disagg &&
      prompt.sum - measuredPrompt === prompt.count &&
      (wholeCounter(prefill, 'vllm:generation_tokens') ??
        wholeCounter(prefill, 'vllm:generation_tokens_total')) === prompt.count &&
      (wholeCounter(decode, 'vllm:prompt_tokens') ??
        wholeCounter(decode, 'vllm:prompt_tokens_total')) === prompt.sum
    )
  )
    return;
  return {
    csvPromptTokens: prompt.sum,
    csvGenerationTokens: generation.sum,
    histogramCount: prompt.count,
  };
}

function splitWindow(
  scrape: Scrape,
  framework: string,
  completed: number,
): HistogramEvidence | undefined {
  if (framework === 'mori-sglang') {
    // Decode also reports transferred prompt tokens, and prefill reports
    // bootstrap generation. Require a labelled counter and histogram per leg.
    const leg = (role: string, name: string) => {
      const rows = new Map<string, ScrapeSeries[]>();
      const histogramName = `${name}_histogram`;
      for (const key of [name, histogramName]) {
        const series = scrape.get(key);
        if (!series?.every((r) => ['prefill', 'decode'].includes(r.labels.engine_type ?? '')))
          return null;
        rows.set(
          key,
          series.filter((r) => r.labels.engine_type === role),
        );
      }
      const hist = requestHistogram(rows, histogramName);
      return hist && hist.sum === wholeCounter(rows, name) ? hist : null;
    };
    const prompt = leg('prefill', 'sglang:prompt_tokens');
    const generation = leg('decode', 'sglang:generation_tokens');
    if (prompt && generation && prompt.count > completed && prompt.count === generation.count)
      return {
        csvPromptTokens: prompt.sum,
        csvGenerationTokens: generation.sum,
        histogramCount: prompt.count,
      };
  }
  if (framework === 'dynamo-vllm') {
    // Only the global output counter spans both phases. The output histogram
    // instead cross-checks the profiling phase on its own.
    const prompt = requestHistogram(scrape, 'dynamo_frontend_input_sequence_tokens');
    const generation = requestHistogram(scrape, 'dynamo_frontend_output_sequence_tokens');
    const global = wholeCounter(scrape, 'dynamo_frontend_output_tokens');
    if (
      prompt &&
      generation &&
      global !== null &&
      prompt.count > completed &&
      generation.count === completed
    )
      return {
        csvPromptTokens: prompt.sum,
        csvGenerationTokens: global,
        histogramCount: prompt.count,
        profilingGenerationTokens: generation.sum,
      };
  }
  return undefined;
}

/**
 * Derive before the benchmark upsert, not only while linking a new trace. Replaying
 * an old run must repair the headline even when its multi-GB trace is already linked.
 */
export function applyAgentxScrape(
  point: Pick<BenchmarkParams, 'config' | 'benchmarkType' | 'metrics' | 'agentxScrapeKeys'>,
  raw: Record<string, unknown>,
  csv: Buffer | null,
  review?: ScrapeReview,
): ProfileCandidate | undefined {
  if (point.benchmarkType !== 'agentic_traces') return;
  const { metrics, config } = point;
  if (!csv?.length) {
    // JSON alone feeds the charts but cannot verify the profiling window.
    if (!CACHE_RATE_KEYS.some((key) => key in metrics)) metrics.server_cache_incomplete = 1;
    return;
  }
  delete metrics.server_counter_pair_verified;
  delete metrics.server_mixed_window;
  delete metrics.server_cache_worker_excess_requests;
  const coverage = clientCoverage(raw, metrics);
  const { values, scrape, histogramConflict, vllmDecode, vllmPrefill, sglangLegs, useFrontend } =
    deriveAgentxMeasurement({
      csv,
      framework: config.framework,
      disagg: config.disagg,
      ...coverage,
    });
  // A CSV can be the only capacity source (e.g. TRT-LLM without worker logs).
  const pools = deriveAgentxKvCapacity(config, [], {
    scrapeCsv: csv,
    endpointRoles: coverage.endpointRoles,
  });
  const supplied = Object.keys(pools);
  point.agentxScrapeKeys = supplied;
  if (
    config.disagg &&
    capacityEngine(config.framework) === 'trtllm' &&
    !pools.kv_cache_pool_decode_tokens
  ) {
    // A legacy TRT headline sums both roles. Only a verified decode pool can replace it.
    delete metrics.kv_cache_pool_tokens;
    supplied.push('kv_cache_pool_tokens');
  }
  if (supplied.length > 0) Object.assign(metrics, pools, { server_kv_ingest_version: 1 });
  if (Object.keys(values).length === 0) return;
  // A profiling-window difference is evidence to investigate, not a scale
  // factor. Do not replace an independently corroborated pair with a partial
  // capture, or splice two unrelated observations into one apparent repair.
  const { clientPromptTokens: input, clientGenerationTokens: output } = coverage;
  const oldPair =
    matches(metrics.total_prompt_tokens, input) && matches(metrics.total_generation_tokens, output);
  const nextIn =
    values.total_prompt_tokens === undefined
      ? metrics.total_prompt_tokens
      : values.total_prompt_tokens;
  const nextOut =
    values.total_generation_tokens === undefined
      ? metrics.total_generation_tokens
      : values.total_generation_tokens;
  // Unidentified P/D workers intentionally emit no totals. Their explicit
  // rejection still permits independent, exact frontend histogram recovery.
  const rejected =
    histogramConflict ||
    values.server_token_coverage_mismatch === 1 ||
    mismatch(nextIn, input) ||
    mismatch(nextOut, output);
  // Keep the measured pair before applying the legacy preservation guard.
  // A response-usage investigation must never validate a producer fallback.
  const measuredPrompt = values.total_prompt_tokens;
  const measuredGeneration = values.total_generation_tokens;
  const completed = metrics.total_requests_completed;
  // The frontend can count only completed responses. Bind aborts to the
  // worker's own generation sum before considering warmup on either axis.
  const workerGeneration =
    useFrontend && vllmDecode
      ? (wholeCounter(vllmDecode, 'vllm:generation_tokens') ??
        wholeCounter(vllmDecode, 'vllm:generation_tokens_total'))
      : measuredGeneration;
  const finishes =
    vllmDecode !== undefined &&
    typeof workerGeneration === 'number' &&
    decodeFinishes(vllmDecode, completed, workerGeneration);
  const workerAborts = finishes && finishes.abortedWindow;
  const p = sglangLegs && requestHistogram(sglangLegs.prefill, 'sglang:prompt_tokens_histogram');
  const d = sglangLegs && requestHistogram(sglangLegs.decode, 'sglang:generation_tokens_histogram');
  const longerSglang =
    sglangLegs &&
    p &&
    d &&
    p.count >= completed &&
    d.count >= completed &&
    (p.count > completed || d.count > completed) &&
    p.sum === counterTotal(sglangLegs.prefill, 'sglang:prompt_tokens') &&
    d.sum === counterTotal(sglangLegs.decode, 'sglang:generation_tokens');
  const mori = config.framework === 'mori-sglang' && sglangLegs;
  const workerPrompt = mori ? counterTotal(mori.prefill, 'sglang:prompt_tokens') : null;
  const workerOutput = mori ? counterTotal(mori.decode, 'sglang:generation_tokens') : null;
  const np = mori ? measuredMoriRequests(mori.prefill, 'prefill') : null;
  const nd = mori ? measuredMoriRequests(mori.decode, 'decode') : null;
  const extraMori =
    np !== null &&
    nd !== null &&
    np >= completed &&
    nd >= completed &&
    ((np > completed && input && workerPrompt !== null && workerPrompt > Math.round(input)) ||
      (nd > completed && output && workerOutput !== null && workerOutput > Math.round(output)));
  // The same cancellation can reach both roles. Each leg must independently
  // fit the trace budget; never sum or net their excesses.
  const splitPopulation = Math.max(
    extraMori ? Math.max(np, nd) : 0,
    longerSglang ? Math.max(p.count, d.count) : 0,
    (vllmPrefill && vllmDecode && differentVllmLegs(vllmPrefill, vllmDecode, completed)) || 0,
  );
  let frontendPopulation: number | false = false;
  let candidate: ProfileCandidate | undefined;
  if (
    !histogramConflict &&
    !(rejected && oldPair) &&
    input &&
    output &&
    completed &&
    typeof measuredPrompt === 'number' &&
    typeof measuredGeneration === 'number'
  ) {
    // A bootstrap debit can hide every extra prompt token. Check both
    // histograms before screening for excess on either measured axis.
    const histogram = longerWindow(
      scrape,
      config,
      coverage,
      completed,
      measuredPrompt,
      measuredGeneration,
      Boolean(workerAborts),
      useFrontend === true,
    );
    const check = {
      clientPromptTokens: input,
      clientGenerationTokens: output,
      completed,
    };
    const aggregate = !config.disagg && !useFrontend;
    const observedCount =
      aggregate &&
      longerAggregateWindow(
        scrape,
        completed,
        measuredPrompt,
        measuredGeneration,
        input,
        output,
        review,
      );
    // Admission and finish counters describe different lifecycle events.
    // They cannot by themselves bind a measured token total to a request set.
    if (review && aggregate && admissionWindowMismatch(scrape, completed, measuredPrompt, input))
      review.coverageOnly = true;
    if (workerAborts && !useFrontend) candidate = { ...check, abortWitness: true };
    else if (
      !useFrontend &&
      extraMori &&
      np !== null &&
      np === nd &&
      (!longerSglang || (p.count === np && d.count === nd))
    )
      candidate = {
        ...check,
        histogram: {
          csvPromptTokens: measuredPrompt,
          csvGenerationTokens: measuredGeneration,
          histogramCount: np,
        },
      };
    else if (longerSglang && !useFrontend && !extraMori && p.count === d.count)
      candidate = {
        ...check,
        histogram: {
          csvPromptTokens: p.sum,
          csvGenerationTokens: d.sum,
          histogramCount: p.count,
        },
      };
    else if (splitPopulation && !useFrontend) candidate = { ...check, splitPopulation: true };
    else if (histogram) candidate = { ...check, histogram };
    else if (observedCount)
      candidate = {
        ...check,
        histogram: {
          csvPromptTokens: measuredPrompt,
          csvGenerationTokens: measuredGeneration,
          histogramCount: observedCount,
        },
      };
    else if (
      (frontendPopulation = overlongFrontendInput(
        scrape,
        completed,
        measuredPrompt,
        input,
        useFrontend === true,
        coverage,
        config.disagg,
        review,
      ))
    )
      candidate = { ...check, splitPopulation: true };
    else if (measuredPrompt > Math.round(input) || measuredGeneration > Math.round(output))
      candidate = {
        ...check,
        csvPromptTokens: measuredPrompt,
        csvGenerationTokens: measuredGeneration,
      };
  }
  if (rejected) {
    // Never stamp cache data from a rejected window as a fresh measurement.
    metrics.server_token_coverage_mismatch = 1;
    delete values.server_cache_tiers_verified;
    values.server_gpu_cache_hit_rate = null;
    values.server_cpu_cache_hit_rate = null;
    values.server_external_cache_hit_rate = null;
  }
  if (oldPair && (!matches(nextIn, input) || !matches(nextOut, output))) {
    delete values.total_prompt_tokens;
    delete values.total_generation_tokens;
  } else if (
    rejected &&
    metrics.total_prompt_tokens !== undefined &&
    metrics.total_generation_tokens !== undefined
  ) {
    // Preserve the legacy observation for unresolved windows. Never invent
    // server totals on a raw-only result from the client denominator.
    delete values.total_prompt_tokens;
    delete values.total_generation_tokens;
  }
  // Missing keys preserve legacy-only metrics. Explicit null means the scrape
  // disproves the old value (for example, only half the prefill ranks reported).
  for (const [key, value] of Object.entries(values)) {
    if (value === null) delete metrics[key];
    else if (value !== undefined) metrics[key] = value;
  }
  metrics.server_metrics_ingest_version = 1;
  // Check only the counters actually applied above, not nextIn/nextOut:
  // those may include one or both axes from the producer.
  if (
    !rejected &&
    matches(values.total_prompt_tokens, input) &&
    matches(values.total_generation_tokens, output)
  ) {
    metrics.server_counter_pair_verified = 1;
    delete metrics.server_token_coverage_mismatch;
  }
  if (CACHE_RATE_KEYS.some((key) => key in values)) {
    // A GPU-only counter says nothing about offload. A measured external
    // tier, however, can include hits the producer attributed to GPU or CPU.
    if (
      typeof values.server_gpu_cache_hit_rate === 'number' &&
      values.server_external_cache_hit_rate === undefined &&
      values.server_cpu_cache_hit_rate === undefined &&
      !values.server_cache_tiers_verified
    ) {
      supplied.push('server_gpu_cache_hit_rate');
    } else {
      supplied.push(...CACHE_RATE_KEYS);
      for (const key of CACHE_RATE_KEYS) if (!(key in values)) delete metrics[key];
    }
    const gpu = metrics.server_gpu_cache_hit_rate ?? 0;
    const cpu = metrics.server_cpu_cache_hit_rate ?? 0;
    const external = metrics.server_external_cache_hit_rate ?? cpu;
    if (!values.server_cache_tiers_verified) delete metrics.server_cache_tiers_verified;
    if (
      values.server_gpu_cache_hit_rate === null ||
      cpu < 0 ||
      cpu > external + 1e-9 ||
      gpu + external > 1 + 1e-9
    ) {
      holdCache(metrics);
    } else {
      delete metrics.server_cache_incomplete;
      Object.assign(metrics, {
        server_cache_hit_rate_source: 'trace_counters',
      });
    }
  }
  // Worker cache counters then cover a few more requests than the frontend
  // pair. Publish the rates and record how many, never withhold them.
  // Trace linking can fill the rates later, so record it without them too.
  if (useFrontend && (workerAborts || splitPopulation) && !metrics.server_cache_incomplete)
    metrics.server_cache_worker_excess_requests =
      Math.max(workerAborts || 0, splitPopulation) - completed;
  // Ordinary drift merits a trace check. Only a corroborated longer window
  // or a measured abort invalidates a verified pair before that check.
  if (
    metrics.server_counter_pair_verified === 1 &&
    (candidate?.abortWitness || candidate?.splitPopulation || candidate?.histogram)
  ) {
    const population = Math.max(
      candidate.histogram?.histogramCount ?? 0,
      frontendPopulation || 0,
      useFrontend ? 0 : splitPopulation,
      useFrontend ? 0 : workerAborts || 0,
    );
    const extraRequests = population / completed - 1;
    const extraPrompt = metrics.total_prompt_tokens! / candidate.clientPromptTokens - 1;
    if (
      extraRequests > 0 &&
      extraRequests <= MINOR_EXCESS &&
      Math.abs(extraPrompt) <= MINOR_EXCESS
    ) {
      if (!metrics.server_cache_incomplete)
        metrics.server_cache_worker_excess_requests = Math.max(
          metrics.server_cache_worker_excess_requests ?? 0,
          population - completed,
        );
      return;
    }
    if (population > completed && Number.isSafeInteger(population)) {
      const cache = Object.fromEntries(
        [
          ...CACHE_RATE_KEYS,
          'server_cache_tiers_verified',
          'server_cache_hit_rate_source',
          'server_cache_incomplete',
          'server_cache_worker_excess_requests',
        ]
          .filter((key) => key in metrics)
          .map((key) => [key, metrics[key]!]),
      );
      candidate.pendingWindow = {
        normalFinishes: !useFrontend && !config.disagg && finishes ? finishes.normal : undefined,
        finishReasons: [...scrape.keys()].some((name) => name.startsWith('vllm:')),
        excess: population - completed,
        prompt: metrics.total_prompt_tokens,
        generation: metrics.total_generation_tokens,
        cache,
      };
    }
    delete metrics.server_counter_pair_verified;
    metrics.server_mixed_window = 1;
    metrics.server_token_coverage_mismatch = 1;
    holdCache(metrics);
  }
  // A withheld P/D prompt is null, not a numeric mismatch. Check the exact
  // frontend pair even when decode agrees and no warmup trace is available.
  const withheld = config.disagg && values.total_prompt_tokens === null;
  if ((rejected || withheld) && !oldPair && input && output && completed) {
    // Only request-level histograms with complete event counts and both
    // exact token sums qualify. Never mix two families or infer a cache rate.
    if (config.disagg && !histogramConflict && !candidate?.histogram) {
      const histogram = splitWindow(scrape, config.framework, completed);
      if (histogram) {
        candidate ??= {
          clientPromptTokens: input,
          clientGenerationTokens: output,
          completed,
        };
        candidate.histogram = histogram;
      }
    }
    const pairs: [string, string][] = [
      ['dynamo_frontend_input_sequence_tokens', 'dynamo_frontend_output_sequence_tokens'],
    ];
    if (!config.disagg && !workerAborts)
      pairs.push(['vllm:request_prompt_tokens', 'vllm:request_generation_tokens']);
    for (const [promptName, generationName] of pairs) {
      const prompt = requestHistogram(scrape, promptName);
      const generation = requestHistogram(scrape, generationName);
      if (!prompt || !generation || prompt.count !== generation.count) continue;
      if (
        prompt.count === completed &&
        prompt.sum > 0 &&
        generation.sum > 0 &&
        prompt.sum === Math.round(input) &&
        generation.sum === Math.round(output)
      ) {
        Object.assign(metrics, {
          total_prompt_tokens: prompt.sum,
          total_generation_tokens: generation.sum,
          server_counter_pair_verified: 1,
          server_request_histogram_verified: 1,
        });
        delete metrics.server_token_coverage_mismatch;
        return;
      }
      // Longer aggregate vLLM windows are candidates only. The trace must
      // account for every extra request and both token sums before use.
      if (
        promptName === 'vllm:request_prompt_tokens' &&
        prompt.count > completed &&
        prompt.sum > 0 &&
        generation.sum > 0
      ) {
        candidate ??= {
          clientPromptTokens: input,
          clientGenerationTokens: output,
          completed,
        };
        candidate.histogram = {
          csvPromptTokens: prompt.sum,
          csvGenerationTokens: generation.sum,
          histogramCount: prompt.count,
        };
      }
    }
  }
  return candidate;
}

/** The response usage is server-reported, not the client tokenizer estimate.
 * Never subtract a guessed warmup amount or reuse mixed-window cache rates. */
export async function recoverAgentxProfile(
  metrics: Record<string, number>,
  candidate: NonNullable<ReturnType<typeof applyAgentxScrape>>,
  lines: AsyncIterable<string> | Iterable<string>,
) {
  if (candidate.abortWitness || candidate.splitPopulation) return;
  const usage = await readAgentxResponseUsage(lines);
  if (!usage) return;
  let pair = correctAgentxResponseUsage(usage, candidate);
  if (!pair && candidate.histogram) {
    pair = correctAgentxResponseUsage(usage, {
      ...candidate,
      ...candidate.histogram,
    });
    if (pair) metrics.server_request_histogram_verified = 1;
  }
  if (!pair) return;
  delete metrics.server_mixed_window;
  holdCache(metrics);
  Object.assign(metrics, pair, {
    server_counter_pair_verified: 1,
    server_warmup_requests_excluded: usage.warmup.count,
  });
  delete metrics.server_token_coverage_mismatch;
}

/** Strict physical recovery and completed response usage share a single trace read. */
export async function processAgentxProfile(
  metrics: Record<string, number>,
  candidate: ReturnType<typeof applyAgentxScrape>,
  lines: AsyncIterable<string> | Iterable<string>,
  phase?: { csv: Buffer; logged?: AgentxPhaseProof | number | null; replay?: boolean },
) {
  const previous = phase?.replay ? metrics.server_phase_cancellations : undefined;
  const priorErrors = phase?.replay ? (metrics.server_phase_response_errors ?? 0) : 0;
  delete metrics.server_phase_response_errors;
  const priorFailed = phase?.replay ? (metrics.server_phase_request_errors ?? 0) : 0;
  delete metrics.server_phase_request_errors;
  const priorHash: unknown = phase?.replay ? metrics.server_phase_fingerprint : undefined;
  delete metrics.server_phase_cancellations;
  delete metrics.server_phase_fingerprint;
  for (const key of responseKeys) delete metrics[key];
  if (agentxEvidence(metrics).status === 'verified') {
    if (candidate) await recoverAgentxProfile(metrics, candidate, lines);
    return;
  }
  const usage = completedUsageAccumulator(metrics.total_requests_completed);
  const pending = candidate?.pendingWindow;
  const cancellations = pending && cancellationAccumulator(candidate.completed);
  const proof = typeof phase?.logged === 'object' ? phase.logged : undefined;
  const observedCount = proof
    ? proof.cancelled
    : typeof phase?.logged === 'number'
      ? phase.logged
      : phase?.logged === null
        ? null
        : undefined;
  const count = phase?.replay ? previous : observedCount;
  const failed = phase?.replay ? priorFailed : (proof?.requestErrors ?? 0);
  const errors = phase?.replay ? priorErrors + priorFailed : (proof?.errors ?? 0);
  // Archive replays have no log file. Bind its original observation to both
  // inputs, the completed population and the logged count, not just a run ID.
  const fingerprint =
    pending && phase && typeof count === 'number' && (count > 0 || errors > 0)
      ? createHash('sha256')
          .update(
            JSON.stringify([
              candidate.completed,
              count,
              phase.csv.length,
              ...(errors ? [errors] : []),
              ...(failed ? [failed] : []),
            ]),
          )
          .update(phase.csv)
      : undefined;
  async function* observed() {
    for await (const line of lines) {
      usage.add(line);
      cancellations?.add(line);
      fingerprint?.update(line.replace(/\r$/u, '')).update('\n');
      yield line;
    }
  }
  const stream = observed();
  if (candidate) {
    // Expose next() only: strict validation can reject a cancelled request
    // early, but must not close the underlying iterator on its way out.
    await recoverAgentxProfile(metrics, candidate, {
      [Symbol.asyncIterator]: () => ({ next: () => stream.next() }),
    });
  }
  // Drain through observed(), including trailing records and stream errors.
  for (;;) {
    const { done } = await stream.next();
    if (done) break;
  }
  const digest = fingerprint?.digest('hex');
  const conflictingLog =
    phase?.replay &&
    phase.logged !== undefined &&
    (observedCount !== previous ||
      (proof?.errors ?? 0) !== errors ||
      (proof?.requestErrors ?? 0) !== failed);
  const replayed =
    errors && candidate && typeof count === 'number'
      ? {
          sent: candidate.completed + errors + count,
          completed: candidate.completed + errors,
          cancelled: count,
          errors,
          requestErrors: failed,
        }
      : count;
  const logged = conflictingLog
    ? null
    : phase?.replay && (!digest || digest !== priorHash)
      ? undefined
      : (proof ?? replayed);
  // A response validator can reject output the engine completed. Require
  // exact prompt closure over the rejected requests, not just an error count.
  const successful = usage.result();
  const errorInput = cancellations?.errorInputs();
  // Prompt tokens the server counted beyond the successful and rejected requests.
  const unexplained =
    pending && successful && typeof errorInput === 'number'
      ? pending.prompt - successful.server_response_prompt_tokens - errorInput
      : null;
  // Extra server requests that are not rejected responses: cancellations the engine saw.
  const servedCancellations = pending ? pending.excess - errors : -1;
  // A failed request has no response usage to close on. It leaves the
  // cancellation count intact but earns no allowance of its own.
  const errorsBound =
    !errors ||
    (pending &&
      logged &&
      typeof logged === 'object' &&
      (failed
        ? failed === errors && pending.excess <= logged.cancelled
        : successful &&
          unexplained !== null &&
          pending.generation >= successful.server_response_generation_tokens &&
          (pending.finishReasons
            ? logged.cancelled === 0 &&
              logged.sent === pending.normalFinishes &&
              pending.excess === errors &&
              unexplained === 0
            : // Without finish reasons (SGLang), the exact closure binds the rejected requests.
              // JSONL omits a cancelled request's prompt, so each one the engine counted can
              // only add tokens, and the log must account for it.
              servedCancellations >= 0 &&
              servedCancellations <= logged.cancelled &&
              (servedCancellations === 0
                ? unexplained === 0
                : unexplained >= servedCancellations))));
  // Recovery is provisional until EOF. Invalid records, duplicate requests
  // or stream failures cannot turn a partial cancellation count into credit.
  if (
    pending &&
    cancellations &&
    errorsBound &&
    metrics.server_mixed_window === 1 &&
    pending.excess <= cancellations.result(logged) &&
    metrics.total_requests_completed === candidate?.completed &&
    metrics.total_prompt_tokens === pending.prompt &&
    metrics.total_generation_tokens === pending.generation
  ) {
    const restored: Record<string, number> = { ...metrics, server_counter_pair_verified: 1 };
    delete restored.server_mixed_window;
    delete restored.server_token_coverage_mismatch;
    if (agentxEvidence(restored).status === 'verified') {
      delete metrics.server_mixed_window;
      delete metrics.server_token_coverage_mismatch;
      delete metrics.server_cache_incomplete;
      Object.assign(metrics, pending.cache, { server_counter_pair_verified: 1 });
      if (logged && digest && typeof count === 'number')
        Object.assign(metrics, {
          server_phase_cancellations: count,
          ...(errors > failed ? { server_phase_response_errors: errors - failed } : {}),
          ...(failed ? { server_phase_request_errors: failed } : {}),
          server_phase_fingerprint: digest,
        });
    }
  }
  if (agentxEvidence(metrics).status !== 'verified') Object.assign(metrics, usage.result());
}
