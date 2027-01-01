import { describe, expect, it } from 'bun:test';

import { nativeOffloadParser } from './native';
import type { PoolContext, PoolLogLine } from './types';

const GIB = 2 ** 30;

const context = (framework: string, backend: string, disagg = true): PoolContext => ({
  framework,
  backend,
  disagg,
  tiers: new Set(['dram']),
});

const dram = (lines: PoolLogLine[], ctx: PoolContext) =>
  nativeOffloadParser.parse(lines, ctx)?.dramBytes ?? null;
const ranks = (count: number) => Array.from({ length: count }, (_, rank) => rank);

// Lines below are trimmed from stored server logs (point ids noted per case).

const trtArgs = (file: string, tp: number): PoolLogLine => ({
  file,
  line: `model='/model' tokenizer=None tokenizer_mode='auto' custom_tokenizer=None post_processor_hook=None skip_tokenizer_init=False trust_remote_code=True tensor_parallel_size=${tp} dtype='auto' revision=None tokenizer_revision=None model_kwargs=None pipeline_parallel_size=1 context_parallel_size=1 gpus_per_node=4`,
});
const trtKvConfig = (file: string, hostCache: string, kvPool = 'None'): PoolLogLine => ({
  file,
  line: `one, sink_token_length=None, free_gpu_memory_fraction=0.75, host_cache_size=${hostCache}, disk_cache_size=None, disk_cache_path=None, ... kv_connector_config=None kv_pool_config=${kvPool} mm_encoder_only=False`,
});
const trtQuota = (file: string, stamp: string, rank: number, gib: string): PoolLogLine => ({
  file,
  line: `[${stamp}] [TRT-LLM] [I] [_torch][RANK ${rank}] KV cache manager v2 host cache quota set to ${gib}GiB`,
});
const trtRegistered = (file: string, rank: number, slots: number, gib: string): PoolLogLine => ({
  file,
  line: `[12/08/2026-10:34:12] [TRT-LLM] [I] [_torch][RANK ${rank}] KV pool: transfer agent kvpool-im-gb300-r03-c008.gb300.internal-4119579 registered 64522 GPU slots (mapped in units of 256 MiB) in 6.2 s and ${slots} host slots (${gib} GiB, NUMA node 1; GPU on node 1) in 3.9 s`,
});
const trtPoolConfig = (hostMemory: number) =>
  `KvPoolConfig(master_address_file='/logs/kv_pool.master.addr', role='generation', host_memory=${hostMemory}, free_low_mark=0.1, free_high_mark=0.2)`;

const trtLent = (worker: number, host: string, rank: number, pid: number): PoolLogLine => ({
  file: `${host}_decode_w${worker}.out`,
  line: `[12/18/2026-20:20:58] [TRT-LLM] [I] [_torch][RANK ${rank}] [kv_remote_host] lent rank=${rank % 4} global_rank=${rank} host=${host} lender_index=1 pid=${pid} device=3 numa=1 chunks=285 chunk_gib=1 lent_gib=285.00 lend_s=15.6 rss_mb=10086->301918 codec=off dir=/logs/rh_handles job='372'`,
});

const sharedL2Provider = (session: string, bytes: number): PoolLogLine => ({
  file: 'service_shared-l2-owner.out',
  line: `2026-12-14T11:24:51.750743Z  INFO ts_control::shared_l2::owner: shared L2 provider joined session=${session} bytes=${bytes}`,
});
const tokenspeedAllocated = (stamp: string, numa: number) =>
  `[2026-12-06 21:42:${stamp}  ATTN TP RANK 0] - INFO - Allocated 120.00 GB compact Host L2 (76331 LCM blocks, 1572096 bytes/block, NUMA node ${numa}) (executor.py:651)`;
