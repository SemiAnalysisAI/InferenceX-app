import { describe, expect, it } from 'bun:test';

import { hicacheParser } from './hicache';
import type { PoolContext, PoolLogLine } from './types';

const AGG: PoolContext = {
  framework: 'sglang',
  backend: 'hicache',
  disagg: false,
  tiers: new Set(['dram']),
};
const DISAGG: PoolContext = { ...AGG, framework: 'dynamo-sglang', disagg: true };

const inFile = (file: string, lines: readonly string[]): PoolLogLine[] =>
  lines.map((line) => ({ file, line }));

// Point 449262, h100 sglang TP8 with MTP. Every rank logs a packed KV pool, a DSA indexer pool and a
// Mamba pool, 16.28 + 0.52 + 15.72 GB. mlock reported the 16.28 GB pool as 15.16 GiB.
const H100_FILE = 'srt-single-node-logs/logs/dsxe-sa-h100-prd0-gpu-01_agg_w0.out';
const H100_PIDS = [1309140, 1309223, 1309309, 1309460, 1309616, 1309772, 1309928, 1310084];
const h100Rank = (rank: number, pid = H100_PIDS[rank]) => [
  `[2026-12-09 16:15:03 TP${rank} EP${rank} PID${pid}] Load weight end. elapsed=153.99 s, type=Glm5NextForConditionalGeneration, quant=fp8, fmt=e4m3, avail mem=39.64 GB, mem usage=37.96 GB.`,
  `[2026-12-09 16:21:59 TP${rank} EP${rank} PID${pid}] Allocating kv hierarchical KV host pool: 1325056 tokens, 16.28 GB host memory, packed MTP KV layers: target_layers=11, draft_layers=1, total_layers=12.`,
  `[2026-12-09 16:22:34 TP${rank} EP${rank} PID${pid}] Allocating 0.52 GB host memory for DSA indexer (layout=page_first), packed MTP layers: target_layers=11, draft_layers=1, total_layers=12.`,
  `[2026-12-09 16:22:42 TP${rank} EP${rank} PID${pid}] Allocating 15.72 GB host memory for hierarchical Mamba cache (852 state slots, layout=page_first).`,
  `[2026-12-09 16:22:58 TP${rank} EP${rank} PID${pid}] Tree cache initialized: source=default impl=UnifiedRadixCache hybrid_swa=False hybrid_ssm=True hicache_attached=True`,
];
const H100_ARGS =
  "[2026-12-09 16:10:52] server_args={'model_path': 'zai-org/GLM-5.3-Flash', 'tp_size': 8, 'pp_size': 1, 'dp_size': 1, 'nnodes': 1, 'node_rank': 0, 'enable_dp_attention': False, 'enable_hierarchical_cache': True}";
const h100Lines = (ranks = [0, 1, 2, 3, 4, 5, 6, 7]) => [
  H100_ARGS,
  ...ranks.flatMap((rank) => h100Rank(rank)),
];
const H100_BYTES = 8 * (16.28e9 + 0.52e9 + 15.72e9);

