// AgentX request_signals v1. Millisecond columns are independent except for
// E2EL and OSL. End offsets are nanoseconds from the first completion, while
// duration spans the first start to the last completion.
type Row = Record<string, unknown>;
type Stats = Record<string, number>;

function object(value: unknown): Row {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('Invalid AgentX request data');
  }
  return value as Row;
}

function column(signals: Row, key: string): number[] {
  const values = signals[key];
  if (
    !Array.isArray(values) ||
    !values.every(
      (v) =>
        Number.isFinite(v) &&
        (key === 'end_ns' ? Number.isSafeInteger(v) && v >= 0 : key === 'osl' ? v >= 0 : v > 0),
    )
  ) {
    throw new Error(`Invalid AgentX request_signals.${key}`);
  }
  return values;
}

function rounded(value: number): number {
  if (!Number.isFinite(value)) throw new TypeError('Non-finite AgentX request metric');
  // Python round(x, 5) breaks exact ties toward even. The only binary-exact
  // half steps at five decimal places are odd multiples of 1/64.
  if (Math.abs(value * 64) % 4 === 1) return Math.trunc(value * 1e5) / 1e5;
  return Number(value.toFixed(5));
}

function roundedStats(block: Stats): Stats {
  return Object.fromEntries(Object.entries(block).map(([key, value]) => [key, rounded(value)]));
}

// Include empty QPS windows without allocating a sample for each idle second.
function moments(values: number[], zeros = 0) {
  const n = values.length + zeros;
  const mean = values.reduce((sum, value) => sum + value, 0) / n;
  const variance = values.reduce((sum, v) => sum + (v - mean) ** 2, zeros * mean ** 2) / n;
  return { mean, std: Math.sqrt(variance) };
}

function stats(values: number[], zeros = 0): Stats {
  if (values.length === 0) return {};
  const sorted = [...values].sort((a, b) => a - b);
  const at = (index: number) => (index < zeros ? 0 : sorted[index - zeros]);
  function percentile(p: number) {
    const k = (values.length + zeros - 1) * p;
    const lower = Math.floor(k);
    return at(lower) + (k - lower) * (at(Math.ceil(k)) - at(lower));
  }
  return {
    ...moments(values, zeros),
    p50: percentile(0.5),
    p75: percentile(0.75),
    p90: percentile(0.9),
    p95: percentile(0.95),
  };
}

// The slow tail is the reciprocal of the matching *latency* percentile.
// Only standard deviation is computed on per-request rates.
function interactivity(values: number[], distribution: Stats): Stats {
  if (values.length === 0) return {};
  const result: Stats = { std: moments(values.map((v) => 1 / v)).std };
  for (const key of ['mean', 'p50', 'p75', 'p90', 'p95']) result[key] = 1 / distribution[key];
  return roundedStats(result);
}

function latency(signals: Row) {
  const seconds = (key: string) => column(signals, key).map((v) => v / 1000);
  const e2el = seconds('e2el_ms');
  const osl = column(signals, 'osl');
  if (osl.length !== e2el.length) throw new Error('Unpaired AgentX E2EL and OSL');
  const ratios: number[] = [];
  e2el.forEach((v, i) => {
    if (osl[i] > 0) ratios.push(v / osl[i]);
  });
  const itl = seconds('itl_ms');
  const full = seconds('full_response_itl_ms');
  const itlStats = stats(itl);
  const fullStats = stats(full);
  return {
    ttft: roundedStats(stats(seconds('ttft_ms'))),
    e2el: roundedStats(stats(e2el)),
    itl: roundedStats(itlStats),
    tpot: roundedStats(itlStats),
    intvty: interactivity(itl, itlStats),
    full_response_itl: roundedStats(fullStats),
    full_response_intvty: interactivity(full, fullStats),
    e2e_norm_intvty: interactivity(ratios, stats(ratios)),
  };
}