const tokenspeedArgs = (dp: number, nnodes: number, size: number, disabled: string) =>
  `[2026-12-06 21:23:26,080 ] - INFO - headless server_args=ServerArgs(model='deepseek-ai/DeepSeek-V4.1-Flash', data_parallel_size=${dp}, ep_size=${dp}, kvstore_ratio=2.0, kvstore_size=${size}, kvstore_host_headroom_gib=10, nnodes=${nnodes}, node_rank=0, disable_kvstore=${disabled}, world_size=None, attn_tp_size=1, mapping=Mapping(rank=? world_size=${dp}))`;

const vllmMmap = (file: string, dp: number): PoolLogLine => ({
  file,
  line: `(Worker_DP${dp}_EP${dp} pid=83880${dp}) INFO 10-26 05:54:27 [shared_offload_region.py:142] Created mmap file /dev/shm/vllm_offload_d38a3610-c48d-4aa2-863c-6ba16405dc8f_dp${dp}.mmap (34.36 GB)`,
});

const umbpTier = (file: string, pid: number, bytes: number, buffers = 4): PoolLogLine => ({
  file,
  line: `[2026-12-04 02:46:41.117] [${pid}] [umbp] [info] [PageBackend] Init tier=2 source=HostPageMemorySource loc=1 device=-1 buffers=${buffers} total_bytes=${bytes}`,
});
const umbpPoolNode = (host: string, pid: number): PoolLogLine => ({
  file: `service_umbp-pool_${host}.out`,
  line: `[2026-12-04 02:46:41.258] [${pid}] [umbp] [info] [DistributedClient] initialized \u2014 node_id=${host} node_address=10.24.112.103 master=10.24.112.103:25190 medium=[DRAM pool=1715660MB hugepages=false hugepage_size=2MB numa_nodes=0,1] page_size=2048KB`,
});
const umbpAttached = (file: string, tp: number): PoolLogLine => ({
  file,
  line: `(Worker_TP${tp}_DCP${tp} pid=86575${tp}) INFO 12-04 02:58:21 [standalone.py:580] UMBP standalone worker attached to unix:///logs/umbp/pool.sock`,
});

const mooncakeMount = (file: string, tid: number): PoolLogLine => ({
  file,
  line: `I1126 05:32:55.053067 ${tid} real_client.cpp:1472] Mounting segment: 204010946560 bytes, 204010946560 of 204010946560`,
});

