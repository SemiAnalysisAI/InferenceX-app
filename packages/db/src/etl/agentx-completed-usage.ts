export interface AgentxCompletedUsage {
  server_response_prompt_tokens: number;
  server_response_generation_tokens: number;
  server_response_requests: number;
}

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function tokens(metric: unknown): number | null {
  if (record(metric) && metric.unit !== undefined && metric.unit !== 'tokens') return null;
  const n = record(metric) ? metric.value : metric;
  return typeof n === 'number' && Number.isSafeInteger(n) && n >= 0 ? n : null;
}

// Response usage is separate from physical engine counters and scrape evidence.
// Feed the entire profile before reading result(), including any trailing errors.
export function completedUsageAccumulator(completed: number | undefined) {
  const seen = new Set<string>();
  let valid = completed !== undefined && Number.isSafeInteger(completed) && completed > 0;
  let count = 0;
  let prompt = 0;
  let generation = 0;

  function accept(row: unknown): boolean {
    if (!record(row) || !record(row.metadata)) return false;
    const { metadata, metrics } = row;
    if (metadata.benchmark_phase === 'warmup') return true;
    if (metadata.benchmark_phase !== 'profiling') return false;
    const flags = [metadata.was_failed, metadata.was_cancelled, metadata.context_overflow_skip];
    if (flags.some((flag) => flag !== undefined && typeof flag !== 'boolean')) return false;
    if (flags.includes(true)) return true;
    for (const error of [metadata.error, row.error]) {
      if (error === null || error === undefined || error === false || error === '') continue;
      return (
        error === true ||
        (typeof error === 'string' && Boolean(error.trim())) ||
        (record(error) && Object.keys(error).length > 0)
      );
    }
    if (!record(metrics)) return false;
    // Conversation and correlation IDs can span multiple requests.
    const id = metadata.request_id ?? row.request_id;
    if (id !== null && id !== undefined) {
      if (typeof id !== 'string' && !Number.isSafeInteger(id)) return false;
      const key = String(id).trim();
      if (!key || seen.has(key)) return false;
      seen.add(key);
    }
    const input = tokens(metrics.usage_prompt_tokens);
    const output = tokens(metrics.usage_completion_tokens);
    if (input === null || output === null || !Number.isSafeInteger(input + output)) return false;
    if (
      metrics.usage_total_tokens !== undefined &&
      tokens(metrics.usage_total_tokens) !== input + output
    )
      return false;
    prompt += input;
    generation += output;
    count++;
    return count <= completed! && Number.isSafeInteger(prompt) && Number.isSafeInteger(generation);
  }

  return {
    add(line: string): void {
      if (!valid || !line.trim()) return;
      try {
        valid = accept(JSON.parse(line));
      } catch {
        valid = false;
      }
    },
    result(): AgentxCompletedUsage | null {
      if (!valid || count !== completed) return null;
      return {
        server_response_prompt_tokens: prompt,
        server_response_generation_tokens: generation,
        server_response_requests: count,
      };
    },
  };
}

export async function readAgentxCompletedUsage(
  lines: AsyncIterable<string> | Iterable<string>,
  completed: number | undefined,
): Promise<AgentxCompletedUsage | null> {
  const usage = completedUsageAccumulator(completed);
  for await (const line of lines) usage.add(line);
  return usage.result();
}
