import { createHash } from 'node:crypto';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { afterEach, describe, expect, it } from 'bun:test';
import { backfillEvidence, evidenceOptions, planEvidence } from './backfill-agentx-evidence';
import { CHART_SERIES_SUMMARY_VERSION, encodeChartSeriesSummary } from './etl/chart-series-summary';
import { CHART_SERIES_VERSION, type ChartSeries } from './etl/compute-chart-series';
import type { Sql } from './etl/db-utils';
import { visibilityLoss } from './lib/agentx-visibility';
import type { AggregateStatsRow } from './queries/agentic-aggregates';
import { percentilesOf, STATS_VERSION } from './queries/agentic-shared';
import { withTraceEvidence, type RawMetaRow } from './queries/trace-server-metrics';

type Row = Parameters<typeof planEvidence>[0];
type Rebuild = Parameters<typeof backfillEvidence>[2];
const env = {
  AGENTX_EXPECTED_DATABASE: 'test',
  AGENTX_EXPECTED_BRANCH: 'br-test',
  AGENTX_EXPECTED_ENDPOINT: 'ep-test',
};
const metrics = {
  total_requests_completed: 1,
  mean_input_tokens: 100,
  mean_output_tokens_actual: 10,
  power_watts: 700,
};
// Verifies the counter pair only. The cache tiers stay unmeasured.
const pairOnly = Buffer.from(`Endpoint,Type,Metric,total
w,counter,vllm:prompt_tokens,100
w,counter,vllm:generation_tokens,10`);
const csv = Buffer.from(`${pairOnly.toString()}
w,counter,vllm:prefix_cache_hits,40
w,counter,vllm:prefix_cache_queries,100`);
function point(id = 1, overrides: Partial<Row> = {}): Row {
  return {
    id,
    trace: id + 10,
    revision: '3',
    trace_revision: '4',
    config_revision: '2',
    config: { framework: 'vllm', disagg: false } as Row['config'],
    csv,
    metrics,
    shared: false,
    failed: false,
    has_profile: true,
    profile_in: 1,
    profile_out: 1,
    ...overrides,
  };
}
function event(phase: string, prompt: number, output: number) {
  return JSON.stringify({
    metadata: { benchmark_phase: phase },
    metrics: { usage_prompt_tokens: prompt, usage_completion_tokens: output },
  });
}
const completed = event('profiling', 100, 10);
function unexpected(): never {
  throw new Error('Unexpected profile or chart read');
}
const dirs: string[] = [];
async function options(...args: string[]) {
  const dir = await mkdtemp(join(tmpdir(), 'agentx-audit-'));
  dirs.push(dir);
  return evidenceOptions(['--audit', join(dir, 'audit.csv'), ...args], env);
}
afterEach(async () => {
  for (const dir of dirs.splice(0)) await rm(dir, { recursive: true, force: true });
});