describe('TensorRT-LLM host cache', () => {
  // 448691, gb300 trt agg, TP4, host_cache_size 96 GiB, both manager builds print the quota.
  const agg = 'im-gb300-r03-c014_agg_w0.out';
  const aggLines = [
    trtArgs(agg, 4),
    trtKvConfig(agg, '103079215104'),
    ...ranks(4).map((rank) => trtQuota(agg, '11/28/2026-03:33:50', rank, '96.00')),
    ...ranks(4).map((rank) => trtQuota(agg, '11/28/2026-03:41:12', rank, '96.00')),
  ];

  it('counts each rank once across both manager builds, in exact GiB', () => {
    expect(dram(aggLines, context('trt', 'native', false))).toBe(4 * 103079215104);
  });

  it('fails closed when a rank never printed its quota', () => {
    const lines = aggLines.filter((l) => !l.line.includes('[RANK 3]'));
    expect(dram(lines, context('trt', 'native', false))).toBeNull();
  });

  it('takes the serving build over the memory-estimate build and sums prefill and decode', () => {
    // 447993, gb300 dynamo-trt: the estimate build logs other quotas than the serving build.
    // Decode leaves host_cache_size unset, so TensorRT-LLM sizes the host tier itself.
    const prefill = 'im-gb300-r03-c001_prefill_w0.out';
    const decode = 'im-gb300-r03-c002_decode_w0.out';
    const lines = [
      ...ranks(4).map((rank) => trtQuota(prefill, '10/30/2026-14:07:24', rank, '128.00')),
      ...ranks(4).map((rank) => trtQuota(prefill, '10/30/2026-14:03:40', rank, '35.71')),
      ...ranks(8).map((rank) => trtQuota(decode, '10/30/2026-14:06:07', rank, '49.76')),
      ...ranks(8).map((rank) => trtQuota(decode, '10/30/2026-14:26:35', rank, '47.10')),
      trtArgs(prefill, 4),
      trtKvConfig(prefill, '137438953472'),
      trtArgs(decode, 8),
      trtKvConfig(decode, 'None'),
    ];
    expect(dram(lines, context('dynamo-trt', 'native'))).toBeCloseTo(
      4 * 137438953472 + 8 * 47.1 * GIB,
      -3,
    );
  });

  it('reads a single-rank worker that logs without a rank tag', () => {
    // 445209, gb300 dynamo-trt, TP1 prefill.
    const prefill = 'im-gb300-r01-c004_prefill_w0.out';
    const lines = [
      trtArgs(prefill, 1),
      trtKvConfig(prefill, '137438953472'),
      {
        file: prefill,
        line: '[10/17/2026-09:15:20] [TRT-LLM] [I] [_torch] KV cache manager v2 host cache quota set to 128.00GiB',
      },
    ];
    expect(dram(lines, context('dynamo-trt', 'native'))).toBe(137438953472);
  });

  it('sums kv-pool host slots of every rank and treats host_cache_size 0 as no host tier', () => {
    // 449285, gb300 dynamo-trt with the kv-pool connector (192 GiB prefill, 176 GiB decode per rank).
    const prefill = 'im-gb300-r03-c001_prefill_w0.out';
    const decode = 'im-gb300-r03-c005_decode_w0.out';
    const lines = [
      trtArgs(prefill, 4),
      trtKvConfig(prefill, '0', trtPoolConfig(206158430208)),
      ...ranks(4).map((rank) => trtRegistered(prefill, rank, 66543, '192.0')),
      trtArgs(decode, 32),
      trtKvConfig(decode, '0', trtPoolConfig(188978561024)),
      ...ranks(32).map((rank) => trtRegistered(decode, rank, 60997, '176.0')),
    ];
    const ctx = context('dynamo-trt', 'native');
    expect(dram(lines, ctx)).toBe(4 * 206158430208 + 32 * 188978561024);
    expect(
      dram(
        lines.filter((l) => !(l.file === decode && l.line.includes('[RANK 31]'))),
        ctx,
      ),
    ).toBeNull();
  });
});

describe('TensorRT-LLM host memory lent by decode ranks', () => {
  // 449968, vr200 dynamo-trt: prefill keeps 286 GiB per rank and borrows 285 GiB from each of 16
  // decode ranks (trimmed to one prefill worker and its lenders).
  const prefill = 'vr-r42-cn04_prefill_w0.out';
  const lenders = ranks(16).map((n) =>
    trtLent(n < 8 ? 0 : 1, `vr-r42-cn${10 + Math.floor(n / 4)}`, n % 8, 450300 + n),
  );
  const lines = [
    trtArgs(prefill, 4),
    trtKvConfig(prefill, '307090161664'),
    ...ranks(4).flatMap((rank) => [
      trtQuota(prefill, '12/18/2026-20:19:56', rank, '286.00'),
      {
        file: prefill,
        line: `[12/18/2026-20:21:18] [TRT-LLM] [I] [_torch][RANK ${rank}] KV cache manager v2 remote host cache quota set to 1140.00GiB`,
      },
    ]),
    ...lenders,
  ];
  const ctx = context('dynamo-trt', 'native');

  it('adds the lent memory to the local host cache once', () => {
    expect(dram(lines, ctx)).toBe((4 * 286 + 16 * 285) * GIB);
  });

  it('fails closed when a lender log is missing', () => {
    expect(
      dram(
        lines.filter((l) => l !== lenders[5]),
        ctx,
      ),
    ).toBeNull();
  });
});

