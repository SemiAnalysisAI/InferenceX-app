import { gunzipSync } from 'node:zlib';

import { meanOf, quantile, readNum } from '../queries/agentic-shared';

export const FULL_RESPONSE_STAT_KEYS = [
  'mean',
  'median',
  'p75',
  'p90',
  'p95',
  'p99',
  'p99.9',
] as const;

type FullResponseStat = (typeof FULL_RESPONSE_STAT_KEYS)[number];

interface MetricEnvelope {
  value?: unknown;
  unit?: unknown;
}

export interface ProfileRecord {
  metadata?: {
    benchmark_phase?: string;
    was_cancelled?: boolean;
    request_start_ns?: number;
    request_end_ns?: number;
  };
  metrics?: Record<string, unknown>;
  error?: unknown;
}

function secondsFromMetric(value: unknown, defaultUnit: 'ms' | 's' = 'ms'): number | undefined {
  const numeric = readNum(value);
  if (numeric === undefined || !Number.isFinite(numeric)) return undefined;
  const rawUnit =
    value && typeof value === 'object' && 'unit' in value
      ? String((value as MetricEnvelope).unit ?? '').toLowerCase()
      : defaultUnit;
  if (['ns', 'nanosecond', 'nanoseconds'].includes(rawUnit)) return numeric / 1e9;
  if (['us', 'µs', 'microsecond', 'microseconds'].includes(rawUnit)) return numeric / 1e6;
  if (['s', 'sec', 'second', 'seconds'].includes(rawUnit)) return numeric;
  return numeric / 1e3;
}

/** Seconds per output token, including TTFT. Visible text can stop before the response ends. */
export function e2elPerOslSample(record: ProfileRecord): number | undefined {
  const metrics = record.metrics ?? {};
  const isl = readNum(metrics.input_sequence_length);
  const osl = readNum(metrics.output_sequence_length);
  if (isl === undefined || !Number.isFinite(isl) || isl <= 0) return undefined;
  if (osl === undefined || !Number.isFinite(osl) || osl <= 0) return undefined;

  const explicit = secondsFromMetric(metrics.full_response_request_latency);
  if (explicit !== undefined && explicit > 0) return explicit / osl;

  const ttft = secondsFromMetric(metrics.time_to_first_token);
  const decode = secondsFromMetric(metrics.full_decode_duration);
  if (ttft !== undefined && ttft >= 0 && decode !== undefined && decode >= 0) {
    const total = ttft + decode;
    if (Number.isFinite(total) && total > 0) return total / osl;
  }

  // Preserve the legacy sample population when only visible-content latency is available.
  if (ttft === undefined || ttft <= 0) return undefined;
  const legacy = secondsFromMetric(metrics.request_latency);
  return legacy !== undefined && legacy > 0 ? legacy / osl : undefined;
}

function populationStd(values: readonly number[]): number {
  if (values.length < 2) return 0;
  const mean = meanOf([...values]);
  return Math.sqrt(meanOf(values.map((value) => (value - mean) ** 2)));
}

function percentileStats(values: readonly number[]): Record<FullResponseStat, number> {
  const sorted = [...values].toSorted((a, b) => a - b);
  return {
    mean: meanOf(sorted),
    median: quantile(sorted, 0.5),
    p75: quantile(sorted, 0.75),
    p90: quantile(sorted, 0.9),
    p95: quantile(sorted, 0.95),
    p99: quantile(sorted, 0.99),
    'p99.9': quantile(sorted, 0.999),
  };
}

