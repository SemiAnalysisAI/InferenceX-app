import { describe, expect, it } from 'bun:test';

import type { PoolContext, PoolLogLine } from './types.js';
import { vllmOffloadParser } from './vllm.js';

const GIB = 2 ** 30;
const MIB = 2 ** 20;

const context = (
  backend: string,
  tiers: ('dram' | 'nvme')[] = ['dram'],
  disagg = false,
): PoolContext => ({
  framework: 'vllm',
  backend,
  disagg,
  tiers: new Set(tiers),
});
const at = (file: string, ...lines: string[]): PoolLogLine[] =>
  lines.map((line) => ({ file, line }));
const ansi = (stamp: string, message: string) =>
  `\u001B[32;20m[${stamp}] LMCache INFO:\u001B[0m ${message} \u001B[3m(lazy_memory_allocator.py:328:lmcache.v1.memory_allocators.lazy_memory_allocator)\u001B[0m`;

// Point 443600, b200 vllm TP4, srt-slurm keeps the worker log twice.
const b200 = (file: string) =>
  at(
    file,
    '(Worker_TP0 pid=3070250) INFO 09-28 20:40:35 [worker.py:213] SimpleCPUOffloadWorker [CPU]: 118 tensors, 92234 CPU blocks (251.92 GB)',
    '(Worker_TP1 pid=3070483) INFO 09-28 20:40:35 [worker.py:213] SimpleCPUOffloadWorker [CPU]: 118 tensors, 92234 CPU blocks (251.92 GB)',
    '(Worker_TP3 pid=3070902) INFO 09-28 20:40:35 [worker.py:213] SimpleCPUOffloadWorker [CPU]: 118 tensors, 92234 CPU blocks (251.92 GB)',
    '(Worker_TP2 pid=3070691) INFO 09-28 20:40:35 [worker.py:213] SimpleCPUOffloadWorker [CPU]: 118 tensors, 92234 CPU blocks (251.92 GB)',
    '(EngineCore pid=3069997) INFO 09-28 20:42:50 [simple_cpu_offload_connector.py:149] SimpleCPUOffloadConnector: role=SCHEDULER, per_rank=251.92 GB, world_size=4, mode=lazy, backend=cpu, disk=none',
  );

// Point 444941, dynamo-vllm disagg, six prefill workers with two DP engines each and the same process tags.
const prefill = (file: string, pids: [number, number, number, number]) =>
  at(
    file,
    `(Worker_DP1_EP1 pid=${pids[0]}) INFO 10-14 02:15:02 [worker.py:213] SimpleCPUOffloadWorker [CPU]: 1 tensors, 655360 CPU blocks (70.00 GB)`,
    `(Worker_DP0_EP0 pid=${pids[1]}) INFO 10-14 02:15:02 [worker.py:213] SimpleCPUOffloadWorker [CPU]: 1 tensors, 655360 CPU blocks (70.00 GB)`,
    `(EngineCore_DP1 pid=${pids[2]}) INFO 10-14 02:20:24 [simple_cpu_offload_connector.py:153] SimpleCPUOffloadConnector: role=SCHEDULER, per_rank=70.00 GB, world_size=1, mode=lazy, backend=cpu, disk=none`,
    `(EngineCore_DP0 pid=${pids[3]}) INFO 10-14 02:20:24 [simple_cpu_offload_connector.py:153] SimpleCPUOffloadConnector: role=SCHEDULER, per_rank=70.00 GB, world_size=1, mode=lazy, backend=cpu, disk=none`,
  );

// Point 438902, the older worker line, DP4 x TP4 across four nodes. Two nodes kept for brevity.
const oldFormat = (node: string, dp: number) =>
  at(
    `watchtower-navy-${node}_agg_w0.out`,
    `(EngineCore_DP${dp} pid=2683001) INFO 08-03 16:50:42 [simple_cpu_offload_connector.py:89] SimpleCPUOffloadConnector: role=SCHEDULER, per_rank=128.00 GB, world_size=4, mode=eager`,
    ...[0, 1, 2, 3].map(
      (tp) =>
        `(Worker_DP${dp}_TP${tp}_EP${dp * 4 + tp} pid=${2684684 + tp}) INFO 08-03 16:51:42 [worker.py:148] SimpleCPUOffloadWorker: 29 unique GPU KV tensors, allocating 2794 CPU blocks (127.96 GB)`,
    ),
  );

