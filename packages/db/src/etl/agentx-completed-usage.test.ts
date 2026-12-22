import { describe, expect, it } from 'bun:test';
import { completedUsageAccumulator, readAgentxCompletedUsage } from './agentx-completed-usage';

const metrics = {
  usage_prompt_tokens: { value: 100, unit: 'tokens' },
  usage_completion_tokens: 20,
  usage_total_tokens: { value: 120 },
  input_sequence_length: 910,
  output_sequence_length: 800,
};
function line(meta: Record<string, unknown> = {}, values: unknown = metrics) {
  return JSON.stringify({ metadata: { benchmark_phase: 'profiling', ...meta }, metrics: values });
}

describe('complete response usage', () => {
  it('counts only successful profiling responses and keeps the counters separate', async () => {
    const rows = [
      '',
      line({ benchmark_phase: 'warmup' }, null),
      line({ was_failed: true }, null),
      line({ was_cancelled: true }),
      line({ context_overflow_skip: true }, {}),
      line({ error: 'failed' }),
      JSON.stringify({ metadata: { benchmark_phase: 'profiling' }, error: { message: 'failed' } }),
      line({ request_id: 'a', conversation_id: 'shared' }),
      line({ request_id: 'b', conversation_id: 'shared', was_failed: false }),
    ];
    const accumulator = completedUsageAccumulator(2);
    for (const row of rows) accumulator.add(row);
    expect(accumulator.result()).toEqual({
      server_response_prompt_tokens: 200,
      server_response_generation_tokens: 40,
      server_response_requests: 2,
    });
    expect(await readAgentxCompletedUsage(rows, 2)).toEqual(accumulator.result());
  });

  it('requires an exact positive completion count and rejects duplicate request IDs', async () => {
    for (const count of [undefined, 0, -1, 1.5, NaN, 2])
      expect(await readAgentxCompletedUsage([line()], count)).toBeNull();
    expect(await readAgentxCompletedUsage([line(), line()], 1)).toBeNull();
    expect(await readAgentxCompletedUsage([], 0)).toBeNull();
    const duplicate = JSON.stringify({
      metadata: { benchmark_phase: 'profiling' },
      request_id: '7',
      metrics,
    });
    expect(await readAgentxCompletedUsage([line({ request_id: 7 }), duplicate], 2)).toBeNull();
  });

  it('does not silently drop malformed records after the expected count', async () => {
    for (const bad of [
      '{',
      'null',
      '{}',
      line({ benchmark_phase: 'other', was_failed: true }),
      line({ benchmark_phase: undefined }),
      line({ was_cancelled: 'false' }),
      line({ context_overflow_skip: 1 }),
      line({ was_failed: 'true' }),
    ])
      expect(await readAgentxCompletedUsage([line(), bad], 1)).toBeNull();
  });

  it('rejects inconsistent usage, unsafe sums, and client lengths without usage', async () => {
    for (const bad of [
      null,
      {},
      { input_sequence_length: 10, output_sequence_length: 20 },
      { ...metrics, usage_total_tokens: 119 },
      { ...metrics, usage_completion_tokens: '20' },
      { ...metrics, usage_prompt_tokens: { value: 100, unit: 'bytes' } },
      { usage_prompt_tokens: -1, usage_completion_tokens: 1 },
      { usage_prompt_tokens: 1, usage_completion_tokens: 1.5 },
    ])
      expect(await readAgentxCompletedUsage([line({}, bad)], 1)).toBeNull();
    const huge = line(
      {},
      { usage_prompt_tokens: Number.MAX_SAFE_INTEGER, usage_completion_tokens: 0 },
    );
    expect(await readAgentxCompletedUsage([huge, line()], 2)).toBeNull();
  });

  it('propagates stream integrity failures', async () => {
    await expect(readAgentxCompletedUsage(broken(), 1)).rejects.toThrow('checksum failure');
  });
});

async function* broken() {
  yield line();
  throw new Error('checksum failure');
}
