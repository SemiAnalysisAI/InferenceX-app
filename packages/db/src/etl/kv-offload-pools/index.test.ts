import { describe, expect, it } from 'bun:test';

import { poolParserFor } from './index';
import type { PoolContext, PoolLogLine } from './types';

const context: PoolContext = {
  framework: 'dynamo-sglang',
  backend: 'hicache',
  disagg: true,
  tiers: new Set(['dram']),
};

// 449832, gb300 dynamo-sglang: prefill L2 pools plus Mooncake store services (trimmed).
const worker = 'im-gb300-r03-c001_prefill_w0.out';
const serverArgs = (storage: string): PoolLogLine => ({
  file: worker,
  line: `[2026-12-17 10:02:11] server_args={'tp_size': 2, 'pp_size': 1, 'dp_size': 1, 'nnodes': 1, 'node_rank': 0, 'enable_dp_attention': False, 'hicache_storage_backend': ${storage}}`,
});
const pools: PoolLogLine[] = [0, 1].flatMap((rank) => [
  {
    file: worker,
    line: `[2026-12-17 10:12:02 TP${rank}] Allocating kv hierarchical KV host pool: 17361152 tokens, 100.00 GB host memory.`,
  },
  {
    file: worker,
    line: `[2026-12-17 10:12:13 TP${rank}] Tree cache initialized: source=default impl=UnifiedRadixCache hybrid_swa=False hybrid_ssm=False hicache_attached=True`,
  },
]);
const store = (name: string, bytes: number): PoolLogLine => ({
  file: `service_store-${name}.out`,
  line: `I1217 10:04:06.449553 1936995 real_client.cpp:1472] Mounting segment: ${bytes} bytes, ${bytes} of ${bytes}`,
});
const mooncake = [
  store('prefill_im-gb300-r03-c001', 550 * 2 ** 30),
  store('decode_im-gb300-r03-c004', 750 * 2 ** 30),
  {
    file: 'service_mooncake-master.out',
    line: 'I1217 10:09:06.449553 1936 master.cpp:88] Master Admin Metrics: master={Mem Storage: 0 B / 1.27 TB (0.0%) | SSD Storage: 0 B / 0 B | Keys: 0 | Clients: 2 | Requests: 0}',
  },
];

const parse = (lines: PoolLogLine[]) => poolParserFor('hicache')?.parse(lines, context) ?? null;

describe('HiCache points by L3 storage backend', () => {
  it('reads the L2 pools alone without an L3', () => {
    expect(parse([serverArgs('None'), ...pools])?.dramBytes).toBe(200e9);
  });

  it('adds the Mooncake segments of a Mooncake L3', () => {
    expect(parse([serverArgs("'mooncake'"), ...pools, ...mooncake])?.dramBytes).toBe(
      200e9 + 1300 * 2 ** 30,
    );
  });

  it('rejects an L3 whose capacity it cannot read', () => {
    // 449643, vr200 dynamo-sglang, keeps a custom L3 in the DRAM of other nodes.
    expect(parse([serverArgs("'dynamic'"), ...pools])).toBeNull();
  });
});