// Point 446715 stores the same ATOM TP4 deployment run twice, on g15 and on g31.
const atomRun = (host: string, stamp: string, ranks: number[]) => {
  const file = `srt-single-node-logs/logs/mia1-p01-${host}_agg_w0.out`;
  return ranks.flatMap((rank) =>
    at(
      file,
      `\u001B[32;20m[${stamp}] LMCache INFO:\u001B[0m Creating LMCacheEngine instance atom-offload-dp0-${rank} \u001B[3m(cache_engine.py:2138:lmcache.v1.cache_engine)\u001B[0m`,
      `\u001B[32;20m[${stamp}] LMCache INFO:\u001B[0m Creating LMCacheEngine with config: {'chunk_size': 256, 'local_cpu': True, 'max_local_cpu_size': 256.0, 'local_cpu_use_hugepages': False, 'reserve_local_cpu_size': 0.0, 'local_disk': None, 'local_disk_path_sharding': 'by_gpu', 'max_local_disk_size': 0.0, 'remote_url': None, 'remote_serde': 'naive', 'use_layerwise': False, 'extra_config': None}`,
    ),
  );
};

describe('vLLM SimpleCPUOffload pools', () => {
  it('sums every TP rank once, reading vLLM GB as GiB, across duplicate log copies', () => {
    const lines = [
      ...b200('srt-single-node-logs/logs/im-b200-c006_agg_w0.out'),
      ...b200('srt-single-node-logs/im-b200-c006_agg_w0.out'),
      // Point 446280 prints the pinned pool a second time once populated.
      ...at(
        'srt-single-node-logs/logs/im-b200-c006_agg_w0.out',
        '(Worker_TP0 pid=3070250) INFO 10-23 15:06:52 [worker.py:305] SimpleCPUOffloadWorker [CPU]: 251.92 GiB on 4 KiB pages for cuda:0, NUMA node 0; populate 75.65s, pin 21.37s',
      ),
    ];
    expect(vllmOffloadParser.parse(lines, context('vllm-simple'))).toEqual({
      dramBytes: 4 * Math.round(251.92 * GIB),
      nvmeBytes: null,
    });
  });

  it('keeps DP engines of different disagg workers apart even when their process tags repeat (#444941)', () => {
    const lines = [
      ...prefill('im-gb300-r03-c002_prefill_w0.out', [2779642, 2779638, 2776430, 2776425]),
      ...prefill('im-gb300-r03-c002_prefill_w1.out', [2749569, 2749565, 2748635, 2748633]),
      ...prefill('im-gb300-r03-c010_prefill_w2.out', [2839397, 2839394, 2838456, 2838454]),
    ];
    expect(vllmOffloadParser.parse(lines, context('vllm-simple', ['dram'], true))?.dramBytes).toBe(
      6 * 70 * GIB,
    );
  });

  it('adds per-rank pools that differ across PP stages and nodes instead of scaling one (#448905)', () => {
    const lines = [
      ...at(
        'watchtower-navy-cn01_prefill_w0.out',
        '(EngineCore pid=2040042) INFO 12-04 06:51:05 [simple_cpu_offload_connector.py:185] SimpleCPUOffloadConnector: role=SCHEDULER, per_rank=178.50 GB, world_size=16, mode=eager, backend=cpu, disk=none',
      ),
      ...[0, 1, 2, 3, 4, 5, 6, 7].flatMap((tp) =>
        at(
          `watchtower-navy-cn0${tp < 4 ? 1 : 2}_prefill_w0.out`,
          `(Worker_PP0_TP${tp}_DCP${tp}_EP${tp} pid=${2040711 + tp}) INFO 12-04 06:50:53 [worker.py:236] SimpleCPUOffloadWorker [CPU]: 1 tensors, 17835 CPU blocks (171.75 GB)`,
        ),
      ),
      ...[0, 1, 2, 3, 4, 5, 6, 7].flatMap((tp) =>
        at(
          `watchtower-navy-cn0${tp < 4 ? 3 : 4}_prefill_w0.out`,
          `(Worker_PP1_TP${tp}_DCP${tp}_EP${tp} pid=${1180411 + tp}) INFO 12-04 06:50:53 [worker.py:236] SimpleCPUOffloadWorker [CPU]: 1 tensors, 17835 CPU blocks (178.49 GB)`,
        ),
      ),
    ];
    expect(vllmOffloadParser.parse(lines, context('vllm-simple', ['dram'], true))?.dramBytes).toBe(
      8 * Math.round(171.75 * GIB) + 8 * Math.round(178.49 * GIB),
    );
  });

  it('reads the older worker line and every DP engine on its own node', () => {
    const lines = [...oldFormat('cn08', 0), ...oldFormat('cn10', 1)];
    expect(vllmOffloadParser.parse(lines, context('vllm-simple'))?.dramBytes).toBe(
      8 * Math.round(127.96 * GIB),
    );
  });

  it('fails closed when a rank of an engine left no allocation line', () => {
    const lines = [...oldFormat('cn08', 0), ...oldFormat('cn10', 1)].filter(
      ({ line }) => !line.startsWith('(Worker_DP1_TP2_'),
    );
    expect(vllmOffloadParser.parse(lines, context('vllm-simple'))).toBeNull();
  });

  it('fails closed when one rank logs two different pools', () => {
    const lines = [
      ...b200('srt-single-node-logs/logs/im-b200-c006_agg_w0.out'),
      ...at(
        'srt-single-node-logs/logs/im-b200-c006_agg_w0.out',
        '(Worker_TP1 pid=3170483) INFO 09-28 21:40:35 [worker.py:213] SimpleCPUOffloadWorker [CPU]: 118 tensors, 46117 CPU blocks (125.96 GB)',
      ),
    ];
    expect(vllmOffloadParser.parse(lines, context('vllm-simple'))).toBeNull();
  });

  it('cannot size an NVMe tier from a CPU-only pool', () => {
    const lines = b200('srt-single-node-logs/logs/im-b200-c006_agg_w0.out');
    expect(vllmOffloadParser.parse(lines, context('vllm-simple', ['dram', 'nvme']))).toBeNull();
  });
});

