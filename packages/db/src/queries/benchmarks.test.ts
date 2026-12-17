import { describe, expect, it, mock } from 'bun:test';

import { getAllBenchmarksForHistory, getBenchmarksForRun, getLatestBenchmarks } from './benchmarks';

interface CapturedQuery {
  text: string;
  values: unknown[];
}

function captureSql() {
  let query: CapturedQuery = { text: '', values: [] };
  const sql = mock((strings: TemplateStringsArray, ...values: unknown[]) => {
    query = {
      text: strings.join('?').replaceAll(/\s+/gu, ' ').trim(),
      values,
    };
    return Promise.resolve([]);
  });
  return {
    sql: sql as unknown as Parameters<typeof getBenchmarksForRun>[0],
    query: () => query,
    calls: () => sql.mock.calls.length,
  };
}

describe('append-only benchmark snapshots', () => {
  it('seeds a run snapshot from only the requested run, then walks older runs', async () => {
    const captured = captureSql();

    await getBenchmarksForRun(captured.sql, 'dsv4', 123456);
    expect(captured.calls()).toBe(1);

    const { text, values } = captured.query();
    expect(text).toContain('WITH RECURSIVE ranked_runs AS');
    expect(text).toContain('FROM ranked_runs WHERE github_run_id = ? UNION ALL');
    expect(text).not.toContain('seed_runs AS');
    expect(text).not.toContain('r.date <=');
    expect(text).toContain('WHERE current.append_only');
    expect(text).toContain('current.chain_images ->> older_line.key <> older_line.value');
    expect(text).toContain('older.curve_scope = current.curve_scope');
    expect(text).toContain('unnest(cr.point_ids) AS point(id)');
    expect(text).toContain('br.recipe_fingerprint, br.conc, cr.run_rank');
    expect(text).toContain('br.workflow_run_id, wr.run_started_at::text');
    expect(text).toContain('sp.snapshot_date::text AS curve_date');
    expect(text).toContain('snapshot_wr.id = sp.snapshot_workflow_run_id');
    expect(values).toEqual([['dsv4'], 123456]);
  });

  it('chooses latest seeds under both the date and as-of-run cutoffs', async () => {
    const captured = captureSql();

    await getLatestBenchmarks(captured.sql, 'dsv4', '2026-08-01', false, '456789');

    const { text, values } = captured.query();
    expect(text).toContain('seed_runs AS ( SELECT DISTINCT ON');
    expect(text).toContain('FROM ranked_runs r WHERE r.date <= ?::date');
    expect(text).toContain('lwr.github_run_id = ?');
    expect(text).toContain('FROM seed_runs UNION ALL');
    expect(text).not.toContain('WHERE run_rank = 1');
    expect(values).toEqual([['dsv4'], '2026-08-01', 456789]);
  });

  it('keeps exact-date seeds independent from the main-chart run cutoff', async () => {
    const captured = captureSql();

    await getLatestBenchmarks(captured.sql, 'dsv4', '2026-08-01', true, '456789');

    const { text, values } = captured.query();
    expect(text).toContain('FROM ranked_runs r WHERE r.date = ?::date');
    expect(text).not.toContain('lwr.github_run_id = ?');
    expect(values).toEqual([['dsv4'], '2026-08-01']);
  });

  it('stamps maintained latest rows with a separate logical identity', async () => {
    const captured = captureSql();

    await getLatestBenchmarks(captured.sql, 'dsv4');

    const { text } = captured.query();
    expect(text).toContain('FROM latest_benchmark_points p');
    expect(text).toContain('lb.date::text, lb.workflow_run_id');
    expect(text).toContain('p.snapshot_date::text AS curve_date');
    expect(text).toContain('lb.recipe_fingerprint,');
    expect(text).toContain('snapshot_wr.id = p.snapshot_workflow_run_id');
  });

  it('seeds every filtered sequence run as a distinct historical snapshot', async () => {
    const captured = captureSql();

    await getAllBenchmarksForHistory(captured.sql, 'dsv4', 8192, 1024);

    const { text, values } = captured.query();
    expect(text).toContain('AND l.isl = ? AND l.osl = ?');
    expect(text).toContain('FROM ranked_runs UNION ALL');
    expect(text).not.toContain('WHERE github_run_id = ?');
    expect(text).not.toContain('seed_runs AS');
    expect(text).toContain('cr.snapshot_workflow_run_id, br.config_id');
    expect(text).toContain('br.recipe_fingerprint, br.conc, cr.run_rank');
    expect(text).toContain("br.metrics - '{std_ttft,std_tpot");
    expect(text).toContain('ORDER BY sp.snapshot_date, c.id, br.conc');
    expect(values).toEqual([['dsv4'], 8192, 1024]);
  });

  it('filters agentic history by scenario without imposing sequence lengths', async () => {
    const captured = captureSql();

    await getAllBenchmarksForHistory(captured.sql, 'dsv4', null, null, 'agentic_traces');

    const { text, values } = captured.query();
    expect(text).toContain("AND l.benchmark_type = 'agentic_traces'");
    expect(text).not.toContain('AND br.isl = ?');
    expect(text).toContain('FROM ranked_runs UNION ALL');
    expect(values).toEqual([['dsv4']]);
  });
});

