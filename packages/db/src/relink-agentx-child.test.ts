import { createHash } from 'node:crypto';
import { expect, it } from 'bun:test';
import { checkScope, exactTotal, holdPartialPair } from './relink-agentx-child';
import { agentxEvidence, publicServerEvidence } from './agentx-evidence';
import { applyAgentxScrape } from './etl/agentx-ingest';
import type { ConfigParams } from './etl/config-cache';
const view = (m: Record<string, number>) =>
  publicServerEvidence({ benchmark_type: 'agentic_traces', metrics: m });

it('requires both the pinned review identity and entire fingerprinted registry', () => {
  const branch = 'br-dry-hill-aib9iap4';
  const endpoint = 'ep-flat-bar-aib3do83';
  const host = `${endpoint}.test.neon.tech`;
  const url = `postgresql://${host}/neondb`;
  const identity = createHash('sha256')
    .update(['neondb', branch, endpoint, host].join('|'))
    .digest('hex');
  const flag = `--relink-${branch}`;
  const args = [flag, '--points=registered'];
  expect(checkScope(args, url, identity)).toBe(false);
  const correction = `--correct-producer-${branch}`;
  expect(checkScope([correction, '--points=440926'], url, identity)).toBe(true);
  expect(() => checkScope([correction, '--points=registered'], url, identity)).toThrow();
  expect(() => checkScope([correction, '--points=444916'], url, identity)).toThrow();
  expect(() => checkScope([flag, '--points=440926'], url, identity)).toThrow();
  expect(() => checkScope(args, url, '')).toThrow();
  expect(() => checkScope([flag], url, identity)).toThrow();
  expect(() => checkScope([flag, '--points=439242'], url, identity)).toThrow();
  expect(() => checkScope([...args, '--all'], url, identity)).toThrow();
  expect(() => checkScope(args, url.replace(endpoint, 'ep-other'), identity)).toThrow();
});

it('retains the source producer pair on 440926 without publishing a generation-only scrape', () => {
  const producer = { rawInput: 484606540, rawOutput: 3186209 };
  const metrics: Record<string, number> = {
    total_prompt_tokens: producer.rawInput,
    total_generation_tokens: producer.rawOutput,
    total_requests_completed: 3038,
    mean_input_tokens: 159514.99013,
    mean_output_tokens_actual: 1048.78506,
  };
  const csv = Buffer.from(
    'Endpoint,Type,Metric,total\nworker:8000/prometheus,counter,trtllm_generation_tokens,3186213',
  );
  applyAgentxScrape(
    {
      metrics,
      benchmarkType: 'agentic_traces',
      config: { framework: 'trt', disagg: false } as ConfigParams,
    },
    {},
    csv,
  );
  expect(metrics.server_counter_pair_verified).toBeUndefined();
  Object.assign(metrics, {
    server_response_requests: 3038,
    server_response_prompt_tokens: 484606540,
    server_response_generation_tokens: 3186209,
  });
  holdPartialPair(metrics, producer);
  expect(metrics.total_prompt_tokens).toBe(484606540);
  expect(metrics.total_generation_tokens).toBe(3186209);
  expect(agentxEvidence(metrics)).toEqual({ status: 'unverified', cacheAvailable: false });
  expect(view(metrics)).toEqual(view({ ...metrics, total_generation_tokens: 3066781 }));
  expect(() =>
    holdPartialPair({ ...metrics, server_counter_pair_verified: 1 }, producer),
  ).toThrow();
});

it('requires the unique integer supported by the five-decimal benchmark mean', () => {
  exactTotal(110604.54647, 6187, 684310329);
  expect(() => exactTotal(110604.54647, 6187, 684310328)).toThrow();
  expect(() => exactTotal(110604.54647, 6186, 684310329)).toThrow();
  expect(() => exactTotal(1, 100000, 100000)).toThrow();
});
