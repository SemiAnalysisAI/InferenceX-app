import { createHash } from 'node:crypto';
import { PGlite } from '@electric-sql/pglite';
import { describe, expect, it } from 'bun:test';
import { pgliteDriverSql } from './lib/test-pglite';
import {
  checkChild,
  commitReview,
  inspectRow,
  reviewAborts,
  reviewChange,
} from './review-agentx-counters';

const event = (phase: string, prompt: number, output: number) =>
  JSON.stringify({
    metadata: { benchmark_phase: phase },
    metrics: { usage_prompt_tokens: prompt, usage_completion_tokens: output },
  });

describe('child-only server replay', () => {
  it('keeps legacy TRT P+D raw only when the excess is the measured prefill bootstrap', async () => {
    const row = {
      id: '9',
      revision: '1',
      config: { framework: 'dynamo-trt', disagg: true } as Parameters<
        typeof reviewAborts
      >[0]['config'],
      metrics: {
        total_requests_completed: 10,
        mean_input_tokens: 100,
        mean_output_tokens_actual: 100,
        total_prompt_tokens: 1005,
        total_generation_tokens: 1011,
        server_metrics_ingest_version: 1,
        server_counter_pair_verified: 1,
      },
      csv: Buffer.from(
        [
          'Endpoint,Type,Metric,total,engine_type',
          'p,counter,trtllm_prompt_tokens,1005,prefill',
          'p,counter,trtllm_generation_tokens,11,prefill',
          'p,counter,trtllm_request_success,11,prefill',
          'd,counter,trtllm_generation_tokens,1000,decode',
          'f,counter,dynamo_frontend_output_tokens,700,frontend',
          'Endpoint,Type,Metric,count,sum',
          'f,histogram,dynamo_frontend_input_sequence_tokens,11,1005',
        ].join('\n'),
      ),
    };
    const profile = () =>
      Array.from({ length: row.metrics.total_requests_completed }, () =>
        event('profiling', 100, 100),
      );
    const change = await reviewAborts(row, profile);
    expect(change?.patch).toMatchObject({
      server_mixed_window: 1,
      total_generation_tokens: 1011,
      server_response_generation_tokens: 1000,
    });
    row.metrics.total_generation_tokens = 1012;
    expect(await reviewAborts(row, profile)).toBeUndefined();
  });

  it('withdraws only the matching abort-contaminated generation window', async () => {
    const row = {
      id: '7',
      revision: '1',
      config: { framework: 'vllm', disagg: false } as Parameters<typeof reviewAborts>[0]['config'],
      metrics: {
        total_requests_completed: 1,
        mean_input_tokens: 100,
        mean_output_tokens_actual: 100,
        total_prompt_tokens: 100,
        total_generation_tokens: 102,
        server_metrics_ingest_version: 1,
        server_counter_pair_verified: 1,
        server_gpu_cache_hit_rate: 0.5,
      },
      csv: Buffer.from(
        [
          'Endpoint,Type,Metric,total,count,sum,finished_reason',
          'w,counter,vllm:prompt_tokens,100,,,',
          'w,counter,vllm:generation_tokens,102,,,',
          'w,histogram,vllm:request_generation_tokens,,2,102,',
          'w,counter,vllm:request_success,1,,,length',
          'w,counter,vllm:request_success,1,,,abort',
        ].join('\n'),
      ),
    };
    const change = await reviewAborts(row, () => [event('profiling', 100, 100)]);
    expect(change?.patch).toMatchObject({
      total_generation_tokens: 102,
      server_response_generation_tokens: 100,
      server_mixed_window: 1,
      server_cache_incomplete: 1,
    });
    expect(change?.patch.server_counter_pair_verified).toBeUndefined();
    expect(change?.patch.server_gpu_cache_hit_rate).toBeUndefined();
    const frontend = {
      ...row,
      csv: Buffer.from(
        [
          row.csv.toString(),
          'f,counter,dynamo_frontend_input_sequence_tokens,100,,,',
          'f,counter,dynamo_frontend_output_tokens,100,,,',
        ].join('\n'),
      ),
      metrics: { ...row.metrics, total_generation_tokens: 100 },
    };
    Object.assign(frontend.metrics, { server_cache_hit_rate_source: 'trace_counters' });
    const mirror = `a,counter,vllm:prompt_tokens,100
a,counter,vllm:generation_tokens,100
a,counter,vllm:prefix_cache_hits,20`;
    const conflict = await reviewAborts(
      {
        ...frontend,
        csv: Buffer.from(
          [
            'Endpoint,Type,Metric,total',
            mirror,
            mirror.replaceAll('a,counter', 'b,counter').replace('20', '80'),
          ].join('\n'),
        ),
      },
      () => [],
    );
    expect(conflict?.patch).toMatchObject({
      server_counter_pair_verified: 1,
      server_cache_incomplete: 1,
    });
    expect(conflict?.patch.server_gpu_cache_hit_rate).toBeUndefined();
    const held = await reviewAborts(frontend, () => {
      throw new Error('frontend profile should not be read');
    });
    expect(held).toBeUndefined();
    const mixed = {
      ...frontend,
      csv: Buffer.from(
        [
          row.csv.toString(),
          'w,histogram,vllm:request_prompt_tokens,,2,102,',
          'f,counter,dynamo_frontend_input_sequence_tokens,102,,,',
          'f,counter,dynamo_frontend_output_tokens,102,,,',
        ].join('\n'),
      ),
      metrics: { ...frontend.metrics, total_prompt_tokens: 102, total_generation_tokens: 102 },
    };
    // Identical token sums do not turn worker histograms into frontend evidence.
    const independent = await reviewAborts(mixed, () => []);
    expect(independent).toBeUndefined();
    const frontendWindow = {
      ...mixed,
      config: { ...mixed.config, framework: 'dynamo-vllm', disagg: true },
      csv: Buffer.from(`Endpoint,Type,Metric,total,engine_type,finished_reason
p,counter,vllm:prompt_tokens,102,prefill
d,counter,vllm:generation_tokens,102,decode
d,counter,vllm:request_success,1,decode,length
d,counter,vllm:request_success,1,decode,abort
f,counter,dynamo_frontend_output_tokens,102,
Endpoint,Type,Metric,count,sum,engine_type
d,histogram,vllm:request_generation_tokens,2,102,decode
f,histogram,dynamo_frontend_input_sequence_tokens,2,102,
f,histogram,dynamo_frontend_output_sequence_tokens,1,100,`),
    };
    for (const server_cache_incomplete of [0, 1]) {
      const rejected = await reviewAborts(
        { ...frontendWindow, metrics: { ...mixed.metrics, server_cache_incomplete } },
        () => [event('profiling', 100, 100)],
      );
      expect(rejected?.patch).toMatchObject({
        server_mixed_window: 1,
        server_response_generation_tokens: 100,
      });
      expect(rejected?.patch.server_counter_pair_verified).toBeUndefined();
    }
    expect(
      await reviewAborts({ ...frontend, metrics: { ...frontend.metrics, ...held?.patch } }, () => {
        throw new Error('a cache-only hold should not be replayed');
      }),
    ).toBeUndefined();
    expect(
      await reviewAborts(
        { ...row, metrics: { ...row.metrics, total_generation_tokens: 100 } },
        () => {
          throw new Error('wrong generation window');
        },
      ),
    ).toBeUndefined();
  });
  it('rechecks within-tolerance excess once and preserves ambiguous pairs', async () => {
    const row = {
      id: '42',
      revision: '1',
      config: { framework: 'sglang', disagg: false } as Parameters<typeof inspectRow>[0]['config'],
      metrics: {
        mean_input_tokens: 100,
        mean_output_tokens_actual: 100,
        total_requests_completed: 1,
        total_prompt_tokens: 104,
        total_generation_tokens: 101,
        server_counter_pair_verified: 1,
        server_metrics_ingest_version: 1,
      },
      csv: Buffer.from(
        'Endpoint,Type,Metric,total\nw,counter,sglang:prompt_tokens,104\nw,counter,sglang:generation_tokens,101',
      ),
    };
    const profile = event('profiling', 100, 100);
    expect(await reviewChange(row, () => [event('warmup', 3, 1), profile])).toBeUndefined();
    const change = await reviewChange(row, () => [event('warmup', 4, 1), profile]);
    expect(change?.patch).toMatchObject({
      total_prompt_tokens: 100,
      total_generation_tokens: 100,
      server_warmup_requests_excluded: 1,
      server_cache_incomplete: 1,
    });
    expect(
      await reviewChange({ ...row, metrics: { ...row.metrics, ...change?.patch } }, () => {
        throw new Error('second read');
      }),
    ).toBeUndefined();
  });
  it('repairs a rejected pair only when phase-tagged usage closes both counters', async () => {
    const row = {
      id: '42',
      revision: '1',
      config: { framework: 'sglang', disagg: false } as Parameters<typeof inspectRow>[0]['config'],
      metrics: {
        mean_input_tokens: 100,
        mean_output_tokens_actual: 10,
        total_requests_completed: 1,
        total_prompt_tokens: 120,
        total_generation_tokens: 11,
        server_token_coverage_mismatch: 1,
        server_metrics_ingest_version: 1,
      },
      csv: Buffer.from(
        'Endpoint,Type,Metric,total\nw,counter,sglang:prompt_tokens,120\nw,counter,sglang:generation_tokens,11',
      ),
    };
    const profile = event('profiling', 100, 10);
    const result = await inspectRow(row, () => [event('warmup', 20, 1), profile]);
    expect(result.patch).toMatchObject({
      total_prompt_tokens: 100,
      total_generation_tokens: 10,
      server_warmup_requests_excluded: 1,
      server_cache_incomplete: 1,
    });
    expect(result.patch.server_token_coverage_mismatch).toBeUndefined();
    const rejected = await inspectRow(row, () => [event('warmup', 20, 2), profile]);
    expect(rejected.patch.server_token_coverage_mismatch).toBe(1);
    expect(rejected.patch.server_response_prompt_tokens).toBe(100);
    const only = await inspectRow(
      { ...row, csv: null, metrics: { total_requests_completed: 1 } },
      () => [profile],
    );
    expect(only.patch).toEqual({
      server_response_requests: 1,
      server_response_prompt_tokens: 100,
      server_response_generation_tokens: 10,
    });
  });
  it('rejects missing, different, pooled and non-Neon targets before connecting', () => {
    const target = 'postgresql://ep-sandbox.example.neon.tech/neondb';
    const digest = createHash('sha256')
      .update('neondb|br-test|ep-sandbox|ep-sandbox.example.neon.tech')
      .digest('hex');
    expect(checkChild(target, 'br-test', digest)).toEqual({
      branch: 'br-test',
      endpoint: 'ep-sandbox',
    });
    for (const url of [
      '',
      target.replace('sandbox', 'other'),
      target.replace('sandbox', 'sandbox-pooler'),
      target.replace('neondb', 'other'),
      target.replace('postgresql', 'https'),
    ]) {
      expect(() => checkChild(url, 'br-test', digest)).toThrow();
    }
    expect(() => checkChild(target, 'br-other', digest)).toThrow();
    expect(() => checkChild(target, 'br-test', '')).toThrow();
  });
  it('limits the persisted patch to server metrics', async () => {
    const row = {
      id: '1',
      revision: '19',
      config: { framework: 'vllm', disagg: false } as Parameters<typeof inspectRow>[0]['config'],
      metrics: {
        mean_input_tokens: 100,
        mean_output_tokens_actual: 10,
        total_requests_completed: 10,
        total_prompt_tokens: 2000,
        total_generation_tokens: 200,
        joules_per_input_token: 3,
        kv_cache_pool_tokens: 8192,
      },
      csv: Buffer.from(
        'Endpoint,Type,Metric,total\nw,counter,vllm:prompt_tokens,1000\nw,counter,vllm:generation_tokens,100',
      ),
    };
    expect(await inspectRow(row)).toEqual({
      id: '1',
      revision: '19',
      patch: {
        total_prompt_tokens: 1000,
        total_generation_tokens: 100,
        server_counter_pair_verified: 1,
        server_metrics_ingest_version: 1,
      },
    });
    expect(row.metrics.total_prompt_tokens).toBe(2000);
    const blocked = await reviewChange({ ...row, profileIn: 9, profileOut: 9 }, () => {
      throw new Error('wrong trace');
    });
    expect(blocked?.patch).toMatchObject({
      server_trace_identity_mismatch: 1,
      total_prompt_tokens: 2000,
    });
    expect(blocked?.patch.server_counter_pair_verified).toBeUndefined();
    const repaired = await reviewChange({ ...row, profileIn: 10, profileOut: 10 }, () => []);
    expect(repaired?.patch.server_counter_pair_verified).toBe(1);
  });
});