// Point 446243, gb200 dynamo-sglang. The prefill worker runs PP8 over two nodes with a different
// pool size per stage. Decode runs DP attention without HiCache. dynamo prints its own server_args
// before SGLang's, and the two disagree on dp_size.
const PREFILL_NODE_0 = inFile('watchtower-navy-cn01_prefill_w0.out', [
  "2026-10-22T12:12:38.358526Z  INFO engine.__init__: server_args={'tp_size': 1, 'pp_size': 8, 'dp_size': 1, 'nnodes': 2, 'node_rank': 0, 'enable_dp_attention': False}",
  "[2026-10-22 12:12:38] server_args={'tp_size': 1, 'pp_size': 8, 'dp_size': 1, 'nnodes': 2, 'node_rank': 0, 'enable_dp_attention': False}",
  '[2026-10-22 12:22:02 PP0] Allocating kv hierarchical KV host pool: 17361152 tokens, 100.00 GB host memory.',
  '[2026-10-22 12:22:02 PP1] Allocating kv hierarchical KV host pool: 17361152 tokens, 100.00 GB host memory.',
  '[2026-10-22 12:22:02 PP2] Allocating kv hierarchical KV host pool: 17361152 tokens, 100.00 GB host memory.',
  '[2026-10-22 12:22:02 PP3] Allocating kv hierarchical KV host pool: 17361152 tokens, 100.00 GB host memory.',
  '[2026-10-22 12:22:13 PP2] Allocating 4.58 GB host memory for DSA indexer (layout=page_first_direct).',
  '[2026-10-22 12:22:13 PP3] Allocating 6.88 GB host memory for DSA indexer (layout=page_first_direct).',
  '[2026-10-22 12:22:13 PP0] Allocating 9.17 GB host memory for DSA indexer (layout=page_first_direct).',
  '[2026-10-22 12:22:13 PP1] Allocating 6.88 GB host memory for DSA indexer (layout=page_first_direct).',
  ...[2, 1, 3, 0].map(
    (stage) =>
      `[2026-10-22 12:22:13 PP${stage}] Tree cache initialized: source=default impl=UnifiedRadixCache hybrid_swa=False hybrid_ssm=False hicache_attached=True`,
  ),
]);
const PREFILL_NODE_1 = inFile('watchtower-navy-cn02_prefill_w0.out', [
  "2026-10-22T12:12:58.545168Z  INFO engine.__init__: server_args={'tp_size': 1, 'pp_size': 8, 'dp_size': 1, 'nnodes': 2, 'node_rank': 1, 'enable_dp_attention': False}",
  "[2026-10-22 12:12:58] server_args={'tp_size': 1, 'pp_size': 8, 'dp_size': 1, 'nnodes': 2, 'node_rank': 1, 'enable_dp_attention': False}",
  '[2026-10-22 12:22:02 PP4] Allocating kv hierarchical KV host pool: 17361152 tokens, 100.00 GB host memory.',
  '[2026-10-22 12:22:02 PP5] Allocating kv hierarchical KV host pool: 17361152 tokens, 100.00 GB host memory.',
  '[2026-10-22 12:22:02 PP7] Allocating kv hierarchical KV host pool: 17361152 tokens, 90.00 GB host memory, packed MTP KV layers: target_layers=8, draft_layers=1, total_layers=9.',
  '[2026-10-22 12:22:02 PP6] Allocating kv hierarchical KV host pool: 17361152 tokens, 100.00 GB host memory.',
  '[2026-10-22 12:22:12 PP7] Allocating 6.88 GB host memory for DSA indexer (layout=page_first_direct), packed MTP layers: target_layers=2, draft_layers=1, total_layers=3.',
  '[2026-10-22 12:22:12 PP6] Allocating 4.58 GB host memory for DSA indexer (layout=page_first_direct).',
  '[2026-10-22 12:22:12 PP5] Allocating 6.88 GB host memory for DSA indexer (layout=page_first_direct).',
  '[2026-10-22 12:22:12 PP4] Allocating 4.58 GB host memory for DSA indexer (layout=page_first_direct).',
  ...[6, 7, 4, 5].map(
    (stage) =>
      `[2026-10-22 12:22:12 PP${stage}] Tree cache initialized: source=default impl=UnifiedRadixCache hybrid_swa=False hybrid_ssm=False hicache_attached=True`,
  ),
]);
const decodeNode = (node: number, host: string) =>
  inFile(`watchtower-navy-${host}_decode_w0.out`, [
    `2026-10-22T12:13:10.914843Z  INFO engine.__init__: server_args={'tp_size': 8, 'pp_size': 1, 'dp_size': 8, 'nnodes': 2, 'node_rank': ${node}, 'enable_dp_attention': False}`,
    `[2026-10-22 12:13:11] server_args={'tp_size': 8, 'pp_size': 1, 'dp_size': 1, 'nnodes': 2, 'node_rank': ${node}, 'enable_dp_attention': True}`,
    ...[0, 1, 2, 3].flatMap((local) => {
      const rank = node * 4 + local;
      return [
        `[2026-10-22 12:20:58 DP${rank} TP${rank} EP${rank}] Load weight end. elapsed=433.83 s, type=GlmMoeDsaForCausalLM, quant=modelopt_fp4, quant_algo=NVFP4, avail mem=96.31 GB, mem usage=83.27 GB.`,
        `[2026-10-22 12:24:27 DP${rank} TP${rank} EP${rank}] Tree cache initialized: source=default impl=UnifiedRadixCache hybrid_swa=False hybrid_ssm=False hicache_attached=False`,
      ];
    }),
  ]);
const DECODE = [...decodeNode(0, 'cn03'), ...decodeNode(1, 'cn04')];
// Seven 100 GB stages, the MTP stage at 90 GB, and DSA indexers of 9.17 + 4 x 6.88 + 3 x 4.58 GB.
const PP8_BYTES = 790e9 + 50.43e9;

