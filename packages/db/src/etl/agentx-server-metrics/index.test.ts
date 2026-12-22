import { describe, expect, it } from 'bun:test';

import { deriveAgentxKvCapacity, workerOfLogFile, type KvConfig } from './index';
import { ppCorrection } from './pp-backfill';

const config: KvConfig = {
  framework: 'sglang',
  disagg: false,
  prefillTp: 8,
  decodeTp: 8,
  prefillDpAttn: false,
  decodeDpAttn: false,
  prefillNumWorkers: 1,
  decodeNumWorkers: 1,
};
const server = (text: string) => [{ fileName: 'results/server.log', text }];
const rank = (dp: number, tp: number, tokens: number) =>
  `[DP${dp} PP0 TP${tp} EP2] max_total_num_tokens=${tokens}, context_len=1048576`;

describe('AgentX worker logs', () => {
  it('recognizes nested srt and AMD worker paths but not client, frontend or launch files', () => {
    expect(workerOfLogFile('srt-single-node-logs/logs/a_agg_w0.out')).toEqual({
      role: 'agg',
      worker: '0',
    });
    expect(workerOfLogFile('logs/watchtower-a_decode_w12.out')).toEqual({
      role: 'decode',
      worker: '12',
    });
    expect(workerOfLogFile('prefill0_mia1-p01-g18.log')).toEqual({ role: 'prefill', worker: '0' });
    expect(workerOfLogFile('decode_mia1-p01-g50.log')).toEqual({ role: 'decode', worker: '0' });
    for (const name of ['benchmark.out', 'a_frontend_0.out', 'fingerprint_decode_w0.json']) {
      expect(workerOfLogFile(name)).toBeNull();
    }
  });

  it('counts one SGLang pool per DP rank across PP, TP and host replicas', () => {
    const logs = [
      { fileName: 'a_agg_w0.out', logText: [rank(0, 0, 1000), rank(1, 1, 1200)].join('\n') },
      { fileName: 'b_agg_w0.out', logText: rank(1, 2, 1200) },
      { fileName: 'benchmark.out', logText: rank(3, 0, 9000) },
    ];
    expect(deriveAgentxKvCapacity(config, logs)).toEqual({ kv_cache_pool_tokens: 2200 });
  });

  it.each([
    ['ServerArgs(tp_size=4, dp_size=4)', 4000],
    ["{'tp_size': 2, 'dp_size': 1, 'attn_dp_size': 2}", 2000],
    ['{"dp_size": 2, "attn_dp_size": 2}', 4000],
    ["{'moe_dp_size': 8, 'dp_size': 1, 'attn_dp_size': 1}", 1000],
  ])('scales one logged SGLang rank from %s', (args, tokens) => {
    const logs = server(`${args}\n[TP0 EP0] max_total_num_tokens=1000`);
    expect(deriveAgentxKvCapacity(config, logs)).toEqual({ kv_cache_pool_tokens: tokens });
  });

  it('does not publish partial ranks or assign unidentified logs to an engine', () => {
    const logs = server(['dp_size=4', rank(0, 0, 100), rank(1, 1, 90)].join('\n'));
    expect(deriveAgentxKvCapacity(config, logs)).toEqual({});
    expect(
      deriveAgentxKvCapacity({ ...config, framework: 'tokenspeed' }, server(rank(0, 0, 100))),
    ).toEqual({});
  });

  it('combines complete roles only and keeps prefill when decode is missing a worker', () => {
    const topology = { ...config, framework: 'dynamo-sglang', disagg: true, decodeNumWorkers: 2 };
    const logs = [
      { fileName: 'a_prefill_w0.out', text: rank(0, 0, 300) },
      { fileName: 'b_decode_w0.out', text: rank(0, 0, 100) },
      { fileName: 'c_decode_w1.out', text: rank(0, 0, 110) },
    ];
    expect(deriveAgentxKvCapacity(topology, logs)).toEqual({
      kv_cache_pool_tokens: 210,
      kv_cache_pool_prefill_tokens: 300,
      kv_cache_pool_decode_tokens: 210,
    });
    expect(deriveAgentxKvCapacity(topology, logs.slice(0, 2))).toEqual({
      kv_cache_pool_prefill_tokens: 300,
    });
  });

  it('counts a pipeline-parallel prefill engine once when its stages log no TP tag', () => {
    const topology = { ...config, framework: 'dynamo-sglang', disagg: true, prefillTp: 1 };
    // SGLang prints no TP tag when tp_size is 1, so each of the four PP stages logs only its PP rank.
    const stages = [0, 1, 2, 3].map(
      (pp) => `[2026-11-27 04:51:54 PP${pp} PID29387${pp}] max_total_num_tokens=5886848, `,
    );
    const logs = [
      { fileName: 'a_prefill_w0.out', text: stages.join('\n') },
      { fileName: 'b_decode_w0.out', text: rank(0, 0, 27_852_288) },
    ];
    expect(deriveAgentxKvCapacity(topology, logs)).toEqual({
      kv_cache_pool_tokens: 27_852_288,
      kv_cache_pool_prefill_tokens: 5_886_848,
      kv_cache_pool_decode_tokens: 27_852_288,
    });
  });

  it('reads older Watchtower logs without treating an unlabelled worker as a decode worker', () => {
    const logs = [
      { fileName: 'logs/watchtower-worker.out', text: 'GPU KV cache size: 900 tokens' },
    ];
    const topology = { ...config, framework: 'dynamo-vllm' };
    expect(deriveAgentxKvCapacity(topology, logs)).toEqual({ kv_cache_pool_tokens: 900 });
    expect(deriveAgentxKvCapacity({ ...topology, disagg: true }, logs)).toEqual({});
  });

  it('merges headless vLLM hosts, deduplicates reprinted cores and refuses incomplete DP', () => {
    const topology = { ...config, framework: 'llmd-vllm' };
    const core = '(EngineCore_DP0 pid=11) GPU KV cache size: 1,226,636 tokens';
    const logs = [
      { fileName: 'a_agg_w0.out', text: ['data_parallel_size=2', core, core].join('\n') },
      {
        fileName: 'b_agg_w0.out',
        text: '(EngineCore_DP1 pid=12) GPU KV cache size: 1,224,353 tokens',
      },
    ];
    expect(deriveAgentxKvCapacity(topology, logs)).toEqual({ kv_cache_pool_tokens: 2_450_989 });
    expect(deriveAgentxKvCapacity(topology, logs.slice(0, 1))).toEqual({});
    expect(
      deriveAgentxKvCapacity(
        topology,
        server('GPU KV cache size: 80 tokens\nGPU KV cache size: 80 tokens'),
      ),
    ).toEqual({ kv_cache_pool_tokens: 160 });
  });
});