describe('AgentX production evidence planner', () => {
  it('uses the linked profiling log once and rejects conflicts on replay', async () => {
    const row = point(1, {
      csv: Buffer.from(`Endpoint,Type,Metric,total,finished_reason
w,counter,vllm:prompt_tokens,101,
w,counter,vllm:generation_tokens,10,
w,counter,vllm:request_success,1,length
w,counter,vllm:request_success,1,abort
Endpoint,Type,Metric,count,sum
w,histogram,vllm:request_generation_tokens,2,10`),
    });
    const records = [completed.replace('"profiling"', '"profiling","x_request_id":"test"')];
    const profile = () => records;
    const plan = await planEvidence(row, profile, undefined, () => Promise.resolve(1));
    expect(plan.metrics).toMatchObject({
      server_phase_cancellations: 1,
      server_counter_pair_verified: 1,
    });
    const prior = { ...row, metrics: plan.metrics! };
    expect(await planEvidence(prior, profile)).toEqual(plan);
    const changed = await planEvidence(prior, profile, undefined, () => Promise.resolve(0));
    expect(changed.metrics?.server_mixed_window).toBe(1);
  });
  it('requires independent identity and rejects ambiguous or unbounded arguments', () => {
    const args = ['--audit', 'audit.csv'];
    expect(evidenceOptions(args, env)).toMatchObject({
      apply: false,
      shard: 0,
      shards: 1,
      batchSize: 16,
    });
    for (const flags of [
      ['--apply', '--apply'],
      ['--apply=false'],
      ['--shard', '1'],
      ['--batch-size', '129'],
      ['--limit', '0'],
      ['--limit', '2e3'],
      ['--after-id', '-1'],
      ['--force'],
      ['--restore-image', '00000000-0000-0000-0000-000000000000'],
      ['--apply', '--restore-image', 'bad'],
      ['--apply', '--restore-image', '00000000-0000-0000-0000-000000000000', '--limit', '1'],
    ])
      expect(() => evidenceOptions([...args, ...flags], env)).toThrow();
    expect(() => evidenceOptions([], env)).toThrow();
    for (const key of Object.keys(env))
      expect(() => evidenceOptions(args, { ...env, [key]: '' })).toThrow();
  });

  it('skips invalid, unlinked, shared and future rows before opening an export', async () => {
    for (const overrides of [
      { trace: null },
      { shared: true },
      { failed: true },
      { profile_in: -1 },
      { metrics: { ...metrics, total_requests_completed: 0 } },
      { metrics: { ...metrics, server_trace_identity_mismatch: 1 } },
      { metrics: { ...metrics, server_metrics_ingest_version: 2 } },
    ])
      expect(await planEvidence(point(1, overrides), unexpected)).toHaveProperty('skip');
    for (const overrides of [{ profile_in: 2 }, { profile_out: 2 }])
      expect(await planEvidence(point(1, overrides), unexpected)).toEqual({
        metrics: { ...metrics, server_trace_identity_mismatch: 1 },
        quarantine: true,
      });
  });

  it('replays exact warmup once, preserving power and client fields on every pass', async () => {
    const row = point(1, {
      csv: Buffer.from(`Endpoint,Type,Metric,total
w,counter,vllm:prompt_tokens,120
w,counter,vllm:generation_tokens,12`),
    });
    const first = await planEvidence(row, () => [event('warmup', 20, 2), completed]);
    expect(first.metrics).toMatchObject({
      ...metrics,
      total_prompt_tokens: 100,
      total_generation_tokens: 10,
      server_warmup_requests_excluded: 1,
      server_counter_pair_verified: 1,
      server_cache_incomplete: 1,
    });
    expect(await planEvidence({ ...row, metrics: first.metrics! }, unexpected)).toEqual(first);
    expect(row.metrics).toEqual(metrics);
  });

  it('keeps a corroborated window intact when a partial CSV cannot verify it', async () => {
    const prior = {
      ...metrics,
      server_counter_pair_verified: 1,
      server_metrics_ingest_version: 1,
      total_prompt_tokens: 100,
      total_generation_tokens: 10,
    };
    const row = point(1, {
      metrics: prior,
      csv: Buffer.from(`Endpoint,Type,Metric,total
w,counter,vllm:prompt_tokens,10`),
    });
    const replay = await planEvidence(row, () => []);
    expect(replay.metrics).toEqual(prior);
  });

  it('sets TRT decode capacity from measured blocks only', async () => {
    const row = point(1, {
      metrics: { ...metrics, kv_cache_pool_tokens: 1920 },
      config: {
        framework: 'dynamo-trt',
        disagg: true,
        prefillNumWorkers: 1,
        decodeNumWorkers: 1,
        prefillDpAttn: false,
        decodeDpAttn: false,
      } as Row['config'],
      csv: Buffer.from(`Endpoint,Type,Metric,max,dynamo_component
d,gauge,dynamo_component_requests,5,backend
d,gauge,trtllm_kv_cache_max_blocks,20,
d,gauge,trtllm_kv_cache_tokens_per_block,32,`),
    });
    const replay = await planEvidence(row, () => []);
    expect(replay.metrics).toMatchObject({
      kv_cache_pool_tokens: 640,
      kv_cache_pool_decode_tokens: 640,
      server_kv_ingest_version: 1,
    });
    const held = await planEvidence({ ...row, csv: Buffer.from('unusable') }, () => []);
    expect(held.metrics?.kv_cache_pool_tokens).toBe(1920);
    expect(held.metrics?.server_kv_ingest_version).toBeUndefined();
  });
});

