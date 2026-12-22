import { gunzipSync, gzipSync } from 'node:zlib';

import { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test';

import { clientCoverage } from '../etl/agentx-ingest';
import { mapBenchmarkRow } from '../etl/benchmark-mapper';
import { CHART_SERIES_SUMMARY_VERSION } from '../etl/chart-series-summary';
import {
  CHART_SERIES_VERSION,
  computeChartDataFromMetricPhases,
  type MetricsMap,
} from '../etl/compute-chart-series';
import { createSkipTracker } from '../etl/skip-tracker';
import {
  backfillChartSeriesRow,
  readBackfillMetricsContext,
  writeChartSeriesBackfill,
} from './backfill-chart-series-row';
import { pgliteDriverSql, type PgliteSql } from './test-pglite';

let db: PGlite;
let sql: PgliteSql;
const series = computeChartDataFromMetricPhases({}, {}).series;

beforeAll(async () => {
  db = await PGlite.create();
  sql = await pgliteDriverSql(db);
  await db.exec(`
    create table agentic_trace_replay (
      id integer primary key,
      server_metrics_json_gz bytea,
      chart_series jsonb,
      chart_series_summary_gz bytea,
      chart_series_summary_version integer
    );
    create table configs (id integer primary key, framework text, disagg boolean);
    create table benchmark_results (
      id bigint primary key,
      config_id integer default 1,
      trace_replay_id integer,
      metrics jsonb not null
    );
  `);
});

beforeEach(async () => {
  await db.exec(`truncate benchmark_results, agentic_trace_replay, configs;
    insert into configs values (1, 'dynamo-vllm', true)`);
  await sql`
    insert into agentic_trace_replay (id, chart_series)
    values (1, ${{ version: CHART_SERIES_VERSION - 1 }}::jsonb)
  `;
  await db.exec(`
    insert into benchmark_results (id, trace_replay_id, metrics)
    values (10, 1, '{"server_gpu_cache_hit_rate":0.48,"other":42}'),
           (11, 1, '{"server_gpu_cache_hit_rate":0.48}'),
           (12, 2, '{"server_gpu_cache_hit_rate":0.2}'),
           (13, 1, '{"server_gpu_cache_hit_rate":0.85,"server_cache_hit_rate_source":"producer"}');
  `);
});

afterAll(async () => {
  await sql?.end();
  await db?.close();
});

const counter = (component: string, rate: number) => ({
  series: [
    {
      endpoint_url: component,
      labels: { dynamo_component: component, worker_id: component },
      timeslices: [{ start_ns: 0, end_ns: 1e9, rate }],
    },
  ],
});
const metrics = {
  'vllm:prompt_tokens': counter('prefill', 100),
  'vllm:prefix_cache_hits': counter('prefill', 25),
  'vllm:generation_tokens': counter('backend', 50),
};
const coverage = {
  mean_input_tokens: 20,
  mean_output_tokens_actual: 10,
  total_requests_completed: 5,
};
const pair = (prefill: number, decode: number) => ({
  series: [prefill, decode].map((rate, i) => ({
    endpoint_url: `http://node${i + 1}:6100/metrics`,
    timeslices: [{ start_ns: 0, end_ns: 1e9, rate }],
  })),
});
const unlabelled = {
  'vllm:prompt_tokens': pair(100, 100),
  'vllm:generation_tokens': pair(1, 50),
  'vllm:prefix_cache_hits': pair(25, 95),
};
async function prepare(counts: Record<string, number> = coverage, exported: MetricsMap = metrics) {
  await sql`update benchmark_results set metrics = metrics || ${counts}::jsonb where id = 10`;
  await sql`update agentic_trace_replay set server_metrics_json_gz =
      ${gzipSync(JSON.stringify({ metrics: exported }))} where id = 1`;
}
const benchmarks = () => sql`select * from benchmark_results order by id`;
async function chart() {
  const [row] =
    await sql`select chart_series, chart_series_summary_gz from agentic_trace_replay where id = 1`;
  return row;
}

const copies = (rate: number) => ({
  series: ['a', 'b'].map((endpoint_url) => ({
    endpoint_url,
    labels: { engine: '0' },
    timeslices: [{ start_ns: 0, end_ns: 1e9, rate }],
  })),
});
const tickSeries = (host: string, values: number[], labels = {}) => ({
  endpoint_url: `http://${host}:6100/metrics`,
  labels,
  stats: { total: values[0]! + values[1]! },
  timeslices: values.map((rate, t) => ({ start_ns: t * 1e9, end_ns: (t + 1) * 1e9, rate })),
});
const routerAndWorkers = (main: number, small: number, labels = {}) => ({
  series: [
    tickSeries('router', [small, small], labels),
    tickSeries('w1', [main, main], labels),
    tickSeries('w2', [small, small], labels),
  ],
});
// Runs `commit` right before the backfill's next `times` reads of the server metrics blob,
// after it has read the chart and the linked point's coverage.
function racingWriter(times: number, commit: (sql: PgliteSql) => Promise<unknown>) {
  let left = times;
  return new Proxy(sql, {
    apply(target, self, args: [TemplateStringsArray, ...unknown[]]) {
      if (left > 0 && args[0].join('?').includes('octet_length(server_metrics_json_gz)')) {
        left--;
        return commit(target).then(() => Reflect.apply(target, self, args));
      }
      return Reflect.apply(target, self, args);
    },
  }) as PgliteSql;
}
const mirrored = (rate: number) => ({
  series: ['router', 'w1'].map((host) => tickSeries(host, [rate, rate])),
});

describe('backfillChartSeriesRow', () => {
  it.each(['sglang', 'vllm'])(
    'keeps the %s aggregate chart and summary when router metadata was lost',
    async (framework) => {
      const raw = {
        infmax_model_prefix: 'dsr1',
        hw: 'h200-nv',
        framework,
        precision: 'fp8',
        scenario_type: 'agentic-coding',
        users: 16,
        disagg: false,
        mean_input_tokens: 100,
        mean_output_tokens_actual: 10,
        total_requests_completed: 10,
        server_metrics_metadata: { version: 1, endpoint_roles: { 'router:6100': 'router' } },
      };
      const point = mapBenchmarkRow(raw, createSkipTracker())!;
      const exported: MetricsMap =
        framework === 'sglang'
          ? {
              'sglang:prompt_tokens': routerAndWorkers(480, 20),
              'sglang:generation_tokens': routerAndWorkers(48, 2),
              'sglang:cached_tokens': routerAndWorkers(240, 0, { cache_source: 'device' }),
            }
          : {
              'vllm:prompt_tokens': mirrored(500),
              'vllm:generation_tokens': mirrored(50),
              'vllm:prefix_cache_hits': {
                series: [tickSeries('router', [200, 400]), tickSeries('w1', [300, 300])],
              },
            };
      const { series: ingested } = computeChartDataFromMetricPhases(
        exported,
        {},
        {
          ...point.config,
          ...clientCoverage(raw, point.metrics),
        },
      );
      expect(ingested.prefillTps.map((p) => p.value)).toEqual([500, 500]);
      expect(ingested.decodeTps.map((p) => p.value)).toEqual([50, 50]);
      expect(ingested.prefixCacheHitRate.map((p) => p.value)).toEqual(
        framework === 'sglang' ? [0.48, 0.48] : [0.6, 0.6],
      );
      await sql`update configs set disagg=false, framework=${framework} where id=1`;
      await prepare(point.metrics, exported);
      await writeChartSeriesBackfill(sql, 1, ingested, null);
      const before = await chart();
      const rows = await benchmarks();
      for (const force of [true, false]) {
        expect(await backfillChartSeriesRow(sql, 1, force)).toBe('skipped');
        expect(await chart()).toEqual(before);
        expect(await benchmarks()).toEqual(rows);
      }
      // Explicit router labels in the trace restore the original scope.
      for (const metric of Object.values(exported)) {
        const proxy = metric.series![0]!;
        proxy.labels = { ...proxy.labels, role: 'router' };
      }
      await prepare(point.metrics, exported);
      expect(await backfillChartSeriesRow(sql, 1, true)).toBe('ok');
      const rebuilt = await chart();
      expect(rebuilt.chart_series).toEqual(before.chart_series);
      expect(await benchmarks()).toEqual(rows);
    },
  );

  it('does not pool unlabelled workers when only the original result supplied their roles', async () => {
    const raw = {
      infmax_model_prefix: 'dsr1',
      hw: 'h200-nv',
      framework: 'dynamo-vllm',
      precision: 'fp8',
      scenario_type: 'agentic-coding',
      users: 16,
      disagg: true,
      ...coverage,
      server_metrics_metadata: {
        version: 1,
        endpoint_roles: { 'node1:6100': 'prefill', 'node2:6100': 'decode' },
      },
    };
    const point = mapBenchmarkRow(raw, createSkipTracker())!;
    const { series: ingested } = computeChartDataFromMetricPhases(
      unlabelled,
      {},
      {
        ...point.config,
        ...clientCoverage(raw, point.metrics),
      },
    );
    await prepare(point.metrics, unlabelled);
    await writeChartSeriesBackfill(sql, 1, ingested, null);
    const before = await chart();
    expect(before.chart_series).toMatchObject({
      serviceSource: 'workers',
      prefillTps: [{ t: 0, value: 100 }],
      prefixCacheHitRate: [{ t: 0, value: 0.25 }],
    });
    const rows = await benchmarks();
    expect(await backfillChartSeriesRow(sql, 1, true)).toBe('skipped');
    expect(await chart()).toEqual(before);
    expect(await benchmarks()).toEqual(rows);
  });

  it('keeps unlabelled workers inspectable without promoting their pooled rates', async () => {
    await prepare(coverage, unlabelled);
    const rows = await benchmarks();
    expect(await backfillChartSeriesRow(sql, 1, false)).toBe('ok');
    const { chart_series: next } = await chart();
    expect(next).toMatchObject({
      prefillTps: [],
      decodeTps: [],
      prefixCacheHitsTps: [],
      prefixCacheHitRate: [],
      promptTokensBySource: {},
    });
    expect(next.metricSources[0].prefixCacheHitRate).toEqual([{ t: 0, value: 0.25 }]);
    expect(next.metricSources[1].prefixCacheHitRate).toEqual([{ t: 0, value: 0.95 }]);
    expect(await benchmarks()).toEqual(rows);
  });

  it('retains independently verified frontend rates with unlabelled workers', async () => {
    await prepare(coverage, {
      ...unlabelled,
      dynamo_frontend_input_sequence_tokens: counter('frontend', 100),
      dynamo_frontend_output_tokens: counter('frontend', 50),
    });
    expect(await backfillChartSeriesRow(sql, 1, true)).toBe('ok');
    const { chart_series: next } = await chart();
    expect(next).toMatchObject({
      serviceSource: 'frontend',
      prefillTps: [{ t: 0, value: 100 }],
      decodeTps: [{ t: 0, value: 50 }],
      prefixCacheHitRate: [],
    });
  });

  it('skips a populated aggregate when overlapping ports cannot be reconciled', async () => {
    const blob = gzipSync(
      JSON.stringify({
        metrics: {
          'vllm:prompt_tokens': copies(100),
          'vllm:generation_tokens': copies(50),
          'vllm:prefix_cache_hits': copies(25),
        },
      }),
    );
    await db.exec(
      "insert into configs values (2, 'vllm', false); update benchmark_results set config_id=2 where id=10",
    );
    const point = [{ t: 0, value: 1 }];
    const previous = { ...series, prefillTps: point, decodeTps: point, prefixCacheHitRate: point };
    await sql`update agentic_trace_replay set server_metrics_json_gz=${blob},chart_series=${previous}::jsonb where id=1`;
    const before = await chart();
    const old = await benchmarks();
    expect(await backfillChartSeriesRow(sql, 1, true)).toBe('skipped');
    expect(await chart()).toEqual(before);
    expect(await benchmarks()).toEqual(old);
  });
  it('uses the first linked point and does not invent missing coverage', async () => {
    await prepare();
    expect(await readBackfillMetricsContext(sql, 1)).toEqual({
      framework: 'dynamo-vllm',
      disagg: true,
      endpointRoles: {},
      clientPromptTokens: 100,
      clientGenerationTokens: 50,
    });
    const missing = await readBackfillMetricsContext(sql, 2);
    expect(missing.clientPromptTokens).toBeUndefined();
    expect(await readBackfillMetricsContext(sql, 999)).toEqual({});
  });

  it('force changes only the derived chart even with a measured replacement rate', async () => {
    await prepare();
    const before = await benchmarks();
    expect(await backfillChartSeriesRow(sql, 1, true)).toBe('ok');
    const row = await chart();
    expect(row.chart_series.prefixCacheHitRate).toEqual([{ t: 0, value: 0.25 }]);
    expect(await benchmarks()).toEqual(before);
  });

  it('stale-only repairs still update legacy rates', async () => {
    await prepare();
    expect(await backfillChartSeriesRow(sql, 1, false)).toBe('ok');
    const [first] = await benchmarks();
    expect(first.metrics.server_gpu_cache_hit_rate).toBe(0.25);
  });

  it('withholds partial coverage on a new chart while keeping raw workers', async () => {
    await prepare({ ...coverage, total_requests_completed: 10 });
    expect(await backfillChartSeriesRow(sql, 1, true)).toBe('ok');
    const { chart_series: next } = await chart();
    expect(next).toMatchObject({ prefillTps: [], decodeTps: [], prefixCacheHitRate: [] });
    expect(next.metricSources[0].promptTps).toEqual([{ t: 0, value: 100 }]);
    expect(next.metricSources[1].generationTps).toEqual([{ t: 0, value: 50 }]);
  });

  it('skips the entire previous chart and summary when service coverage is rejected', async () => {
    await prepare();
    expect(await backfillChartSeriesRow(sql, 1, true)).toBe('ok');
    const before = await chart();
    await prepare({ ...coverage, total_requests_completed: 10 });
    expect(await backfillChartSeriesRow(sql, 1, true)).toBe('skipped');
    expect(await chart()).toEqual(before);
  });

  it('still rejects a lost gauge alongside withheld throughput, empty data and corrupt gzip', async () => {
    await prepare({ ...coverage, total_requests_completed: 10 });
    const points = [{ t: 0, value: 1 }];
    await sql`update agentic_trace_replay set chart_series = ${{ kvCacheUsage: points, prefillTps: points }}::jsonb`;
    await expect(backfillChartSeriesRow(sql, 1, true)).rejects.toThrow('kvCacheUsage became empty');
    await sql`update agentic_trace_replay set chart_series = ${{ prefillTps: points }}::jsonb,
      server_metrics_json_gz = ${gzipSync('{"metrics":{}}')}`;
    await expect(backfillChartSeriesRow(sql, 1, true)).rejects.toThrow('prefillTps became empty');
    await sql`update agentic_trace_replay set server_metrics_json_gz = ${Buffer.from('invalid')}`;
    await expect(backfillChartSeriesRow(sql, 1, true)).rejects.toThrow(
      'Could not compute chart_series',
    );
    const row = await chart();
    expect(row.chart_series).toEqual({ prefillTps: points });
  });

  it('rebuilds from the coverage another writer committed after the backfill read the row', async () => {
    await prepare({ ...coverage, total_requests_completed: 10 });
    const racing = racingWriter(1, (target) =>
      target.begin(async (tx) => {
        await tx`update benchmark_results set metrics = metrics || ${JSON.stringify(coverage)}::jsonb where id = 10`;
        await tx`update agentic_trace_replay set chart_series = ${JSON.stringify({ version: CHART_SERIES_VERSION })}::jsonb where id = 1`;
      }),
    );

    expect(await backfillChartSeriesRow(racing, 1, true)).toBe('ok');
    const { chart_series: next } = await chart();
    expect(next).toMatchObject({
      version: CHART_SERIES_VERSION,
      prefillTps: [{ t: 0, value: 100 }],
      decodeTps: [{ t: 0, value: 50 }],
    });
  });

  it('fails the row when another writer keeps changing it', async () => {
    await prepare();
    const racing = racingWriter(
      3,
      (target) =>
        target`update agentic_trace_replay set chart_series_summary_version = 0 where id = 1`,
    );

    await expect(backfillChartSeriesRow(racing, 1, true)).rejects.toThrow(
      'row kept changing during the backfill',
    );
    const after = await chart();
    expect(after.chart_series).toEqual({ version: CHART_SERIES_VERSION - 1 });
  });
});

describe('writeChartSeriesBackfill', () => {
  it('rolls back the chart version if updating rates fails, then repairs both on retry', async () => {
    await db.exec(`
      alter table benchmark_results add constraint reject_repair
      check ((metrics->>'server_gpu_cache_hit_rate')::numeric < 0.9)
    `);
    try {
      await expect(
        writeChartSeriesBackfill(sql, 1, series, { gpu: 0.97, cpu: null }),
      ).rejects.toThrow();
      const [row] =
        await sql`select chart_series, chart_series_summary_gz from agentic_trace_replay where id = 1`;
      expect(row.chart_series).toEqual({ version: CHART_SERIES_VERSION - 1 });
      expect(row.chart_series_summary_gz).toBeNull();
      const rows =
        await sql`select metrics->>'server_gpu_cache_hit_rate' as rate from benchmark_results order by id`;
      expect(rows.map((entry) => entry.rate)).toEqual(['0.48', '0.48', '0.2', '0.85']);
    } finally {
      await db.exec('alter table benchmark_results drop constraint reject_repair');
    }

    expect(await writeChartSeriesBackfill(sql, 1, series, { gpu: 0.97, cpu: null })).toBe(true);
    const [row] =
      await sql`select chart_series, chart_series_summary_gz, chart_series_summary_version from agentic_trace_replay where id = 1`;
    expect(row.chart_series).toMatchObject({
      version: CHART_SERIES_VERSION,
      prefixCacheHitRate: [],
      metricSources: [],
    });
    expect(row.chart_series_summary_version).toBe(CHART_SERIES_SUMMARY_VERSION);
    expect(JSON.parse(gunzipSync(row.chart_series_summary_gz as Buffer).toString())).toMatchObject({
      prefixCacheHitRate: [],
    });
    const rows = await sql`select metrics from benchmark_results order by id`;
    // Unlabelled rows linked before the label are updated as before; a producer label is kept.
    expect(rows.map((entry) => entry.metrics)).toEqual([
      { server_gpu_cache_hit_rate: 0.97, other: 42 },
      { server_gpu_cache_hit_rate: 0.97 },
      { server_gpu_cache_hit_rate: 0.2 },
      { server_gpu_cache_hit_rate: 0.85, server_cache_hit_rate_source: 'producer' },
    ]);
  });

  it('leaves both chart and row rates untouched when a newer parser has written the trace', async () => {
    const newer = { version: CHART_SERIES_VERSION + 1, prefixCacheHitRate: [{ t: 0, value: 0.8 }] };
    await sql`update agentic_trace_replay set chart_series = ${newer}::jsonb where id = 1`;
    expect(await writeChartSeriesBackfill(sql, 1, series, { gpu: 0.97, cpu: null })).toBe(false);
    const [row] = await sql`select chart_series from agentic_trace_replay where id = 1`;
    expect(row.chart_series).toEqual(newer);
    const rows =
      await sql`select metrics->>'server_gpu_cache_hit_rate' as rate from benchmark_results order by id`;
    expect(rows.map((entry) => entry.rate)).toEqual(['0.48', '0.48', '0.2', '0.85']);
  });

  it('refreshes the chart without replacing row rates when counters cannot establish a rate', async () => {
    expect(await writeChartSeriesBackfill(sql, 1, series, null)).toBe(true);
    const [row] =
      await sql`select chart_series->>'version' as version from agentic_trace_replay where id = 1`;
    expect(Number(row.version)).toBe(CHART_SERIES_VERSION);
    const rows =
      await sql`select metrics->>'server_gpu_cache_hit_rate' as rate from benchmark_results order by id`;
    expect(rows.map((entry) => entry.rate)).toEqual(['0.48', '0.48', '0.2', '0.85']);
  });
});
