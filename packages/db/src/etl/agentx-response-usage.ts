import { agrees } from './agentx-counters';

interface PhaseUsage {
  count: number;
  prompt: number;
  generation: number;
}

export interface AgentxResponseUsage {
  warmup: PhaseUsage;
  profiling: PhaseUsage;
}

interface UsageCheck {
  histogramCount?: number;
  profilingGenerationTokens?: number;
  csvPromptTokens?: number | null;
  csvGenerationTokens?: number | null;
  clientPromptTokens?: number;
  clientGenerationTokens?: number;
  completed?: number;
}

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function tokens(metric: unknown): number | null {
  if (record(metric) && metric.unit !== undefined && metric.unit !== 'tokens') return null;
  const n = record(metric) ? metric.value : metric;
  return typeof n === 'number' && Number.isSafeInteger(n) && n >= 0 ? n : null;
}

/**
 * Consume readTraceProfileLines or a readline iterator without retaining requests.
 * One invalid record invalidates the window. In particular, sequence lengths are
 * not a substitute for usage returned by the serving endpoint. Let upstream
 * decompression and checksum errors propagate to the caller.
 */
export async function readAgentxResponseUsage(
  lines: AsyncIterable<string> | Iterable<string>,
): Promise<AgentxResponseUsage | null> {
  const usage: AgentxResponseUsage = {
    warmup: { count: 0, prompt: 0, generation: 0 },
    profiling: { count: 0, prompt: 0, generation: 0 },
  };
  for await (const line of lines) {
    if (!line.trim()) continue;
    let row: unknown;
    try {
      row = JSON.parse(line);
    } catch {
      return null;
    }
    if (!record(row) || !record(row.metadata) || !record(row.metrics)) return null;
    const { metadata, metrics } = row;
    const phase = metadata.benchmark_phase;
    if (phase !== 'warmup' && phase !== 'profiling') return null;
    if (
      metadata.was_cancelled ||
      metadata.context_overflow_skip ||
      metadata.was_failed ||
      metadata.error ||
      row.error
    )
      return null;
    const prompt = tokens(metrics.usage_prompt_tokens);
    const generation = tokens(metrics.usage_completion_tokens);
    if (prompt === null || generation === null) return null;
    if (
      metrics.usage_total_tokens !== undefined &&
      tokens(metrics.usage_total_tokens) !== prompt + generation
    )
      return null;
    const total = usage[phase];
    total.count++;
    total.prompt += prompt;
    total.generation += generation;
    if (!Number.isSafeInteger(total.prompt) || !Number.isSafeInteger(total.generation)) return null;
  }
  return usage.profiling.count > 0 ? usage : null;
}

/**
 * Only an exact match to both whole-window CSV counters establishes that
 * warmup was included. Never subtract twice, estimate from the client, or
 * infer cache hits from request usage.
 */
export function correctAgentxResponseUsage(
  usage: AgentxResponseUsage | null,
  input: UsageCheck,
): { total_prompt_tokens: number; total_generation_tokens: number } | null {
  if (!usage) return null;
  const { warmup, profiling } = usage;
  const { csvPromptTokens, csvGenerationTokens, clientPromptTokens, clientGenerationTokens } =
    input;
  if (
    ![
      warmup.count,
      warmup.prompt,
      warmup.generation,
      profiling.count,
      profiling.prompt,
      profiling.generation,
      csvPromptTokens,
      csvGenerationTokens,
    ].every((n) => typeof n === 'number' && Number.isSafeInteger(n) && n > 0) ||
    profiling.count !== input.completed ||
    (input.profilingGenerationTokens !== undefined &&
      input.profilingGenerationTokens !== profiling.generation) ||
    (input.histogramCount !== undefined &&
      (!Number.isSafeInteger(input.histogramCount) ||
        input.histogramCount !== profiling.count + warmup.count)) ||
    profiling.prompt + warmup.prompt !== csvPromptTokens ||
    profiling.generation + warmup.generation !== csvGenerationTokens ||
    !clientPromptTokens ||
    !Number.isFinite(clientPromptTokens) ||
    clientPromptTokens < 0 ||
    !clientGenerationTokens ||
    !Number.isFinite(clientGenerationTokens) ||
    clientGenerationTokens < 0 ||
    !agrees(profiling.prompt, clientPromptTokens) ||
    !agrees(profiling.generation, clientGenerationTokens)
  )
    return null;
  return { total_prompt_tokens: profiling.prompt, total_generation_tokens: profiling.generation };
}
