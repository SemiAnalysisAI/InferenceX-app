import type { PGlite } from '@electric-sql/pglite';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'bun:test';

import { stubEnv, unstubAllEnvs } from '../lib/test-helpers';
import { migratedPglite, pgliteDriverSql, type PgliteSql } from '../lib/test-pglite';
import { getBenchmarkPresence } from '../queries/benchmark-presence';
import {
  bulkIngestBenchmarkRows,
  insertServerLog,
  insertServerLogFiles,
  type BenchmarkPersistenceInput,
} from './benchmark-ingest';

let db: PGlite;
let sql: PgliteSql;

beforeAll(async () => {
  db = await migratedPglite();
  sql = await pgliteDriverSql(db);
}, 30_000);

afterAll(async () => {
  await sql?.end();
  await db?.close();
});

beforeEach(async () => {
  await db.exec(`TRUNCATE workflow_runs, configs RESTART IDENTITY CASCADE;
    INSERT INTO workflow_runs (id, github_run_id, run_attempt, name, created_at, date)
    VALUES (1, 34557177019, 1, 'Run Sweep', '2026-09-11T04:00:00Z', '2026-09-11');
    INSERT INTO configs (id, model, hardware, framework, precision, spec_method, disagg,
      is_multinode, prefill_tp, prefill_ep, prefill_dp_attention, prefill_num_workers,
      decode_tp, decode_ep, decode_dp_attention, decode_num_workers,
      num_prefill_gpu, num_decode_gpu)
    VALUES (1, 'dsr1', 'b200', 'sglang', 'fp4', 'none', false, false, 8, 1, false, 0,
              8, 1, false, 0, 8, 8);`);
});

const AUDIT = {
  source: 'power_validation_a_conc48.json',
  window_start_unix: 1,
  window_end_unix: 2,
};
const LATER = {
  source: 'power_validation_b_conc48.json',
  window_start_unix: 3,
  window_end_unix: 4,
};

function row(overrides: Partial<BenchmarkPersistenceInput> = {}): BenchmarkPersistenceInput {
  return {
    configId: 1,
    benchmarkType: 'agentic_traces',
    isl: null,
    osl: null,
    conc: 48,
    offloadMode: 'off',
    image: 'img',
    recipeFingerprint: 'recipe-a',
    metrics: { power_valid: 1 },
    ...overrides,
  };
}

async function ingest(...rows: BenchmarkPersistenceInput[]) {
  await bulkIngestBenchmarkRows(sql, rows, 1, '2026-09-11');
  const stored = await db.query<{ power_audit: unknown }>(
    'SELECT power_audit FROM benchmark_results ORDER BY id',
  );
  return stored.rows.map((r) => r.power_audit);
}

describe('bulkIngestBenchmarkRows — power_audit on conflict', () => {
  it('keeps an agentic audit across a copy without one and lets a carried audit replace it', async () => {
    expect(await ingest(row({ powerAudit: AUDIT }))).toEqual([AUDIT]);
    expect(await ingest(row())).toEqual([AUDIT]);
    expect(await ingest(row({ powerAudit: LATER }))).toEqual([LATER]);
  });

  it('still clears a single-turn audit when the fresh artifact carries none', async () => {
    const singleTurn = row({ benchmarkType: 'single_turn', isl: 1024, osl: 1024 });
    expect(await ingest({ ...singleTurn, powerAudit: AUDIT })).toEqual([AUDIT]);
    expect(await ingest(singleTurn)).toEqual([null]);
  });
});