function qps(ends: number[]) {
  if (ends.length < 2) return {};
  const duration = ends.reduce((max, end) => Math.max(max, end), 0) / 1e9;
  if (!duration) return {};
  const samples = Math.floor(duration);
  if (!samples) return { window_seconds: 1, samples, mean: rounded(ends.length / duration) };
  const counts = new Map<number, number>();
  for (const end of ends) {
    const window = Math.floor(end / 1e9);
    if (window < samples) counts.set(window, (counts.get(window) ?? 0) + 1);
  }
  return {
    window_seconds: 1,
    samples,
    ...roundedStats(stats([...counts.values()], samples - counts.size)),
  };
}

function tokenStats(signals: Row, counts: Row): Row {
  // Earlier v1 artifacts already contain the distributions.
  if (!('tokens' in signals)) return counts;
  const lengths = object(signals.tokens);
  const result: Record<string, Stats> = {};
  for (const key of ['input', 'output_actual', 'output_expected']) {
    const values = lengths[key];
    if (!Array.isArray(values) || !values.every((v) => Number.isSafeInteger(v) && v >= 0)) {
      throw new Error(`Invalid AgentX request_signals.tokens.${key}`);
    }
    const total = values.reduce((sum, value) => sum + value, 0);
    if (!Number.isSafeInteger(total)) throw new TypeError(`Unsafe AgentX ${key} total`);
    const block: Stats = values.length > 0 ? { total, ...roundedStats(stats(values)) } : {};
    if (key !== 'output_expected' && object(counts[key]).total !== block.total) {
      throw new Error(`Inconsistent AgentX ${key} total`);
    }
    result[key] = block;
  }
  return result;
}

function cacheRate(signal: unknown): number | null {
  if (signal === null) return null;
  const { sum, count, avg, unit } = object(signal);
  if (typeof sum === 'number' && typeof count === 'number' && Number.isFinite(count) && count > 0) {
    return rounded(sum / count);
  }
  if (typeof avg === 'number' && (unit === '%' || unit === '')) {
    return rounded(unit === '%' ? avg / 100 : avg);
  }
  throw new Error('Invalid AgentX theoretical_prefix_cache_hit');
}

function throughput(durationNs: unknown, tokens: Row, gpus: unknown) {
  if (durationNs === null) return {};
  if (typeof durationNs !== 'number' || !Number.isSafeInteger(durationNs) || durationNs <= 0) {
    throw new Error('Invalid AgentX duration_ns');
  }
  const duration = durationNs / 1e9;
  const total = (key: string) => {
    const value = object(tokens[key]).total ?? 0;
    if (typeof value !== 'number') throw new TypeError('Invalid AgentX token total');
    return value;
  };
  const input = total('input');
  const output = total('output_actual');
  const rate = (count: number) => ({ tokens_per_second: rounded(count / duration) });
  return {
    duration_seconds: rounded(duration),
    input: rate(input),
    output: rate(output),
    total: rate(input + output),
    per_gpu:
      typeof gpus === 'number' && gpus > 0
        ? {
            total_tput_tps: rounded((input + output) / duration / gpus),
            input_tput_tps: rounded(input / duration / gpus),
            output_tput_tps: rounded(output / duration / gpus),
          }
        : {},
  };
}

/** Restore the historical nested shape at read time, without persisting the raw columns. */
export function materializeAgentXRequestMetrics(row: Row): Row {
  if (!('request_signals' in row)) return row;
  const { request_signals, ...rest } = row;
  const signals = object(request_signals);
  if (signals.version !== 1) throw new Error('Unsupported AgentX request_signals version');
  const metrics = object(row.request_metrics);
  const tokens = tokenStats(signals, object(metrics.tokens));
  return {
    ...rest,
    request_metrics: {
      ...metrics,
      tokens,
      ...('theoretical_prefix_cache_hit' in signals
        ? { cache: { theoretical_cache_hit_rate: cacheRate(signals.theoretical_prefix_cache_hit) } }
        : {}),
      latency: latency(signals),
      qps: qps(column(signals, 'end_ns')),
      throughput: throughput(signals.duration_ns, tokens, row.num_gpus),
    },
  };
}