export function fullResponseItlSample(record: ProfileRecord): number | undefined {
  if (record.error) return undefined;
  if (record.metadata?.benchmark_phase && record.metadata.benchmark_phase !== 'profiling') {
    return undefined;
  }

  const metrics = record.metrics ?? {};
  const explicit = secondsFromMetric(metrics.full_response_inter_token_latency);
  if (explicit !== undefined && explicit > 0) return explicit;

  const osl = readNum(metrics.output_sequence_length);
  if (osl === undefined || osl < 2) return undefined;

  const explicitDuration = secondsFromMetric(metrics.full_decode_duration);
  let decodeDuration = explicitDuration;
  if (decodeDuration === undefined) {
    const ttft = secondsFromMetric(metrics.time_to_first_token);
    if (ttft === undefined) return undefined;

    const startNs = record.metadata?.request_start_ns;
    const endNs = record.metadata?.request_end_ns;
    if (
      typeof startNs === 'number' &&
      Number.isFinite(startNs) &&
      typeof endNs === 'number' &&
      Number.isFinite(endNs)
    ) {
      decodeDuration = (endNs - startNs) / 1e9 - ttft;
    } else {
      const httpDuration = secondsFromMetric(metrics.http_req_duration);
      if (httpDuration !== undefined) decodeDuration = httpDuration - ttft;
    }
  }

  if (decodeDuration === undefined || !Number.isFinite(decodeDuration) || decodeDuration <= 0) {
    return undefined;
  }
  return decodeDuration / (osl - 1);
}

export function fullResponseMetricsFromProfile(jsonl: string): Record<string, number> {
  const samples: number[] = [];
  for (const line of jsonl.split('\n')) {
    if (!line.trim()) continue;
    try {
      const sample = fullResponseItlSample(JSON.parse(line) as ProfileRecord);
      if (sample !== undefined && Number.isFinite(sample) && sample > 0) samples.push(sample);
    } catch {}
  }
  return fullResponseMetricsFromSamples(samples);
}

function fullResponseMetricsFromSamples(samples: number[]): Record<string, number> {
  if (samples.length === 0) return {};

  const stats = percentileStats(samples);
  const patch: Record<string, number> = {};
  for (const stat of FULL_RESPONSE_STAT_KEYS) {
    const itl = stats[stat];
    patch[`${stat}_full_response_itl`] = itl;
    patch[`${stat}_full_response_intvty`] = 1 / itl;
  }
  patch.std_full_response_itl = populationStd(samples);
  patch.std_full_response_intvty = populationStd(samples.map((value) => 1 / value));
  return preferFullResponseMetrics(patch);
}

export async function fullResponseMetricsFromLines(
  lines: AsyncIterable<string>,
): Promise<Record<string, number>> {
  const samples: number[] = [];
  for await (const line of lines) {
    if (!line.trim()) continue;
    try {
      const sample = fullResponseItlSample(JSON.parse(line) as ProfileRecord);
      if (sample !== undefined && Number.isFinite(sample) && sample > 0) samples.push(sample);
    } catch {}
  }
  return fullResponseMetricsFromSamples(samples);
}

export function fullResponseMetricsFromGzip(blob: Buffer | null): Record<string, number> {
  if (!blob) return {};
  try {
    return fullResponseMetricsFromProfile(gunzipSync(blob).toString('utf8'));
  } catch {
    return {};
  }
}

export function preferFullResponseMetrics(metrics: Record<string, number>): Record<string, number> {
  const out = { ...metrics };
  const hasFullResponse = FULL_RESPONSE_STAT_KEYS.some(
    (stat) => typeof out[`${stat}_full_response_itl`] === 'number',
  );
  if (!hasFullResponse) return out;

  for (const stat of FULL_RESPONSE_STAT_KEYS) {
    delete out[`${stat}_itl`];
    delete out[`${stat}_intvty`];
    const itl = out[`${stat}_full_response_itl`];
    if (typeof itl === 'number' && Number.isFinite(itl) && itl > 0) {
      out[`${stat}_itl`] = itl;
      out[`${stat}_intvty`] = 1 / itl;
    }
  }
  delete out.std_itl;
  delete out.std_intvty;
  const stdItl = out.std_full_response_itl;
  const stdIntvty = out.std_full_response_intvty;
  if (typeof stdItl === 'number' && Number.isFinite(stdItl)) out.std_itl = stdItl;
  if (typeof stdIntvty === 'number' && Number.isFinite(stdIntvty)) out.std_intvty = stdIntvty;
  return out;
}