interface Served {
  trace?: Record<number, RawMetaRow>;
  stats?: Record<number, AggregateStatsRow>;
}

// Exercise the real transaction boundaries, cursor and streamed gzip reader
// without creating a client or opening a database connection.
function database(rows: Row[], failure = '', served: Served = {}) {
  const statements: string[] = [];
  const committed: unknown[][] = [];
  const blob = gzipSync(
    failure === 'legacy'
      ? event('warmup', 10, 1)
      : failure === 'stale_stats'
        ? JSON.stringify({
            metadata: { benchmark_phase: 'profiling' },
            metrics: { input_sequence_length: 100, output_sequence_length: 10 },
          })
        : completed,
  );
  let writes = 0;
  const sql = {
    async begin(...args: unknown[]) {
      const run = args.at(-1) as (q: unknown) => Promise<unknown>;
      const ro = args[0] === 'isolation level repeatable read read only';
      const pending: unknown[][] = [];
      if (!ro) writes++;
      const result = await run((strings: TemplateStringsArray, ...values: unknown[]) => {
        const q = strings.join('?').trim();
        statements.push(q);
        if (!ro && q.startsWith('insert into agentx_private.before_images'))
          return [{ image_id: '00000000-0000-0000-0000-000000000001' }];
        if (!ro && (q.includes('pg_advisory_xact_lock') || q.includes('agentx_private')))
          return [{}];
        if (!ro && q.startsWith('select 1 from public.benchmark_results')) return [];
        if (q.includes('current_database()'))
          return [
            {
              db: 'test',
              branch:
                failure === 'identity' || (!ro && failure === 'switched') ? 'wrong' : 'br-test',
              endpoint: 'ep-test',
              ro: ro ? 'on' : 'off',
            },
          ];
        if (q.includes('max(id)')) return [{ ceiling: String(rows.at(-1)?.id ?? 0) }];
        if (q.includes('mod(id,')) {
          const [cursor, ceiling, shards, shard, limit] = values as number[];
          return rows
            .filter(({ id }) => id > cursor && id <= ceiling && id % shards === shard)
            .slice(0, limit);
        }
        if (q.includes('as shared')) return rows.filter(({ id }) => id === values[0]);
        if (q.includes('as inline_size'))
          return [
            {
              inline_size: null,
              parts: 1,
              compressed_size: blob.length,
              sha256:
                failure === 'bad_checksum'
                  ? 'bad'
                  : createHash('sha256').update(blob).digest('hex'),
            },
          ];
        if (q.includes('from agentic_trace_profile_chunks')) return [{ data: blob }];
        if (q.includes('as server_evidence')) {
          const trace = served.trace?.[values.at(-1) as number];
          return trace ? [trace] : [];
        }
        if (q.includes('as prefix_cache_hit_rate')) {
          const stats = served.stats?.[(values[0] as number[])[0]!];
          return stats ? [stats] : [];
        }
        if (ro) throw new Error('Unexpected read-only query');
        if (q.startsWith('set local')) return [];
        if (q.includes('for update of b,a')) return failure === 'stale' ? [] : [{ id: 1 }];
        if (q.includes('where trace_replay_id=')) return failure === 'shared' ? [{ id: 2 }] : [];
        if (q.startsWith('update ')) {
          pending.push(values);
          return failure === 'trace' && q.startsWith('update agentic_trace_replay')
            ? []
            : [{ id: 1 }];
        }
        throw new Error('Unexpected query');
      });
      committed.push(...pending);
      return result;
    },
  } as unknown as Sql;
  return { sql, statements, committed, writes: () => writes };
}

const rebuild: Rebuild = (_tx, _id, context) => {
  if (!context.evidenceChanged) return Promise.resolve({ skip: 'unchanged' });
  return Promise.resolve({
    json: '{}',
    patch: { version: 1 },
    clear: [],
    summary: Buffer.from('s'),
    engines: [],
    sketches: Buffer.from('sketch'),
    sketchVersion: 1,
  });
};

