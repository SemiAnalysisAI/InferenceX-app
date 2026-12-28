import { describe, expect, it } from 'bun:test';

import { mooncakeParser } from './mooncake';
import type { PoolContext, PoolLogLine } from './types';

const DRAM: PoolContext = {
  framework: 'dynamo-vllm',
  backend: 'mooncake',
  disagg: true,
  tiers: new Set(['dram']),
};
const GIB = 2 ** 30;

const inFile = (file: string, lines: readonly string[]): PoolLogLine[] =>
  lines.map((line) => ({ file, line }));

/** One client's whole-segment mount, as real_client.cpp prints it. */
const mount = (prefix: string, thread: number, bytes: number) =>
  `${prefix} ${thread} real_client.cpp:1472] Mounting segment: ${bytes} bytes, ${bytes} of ${bytes}`;

/** A master metrics line, trimmed after the client count. */
const master = (prefix: string, capacity: string, clients: number) =>
  `${prefix} master_admin_service.cpp:315] Master Admin Metrics: role=leader, state=serving, service_ready=true, master={Mem Storage: 0 B / ${capacity} (0.0%) | NVMe-oF SSD: 0 B / 0 B | SSD Storage: 0 B / 0 B | Keys: 0 (soft-pinned: 0) | Clients: ${clients} |`;

/** A TRT-LLM host donor registration, its JSON trimmed to the fields the parser reads. */
const donor = (stamp: string, rank: number, json: string) =>
  `[12/02/2026-${stamp}] [TRT-LLM] [I] [_torch][RANK ${rank}] STORE_HOST_DONOR_REGISTERED ${json}`;