describe('commitReview', () => {
  it('rolls back a quarantine planned from trace counts that were since corrected', async () => {
    const db = await PGlite.create();
    const sql = await pgliteDriverSql(db);
    try {
      await db.exec(`
        create function public.current_database() returns name language sql as $$ select 'neondb'::name $$;
        set search_path = public, pg_catalog;
        set neon.branch_id = 'br-test';
        set neon.endpoint_id = 'ep-test';
        create table configs (id int primary key, framework text, disagg boolean);
        create table agentic_trace_replay (id int primary key, server_metrics_csv bytea,
          aggregate_stats jsonb);
        create table benchmark_results (id bigint primary key, benchmark_type text, config_id int,
          trace_replay_id int, metrics jsonb);
        insert into configs values (1, 'vllm', false);
        insert into agentic_trace_replay values (5, null, '{"isl":{"n":12},"osl":{"n":12}}');
        insert into benchmark_results values (9, 'agentic_traces', 1, 5,
          '{"total_requests_completed":10,"mean_input_tokens":100,"mean_output_tokens_actual":10}');
      `);
      const [row] = await sql<
        (Parameters<typeof reviewChange>[0] & { trace: string; traceRevision: string })[]
      >`
        select b.id,b.xmin::text revision,b.metrics,a.id::text trace,a.xmin::text "traceRevision",
          a.server_metrics_csv csv,
          (a.aggregate_stats->'isl'->>'n')::int "profileIn",
          (a.aggregate_stats->'osl'->>'n')::int "profileOut",
          jsonb_build_object('framework',c.framework,'disagg',c.disagg) config
        from benchmark_results b join configs c on b.config_id=c.id
        join agentic_trace_replay a on a.id=b.trace_replay_id`;
      const change = await reviewChange(row!, () => []);
      expect(change?.patch.server_trace_identity_mismatch).toBe(1);

      await sql`update agentic_trace_replay set aggregate_stats =
        aggregate_stats || '{"isl":{"n":10},"osl":{"n":10}}'::jsonb where id = 5`;

      await expect(
        commitReview(
          sql,
          [{ ...change!, trace: row!.trace, traceRevision: row!.traceRevision }],
          'br-test',
          'ep-test',
        ),
      ).rejects.toThrow('Concurrent change');
      const [after] = await sql`select metrics from benchmark_results where id = 9`;
      expect(after!.metrics.server_trace_identity_mismatch).toBeUndefined();
    } finally {
      await sql.end();
      await db.close();
    }
  });
});