describe('AgentX capacity gauges', () => {
  it('uses normalized SGLang scrape ranks only as a fallback, excluding Dynamo replicas', () => {
    const raw = {
      scrapeCsv: Buffer.from(`Endpoint,Type,Metric,avg,max,dp_rank,tp_rank
a,gauge,sglang:max_total_num_tokens,900,1000,0,0
a,gauge,sglang:max_total_num_tokens,900,1000,0,1
a,gauge,sglang:max_total_num_tokens,1200,,1,0`),
    };
    expect(deriveAgentxKvCapacity(config, [], raw)).toEqual({ kv_cache_pool_tokens: 2200 });
    expect(deriveAgentxKvCapacity(config, server(rank(0, 0, 900)), raw)).toEqual({
      kv_cache_pool_tokens: 900,
    });
    expect(deriveAgentxKvCapacity({ ...config, framework: 'dynamo-sglang' }, [], raw)).toEqual({});
  });

  it('pairs TRT-LLM blocks with each endpoint’s scale, counting a restarted worker once', () => {
    const raw = {
      scrapeCsv: `Endpoint,Type,Metric,max,dynamo_component
p,gauge,dynamo_component_requests,5,prefill
p,gauge,trtllm_kv_cache_max_blocks,10,
p,gauge,trtllm_kv_cache_tokens_per_block,128,
d,gauge,dynamo_component_requests,5,backend
d,gauge,trtllm_kv_cache_max_blocks,20,
d,gauge,trtllm_kv_cache_max_blocks,20,
d,gauge,trtllm_kv_cache_tokens_per_block,32,`,
    };
    const topology = { ...config, framework: 'dynamo-trt' };
    expect(deriveAgentxKvCapacity(topology, [], raw)).toEqual({ kv_cache_pool_tokens: 1920 });
    expect(deriveAgentxKvCapacity({ ...topology, disagg: true }, [], raw)).toEqual({
      kv_cache_pool_tokens: 640,
      kv_cache_pool_prefill_tokens: 1280,
      kv_cache_pool_decode_tokens: 640,
    });
    expect(deriveAgentxKvCapacity({ ...topology, decodeDpAttn: true }, [], raw)).toEqual({});
    expect(
      deriveAgentxKvCapacity({ ...topology, disagg: true, decodeNumWorkers: 2 }, [], raw),
    ).toEqual({ kv_cache_pool_prefill_tokens: 1280 });
  });

  it('requires role evidence to pair Mooncake ATOM worker logs with the allocated gauge', () => {
    const topology = { ...config, framework: 'mooncake-atom', disagg: true };
    const text = 'Concurrent capacity vs context length (block_size=16, pool_blocks=500)';
    const logs = [
      { fileName: 'decode_m1.log', text },
      { fileName: 'prefill_m2.log', text },
    ];
    const raw = {
      atomKvCacheBlocks: 40,
      scrapeCsv:
        'Endpoint,Type,Metric,min,max\na,gauge,atom_kv_cache_blocks_total,10,10\nb,gauge,atom_kv_cache_blocks_total,30,30',
    };
    expect(deriveAgentxKvCapacity(topology, logs, raw)).toEqual({});
    expect(
      deriveAgentxKvCapacity(topology, logs, {
        ...raw,
        endpointRoles: { a: 'prefill', b: 'decode' },
      }),
    ).toEqual({
      kv_cache_pool_tokens: 480,
      kv_cache_pool_prefill_tokens: 160,
      kv_cache_pool_decode_tokens: 480,
    });
  });

  it('uses the ATOM allocated gauge or JSON timeslices, never startup pool estimates or TP', () => {
    const topology = { ...config, framework: 'atom' };
    const logs = server(
      '[atom] Concurrent capacity vs context length (block_size=128, pool_blocks=8687, dcp=8)',
    );
    const csv = 'Endpoint,Type,Metric,min,max\na,gauge,atom:kv_cache_blocks_total,8414,8414';
    expect(deriveAgentxKvCapacity(topology, logs, { scrapeCsv: csv })).toEqual({
      kv_cache_pool_tokens: 8_615_936,
    });
    expect(deriveAgentxKvCapacity(topology, logs, { atomKvCacheBlocks: 8414 })).toEqual({
      kv_cache_pool_tokens: 8_615_936,
    });
    expect(
      deriveAgentxKvCapacity(topology, logs, { scrapeCsv: csv.replace('8414,', '8000,') }),
    ).toEqual({});
    expect(deriveAgentxKvCapacity(topology, logs)).toEqual({});
  });
});