describe('AgentX guarded CLI', () => {
  it('keeps a visible legacy pair and zero hit rates without promoting them or writing either bundle', async () => {
    const cases: Record<string, number>[] = [
      { total_prompt_tokens: 100, total_generation_tokens: 10 },
      { server_gpu_cache_hit_rate: 0 },
      { server_cpu_cache_hit_rate: 0, server_external_cache_hit_rate: 0 },
    ];
    for (const before of cases) {
      const db = database([
        point(1, { metrics: { ...metrics, ...before }, profile_in: 2, has_profile: false }),
      ]);
      const settings = await options('--apply');
      expect(await backfillEvidence(db.sql, settings, unexpected)).toEqual({
        scanned: 1,
        errors: 0,
      });
      expect(db.writes()).toBe(0);
      const auditText = await readFile(settings.audit, 'utf8');
      const [header, record] = auditText.trimEnd().split('\n');
      const values = record!.split(',');
      const report = Object.fromEntries(header!.split(',').map((key, i) => [key, values[i]]));
      expect(report).toMatchObject({
        before: 'legacy',
        after: 'legacy',
        loss_cause: 'trace_identity',
        apply_loss: '',
        guarded_loss: '',
      });
      for (const key of Object.keys(before)) {
        expect(report[`production_${key}`]).toBe('1');
        expect(report[`proposed_${key}`]).toBe('0');
        expect(report[`guarded_${key}`]).toBe('1');
      }
      expect(await readFile(settings.audit, 'utf8')).toContain(
        '1,protected,public_field_loss,preserved',
      );
    }
  });
  it('scans a bounded shard read-only, streams a chunked profile and refuses to clobber an audit', async () => {
    const settings = await options(
      '--batch-size',
      '1',
      '--shards',
      '2',
      '--shard',
      '1',
      '--limit',
      '2',
      '--after-id',
      '1',
    );
    const db = database([point(), point(2), point(3, { csv: null }), point(4), point(5), point(7)]);
    expect(await backfillEvidence(db.sql, settings, rebuild)).toEqual({ scanned: 2, errors: 0 });
    expect(db.writes()).toBe(0);
    expect(db.statements.every((q) => q.startsWith('select'))).toBe(true);
    const audit = await readFile(settings.audit, 'utf8');
    expect(audit.trim().split('\n')).toHaveLength(3);
    expect(audit).toContain('3,protected,public_field_loss,preserved,1,legacy,legacy,0,0,0');
    expect(audit).toContain('5,planned,evidence,rebuild,0,legacy,verified');
    expect(audit).not.toContain('usage_prompt_tokens');
    await expect(backfillEvidence(db.sql, settings, rebuild)).rejects.toThrow();
    expect(await readFile(settings.audit, 'utf8')).toEqual(audit);
  });

  it('checks target again before writing and rolls back both projections on concurrent change', async () => {
    for (const failure of ['identity', 'switched', 'stale', 'shared', 'trace']) {
      const db = database([point()], failure);
      const run = backfillEvidence(db.sql, await options('--apply'), rebuild);
      if (failure === 'identity' || failure === 'switched')
        await expect(run).rejects.toThrow('identity');
      else expect(await run).toEqual({ scanned: 1, errors: 1 });
      expect(db.committed).toEqual([]);
    }
  });

  it('updates only evidence keys and sidecars, with no writes when already current', async () => {
    const db = database([point()]);
    const settings = await options('--apply');
    expect(await backfillEvidence(db.sql, settings, rebuild)).toEqual({
      scanned: 1,
      errors: 0,
    });
    expect(db.committed).toHaveLength(2);
    expect(await readFile(settings.audit, 'utf8')).toContain(
      '00000000-0000-0000-0000-000000000001',
    );
    const [keys, patch] = db.committed[0]!;
    expect(keys).not.toContain('power_watts');
    expect(keys).not.toContain('total_requests_completed');
    const next = database([point(1, { metrics: { ...metrics, ...JSON.parse(String(patch)) } })]);
    await backfillEvidence(next.sql, await options('--apply'), rebuild);
    expect(next.writes()).toBe(0);
    expect(next.committed).toEqual([]);
  });

  it('quarantines contradictory stored and rebuilt counts without replacing raw evidence', async () => {
    // Counters already withheld, so the quarantine hides nothing the site shows.
    const unverified = { ...metrics, server_metrics_ingest_version: 1 };
    for (const profile_in of [1, 2, 3]) {
      const db = database([
        point(1, { profile_in, has_profile: profile_in !== 3, metrics: unverified }),
      ]);
      await backfillEvidence(
        db.sql,
        await options('--apply'),
        profile_in === 1 ? () => Promise.resolve({ skip: 'identity_mismatch' }) : unexpected,
      );
      expect(db.committed).toHaveLength(1);
      expect(db.committed[0]?.[0]).toEqual(['server_trace_identity_mismatch']);
    }
  });

  it('checks stale stored counts against fresh profiling lengths before quarantining', async () => {
    const db = database([point(1, { profile_in: 2, profile_out: 2 })], 'stale_stats');
    const settings = await options('--apply');
    expect(await backfillEvidence(db.sql, settings, rebuild)).toEqual({ scanned: 1, errors: 0 });
    expect(db.committed[0]?.[0]).not.toContain('server_trace_identity_mismatch');
    expect(await readFile(settings.audit, 'utf8')).toContain('1,applied,evidence,rebuild,1');
  });

  it('does not commit a truncated or mismatched chunked profile', async () => {
    const db = database([point(1, { csv: null })], 'bad_checksum');
    const settings = await options('--apply');
    expect(await backfillEvidence(db.sql, settings, rebuild)).toEqual({ scanned: 1, errors: 1 });
    expect(db.writes()).toBe(0);
    expect(await readFile(settings.audit, 'utf8')).toContain('profile,failed');
  });

  it('keeps noneligible rows untouched and reports a malformed export without leaking details', async () => {
    const db = database([
      point(1, { csv: null, has_profile: false }),
      point(2),
      point(3, { trace: null }),
      point(4),
    ]);
    const settings = await options('--apply');
    const result = await backfillEvidence(db.sql, settings, (...args) => {
      if (args[2].id === 2) throw new Error('private payload');
      return rebuild(...args);
    });
    expect(result).toEqual({ scanned: 4, errors: 1 });
    expect(db.writes()).toBe(1);
    const audit = await readFile(settings.audit, 'utf8');
    expect(audit).toContain('1,skipped,legacy');
    expect(audit).toContain('2,error,,,,,,,,,chart_stats,failed');
    expect(audit).not.toContain('private payload');
    expect(audit).toContain('3,skipped,unlinked');
    expect(audit).toContain('4,applied,evidence,rebuild');
  });

  it('can rebuild a raw chart independently without marking a legacy counter pair', async () => {
    const db = database([point(1, { csv: null })], 'legacy');
    const result = await backfillEvidence(db.sql, await options('--apply'), (tx, id, context) => {
      expect(context.metrics).toEqual(metrics);
      expect(context.evidenceChanged).toBe(false);
      return rebuild(tx, id, { ...context, evidenceChanged: true });
    });
    expect(result.errors).toBe(0);
    expect(db.committed).toHaveLength(1);
    expect(db.statements.some((q) => q.startsWith('update benchmark_results'))).toBe(false);
    expect(db.statements.some((q) => q.startsWith('update agentic_trace_replay'))).toBe(true);
  });
});

