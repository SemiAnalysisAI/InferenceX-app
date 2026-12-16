import { gzipSync } from 'node:zlib';
import { describe, expect, it } from 'bun:test';

import { readTraceProfileLines } from '../lib/trace-profile-storage';
import { correctAgentxResponseUsage, readAgentxResponseUsage } from './agentx-response-usage';

const warmup = JSON.stringify({
  metadata: { benchmark_phase: 'warmup', was_cancelled: false },
  metrics: { usage_prompt_tokens: 17, usage_completion_tokens: 1 },
});
const profile = JSON.stringify({
  metadata: { benchmark_phase: 'profiling' },
  metrics: {
    usage_prompt_tokens: { value: 100, unit: 'tokens' },
    usage_completion_tokens: { value: 20, unit: 'tokens' },
    usage_total_tokens: { value: 120, unit: 'tokens' },
    input_sequence_length: { value: 999 },
  },
});

async function* brokenProfile() {
  yield warmup;
  yield profile;
  throw new Error('truncated profile');
}

describe('phase-tagged response usage', () => {
  it('streams gzipped profile lines and uses only response usage, including an unterminated last line', async () => {
    const data = gzipSync([warmup, '', profile, profile].join('\r\n'));
    const sql = ((query: TemplateStringsArray) =>
      Promise.resolve(
        query.join('').includes('as inline_size') ? [{ inline_size: data.length }] : [{ data }],
      )) as unknown as Parameters<typeof readTraceProfileLines>[0];
    expect(await readAgentxResponseUsage(readTraceProfileLines(sql, 1))).toEqual({
      warmup: { count: 1, prompt: 17, generation: 1 },
      profiling: { count: 2, prompt: 200, generation: 40 },
    });
  });

  it('does not skip a bad line or guess missing usage, units, eligibility, or phases', async () => {
    const valid = JSON.parse(profile);
    const invalid = [
      '{',
      'null',
      '{}',
      JSON.stringify({ ...valid, metadata: {} }),
      JSON.stringify({ ...valid, error: { message: 'failure' } }),
      ...[
        { benchmark_phase: 'cooldown' },
        { was_cancelled: true },
        { context_overflow_skip: true },
      ].map((meta) => JSON.stringify({ ...valid, metadata: { ...valid.metadata, ...meta } })),
      ...[
        { usage_completion_tokens: undefined },
        { usage_prompt_tokens: undefined },
        { usage_prompt_tokens: '100' },
        { usage_prompt_tokens: { value: 100, unit: 'ms' } },
        { usage_total_tokens: 121 },
        { usage_completion_tokens: -1, usage_total_tokens: undefined },
        { usage_prompt_tokens: 1.5, usage_total_tokens: undefined },
        { usage_prompt_tokens: Number.MAX_SAFE_INTEGER, usage_total_tokens: undefined },
      ].map((metrics) => JSON.stringify({ ...valid, metrics: { ...valid.metrics, ...metrics } })),
    ];
    for (const line of invalid) {
      expect(await readAgentxResponseUsage([warmup, profile, line])).toBeNull();
    }
    expect(await readAgentxResponseUsage([])).toBeNull();
    expect(await readAgentxResponseUsage([warmup])).toBeNull();
  });

  it('propagates an upstream failure even after valid records', async () => {
    await expect(readAgentxResponseUsage(brokenProfile())).rejects.toThrow('truncated profile');
  });
});

// Phase sums independently verified from each response's usage fields. No request identifiers.
const mixed = {
  warmup: { count: 526, prompt: 61_972_288, generation: 526 },
  profiling: { count: 8_186, prompt: 762_777_436, generation: 7_797_261 },
};
const evidence = {
  csvPromptTokens: 824_749_724,
  csvGenerationTokens: 7_797_787,
  completed: 8_186,
  clientPromptTokens: 762_777_437,
  clientGenerationTokens: 7_797_261,
};

describe('whole-window correction', () => {
  it('requires the histogram count to cover exactly the profiling and warmup records', () => {
    const histogramCount = mixed.warmup.count + mixed.profiling.count;
    expect(correctAgentxResponseUsage(mixed, { ...evidence, histogramCount })).toEqual({
      total_prompt_tokens: mixed.profiling.prompt,
      total_generation_tokens: mixed.profiling.generation,
    });
    for (const count of [histogramCount - 1, histogramCount + 1, NaN])
      expect(correctAgentxResponseUsage(mixed, { ...evidence, histogramCount: count })).toBeNull();
  });

  it('438186: both CSV axes close exactly; keep the response count, not the rounded client input', () => {
    expect(correctAgentxResponseUsage(mixed, evidence)).toEqual({
      total_prompt_tokens: 762_777_436,
      total_generation_tokens: 7_797_261,
    });
  });

  it('445709: the histogram covers warmup but the token counters already exclude it', () => {
    const usage = {
      warmup: { count: 264, prompt: 29_045_971, generation: 264 },
      profiling: { count: 4_560, prompt: 500_759_422, generation: 4_195_837 },
    };
    expect(usage.warmup.prompt + usage.profiling.prompt).toBe(529_805_393);
    expect(usage.warmup.generation + usage.profiling.generation).toBe(4_196_101);
    expect(
      correctAgentxResponseUsage(usage, {
        csvPromptTokens: 500_759_422,
        csvGenerationTokens: 4_195_837,
        completed: 4_560,
        clientPromptTokens: 500_759_422,
        clientGenerationTokens: 4_195_837,
      }),
    ).toBeNull();
  });

  it('requires both exact CSV sums, full completion coverage, and independent client agreement', () => {
    for (const change of [
      { csvPromptTokens: evidence.csvPromptTokens - 1 },
      { csvGenerationTokens: evidence.csvGenerationTokens + 1 },
      { csvGenerationTokens: null },
      { csvPromptTokens: undefined },
      { completed: evidence.completed + 1 },
      { completed: undefined },
      { clientPromptTokens: undefined },
      { clientGenerationTokens: 0 },
      { clientGenerationTokens: Infinity },
      { clientPromptTokens: evidence.clientPromptTokens * 1.1 },
      { clientGenerationTokens: evidence.clientGenerationTokens * 0.9 },
    ]) {
      expect(correctAgentxResponseUsage(mixed, { ...evidence, ...change })).toBeNull();
    }
    expect(correctAgentxResponseUsage(null, evidence)).toBeNull();
    expect(
      correctAgentxResponseUsage({ ...mixed, warmup: { ...mixed.warmup, count: 0 } }, evidence),
    ).toBeNull();
  });
});