describe('LMCache pools', () => {
  it('takes the multiprocess server pool final size in MiB (#441045)', () => {
    const lines = at(
      'results/lmcache_server.log',
      ansi(
        '2026-09-03 15:48:38,623',
        'LazyMemoryAllocator: Expanded 10240 MB pinned memory, now total is 20480 MB / 1842176 MB (1.1%)',
      ),
      ansi(
        '2026-09-03 15:48:43,016',
        'LazyMemoryAllocator: Expanded 10240 MB pinned memory, now total is 30720 MB / 1842176 MB (1.7%)',
      ),
    );
    expect(vllmOffloadParser.parse(lines, context('lmcache'))).toEqual({
      dramBytes: 1799 * GIB,
      nvmeBytes: null,
    });
  });

  it('adds one pool per LMCache server process (#439561)', () => {
    const lines = [0, 1, 2, 3].flatMap((server) =>
      at(
        `results/lmcache_server_${server}.log`,
        ansi(
          '2026-08-12 03:23:22,739',
          'LazyMemoryAllocator: Expanded 10240 MB pinned memory, now total is 20480 MB / 75776 MB (27.0%)',
        ),
        ansi(
          '2026-08-12 03:23:23,936',
          'LazyMemoryAllocator: Expanded 10240 MB pinned memory, now total is 30720 MB / 75776 MB (40.5%)',
        ),
      ),
    );
    expect(vllmOffloadParser.parse(lines, context('lmcache'))?.dramBytes).toBe(4 * 75776 * MIB);
  });

  it('counts each in-process engine once when a rerun of the deployment is stored alongside', () => {
    const lines = [
      ...atomRun('g15', '2026-10-22 15:31:16,775', [1, 2, 3, 0]),
      ...atomRun('g31', '2026-10-25 16:02:22,757', [3, 1, 0, 2]),
    ];
    expect(vllmOffloadParser.parse(lines, { ...context('lmcache'), framework: 'atom' })).toEqual({
      dramBytes: 4 * 256 * GIB,
      nvmeBytes: null,
    });
  });

  it('fails closed when engine configs cannot be matched to engine instances', () => {
    const lines = atomRun('g15', '2026-10-22 15:31:16,775', [0, 1, 2, 3]).filter(
      ({ line }) => !line.includes('instance atom-offload-dp0-3'),
    );
    expect(vllmOffloadParser.parse(lines, context('lmcache'))).toBeNull();
  });
});

describe('backends without engine logs', () => {
  it('returns null for vllm-native and raiden points that stored only the benchmark log', () => {
    expect(vllmOffloadParser.parse([], context('vllm-native', ['dram', 'nvme']))).toBeNull();
    expect(vllmOffloadParser.parse([], context('raiden'))).toBeNull();
  });
});