describe('AgentX PP backfill', () => {
  const pp = (n: number, tokens = 100) => `[PP${n}] max_total_num_tokens=${tokens},`;
  const pool = { kv_cache_pool_tokens: 200 };
  const pair = [pp(0), pp(1)].join('\n');
  const tp1 = { ...config, decodeTp: 1, prefillTp: 1 };

  it('requires the exact old sum and is idempotent', () => {
    const files = server(pair);
    const result = ppCorrection(tp1, files, pool);
    expect(result).toEqual({
      before: pool,
      after: { kv_cache_pool_tokens: 100 },
      stages: { agg: 2 },
    });
    for (const value of [50, 100, 199, 300]) {
      expect(ppCorrection(tp1, files, { kv_cache_pool_tokens: value })).toBeNull();
    }
    expect(ppCorrection(tp1, files, {})).toBeNull();
  });

  it('skips ambiguous, mixed and unrelated lower recounts', () => {
    for (const text of [
      [pp(0), pp(0)],
      [pp(0), pp(2)],
      [pp(0, 120), pp(1, 80)],
      [pp(0), 'max_total_num_tokens=100'],
      [pp(0), rank(0, 0, 100)],
      [rank(0, 0, 100)],
      ['dp_size=2', pair],
      ['pp_size=4', pair],
    ]) {
      expect(ppCorrection(tp1, server(text.join('\n')), pool)).toBeNull();
    }
  });

  it('checks each metric separately and keeps worker pools independent', () => {
    const files = [
      { fileName: 'a_prefill_w0.out', text: pair },
      { fileName: 'a_prefill_w1.out', text: pair },
      { fileName: 'b_decode_w0.out', text: pair },
    ];
    const stored = { ...pool, kv_cache_pool_prefill_tokens: 400, kv_cache_pool_decode_tokens: 999 };
    const topology = { ...tp1, disagg: true, prefillNumWorkers: 2 };
    expect(ppCorrection(topology, files, stored)).toEqual({
      before: { ...pool, kv_cache_pool_prefill_tokens: 400 },
      after: { kv_cache_pool_tokens: 100, kv_cache_pool_prefill_tokens: 200 },
      stages: { decode: 2, prefill: 2 },
    });
  });
});