describe('stored per-pool basis on read', () => {
  // An agentic disaggregated row the backfill has not reached yet: the producer
  // divided input and output by all 16 chips.
  const unbackfilled = {
    benchmark_type: 'agentic_traces',
    disagg: true,
    num_prefill_gpu: 4,
    num_decode_gpu: 12,
    prefill_num_workers: 1,
    decode_num_workers: 3,
    metrics: {
      tput_per_gpu: 1000,
      input_tput_per_gpu: 900,
      output_tput_per_gpu: 100,
      total_prompt_tokens: 9000,
      total_generation_tokens: 1000,
      total_requests_completed: 10,
      mean_input_tokens: 900,
      mean_output_tokens_actual: 100,
      server_gpu_cache_hit_rate: 0.4,
      server_cpu_cache_hit_rate: 0.1,
    },
  };
  const sqlReturning = () =>
    mock(() =>
      Promise.resolve([
        structuredClone(unbackfilled),
        {
          ...unbackfilled,
          metrics: { ...unbackfilled.metrics, server_metrics_ingest_version: 1 },
        },
      ]),
    ) as unknown as Parameters<typeof getBenchmarksForRun>[0];

  it.each([
    [
      'latest (materialized view)',
      (sql: Parameters<typeof getLatestBenchmarks>[0]) => getLatestBenchmarks(sql, 'dsv4'),
    ],
    [
      'latest (dated)',
      (sql: Parameters<typeof getLatestBenchmarks>[0]) =>
        getLatestBenchmarks(sql, 'dsv4', '2026-08-01'),
    ],
    [
      'exact date',
      (sql: Parameters<typeof getLatestBenchmarks>[0]) =>
        getLatestBenchmarks(sql, 'dsv4', '2026-08-01', true),
    ],
    [
      'exact run',
      (sql: Parameters<typeof getLatestBenchmarks>[0]) => getBenchmarksForRun(sql, 'dsv4', 123),
    ],
    [
      'history',
      (sql: Parameters<typeof getLatestBenchmarks>[0]) =>
        getAllBenchmarksForHistory(sql, 'dsv4', null, null, 'agentic_traces'),
    ],
  ])('rescales unbackfilled agentic rows on the %s path', async (_label, read) => {
    const [row, marked] = await read(sqlReturning());
    expect(row!.metrics).toMatchObject({
      total_prompt_tokens: 9000,
      total_generation_tokens: 1000,
      server_gpu_cache_hit_rate: 0.4,
      server_cpu_cache_hit_rate: 0.1,
    });
    expect(row!.metrics).not.toHaveProperty('server_counter_status');
    expect(row!.metrics).not.toHaveProperty('server_cache_available');
    expect(marked!.metrics).toMatchObject({
      server_counter_status: 'unverified',
      server_cache_available: false,
    });
    expect(marked!.metrics).not.toHaveProperty('total_prompt_tokens');
    expect(marked!.metrics).not.toHaveProperty('server_gpu_cache_hit_rate');
    expect(row!.metrics.input_tput_per_gpu).toBeCloseTo(3600, 9);
    expect(row!.metrics.output_tput_per_gpu).toBeCloseTo((100 * 16) / 12, 9);
    expect(row!.metrics.input_tput_per_total_gpu).toBe(900);
  });
});