describe('bulkIngestBenchmarkRows — AgentX scrape provenance', () => {
  const corrected = {
    server_metrics_ingest_version: 1,
    server_counter_pair_verified: 1,
    total_prompt_tokens: 1000,
    total_generation_tokens: 100,
    server_gpu_cache_hit_rate: 0.6,
    server_external_cache_hit_rate: 0.1,
    server_cache_tiers_verified: 1,
  };
  const rejected = {
    server_metrics_ingest_version: 1,
    total_prompt_tokens: 2000,
    total_generation_tokens: 75,
    server_token_coverage_mismatch: 1,
    server_cache_incomplete: 1,
  };

  it('keeps a complete scrape together across rejected and partial replays', async () => {
    await ingest(row({ metrics: corrected }));
    await sql`update benchmark_results set metrics = metrics ||
      '{"server_cache_hit_rate_source":"trace_counters"}'::jsonb`;
    const replays: BenchmarkPersistenceInput['metrics'][] = [
      rejected,
      { server_metrics_ingest_version: 1, total_prompt_tokens: 995, total_generation_tokens: 98 },
      {
        server_metrics_ingest_version: 1,
        total_prompt_tokens: 800,
        server_cpu_cache_hit_rate: 0.2,
      },
      { server_metrics_ingest_version: 1, total_generation_tokens: 80, server_cache_incomplete: 1 },
    ];
    for (const metrics of replays) {
      await ingest(row({ metrics: { ...metrics, tput_per_gpu: 123 } }));
      expect(await sql`select metrics from benchmark_results`).toEqual([
        {
          metrics: {
            ...corrected,
            server_cache_hit_rate_source: 'trace_counters',
            tput_per_gpu: 123,
          },
        },
      ]);
    }
  });

  it('keeps the producer pair retained after a mismatch until a complete scrape succeeds', async () => {
    const retained = { ...rejected, total_prompt_tokens: 1001, total_generation_tokens: 99 };
    await ingest(row({ metrics: retained }));
    await ingest(row({ metrics: rejected }));
    expect(await sql`select metrics from benchmark_results`).toEqual([{ metrics: retained }]);
    await ingest(
      row({ metrics: { server_metrics_ingest_version: 1, total_generation_tokens: 70 } }),
    );
    expect(await sql`select metrics from benchmark_results`).toEqual([{ metrics: retained }]);
    await ingest(row({ metrics: corrected }));
    expect(await sql`select metrics from benchmark_results`).toEqual([{ metrics: corrected }]);
  });

  it('lets a complete scrape replace a held window and a previous correction', async () => {
    for (const metrics of [rejected, corrected, { ...corrected, total_prompt_tokens: 1001 }]) {
      await ingest(row({ metrics }));
      expect(await sql`select metrics from benchmark_results`).toEqual([{ metrics }]);
    }
  });

  it('revokes verification only for the measured mixed pair until a corrected window arrives', async () => {
    const mixed = {
      server_metrics_ingest_version: 1,
      server_mixed_window: 1,
      server_token_coverage_mismatch: 1,
      total_prompt_tokens: 1000,
      total_generation_tokens: 100,
      server_cache_incomplete: 1,
    };
    await ingest(row({ metrics: corrected }));
    await ingest(row({ metrics: { ...mixed, total_generation_tokens: 101 } }));
    expect(await sql`select metrics from benchmark_results`).toEqual([{ metrics: corrected }]);
    await ingest(row({ metrics: mixed }));
    expect(await sql`select metrics from benchmark_results`).toEqual([{ metrics: mixed }]);
    const samePair = { total_prompt_tokens: 1000, total_generation_tokens: 100 };
    for (const metrics of [
      samePair,
      { ...samePair, server_metrics_ingest_version: 1 },
      { ...corrected, server_token_coverage_mismatch: 1 },
    ]) {
      await ingest(row({ metrics }));
      expect(await sql`select metrics from benchmark_results`).toEqual([{ metrics: mixed }]);
    }
    await ingest(row({ metrics: corrected }));
    expect(await sql`select metrics from benchmark_results`).toEqual([{ metrics: corrected }]);
    await ingest(row({ metrics: mixed }));
    const clean = {
      ...mixed,
      total_prompt_tokens: 980,
      total_generation_tokens: 99,
      server_counter_pair_verified: 1,
      server_warmup_requests_excluded: 1,
    };
    const {
      server_mixed_window: _mixed,
      server_token_coverage_mismatch: _held,
      ...verified
    } = clean;
    await ingest(row({ metrics: verified }));
    expect(await sql`select metrics from benchmark_results`).toEqual([{ metrics: verified }]);
  });

  it('keeps a rejected summed pool out of aggregate retries and retains a verified decode pool', async () => {
    const legacy = row({ metrics: { kv_cache_pool_tokens: 1920 } });
    const verified = row({
      recipeFingerprint: null,
      metrics: { kv_cache_pool_tokens: 640, kv_cache_pool_decode_tokens: 640 },
    });
    await ingest(legacy, verified);
    const partial = {
      metrics: { server_kv_ingest_version: 1, kv_cache_pool_prefill_tokens: 1280 },
      agentxScrapeKeys: ['kv_cache_pool_prefill_tokens', 'kv_cache_pool_tokens'],
    };
    await ingest({ ...legacy, ...partial }, { ...verified, ...partial });
    await ingest(legacy, { ...legacy, recipeFingerprint: null });
    expect(await sql`select metrics from benchmark_results order by id`).toEqual([
      { metrics: partial.metrics },
      { metrics: { ...partial.metrics, ...verified.metrics } },
    ]);
  });
});

