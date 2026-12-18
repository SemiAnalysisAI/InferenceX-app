// Match the fixed-sequence collector's allowlist before promoting nested keys.
const STAT = String.raw`(?:mean|median|std|p(?:100|[0-9]{1,2}(?:\.[0-9]+)?))`;
const LATENCY = '(?:ttft|tpot|itl|e2el|e2e_latency)';
const LATENCY_MS = new RegExp(`^(?:${STAT}_${LATENCY}|${LATENCY}_${STAT})_ms$`);

function latencyMetrics(raw: unknown): Record<string, number> {
  if (raw === undefined) return {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error('Invalid fixed latency measurements');
  }
  const metrics: Record<string, number> = {};
  for (const [key, ms] of Object.entries(raw)) {
    if (!LATENCY_MS.test(key) || typeof ms !== 'number' || !Number.isFinite(ms)) continue;
    const name = key.slice(0, -3);
    metrics[name] = ms / 1000;
    if (name.includes('tpot') && ms > 0 && Number.isFinite(1000 / ms)) {
      metrics[name.replace('tpot', 'intvty')] = 1000 / ms;
    }
  }
  return metrics;
}

/**
 * Fixed-sequence v1 records measured rates and the physical allocation. Never
 * infer GPU counts from parallelism: placement may differ from the recipe.
 * Legacy rows already carry the three normalized metrics.
 */
export function materializeFixedThroughput<T extends Record<string, unknown>>(row: T): T {
  if (!('fixed_throughput_version' in row)) return row;
  if (row.fixed_throughput_version !== 1) {
    throw new Error('Unsupported fixed throughput version');
  }

  const {
    total_token_throughput: total,
    output_throughput: output,
    throughput_gpu_count: count,
    is_multinode: multinode,
  } = row;
  if (
    typeof total !== 'number' ||
    !Number.isFinite(total) ||
    typeof output !== 'number' ||
    !Number.isFinite(output) ||
    output < 0 ||
    total < output
  ) {
    throw new Error('Invalid fixed throughput measurements');
  }
  if (typeof multinode !== 'boolean' || !gpuCount(count)) {
    throw new Error('Invalid fixed throughput allocation');
  }

  const prefill = multinode ? row.num_prefill_gpu : count;
  const decode = multinode ? row.num_decode_gpu : 0;
  if (!gpuCount(prefill) || !(decode === 0 || gpuCount(decode)) || prefill + decode !== count) {
    throw new Error('Invalid fixed throughput role counts');
  }

  return {
    ...row,
    ...latencyMetrics(row.fixed_latency_ms),
    tput_per_gpu: total / count,
    input_tput_per_gpu: (total - output) / prefill,
    output_tput_per_gpu: output / (decode || count),
  };
}

function gpuCount(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0;
}
