import { createHash } from 'node:crypto';
import { describe, expect, it } from 'bun:test';
import { checkChild, inspectRow } from './review-agentx-counters';

describe('child-only server replay', () => {
  it('rejects missing, different, pooled and non-Neon targets before connecting', () => {
    const target = 'postgresql://ep-sandbox.example.neon.tech/neondb';
    const digest = createHash('sha256')
      .update('neondb|br-test|ep-sandbox|ep-sandbox.example.neon.tech')
      .digest('hex');
    expect(checkChild(target, 'br-test', digest)).toEqual({
      branch: 'br-test',
      endpoint: 'ep-sandbox',
    });
    for (const url of [
      '',
      target.replace('sandbox', 'other'),
      target.replace('sandbox', 'sandbox-pooler'),
      target.replace('neondb', 'other'),
      target.replace('postgresql', 'https'),
    ]) {
      expect(() => checkChild(url, 'br-test', digest)).toThrow();
    }
    expect(() => checkChild(target, 'br-other', digest)).toThrow();
    expect(() => checkChild(target, 'br-test', '')).toThrow();
  });
  it('limits the persisted patch to server metrics', () => {
    const row = {
      id: '1',
      revision: '19',
      config: { framework: 'vllm', disagg: false } as Parameters<typeof inspectRow>[0]['config'],
      metrics: {
        mean_input_tokens: 100,
        mean_output_tokens_actual: 10,
        total_requests_completed: 10,
        total_prompt_tokens: 2000,
        total_generation_tokens: 200,
        joules_per_input_token: 3,
        kv_cache_pool_tokens: 8192,
      },
      csv: Buffer.from(
        'Endpoint,Type,Metric,total\nw,counter,vllm:prompt_tokens,1000\nw,counter,vllm:generation_tokens,100',
      ),
    };
    expect(inspectRow(row)).toEqual({
      id: '1',
      revision: '19',
      patch: {
        total_prompt_tokens: 1000,
        total_generation_tokens: 100,
        server_metrics_ingest_version: 1,
      },
    });
    expect(row.metrics.total_prompt_tokens).toBe(2000);
  });
});