describe('TokenSpeed L2 shared by the deployment', () => {
  // 449596, gb300 tokenspeed: engines disable their own store and join one pool (trimmed).
  const engine = 'im-gb300-r03-c009_prefill_w0.out';
  const lines = [
    { file: engine, line: tokenspeedArgs(4, 1, 0, 'True') },
    sharedL2Provider('10.3.10.65:15132', 200000000000),
    sharedL2Provider('10.3.10.70:15334', 360777252864),
    {
      file: engine,
      line: '[2026-12-14 11:25:18 ATTN TP RANK 0] shared L2 client 6880961983365293798 joined: 2 providers, 3743 LCM blocks of 149790720 bytes',
    },
  ];
  const ctx = context('tokenspeed', 'native');

  it('sums the providers', () => {
    expect(dram(lines, ctx)).toBe(560777252864);
  });

  it('fails closed when clients joined more providers than the owner log shows', () => {
    expect(
      dram(
        lines.filter((l) => !l.line.includes('10.3.10.70')),
        ctx,
      ),
    ).toBeNull();
  });
});

describe('TokenSpeed Host L2', () => {
  // 448980, gb200 tokenspeed disagg: attention DP, so all four prefill processes log as ATTN TP RANK 0.
  const prefill = 'watchtower-navy-cn01_prefill_w0.out';
  const lines: PoolLogLine[] = [
    { file: prefill, line: tokenspeedArgs(4, 1, 120, 'False') },
    { file: prefill, line: tokenspeedAllocated('20,822', 1) },
    { file: prefill, line: tokenspeedAllocated('20,843', 0) },
    { file: prefill, line: tokenspeedAllocated('20,877', 0) },
    // A tqdm bar joined to the log line by carriage returns.
    {
      file: prefill,
      line: `\r  0%|          | 0/56 [00:00<?, ?it/s]\rCapturing prefill buckets (bucket=8192 avail_mem=30.30 GB):   0%|          | 0/56 [00:00<?, ?it/s]${tokenspeedAllocated('20,881', 1)}`,
    },
    // Decode spans four nodes with the store disabled, so its node logs allocate nothing.
    { file: 'watchtower-navy-cn06_decode_w0.out', line: tokenspeedArgs(16, 4, 0, 'True') },
    { file: 'watchtower-navy-cn07_decode_w0.out', line: tokenspeedArgs(16, 4, 0, 'True') },
  ];
  const ctx = context('tokenspeed', 'native');

  it('counts every DP process of a node from its timestamped message', () => {
    expect(dram(lines, ctx)).toBe(4 * 76331 * 1572096);
  });

  it('collapses the copy of a worker log kept under logs/', () => {
    const copies = lines.map((l) => ({ ...l, file: `logs/${l.file}` }));
    expect(dram([...lines, ...copies], ctx)).toBe(4 * 76331 * 1572096);
  });

  it('fails closed when a process of the node is missing', () => {
    expect(
      dram(
        lines.filter((l) => !l.line.includes('20,843')),
        ctx,
      ),
    ).toBeNull();
  });

  it('reads GB as 1e9 bytes and rejects a figure the block count does not support', () => {
    // 448658, vr200 tokenspeed kvstore, attention TP4.
    const file = 'srt-single-node-logs/logs/vr-r38-cn12_agg_w0.out';
    const tp4 = [
      {
        file,
        line: "[2026-11-26 06:39:40,648 ] - INFO - headless server_args=ServerArgs(model='/model', data_parallel_size=1, ep_size=1, kvstore_size=32, nnodes=1, node_rank=0, disable_kvstore=False, world_size=None, attn_tp_size=4, mapping=Mapping(rank=? world_size=4))",
      },
      ...ranks(4).map((rank) => ({
        file,
        line: `[2026-11-26 06:43:00,11${rank}  ATTN TP RANK ${rank}] - INFO - Allocated 31.99 GB compact Host L2 (2086 LCM blocks, 15335424 bytes/block) (executor.py:508)`,
      })),
    ];
    const kvstore = context('tokenspeed', 'kvstore', false);
    expect(dram(tp4, kvstore)).toBe(4 * 2086 * 15335424);
    const gib = tp4.map((l) => ({ ...l, line: l.line.replace('31.99 GB', '29.79 GB') }));
    expect(dram(gib, kvstore)).toBeNull();
  });
});