// Point 438853, gb300 dynamo-sglang in August. The older wording logs the MTP draft pool with the
// same text as the target KV pool, 20 seconds later on the same rank.
const OLD_FORMAT = 'im-gb300-r01-c005_agg_w0.out';
const oldFormatRank = (rank: number) => [
  `[2026-08-06 09:49:28 TP${rank}] Allocating 55.19 GB host memory for hierarchical KV cache.`,
  `[2026-08-06 09:49:45 TP${rank}] Allocating 15.87 GB host memory for hierarchical Mamba cache (layout=page_first_direct).`,
  `[2026-08-06 09:49:48 TP${rank}] Tree cache initialized: source=default impl=UnifiedRadixCache hybrid_swa=False hybrid_ssm=True hierarchical=True streaming_wrapped=False`,
  `[2026-08-06 09:49:48 TP${rank}] Allocating 3.68 GB host memory for hierarchical KV cache.`,
];

describe('hicacheParser', () => {
  it('sums every host pool of every rank in decimal GB', () => {
    expect(hicacheParser.parse(inFile(H100_FILE, h100Lines()), AGG)).toEqual({
      dramBytes: H100_BYTES,
      nvmeBytes: null,
    });
  });

  it('counts a log stored under two paths once', () => {
    const copies = [
      ...inFile(H100_FILE, h100Lines()),
      ...inFile('srt-single-node-logs/dsxe-sa-h100-prd0-gpu-01_agg_w0.out', h100Lines()),
    ];
    expect(hicacheParser.parse(copies, AGG)?.dramBytes).toBe(H100_BYTES);
  });

  it('sums pipeline stages across the node logs of a multi-node worker and skips decode without HiCache', () => {
    expect(hicacheParser.parse([...PREFILL_NODE_0, ...PREFILL_NODE_1, ...DECODE], DISAGG)).toEqual({
      dramBytes: PP8_BYTES,
      nvmeBytes: null,
    });
  });

  it('rejects a multi-node worker whose second node log is missing', () => {
    expect(hicacheParser.parse([...PREFILL_NODE_0, ...DECODE], DISAGG)).toBeNull();
  });

  it('adds the MTP draft pool a rank logs with the same wording as its target pool', () => {
    const lines = inFile(OLD_FORMAT, [...oldFormatRank(0), ...oldFormatRank(1)]);
    expect(hicacheParser.parse(lines, AGG)?.dramBytes).toBe(2 * (55.19e9 + 15.87e9 + 3.68e9));
  });

  it('rejects a rank that logs the same pool again later, which a restart would do', () => {
    const restart = [0, 1].map(
      (rank) =>
        `[2026-08-06 10:15:02 TP${rank}] Allocating 55.19 GB host memory for hierarchical KV cache.`,
    );
    const lines = inFile(OLD_FORMAT, [...oldFormatRank(0), ...oldFormatRank(1), ...restart]);
    expect(hicacheParser.parse(lines, AGG)).toBeNull();
  });

  it('rejects a rank that reappears under another PID', () => {
    const lines = inFile(H100_FILE, [...h100Lines(), h100Rank(3, 2045511).at(-1)!]);
    expect(hicacheParser.parse(lines, AGG)).toBeNull();
  });

  it('rejects an allocation line repeated inside one file', () => {
    const lines = h100Lines();
    expect(hicacheParser.parse(inFile(H100_FILE, [...lines, lines[2]]), AGG)).toBeNull();
  });

  it('rejects a worker when a rank loaded weights but logged no pool', () => {
    const lines = [...h100Lines([0, 1, 2, 3, 4, 5, 6]), h100Rank(7)[0]];
    expect(hicacheParser.parse(inFile(H100_FILE, lines), AGG)).toBeNull();
  });

  it('rejects a worker whose rank count falls short of server_args', () => {
    expect(
      hicacheParser.parse(inFile(H100_FILE, h100Lines([0, 1, 2, 3, 4, 5, 6])), AGG),
    ).toBeNull();
  });

  it('rejects a rank whose pool line was swallowed by an interleaved write', () => {
    // TP3 wrote half its indexer line before TP4's full line landed on the same line.
    const [tp3, tp4] = [h100Rank(3)[2], h100Rank(4)[2]];
    const lines = [
      ...h100Lines().filter((line) => line !== tp3 && line !== tp4),
      `${tp3.slice(0, 70)}${tp4}`,
    ];
    expect(hicacheParser.parse(inFile(H100_FILE, lines), AGG)).toBeNull();
  });

  it('rejects pool lines echoed outside a worker log', () => {
    const lines = [
      ...inFile(H100_FILE, h100Lines()),
      ...inFile('srt-single-node-logs/logs/benchmark.out', h100Rank(0)),
    ];
    expect(hicacheParser.parse(lines, AGG)).toBeNull();
  });

  it('checks DP attention ranks against the server_args print SGLang made last', () => {
    // Point 448095, gb300 dynamo-sglang. dynamo's own print would expect TP2 x DP2 = 4 ranks.
    const pids = [2963418, 2963431];
    const lines = inFile('im-gb300-r01-c001_prefill_w0.out', [
      "2026-11-11T21:23:43.843888Z  INFO engine.__init__: server_args={'tp_size': 2, 'pp_size': 1, 'dp_size': 2, 'nnodes': 1, 'node_rank': 0, 'enable_dp_attention': False}",
      "[2026-11-11 21:23:46] server_args={'tp_size': 2, 'pp_size': 1, 'dp_size': 1, 'nnodes': 1, 'node_rank': 0, 'enable_dp_attention': True}",
      ...[0, 1].flatMap((rank) => [
        `[2026-11-11 21:41:51 DP${rank} TP${rank} EP${rank} PID${pids[rank]}] Allocating 19.78 GB host memory for V4 paged pool 'deepseek_v4_c1' (layers=1, pages=268291, item_bytes=73728, layout=page_first_direct).`,
        `[2026-11-11 21:41:51 DP${rank} TP${rank} EP${rank} PID${pids[rank]}] Allocating 4.67 GB host memory for V4 paged pool 'deepseek_v4_c1_indexer' (layers=1, pages=268291, item_bytes=17408, layout=page_first_direct).`,
        `[2026-11-11 21:41:53 DP${rank} TP${rank} EP${rank} PID${pids[rank]}] Allocating 29.67 GB host memory for V4 paged pool 'deepseek_v4_c2' (layers=3, pages=268291, item_bytes=36864, layout=page_first_direct).`,
        `[2026-11-11 21:41:53 DP${rank} TP${rank} EP${rank} PID${pids[rank]}] Allocating 7.01 GB host memory for V4 paged pool 'deepseek_v4_c2_indexer' (layers=3, pages=268291, item_bytes=8704, layout=page_first_direct).`,
        `[2026-11-11 21:41:53 DP${rank} TP${rank} EP${rank} PID${pids[rank]}] Tree cache initialized: source=default impl=UnifiedRadixCache hybrid_swa=False hybrid_ssm=False hicache_attached=True`,
      ]),
    ]);
    expect(hicacheParser.parse(lines, DISAGG)?.dramBytes).toBe(2 * 61.13e9);
  });

  it('reads mori prefill_<node>.log workers with millisecond timestamps', () => {
    const prefill = inFile('prefill_mia1-p01-g14.log', [
      "[2026-09-17 02:43:14.416] server_args={'tp_size': 8, 'pp_size': 1, 'dp_size': 1, 'nnodes': 1, 'node_rank': 0, 'enable_dp_attention': False}",
      ...[0, 1, 2, 3, 4, 5, 6, 7].flatMap((rank) => [
        `[2026-09-17 02:52:08.716 TP${rank}] Allocating 274.14 GB host memory for V4 paged pool 'deepseek_v4_c4' (layers=30, pages=139435, item_bytes=65536, layout=page_first_direct).`,
        `[2026-09-17 02:52:49.197 TP${rank}] Allocating 17.13 GB host memory for V4 paged pool 'deepseek_v4_c4_indexer' (layers=30, pages=139435, item_bytes=4096, layout=page_first_direct).`,
        `[2026-09-17 02:52:51.726 TP${rank}] Allocating 1.07 GB host memory for V4 paged pool 'deepseek_v4_c4_indexer_scale' (layers=30, pages=139435, item_bytes=256, layout=page_first_direct).`,
        `[2026-09-17 02:52:53.392 TP${rank}] Allocating 8.85 GB host memory for V4 paged pool 'deepseek_v4_c128' (layers=31, pages=139435, item_bytes=2048, layout=page_first_direct).`,
        `[2026-09-17 03:00:25.415 TP${rank}] Tree cache initialized: source=default impl=UnifiedRadixCache hybrid_swa=True hybrid_ssm=False hicache_attached=True streaming_wrapped=False`,
      ]),
    ]);
    const decode = inFile(
      'decode_mia1-p01-g09.log',
      [0, 1, 2, 3, 4, 5, 6, 7].map(
        (rank) =>
          `[2026-09-17 02:50:29.015 TP${rank}] Tree cache initialized: source=default impl=SWAChunkCache hybrid_swa=True hybrid_ssm=False hicache_attached=False streaming_wrapped=False`,
      ),
    );
    const context = { ...DISAGG, framework: 'mori-sglang' };
    expect(hicacheParser.parse([...prefill, ...decode], context)?.dramBytes).toBe(8 * 301.19e9);
  });

  it('returns null for an NVMe tier and for logs without HiCache pools', () => {
    expect(
      hicacheParser.parse(inFile(H100_FILE, h100Lines()), {
        ...AGG,
        tiers: new Set(['dram', 'nvme']),
      }),
    ).toBeNull();
    expect(hicacheParser.parse(DECODE, DISAGG)).toBeNull();
  });
});