describe('mooncakeParser', () => {
  // Point 448847, b300 dynamo-vllm. Workers mount nothing and two standalone stores, one per NUMA
  // node, mount 1039 GiB each in three chunks. The master settles at 2.03 TB.
  const B300_STORES = [
    ...inFile('service_mooncake-store-numa0.out', [
      'I20261203 00:57:29.345335 927017 real_client.cpp:1479] Mounting segment: 371883769856 bytes, 371883769856 of 1115617755136',
      'I20261203 00:57:36.369277 927017 real_client.cpp:1479] Mounting segment: 371866992640 bytes, 743750762496 of 1115617755136',
      'I20261203 00:57:44.558447 927017 real_client.cpp:1479] Mounting segment: 371866992640 bytes, 1115617755136 of 1115617755136',
    ]),
    ...inFile('service_mooncake-store-numa1.out', [
      'I20261203 00:58:07.395896 927833 real_client.cpp:1479] Mounting segment: 371883769856 bytes, 371883769856 of 1115617755136',
      'I20261203 00:58:14.367501 927833 real_client.cpp:1479] Mounting segment: 371866992640 bytes, 743750762496 of 1115617755136',
      'I20261203 00:58:22.418861 927833 real_client.cpp:1479] Mounting segment: 371866992640 bytes, 1115617755136 of 1115617755136',
    ]),
    ...inFile('service_mooncake-master.out', [
      master('I20261203 00:57:15.971783 926953', '0 B', 0),
      master('I20261203 00:57:45.972384 926953', '692.67 GB', 1),
      master('I20261203 00:58:35.973971 926953', '2.03 TB', 2),
    ]),
  ];

  it('counts each chunked store client once, at the total it announced', () => {
    expect(mooncakeParser.parse(B300_STORES, DRAM)).toEqual({
      dramBytes: 2 * 1115617755136,
      nvmeBytes: null,
    });
  });

  it('fails when a chunked client stops short of its total', () => {
    expect(
      mooncakeParser.parse(
        B300_STORES.filter((_, index) => index !== 5),
        DRAM,
      ),
    ).toBeNull();
  });

  // Point 447915, gb300 dynamo-vllm 1P4D. Every rank mounts 180 GiB of DRAM and each prefill rank
  // also mounts 118 GiB of its GPU memory, which the master counts in its 3.98 TB.
  const SEGMENT_180 = 193273528320;
  const GB300_DISAGG = [
    ...inFile('im-gb300-r01-c001_prefill_w0.out', [
      ...[3701815, 3701816, 3701812, 3701813].map((thread) =>
        mount('I20261110 12:42:15.296928', thread, SEGMENT_180),
      ),
      '(Worker_DP2_EP2 pid=3701815) INFO 11-10 12:42:23 [worker.py:1437] Mounted 118 GiB HBM segment.',
      '(Worker_DP3_EP3 pid=3701816) INFO 11-10 12:42:23 [worker.py:1437] Mounted 118 GiB HBM segment.',
      '(Worker_DP1_EP1 pid=3701812) INFO 11-10 12:42:23 [worker.py:1437] Mounted 118 GiB HBM segment.',
      '(Worker_DP0_EP0 pid=3701813) INFO 11-10 12:42:24 [worker.py:1437] Mounted 118 GiB HBM segment.',
    ]),
    ...(
      [
        ['im-gb300-r01-c002_decode_w0.out', [3671212, 3671213, 3671210, 3671211]],
        ['im-gb300-r01-c004_decode_w0.out', [1230988, 1230989, 1230991, 1230990]],
        ['im-gb300-r01-c005_decode_w0.out', [2935920, 2935921, 2935919, 2935918]],
        ['im-gb300-r01-c006_decode_w0.out', [3373184, 3373185, 3373187, 3373186]],
      ] as const
    ).flatMap(([file, threads]) =>
      inFile(
        file,
        threads.map((thread) => mount('I20261110 12:38:55.630955', thread, SEGMENT_180)),
      ),
    ),
    ...inFile('service_mooncake-master.out', [
      master('I20261110 12:30:04.157132 3450808', '0 B', 0),
      master('I20261110 12:39:14.170270 3450808', '2.81 TB', 16),
      master('I20261110 12:42:24.175640 3450808', '3.98 TB', 20),
      master('I20261110 14:03:44.330828 3450808', '2.64 TB', 20),
    ]),
  ];

  it('sums every rank of every worker and leaves GPU segments out of DRAM', () => {
    expect(mooncakeParser.parse(GB300_DISAGG, DRAM)?.dramBytes).toBe(20 * SEGMENT_180);
  });

  it('fails when the master holds capacity no stored client accounts for', () => {
    const withoutHbm = GB300_DISAGG.filter(({ line }) => !line.includes('HBM segment'));
    expect(mooncakeParser.parse(withoutHbm, DRAM)).toBeNull();
  });

  // Point 443258, h200 vllm single node. Eight TP ranks mount 87 GiB each (Mooncake reads "87GB"
  // as GiB, 93415538688 bytes). srt-slurm bundles can hold the worker log twice.
  const H200_THREADS = [753145, 753149, 753148, 753150, 753144, 753143, 753147, 753146];
  const h200Worker = H200_THREADS.map((thread) =>
    mount('I0928 00:15:25.500816', thread, 93415538688).replace('1472]', '795]'),
  );
  const H200_MASTER = inFile('srt-single-node-logs/logs/service_mooncake-master.out', [
    master('I0928 00:08:12.636288 749257', '0 B', 0),
    master('I0928 00:15:42.648671 749257', '348.00 GB', 4),
    master('I0928 00:15:52.648880 749257', '696.00 GB', 8),
  ]);

  it('reads a copied log and repeated lines once', () => {
    const lines = [
      ...inFile('srt-single-node-logs/logs/worker-11_agg_w0.out', [...h200Worker, h200Worker[0]]),
      ...inFile('srt-single-node-logs/worker-11_agg_w0.out', h200Worker),
      ...H200_MASTER,
    ];
    expect(
      mooncakeParser.parse(lines, { ...DRAM, framework: 'vllm', disagg: false })?.dramBytes,
    ).toBe(8 * 87 * GIB);
  });

  // Point 443251, h100 vllm. The bundle keeps the worker log of an earlier attempt on another node
  // (23:55, before this master started) next to the real one, and the master saw only 8 clients.
  it('fails on stale worker logs from another attempt', () => {
    const segment = 127775277056;
    const lines = [
      ...inFile(
        'srt-single-node-logs/logs/hpc-gpu-1-1_agg_w0.out',
        [128709, 128714, 128715, 128712, 128708, 128713, 128711, 128710].map((thread) =>
          mount('I0927 00:17:43.136287', thread, segment),
        ),
      ),
      ...inFile(
        'srt-single-node-logs/logs/hpc-gpu-1-7_agg_w0.out',
        [11121, 11122, 11123, 11116, 11119, 11118, 11117, 11120].map((thread) =>
          mount('I0926 23:55:21.464102', thread, segment),
        ),
      ),
      ...inFile('srt-single-node-logs/logs/service_mooncake-master.out', [
        master('I0927 00:19:06.483559 123326', '119.00 GB', 1),
        master('I0927 00:19:16.483906 123326', '952.00 GB', 8),
      ]),
    ];
    expect(mooncakeParser.parse(lines, { ...DRAM, framework: 'vllm', disagg: false })).toBeNull();
  });

  // Point 449010, gb300 dynamo-trt. Workers start with no segment, then host donors lend memory
  // through each rank's existing client, which prints no mount line. The master settles at 3.05 TB.
  const GB300_DONORS = [
    ...inFile('im-gb300-r03-c001_prefill_w0.out', [
      donor(
        '06:56:15',
        2,
        '{"bytes": 0, "client": "new", "gib": 0.0, "host": "im-gb300-r03-c001.gb300.internal", "local_rank": 2, "phase": "startup", "pid": 3586304, "segment": "10.3.10.57:13673", "segment_ids": []}',
      ),
      donor(
        '07:34:17',
        2,
        '{"bytes": 304942678016, "client": "same", "gib": 284.0, "host": "im-gb300-r03-c001.gb300.internal", "local_rank": 2, "phase": "late_auto1", "pid": 3586304, "segment": "10.3.10.57:13673", "segment_ids": ["6216133103503221739-16811531893474326657"]}',
      ),
      donor(
        '07:34:19',
        0,
        '{"bytes": 303868936192, "client": "same", "gib": 283.0, "host": "im-gb300-r03-c001.gb300.internal", "local_rank": 0, "phase": "late_auto1", "pid": 3586378, "segment": "10.3.10.57:12763", "segment_ids": ["8308254657113758828-13583261105066310273"]}',
      ),
    ]),
    ...inFile('im-gb300-r03-c003_decode_w0.out', [
      donor(
        '07:29:31',
        4,
        '{"bytes": 343597383680, "client": "same", "gib": 320.0, "host": "im-gb300-r03-c004.gb300.internal", "local_rank": 0, "phase": "late_auto1", "pid": 3990457, "segment": "10.3.10.60:13513", "segment_ids": ["13135873281917164892-9668353689133497744"]}',
      ),
      donor(
        '07:29:32',
        2,
        '{"bytes": 343597383680, "client": "same", "gib": 320.0, "host": "im-gb300-r03-c003.gb300.internal", "local_rank": 2, "phase": "late_auto1", "pid": 3318827, "segment": "10.3.10.59:12492", "segment_ids": ["17602732830789726312-12338989794705057678"]}',
      ),
      donor(
        '07:29:35',
        6,
        '{"bytes": 343597383680, "client": "same", "gib": 320.0, "host": "im-gb300-r03-c004.gb300.internal", "local_rank": 2, "phase": "late_auto1", "pid": 3990469, "segment": "10.3.10.60:13035", "segment_ids": ["14216003112387402268-10422159388697614523"]}',
      ),
      donor(
        '07:29:36',
        0,
        '{"bytes": 343597383680, "client": "same", "gib": 320.0, "host": "im-gb300-r03-c003.gb300.internal", "local_rank": 0, "phase": "late_auto1", "pid": 3318832, "segment": "10.3.10.59:13028", "segment_ids": ["12127299749969613743-14335809547222282386"]}',
      ),
    ]),
    ...inFile('im-gb300-r03-c005_decode_w1.out', [
      donor(
        '07:29:18',
        0,
        '{"bytes": 343597383680, "client": "same", "gib": 320.0, "host": "im-gb300-r03-c005.gb300.internal", "local_rank": 0, "phase": "late_auto1", "pid": 1276884, "segment": "10.3.10.61:13447", "segment_ids": ["2182444312111611471-15466721992813651869"]}',
      ),
      donor(
        '07:29:22',
        2,
        '{"bytes": 343597383680, "client": "same", "gib": 320.0, "host": "im-gb300-r03-c005.gb300.internal", "local_rank": 2, "phase": "late_auto1", "pid": 1276879, "segment": "10.3.10.61:13749", "segment_ids": ["12268277190395859501-17308839072534926509"]}',
      ),
      donor(
        '07:29:24',
        6,
        '{"bytes": 343597383680, "client": "same", "gib": 320.0, "host": "im-gb300-r03-c006.gb300.internal", "local_rank": 2, "phase": "late_auto1", "pid": 167084, "segment": "10.3.10.62:13060", "segment_ids": ["11476551847789156535-17348423754902602165"]}',
      ),
      donor(
        '07:29:31',
        4,
        '{"bytes": 343597383680, "client": "same", "gib": 320.0, "host": "im-gb300-r03-c006.gb300.internal", "local_rank": 0, "phase": "late_auto1", "pid": 167098, "segment": "10.3.10.62:12922", "segment_ids": ["1029621757586102839-17157059452541127603"]}',
      ),
    ]),
    ...inFile('service_mooncake-master.out', [
      master('I1202 06:55:00.367533 3573258', '0 B', 0),
      master('I1202 07:29:40.434404 3573258', '2.50 TB', 8),
      master('I1202 07:34:20.441543 3573258', '3.05 TB', 10),
    ]),
  ];

  it('counts memory TRT-LLM donors lend through an existing client', () => {
    expect(
      mooncakeParser.parse(GB300_DONORS, { ...DRAM, framework: 'dynamo-trt' })?.dramBytes,
    ).toBe(304942678016 + 303868936192 + 8 * 343597383680);
  });

  // Point 439641, h200 vllm. Only the master log and mooncake_config.json were stored.
  const H200_MASTER_ONLY = [
    ...inFile('results/mooncake_config.json', [
      '  "global_segment_size": "87GB",',
      '  "local_buffer_size": "4GB",',
    ]),
    ...inFile('results/mooncake_master.log', [
      master('I0812 04:00:09.663959 700642', '0 B', 0),
      master('I0812 04:13:29.687839 700642', '174.00 GB', 2),
      master('I0812 04:13:39.688087 700642', '696.00 GB', 8),
    ]),
  ];

  it('splits a master-only plateau into whole configured segments, in GiB', () => {
    expect(
      mooncakeParser.parse(H200_MASTER_ONLY, { ...DRAM, framework: 'vllm', disagg: false })
        ?.dramBytes,
    ).toBe(8 * 87 * GIB);
  });

  // Point 439933, b300 vllm. The master printed 2.20 TB and nothing gives the segment size.
  it('fails when a master-only plateau cannot be split into segments', () => {
    const lines = inFile('results/mooncake_master.log', [
      master('I0815 15:53:16.261495 1663686', '0 B', 0),
      master('I0815 15:57:46.267136 1663686', '2.20 TB', 8),
    ]);
    expect(mooncakeParser.parse(lines, { ...DRAM, framework: 'vllm', disagg: false })).toBeNull();
  });

  // Point 448639, gb300 dynamo-sglang. Two PP2 prefill workers keep HiCache L2 host pools and use
  // Mooncake as L3 through standalone stores, 8 x 140 GiB for decode plus 80 and 100 GiB for prefill.
  it('adds SGLang HiCache host pools to the store segments', () => {
    const prefill = (file: string, pids: readonly [number, number]) =>
      inFile(file, [
        "[2026-11-26 06:12:20] server_args={'tp_size': 1, 'pp_size': 2, 'dp_size': 1, 'nnodes': 1, 'node_rank': 0, 'enable_dp_attention': False}",
        `[2026-11-26 06:20:51 PP0 PID${pids[0]}] Allocating kv hierarchical KV host pool: 9589696 tokens, 78.56 GB host memory.`,
        `[2026-11-26 06:20:51 PP1 PID${pids[1]}] Allocating kv hierarchical KV host pool: 9589696 tokens, 78.56 GB host memory, packed MTP KV layers: target_layers=7, draft_layers=1, total_layers=8.`,
        `[2026-11-26 06:21:33 PP0 PID${pids[0]}] Allocating 21.47 GB host memory for hierarchical Mamba cache (412 state slots, layout=page_first).`,
        `[2026-11-26 06:21:33 PP1 PID${pids[1]}] Allocating 18.78 GB host memory for hierarchical Mamba cache (412 state slots, layout=page_first).`,
        `[2026-11-26 06:21:41 PP0 PID${pids[0]}] Tree cache initialized: source=default impl=UnifiedRadixCache hybrid_swa=False hybrid_ssm=True hicache_attached=True`,
        `[2026-11-26 06:21:41 PP1 PID${pids[1]}] Tree cache initialized: source=default impl=UnifiedRadixCache hybrid_swa=False hybrid_ssm=True hicache_attached=True`,
      ]);
    const decodeStores = (
      [
        ['service_store-decode-0_im-gb300-r03-c008.out', 2756766],
        ['service_store-decode-0_im-gb300-r03-c009.out', 3773282],
        ['service_store-decode-1_im-gb300-r03-c008.out', 2756771],
        ['service_store-decode-1_im-gb300-r03-c009.out', 3773472],
        ['service_store-decode-2_im-gb300-r03-c008.out', 2756776],
        ['service_store-decode-2_im-gb300-r03-c009.out', 3773382],
        ['service_store-decode-3_im-gb300-r03-c008.out', 2757310],
        ['service_store-decode-3_im-gb300-r03-c009.out', 3773858],
      ] as const
    ).flatMap(([file, thread]) =>
      inFile(file, [mount('I1126 06:13:39.566874', thread, 150323855360)]),
    );
    const lines = [
      ...prefill('im-gb300-r03-c007_prefill_w0.out', [178270, 178272]),
      ...prefill('im-gb300-r03-c007_prefill_w1.out', [175071, 175080]),
      ...decodeStores,
      ...inFile('service_store-prefill-0.out', [
        mount('I1126 06:11:47.318420', 162640, 85899345920),
      ]),
      ...inFile('service_store-prefill-1.out', [
        mount('I1126 06:11:47.245301', 162927, 107374182400),
      ]),
      ...inFile('service_mooncake-master.out', [
        master('I1126 06:11:49.765209 162447', '180.00 GB', 2),
        master('I1126 06:13:49.768129 162447', '1.27 TB', 10),
      ]),
    ];
    const l2 = 2 * (78.56e9 + 78.56e9 + 21.47e9 + 18.78e9);
    expect(mooncakeParser.parse(lines, { ...DRAM, framework: 'dynamo-sglang' })?.dramBytes).toBe(
      Math.round(1300 * GIB + l2),
    );
  });
});
