import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { expect, it, spyOn } from 'bun:test';

import { migratedPglite, pgliteDriverSql } from '../../lib/test-pglite';
import { listServerLogFilePaths } from '../server-log-artifacts';
import { recordLoggedOffloadPools } from './ingest';

const UMBP_SERVER = [
  "[2026-12-09 15:21:34.702] [3840103] [umbp] [info] [UMBP] embedded deployment: node_id='umbp-server-mia1-p01-g16-3840103' DRAM=61035 MiB page=64 KiB (no master)",
  '[2026-12-09 15:21:34.704] [3840103] [umbp] [info] [MakeFileSsdBackend] shard 0 dir=/umbp-ssd/s0 capacity=750000000000B',
  '[2026-12-09 15:21:34.704] [3840103] [umbp] [info] [MakeFileSsdBackend] shard 1 dir=/umbp-ssd/s1 capacity=750000000000B',
  '[2026-12-09 15:21:38.849] [3840103] [umbp] [info] [PageBackend] Init tier=2 source=HostPageMemorySource loc=1 device=-1 buffers=1 total_bytes=63999967232',
].join('\n');

it('replaces declared pools with the reserved ones and keeps them when the logs do not say', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'offload-pools-'));
  fs.writeFileSync(path.join(root, 'service_umbp-server.out'), UMBP_SERVER);
  const warn = spyOn(console, 'warn').mockImplementation(() => {});
  const db = await migratedPglite();
  const sql = await pgliteDriverSql(db);
  try {
    await db.exec(`
      insert into workflow_runs (id, github_run_id, name, created_at, date)
      values (1, 99, 'Sweep', now(), current_date);
      insert into configs (id, hardware, framework, model, precision, spec_method,
        disagg, prefill_tp, decode_tp, prefill_num_workers, decode_num_workers, num_prefill_gpu, num_decode_gpu)
      values (1, 'mi355x', 'vllm', 'dsr1', 'fp4', 'none', false, 4, 4, 0, 0, 4, 4);
      insert into benchmark_results (id, workflow_run_id, config_id, benchmark_type, date, conc, metrics)
      values
        (11, 1, 1, 'agentic_traces', current_date, 1, '{"kv_offloading":"dram-nvme","kv_offload_backend":"umbp","kv_offload_dram_gb":500,"kv_offload_nvme_gb":1500,"tput":7}'),
        (12, 1, 1, 'agentic_traces', current_date, 2, '{"kv_offloading":"dram-nvme","kv_offload_backend":"umbp"}'),
        (13, 1, 1, 'agentic_traces', current_date, 3, '{"kv_offloading":"dram","kv_offload_backend":"vllm-simple","kv_offload_dram_gb":500}'),
        (14, 1, 1, 'agentic_traces', current_date, 4, '{"kv_offloading":"dram","kv_offload_backend":"raiden","kv_offload_dram_gb":500}'),
        (15, 1, 1, 'agentic_traces', current_date, 5, '{"kv_offloading":"none"}');
    `);
    await recordLoggedOffloadPools(sql, [11, 12, 13, 14, 15], listServerLogFilePaths(root));

    const { rows } = await db.query<{ id: number; metrics: Record<string, unknown> }>(
      'select id::int as id, metrics from benchmark_results order by id',
    );
    const reserved = { kv_offload_dram_gb: 64, kv_offload_nvme_gb: 1500 };
    expect(rows.map((row) => row.metrics)).toEqual([
      { kv_offloading: 'dram-nvme', kv_offload_backend: 'umbp', tput: 7, ...reserved },
      { kv_offloading: 'dram-nvme', kv_offload_backend: 'umbp', ...reserved },
      { kv_offloading: 'dram', kv_offload_backend: 'vllm-simple', kv_offload_dram_gb: 500 },
      { kv_offloading: 'dram', kv_offload_backend: 'raiden', kv_offload_dram_gb: 500 },
      { kv_offloading: 'none' },
    ]);
    const warnings = warn.mock.calls.map(([message]) => String(message));
    expect(warnings.filter((message) => message.includes('declares'))).toEqual([
      expect.stringContaining(
        'kv_offload_dram_gb of point 11: recipe declares 500, engine reserved 64',
      ),
    ]);
  } finally {
    warn.mockRestore();
    await sql.end();
    await db.close();
    fs.rmSync(root, { recursive: true, force: true });
  }
}, 30_000);