async function ledger(path: string) {
  const text = await readFile(path, 'utf8');
  const [header, ...lines] = text.trimEnd().split('\n');
  const keys = header!.split(',');
  return lines.map((line) => {
    const values = line.split(',');
    return Object.fromEntries(keys.map((key, i) => [key, values[i]]));
  });
}

const tick = (values: number[]) => values.map((value, t) => ({ t, value }));
function series(overrides: Partial<ChartSeries> = {}): ChartSeries {
  return {
    version: CHART_SERIES_VERSION,
    startNs: 1,
    endNs: 2e9,
    durationS: 2,
    timeslicesCount: 2,
    kvCacheUsage: tick([0.5, 0.6]),
    prefixCacheHitRate: [],
    queueDepth: [],
    promptTokensBySource: {},
    prefillTps: tick([50, 50]),
    decodeTps: tick([5, 5]),
    prefixCacheHitsTps: [],
    hostKvCacheUsage: [],
    kvCacheUsageByEngine: [],
    metricSources: [],
    ...overrides,
  };
}

// What the two readers load for a stored row with a current chart summary
// and current aggregate stats.
function stored(row: Row, chart = series(), prefix = percentilesOf([0.4, 0.5])): Served {
  const trace = withTraceEvidence(
    {
      id: row.id,
      framework: 'vllm',
      disagg: false,
      benchmark_type: 'agentic_traces',
      trace_replay_id: row.trace,
      has_blob: true,
      summary_gz: encodeChartSeriesSummary(JSON.stringify(chart)).toString('base64'),
      summary_version: CHART_SERIES_SUMMARY_VERSION,
      chart_series: null,
      metric_sources: [],
    } as unknown as RawMetaRow,
    row.metrics,
  );
  const stats = {
    benchmark_result_id: row.id,
    trace_replay_id: row.trace!,
    framework: 'vllm',
    disagg: false,
    metrics: row.metrics,
    trt_cache_pair_verified: null,
    server_prefix_scope: null,
    version: STATS_VERSION,
    isl: percentilesOf([100]),
    osl: percentilesOf([10]),
    kv_cache_util: percentilesOf([0.5, 0.6]),
    prefix_cache_hit_rate: prefix,
  };
  return { trace: { [row.id]: trace }, stats: { [row.id]: stats } };
}

