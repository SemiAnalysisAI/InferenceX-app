import { expect, it } from 'bun:test';

import { migratedPglite, pgliteDriverSql } from '../../lib/test-pglite';
import { readAgentxKvCapacity } from './db';

it('reads primary and sibling worker files on the migrated schema without writing any row', async () => {
  const db = await migratedPglite();
  const sql = await pgliteDriverSql(db);
  try {
    await db.exec(`
      insert into workflow_runs (id, github_run_id, name, created_at, date)
      values (1, 99, 'Sweep', now(), current_date);
      insert into configs (id, hardware, framework, model, precision, spec_method,
        disagg, prefill_tp, decode_tp, prefill_num_workers, decode_num_workers, num_prefill_gpu, num_decode_gpu)
      values (1, 'gb300', 'dynamo-sglang', 'dsr1', 'fp8', 'none', true, 4, 4, 1, 2, 4, 8),
             (2, 'gb300', 'trt', 'dsr1', 'fp8', 'none', false, 4, 4, 0, 0, 4, 4);
      insert into server_logs (id, file_name, server_log)
      values (7, 'a_prefill_w0.out', E'ServerArgs(dp_size=2)\\n[TP0] max_total_num_tokens=150');
      insert into server_log_files (server_log_id, file_name, log_text)
      values (7, 'logs/b_decode_w0.out', E'[TP0] max_total_num_tokens=100\\n[TP1] max_total_num_tokens=100'),
             (7, 'logs/c_decode_w1.out', E'noise\\n[TP0] max_total_num_tokens=110'),
             (7, 'logs/benchmark.out', 'max_total_num_tokens=999');
      insert into benchmark_results
        (id, workflow_run_id, config_id, benchmark_type, date, conc, metrics, server_log_id)
      values (11, 1, 1, 'agentic_traces', current_date, 8, '{"kv_cache_pool_tokens":42}', 7),
             (12, 1, 1, 'agentic_traces', current_date, 16, '{}', 7),
             (13, 1, 1, 'single_turn', current_date, 8, '{}', 7),
             (14, 1, 2, 'agentic_traces', current_date, 8, '{}', null),
             (15, 1, 1, 'agentic_traces', current_date, 32, '{}', 7);
    `);
    const pools = await sql.begin('read only', (tx) =>
      readAgentxKvCapacity(tx, [11, 12, 13, 14], {
        scrapeCsv: `Endpoint,Type,Metric,max
a,gauge,trtllm_kv_cache_max_blocks,10
a,gauge,trtllm_kv_cache_tokens_per_block,64`,
      }),
    );
    const expected = {
      kv_cache_pool_tokens: 210,
      kv_cache_pool_prefill_tokens: 300,
      kv_cache_pool_decode_tokens: 210,
    };
    expect(pools).toEqual(
      new Map<number, Record<string, number>>([
        [11, expected],
        [12, expected],
        [14, { kv_cache_pool_tokens: 640 }],
      ]),
    );
    expect(await readAgentxKvCapacity(sql, [])).toEqual(new Map());
  } finally {
    await sql.end();
    await db.close();
  }
}, 30_000);