describe('AgentX response usage on conflict', () => {
  const usage = {
    server_response_requests: 10,
    server_response_prompt_tokens: 1000,
    server_response_generation_tokens: 100,
  };
  const base = { total_requests_completed: 10 };
  const initial = { ...base, ...usage };

  it('keeps a linked observation on an aggregate replay and replaces it as a unit', async () => {
    await ingest(row({ metrics: initial }));
    await db.exec(`insert into agentic_trace_replay (id, server_metrics_json_gz) values (701, 'trace');
      update benchmark_results set trace_replay_id = 701;`);
    await ingest(row({ metrics: base }));
    expect(await sql`select metrics from benchmark_results`).toEqual([{ metrics: initial }]);
    const fresh = { ...initial, server_response_generation_tokens: 120 };
    await ingest(row({ metrics: fresh }));
    expect(await sql`select metrics from benchmark_results`).toEqual([{ metrics: fresh }]);
    const physical = {
      ...base,
      server_metrics_ingest_version: 1,
      total_prompt_tokens: 1000,
      total_generation_tokens: 100,
    };
    await ingest(row({ metrics: physical }));
    expect(await sql`select metrics from benchmark_results`).toEqual([{ metrics: physical }]);
  });

  it('does not inherit usage without a link or after failed profile validation', async () => {
    await ingest(row({ metrics: initial }));
    await ingest(row({ metrics: base }));
    expect(await sql`select metrics from benchmark_results`).toEqual([{ metrics: base }]);
    await db.exec(`insert into agentic_trace_replay (id, server_metrics_json_gz) values (702, 'trace');
      update benchmark_results set trace_replay_id = 702;`);
    await ingest(row({ metrics: initial }));
    await bulkIngestBenchmarkRows(sql, [row({ metrics: base })], 1, '2026-09-11', {
      hasAgentxProfile: true,
    });
    expect(await sql`select metrics from benchmark_results`).toEqual([{ metrics: base }]);
  });

  it('quarantines a changed request count while the same trace remains linked', async () => {
    await ingest(row({ metrics: initial }));
    await db.exec(`insert into agentic_trace_replay (id, server_metrics_json_gz) values (703, 'trace');
      update benchmark_results set trace_replay_id = 703;`);
    const fresh = {
      server_metrics_ingest_version: 1,
      server_counter_pair_verified: 1,
      total_prompt_tokens: 1100,
      total_generation_tokens: 110,
    };
    for (const completed of [11, 10]) {
      const updated = { total_requests_completed: completed, tput_per_gpu: completed * 20 };
      await ingest(row({ metrics: { ...fresh, ...updated } }));
      expect(
        await sql`select trace_replay_id::int as trace, metrics from benchmark_results`,
      ).toEqual([{ trace: 703, metrics: { ...updated, server_trace_identity_mismatch: 1 } }]);
    }
  });

  it('allows rounding but quarantines a different population at the same count', async () => {
    const means = { mean_input_tokens: 100, mean_output_tokens_actual: 10 };
    await ingest(row({ metrics: { ...initial, ...means } }));
    await db.exec(`insert into agentic_trace_replay (id, server_metrics_json_gz) values (704, 'trace');
      update benchmark_results set trace_replay_id = 704;`);
    const rounded = { ...base, ...means, mean_input_tokens: 100.00001 };
    await ingest(row({ metrics: rounded }));
    expect(await sql`select metrics from benchmark_results`).toEqual([
      { metrics: { ...rounded, ...usage } },
    ]);
    const changed = { ...rounded, mean_output_tokens_actual: 15 };
    await ingest(row({ metrics: { ...changed, ...usage } }));
    expect(await sql`select metrics from benchmark_results`).toEqual([
      { metrics: { ...changed, server_trace_identity_mismatch: 1 } },
    ]);
  });
});