describe('vLLM OffloadingConnector', () => {
  // 446673, b200 vllm native, two DP engines with kv_offloading_size 32 GiB each.
  const file = 'srt-single-node-logs/logs/im-b200-c002_agg_w0.out';
  const args = {
    file,
    line: "(MainProcess pid=829486) INFO 10-26 05:46:33 [api_utils.py:286] non-default args: {'model_tag': 'deepseek-ai/DeepSeek-V4.1-Flash', 'data_parallel_size': 2, 'enable_expert_parallel': True, 'kv_offloading_size': 32.0, 'kv_offloading_backend': 'native'}",
  };
  const ctx = context('vllm', 'native', false);

  it('sums one region per DP engine, 34.36 GB being 32 GiB', () => {
    expect(dram([args, vllmMmap(file, 0), vllmMmap(file, 1), vllmMmap(file, 0)], ctx)).toBe(
      2 * 32 * GIB,
    );
  });

  it('fails closed when an engine did not log its region', () => {
    expect(dram([args, vllmMmap(file, 0)], ctx)).toBeNull();
  });
});

describe('UMBP servers', () => {
  // 448910, mi355x vllm umbp disagg, one pool server per node (trimmed to two nodes).
  const vllmLines = [
    umbpPoolNode('mia1-p01-g11', 853080),
    umbpTier('service_umbp-pool_mia1-p01-g11.out', 853080, 1799001997312),
    umbpPoolNode('mia1-p01-g16', 763377),
    umbpTier('service_umbp-pool_mia1-p01-g16.out', 763377, 1799001997312),
    umbpTier('service_umbp-pool_mia1-p01-g16.out', 763377, 1799001997312),
    ...ranks(8).map((tp) => umbpAttached('mia1-p01-g11_prefill_w0.out', tp)),
    ...ranks(8).map((tp) => umbpAttached('mia1-p01-g16_decode_w0.out', tp)),
  ];
  const ctx = context('vllm', 'umbp');

  it('counts one DRAM tier per node', () => {
    expect(dram(vllmLines, ctx)).toBe(2 * 1799001997312);
  });

  it('fails closed when a node with attached workers has no server log', () => {
    expect(
      dram(
        vllmLines.filter((l) => !l.file.includes('pool_mia1-p01-g16')),
        ctx,
      ),
    ).toBeNull();
  });

  it('rejects a node whose server logs two capacities', () => {
    const lines = [
      ...vllmLines,
      umbpTier('service_umbp-pool_mia1-p01-g16.out', 763377, 899499950080),
    ];
    expect(dram(lines, ctx)).toBeNull();
  });

  it('reads the embedded server beside the SGLang prefill node', () => {
    // 446791, mi355x mori-sglang umbp-linker, a single server for the prefill node.
    const lines = [
      {
        file: 'service_umbp.out',
        line: "[2026-10-27 22:11:02.412] [2668530] [umbp] [info] [UMBP] embedded deployment: node_id='embedded-mia1-p01-g37-2668530-0' DRAM=1430511 MiB page=64 KiB (no master)",
      },
      umbpTier('service_umbp.out', 2668530, 1500000550912, 1),
      {
        file: 'mia1-p01-g37_prefill_w0.out',
        line: '[2026-10-27 22:14:40 TP0] UMBPStore standalone-process mode: address=unix:///logs/umbp.sock, auto_start=False, startup_timeout_ms=120000',
      },
    ];
    expect(dram(lines, context('mori-sglang', 'umbp-linker'))).toBe(1500000550912);
  });
});