function rebuildTo(chart: ChartSeries, prefix: unknown = percentilesOf([0.4, 0.5])): Rebuild {
  const json = JSON.stringify(chart);
  return () =>
    Promise.resolve({
      json,
      summary: encodeChartSeriesSummary(json),
      engines: chart.kvCacheUsageByEngine,
      patch: {
        version: STATS_VERSION,
        isl: percentilesOf([100]),
        osl: percentilesOf([10]),
        kvCacheUtil: percentilesOf([0.5, 0.6]),
        prefixCacheHitRate: prefix,
      },
      clear: ['serverChartWindow', 'chartPrefixCacheHitRate'],
      sketches: Buffer.from('sketch'),
      sketchVersion: 1,
    });
}

describe('AgentX visibility guard across readers', () => {
  it('blocks a legacy pair whose scrape verifies the counters but not the cache', async () => {
    const row = point(1, {
      csv: pairOnly,
      metrics: { ...metrics, total_prompt_tokens: 100, total_generation_tokens: 10 },
    });
    const db = database([row], '', stored(row));
    const settings = await options('--apply');
    expect(await backfillEvidence(db.sql, settings, rebuildTo(series()))).toEqual({
      scanned: 1,
      errors: 0,
    });
    expect(db.writes()).toBe(0);
    const [record] = await ledger(settings.audit);
    expect(record).toMatchObject({
      action: 'protected',
      evidence: 'public_field_loss',
      chart_stats: 'preserved',
      before: 'legacy',
      after: 'legacy',
      benchmark_loss: 'cache_available',
      trace_loss: '',
      stats_loss: 'prefixCacheHitRate',
      before_image: '',
    });
  });

  it('blocks a legacy row whose profile adds response usage without server totals', async () => {
    const row = point(1, { csv: null });
    const db = database([row], '', stored(row));
    const settings = await options('--apply');
    await backfillEvidence(db.sql, settings, rebuildTo(series()));
    expect(db.writes()).toBe(0);
    const [record] = await ledger(settings.audit);
    expect(record).toMatchObject({
      action: 'protected',
      before: 'legacy',
      after: 'legacy',
      response_usage: '0',
      benchmark_loss: 'cache_available|counters_available',
      trace_loss: 'prefillTps|decodeTps',
      stats_loss: 'prefixCacheHitRate',
    });
  });

  it('lets only verified server totals replace completed response usage', () => {
    const { config } = point();
    const restored = {
      ...metrics,
      total_prompt_tokens: 100,
      total_generation_tokens: 10,
      server_metrics_ingest_version: 1,
      server_counter_pair_verified: 1,
    };
    const withheld = {
      ...restored,
      server_mixed_window: 1,
      server_response_prompt_tokens: 100,
      server_response_generation_tokens: 10,
      server_response_requests: 1,
    };
    expect(visibilityLoss(withheld, restored, config)).toEqual([]);
    expect(visibilityLoss(withheld, { ...restored, server_mixed_window: 1 }, config)).toEqual([
      'server_response_prompt_tokens',
      'server_response_generation_tokens',
      'server_response_requests',
    ]);
  });

  it('lets a measured external rate replace the averaged CPU share of a disaggregated row', () => {
    const averaged = {
      ...metrics,
      server_gpu_cache_hit_rate: 0.4448,
      server_cpu_cache_hit_rate: 0.541,
      server_external_cache_hit_rate: 0.541,
    };
    const measured = {
      ...metrics,
      total_prompt_tokens: 100,
      total_generation_tokens: 10,
      server_metrics_ingest_version: 1,
      server_counter_pair_verified: 1,
      server_cache_hit_rate_source: 'trace_counters',
      server_gpu_cache_hit_rate: 0.8729,
      server_external_cache_hit_rate: 0.0987,
    } as unknown as Record<string, number>;
    const config = { framework: 'dynamo-vllm', disagg: true };
    const cpu = 'server_cpu_cache_hit_rate';
    expect(visibilityLoss(averaged, measured, config)).toEqual([]);
    expect(visibilityLoss(averaged, measured, { ...config, disagg: false })).toEqual([cpu]);
    expect(visibilityLoss({ ...measured, [cpu]: 0.0987 }, measured, config)).toEqual([cpu]);
    const chipOnly = { ...measured };
    delete chipOnly.server_external_cache_hit_rate;
    expect(visibilityLoss(averaged, chipOnly, config)).toEqual([
      cpu,
      'server_external_cache_hit_rate',
    ]);
  });

  it('blocks a rebuild that drops a served series or stat even when evidence improves', async () => {
    const rows = [point(1), point(2)];
    const db = database(rows, '', both(rows));
    const settings = await options('--apply');
    const dropped = rebuildTo(series({ prefillTps: [], decodeTps: [] }));
    const nulled = rebuildTo(series(), null);
    await backfillEvidence(db.sql, settings, (tx, trace, context) =>
      (context.id === 1 ? dropped : nulled)(tx, trace, context),
    );
    expect(db.writes()).toBe(0);
    const [first, second] = await ledger(settings.audit);
    expect(first).toMatchObject({
      action: 'protected',
      evidence: 'public_field_loss',
      chart_stats: 'preserved',
      benchmark_loss: '',
      trace_loss: 'prefillTps|decodeTps',
      stats_loss: '',
    });
    expect(second).toMatchObject({
      action: 'protected',
      benchmark_loss: '',
      trace_loss: '',
      stats_loss: 'prefixCacheHitRate',
    });
  });

  it('blocks a rebuild that keeps under half of a served series', async () => {
    const line = (engineLabel: string, values: number[]) => ({ engineLabel, points: tick(values) });
    const five = [0.5, 0.6, 0.5, 0.6, 0.5];
    const full = series({
      kvCacheUsage: tick(five),
      kvCacheUsageByEngine: [line('a', five), line('b', five)],
    });
    const rows = [point(1), point(2), point(3)];
    const views = rows.map((row) => stored(row, full));
    const db = database(rows, '', {
      trace: Object.assign({}, ...views.map(({ trace }) => trace)),
      stats: Object.assign({}, ...views.map(({ stats }) => stats)),
    });
    const settings = await options('--apply');
    const three = [0.5, 0.6, 0.5];
    const engines = [line('a', three), line('b', three)];
    const rebuilds = [
      rebuildTo(series({ kvCacheUsage: tick([0.5, 0.6]), kvCacheUsageByEngine: engines })),
      rebuildTo(
        series({
          kvCacheUsage: tick(three),
          kvCacheUsageByEngine: [line('a', five), line('b', [0.5, 0.6])],
        }),
      ),
      rebuildTo(series({ kvCacheUsage: tick(three), kvCacheUsageByEngine: engines })),
    ];
    await backfillEvidence(db.sql, settings, (tx, trace, context) =>
      rebuilds[context.id - 1]!(tx, trace, context),
    );
    const [shortSeries, shortEngine, kept] = await ledger(settings.audit);
    expect(shortSeries).toMatchObject({ action: 'protected', trace_loss: 'kvCacheUsage' });
    expect(shortEngine).toMatchObject({ action: 'protected', trace_loss: 'kvCacheUsageByEngine' });
    expect(kept).toMatchObject({ action: 'applied', trace_loss: '' });
  });

  it('accepts one line per worker as long as the rebuild still has every engine', async () => {
    const points = tick([0.5, 0.6]);
    const lines = (...labels: string[]) => labels.map((engineLabel) => ({ engineLabel, points }));
    const worker = (role: 'prefill' | 'decode', engines: string[]) => ({
      source: {
        id: `generic|${role}`,
        adapter: 'generic',
        role,
        endpointUrl: `http://${role}:6100/metrics`,
        nativeRole: null,
        workerId: null,
        dpRank: null,
        engine: null,
      },
      kvCacheUsage: points,
      kvCacheUsageByEngine: lines(...engines),
      prefixCacheHitRate: [],
      queueDepth: [],
      promptTokensBySource: {},
      promptTps: [],
      generationTps: [],
      prefixCacheHitsTps: [],
      hostKvCacheUsage: [],
    });
    const rows = [point(1), point(2)];
    const views = rows.map((row) =>
      stored(row, series({ kvCacheUsageByEngine: lines('0 (a)', '0 (b)', '1') })),
    );
    const db = database(rows, '', {
      trace: Object.assign({}, ...views.map(({ trace }) => trace)),
      stats: Object.assign({}, ...views.map(({ stats }) => stats)),
    });
    const settings = await options('--apply');
    const metricSources = [worker('prefill', []), worker('decode', ['0', '1'])];
    const rebuilds = [lines('prefill 0', 'decode 0', 'decode 1'), lines('prefill 0', 'decode 0')];
    await backfillEvidence(db.sql, settings, (tx, trace, context) =>
      rebuildTo(series({ metricSources, kvCacheUsageByEngine: rebuilds[context.id - 1] }))(
        tx,
        trace,
        context,
      ),
    );
    const [grouped, missing] = await ledger(settings.audit);
    expect(grouped).toMatchObject({ action: 'applied', trace_loss: '' });
    expect(missing).toMatchObject({ action: 'protected', trace_loss: 'kvCacheUsageByEngine' });
  });

  it('writes a row that loses nothing, including series the reader already withholds', async () => {
    // Counters unverified today, so the reader already withholds throughput.
    const withheld = point(2, { metrics: { ...metrics, server_metrics_ingest_version: 1 } });
    const rows = [point(1), withheld];
    const db = database(rows, '', both(rows));
    const settings = await options('--apply');
    const kept = rebuildTo(series());
    const dropped = rebuildTo(series({ prefillTps: [], decodeTps: [] }));
    expect(
      await backfillEvidence(db.sql, settings, (tx, trace, context) =>
        (context.id === 1 ? kept : dropped)(tx, trace, context),
      ),
    ).toEqual({ scanned: 2, errors: 0 });
    expect(db.committed).toHaveLength(4);
    for (const record of await ledger(settings.audit))
      expect(record).toMatchObject({
        action: 'applied',
        evidence: 'evidence',
        chart_stats: 'rebuild',
        after: 'verified',
        benchmark_loss: '',
        trace_loss: '',
        stats_loss: '',
        before_image: '00000000-0000-0000-0000-000000000001',
      });
  });
});

function both(rows: Row[]): Served {
  const views = rows.map((row) => stored(row));
  return {
    trace: Object.assign({}, ...views.map(({ trace }) => trace)),
    stats: Object.assign({}, ...views.map(({ stats }) => stats)),
  };
}