describe('bulkIngestBenchmarkRows — normalized interactivity on conflict', () => {
  it('keeps what the trace filled in until a replay reports its own', async () => {
    const reported = { tput_per_gpu: 100 };
    const filled = { ...reported, p75_e2e_norm_intvty: 50, p90_e2e_norm_intvty: 40 };
    await ingest(row({ metrics: filled }));
    await ingest(row({ metrics: reported }));
    expect(await sql`select metrics from benchmark_results`).toEqual([{ metrics: filled }]);
    const fresh = { ...reported, p75_e2e_norm_intvty: 51, p90_e2e_norm_intvty: 41 };
    await ingest(row({ metrics: fresh }));
    expect(await sql`select metrics from benchmark_results`).toEqual([{ metrics: fresh }]);
  });
});

describe('bulkIngestBenchmarkRows — per-query weight source', () => {
  it('replaces the stored source on re-ingest and latest_benchmarks carries it', async () => {
    const metrics = {
      power_valid: 1,
      active_token_joules_per_query_p50: 10,
      active_token_joules_per_query_p90: 30,
      active_token_request_count: 64,
    };
    for (const activeTokenWeightSource of ['per_request', 'uniform_share']) {
      await bulkIngestBenchmarkRows(
        sql,
        [row({ metrics, activeTokenWeightSource })],
        1,
        '2026-09-11',
      );
    }
    expect(await sql`select active_token_weight_source from benchmark_results`).toEqual([
      { active_token_weight_source: 'uniform_share' },
    ]);
    expect(await sql`select active_token_weight_source from latest_benchmarks`).toEqual([
      { active_token_weight_source: 'uniform_share' },
    ]);
  });
});

describe('insertServerLog', () => {
  it('publishes log presence for the rows it links', async () => {
    const { insertedIds } = await bulkIngestBenchmarkRows(
      sql,
      [row({ conc: 1 }), row({ conc: 2 }), row({ conc: 4 })],
      1,
      '2026-09-11',
    );
    expect(await getBenchmarkPresence(sql)).toEqual({ trace: [], log: [] });
    await insertServerLog(sql, insertedIds, 'log');
    expect(await getBenchmarkPresence(sql)).toEqual({ trace: [], log: [1, 3] });
  });
});

describe('insertServerLogFiles sanitization', () => {
  afterEach(() => {
    unstubAllEnvs();
  });

  it('stores sanitized text in the primary, child rows and their blocks', async () => {
    await db.exec('TRUNCATE server_logs RESTART IDENTITY CASCADE');
    stubEnv('SERVER_LOG_BLOCKS', '1');
    const { insertedIds } = await bulkIngestBenchmarkRows(sql, [row()], 1, '2026-09-11');
    await insertServerLogFiles(sql, insertedIds, [
      { fileName: 'server.log', logText: 'listening on 198.51.100.7:8000 and 10.0.0.2:8000\n' },
      { fileName: 'router.log', logText: 'HF_TOKEN=hf_abcdefghijklmnopqrstuvwxyzABCDEF12\n' },
    ]);

    const server = 'listening on ***REDACTED***:8000 and 10.0.0.2:8000\n';
    const router = 'HF_TOKEN=***REDACTED***\n';
    expect(await sql`select server_log from server_logs`).toEqual([{ server_log: server }]);
    expect(await sql`select log_text from server_log_files`).toEqual([{ log_text: router }]);
    expect(
      await sql`select file_name, char_count::int from server_log_block_files order by file_name`,
    ).toEqual([
      { file_name: 'router.log', char_count: router.length },
      { file_name: 'server.log', char_count: server.length },
    ]);
  });
});