describe('UMBP SSD tier', () => {
  // 449351, mi355x vllm umbp, a standalone server with 64 GB DRAM and 6 TB over eight drives.
  const file = 'service_umbp-server.out';
  const lines = [
    {
      file,
      line: "[2026-12-09 15:21:34.702] [3840103] [umbp] [info] [UMBP] embedded deployment: node_id='umbp-server-mia1-p01-g16-3840103' DRAM=61035 MiB page=64 KiB (no master)",
    },
    ...ranks(8).map((shard) => ({
      file,
      line: `[2026-12-09 15:21:34.704] [3840103] [umbp] [info] [MakeFileSsdBackend] shard ${shard} dir=/umbp-ssd/umbp-m31-6tb-56774/s${shard} capacity=750000000000B`,
    })),
    umbpTier(file, 3840103, 63999967232, 1),
    ...ranks(4).map((tp) => umbpAttached('mia1-p01-g16_agg_w0.out', tp)),
  ];
  const ctx = context('vllm', 'umbp', false);

  it('reads the DRAM pool and every SSD shard', () => {
    expect(nativeOffloadParser.parse(lines, { ...ctx, tiers: new Set(['dram', 'nvme']) })).toEqual({
      dramBytes: 63999967232,
      nvmeBytes: 6000000000000,
    });
  });

  it('rejects an SSD tier the point does not declare', () => {
    expect(nativeOffloadParser.parse(lines, ctx)).toBeNull();
  });
});

describe('Mooncake segments behind the SGLang linker', () => {
  // 448742, gb300 dynamo-sglang linker: prefill processes and decode store services mount 190 GiB each.
  const lines = [
    ...[417298, 417295, 417230, 417177].map((tid) =>
      mooncakeMount('im-gb300-r01-c002_prefill_w0.out', tid),
    ),
    ...[417301, 417302, 417303, 417304].map((tid) =>
      mooncakeMount('im-gb300-r01-c006_prefill_w1.out', tid),
    ),
    mooncakeMount('service_store-decode-0_im-gb300-r01-c012.out', 1481040),
    mooncakeMount('service_store-decode-1_im-gb300-r01-c012.out', 2085165),
    mooncakeMount('service_store-decode-1_im-gb300-r01-c012.out', 2085165),
  ];
  const ctx = context('dynamo-sglang', 'linker');

  it('sums every mounting process once', () => {
    expect(dram(lines, ctx)).toBe(10 * 204010946560);
  });

  it('reads the glog prefix that carries the year', () => {
    // 450138 logs `I20261222` where 448742 logs `I1201`.
    const dated = lines.map((l) => ({ ...l, line: l.line.replace(/^I(?=\d{4} )/, 'I2026') }));
    expect(dated[0].line).toStartWith('I2026');
    expect(dram(dated, ctx)).toBe(10 * 204010946560);
  });

  it('fails closed when a prefill worker lost a mount', () => {
    expect(
      dram(
        lines.filter((l) => !l.line.includes(' 417304 ')),
        ctx,
      ),
    ).toBeNull();
  });
});

describe('tiers', () => {
  it('leaves NVMe points unread', () => {
    // 448242, mi355x vllm umbp, embedded single-node server.
    const file = 'srt-single-node-logs/logs/service_umbp-server.out';
    const lines = [
      {
        file,
        line: '[2026-11-16 13:30:01.000] [695174] [umbp] [info] [DistributedClient] initialized \u2014 node_id=embedded-mia1-p01-g50-695174-0 node_address=127.0.0.1 master= medium=[DRAM pool=428199MB]',
      },
      umbpTier(file, 695174, 448999981056, 1),
    ];
    const ctx = context('vllm', 'umbp', false);
    expect(nativeOffloadParser.parse(lines, ctx)).toEqual({
      dramBytes: 448999981056,
      nvmeBytes: null,
    });
    expect(
      nativeOffloadParser.parse(lines, { ...ctx, tiers: new Set(['dram', 'nvme']) }),
    ).toBeNull();
  });
});
