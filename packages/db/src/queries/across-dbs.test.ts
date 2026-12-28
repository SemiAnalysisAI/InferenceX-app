import type { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, describe, expect, it } from 'bun:test';

import type { Sql } from '../etl/db-utils';
import { DOWNSTREAM_ID_START } from '../lib/downstream-ids';
import { reserveDownstreamIds } from '../lib/reserve-downstream-ids';
import { purgeRuns } from '../lib/run-purge';
import { migratedPglite, pgliteDriverSql, type PgliteSql } from '../lib/test-pglite';
import {
  getLatestBenchmarksAcross,
  mergeBenchmarkHistory,
  mergeEvalResults,
  mergeReliabilityStats,
  mergeSubmissionSummaries,
  mergeSubmissionVolumes,
  mergeWorkflowRuns,
  type RunIdentity,
} from './across-dbs';
import { getAllBenchmarksForHistory, getLatestBenchmarks, type BenchmarkRow } from './benchmarks';
import { getAllEvalResults, type EvalRow } from './evaluations';
import { getReliabilityStats } from './reliability';
import {
  getSubmissionSummary,
  getSubmissionVolume,
  type SubmissionSummaryRunRow,
} from './submissions';
import type { WorkflowRunRow } from './workflow-info';

const OWN = DOWNSTREAM_ID_START;
const MODEL = 'glm5.2';

const CONFIGS = {
  shared: `('${MODEL}', 'gb300', 'dynamo-trt', 'fp4', 'none', false, 8, 8, 8, 8)`,
  publicOnly: `('${MODEL}', 'b200', 'sglang', 'fp8', 'none', false, 8, 8, 8, 8)`,
  ownOnly: `('${MODEL}', 'mi455x', 'vllm', 'fp4', 'none', false, 8, 8, 8, 8)`,
};

interface Run {
  id: number;
  githubId: number;
  started: string;
  points: [id: number, config: keyof typeof CONFIGS, conc: number][];
}

const PUBLIC_RUNS: Run[] = [
  {
    id: 11,
    githubId: 111,
    started: '12:00',
    points: [
      [1, 'shared', 8],
      [2, 'shared', 16],
      [3, 'publicOnly', 8],
    ],
  },
  { id: 12, githubId: 333, started: '16:00', points: [[4, 'publicOnly', 8]] },
];
const OWN_RUNS: Run[] = [
  {
    id: OWN,
    githubId: 222,
    started: '14:00',
    points: [
      [OWN, 'shared', 8],
      [OWN + 1, 'shared', 32],
      [OWN + 2, 'ownOnly', 8],
    ],
  },
];

async function load(db: PGlite, runs: Run[]): Promise<void> {
  const configs = [...new Set(runs.flatMap((run) => run.points.map(([, config]) => config)))];
  for (const config of configs) {
    await db.exec(`INSERT INTO configs (model, hardware, framework, precision, spec_method,
      disagg, prefill_tp, decode_tp, num_prefill_gpu, num_decode_gpu) VALUES ${CONFIGS[config]}`);
  }
  for (const run of runs) {
    await db.exec(`INSERT INTO workflow_runs (id, github_run_id, run_attempt, name, status,
      conclusion, created_at, run_started_at, date, html_url)
      VALUES (${run.id}, ${run.githubId}, 1, 'Run Sweep', 'completed', 'success',
        '2026-09-11T${run.started}:00Z', '2026-09-11T${run.started}:00Z', '2026-09-11',
        'https://github.com/o/r/actions/runs/${run.githubId}')`);
    for (const [id, config, conc] of run.points) {
      const [model, hardware, framework] = CONFIGS[config]
        .slice(1)
        .split(', ')
        .map((v) => v.replaceAll("'", ''));
      await db.exec(`INSERT INTO benchmark_results (id, workflow_run_id, config_id, benchmark_type,
        date, conc, offload_mode, image, metrics)
        SELECT ${id}, ${run.id}, c.id, 'agentic_traces', '2026-09-11', ${conc}, 'off', 'img', '{}'
        FROM configs c WHERE c.model = '${model}' AND c.hardware = '${hardware}'
          AND c.framework = '${framework}'`);
    }
  }
}

function ids(rows: { id: number }[]): number[] {
  return rows.map((row) => Number(row.id)).toSorted((a, b) => a - b);
}

describe('getLatestBenchmarksAcross', () => {
  const dbs: PGlite[] = [];
  let combined: PgliteSql;
  let split: PgliteSql[];

  beforeAll(async () => {
    dbs.push(await migratedPglite(), await migratedPglite(), await migratedPglite());
    await load(dbs[0]!, [...PUBLIC_RUNS, ...OWN_RUNS]);
    await load(dbs[1]!, PUBLIC_RUNS);
    await load(dbs[2]!, OWN_RUNS);
    combined = await pgliteDriverSql(dbs[0]!);
    split = [await pgliteDriverSql(dbs[1]!), await pgliteDriverSql(dbs[2]!)];
  }, 60_000);

  afterAll(async () => {
    await Promise.all([combined, ...(split ?? [])].map((sql) => sql?.end()));
    await Promise.all(dbs.map((db) => db.close()));
  });

  it.each([
    ['current', undefined, undefined, undefined],
    ['dated', '2026-09-11', undefined, undefined],
    ['exact date', '2026-09-11', true, undefined],
    ['as of the earliest public run', '2026-09-11', false, '111'],
    ['as of the downstream run', '2026-09-11', false, '222'],
  ] as const)(
    'answers %s like one database holding every run',
    async (_case, date, exact, asOf) => {
      const expected = ids(await getLatestBenchmarks(combined, MODEL, date, exact, asOf));
      expect(ids(await getLatestBenchmarksAcross(split, MODEL, date, exact, asOf))).toEqual(
        expected,
      );
    },
  );

  it('takes each curve from the newer run, whichever database holds it', async () => {
    expect(ids(await getLatestBenchmarksAcross(split, MODEL))).toEqual([4, OWN, OWN + 1, OWN + 2]);
    expect(ids(await getLatestBenchmarksAcross(split, MODEL, '2026-09-11', false, '111'))).toEqual([
      1, 2, 3,
    ]);
  });

  it('lists every snapshot of both databases in history', async () => {
    const expected = ids(
      await getAllBenchmarksForHistory(combined, MODEL, null, null, 'agentic_traces'),
    );
    const parts = await Promise.all(
      split.map((sql) => getAllBenchmarksForHistory(sql, MODEL, null, null, 'agentic_traces')),
    );
    expect(ids(mergeBenchmarkHistory(parts))).toEqual(expected);
  });
});

interface AttemptRun {
  githubId: number;
  attempt: number;
  started: string;
  concs: number[];
}

// R is promoted and still in both databases, and public's copy is still incomplete. Z's second
// attempt was ingested downstream after public got the first one.
const R: AttemptRun = { githubId: 4242, attempt: 1, started: '12:00', concs: [4, 8] };
const PARTLY_COPIED_R: AttemptRun = { ...R, concs: [4] };
const X: AttemptRun = { githubId: 111, attempt: 1, started: '10:00', concs: [16] };
const Y: AttemptRun = { githubId: 222, attempt: 1, started: '14:00', concs: [32] };
const Z1: AttemptRun = { githubId: 555, attempt: 1, started: '15:00', concs: [64] };
const Z2: AttemptRun = { githubId: 555, attempt: 2, started: '16:00', concs: [128] };

async function loadAttempts(db: PGlite, runs: AttemptRun[]): Promise<void> {
  await db.exec(`INSERT INTO configs (hardware, framework, model, precision, spec_method, disagg,
    is_multinode, prefill_tp, prefill_ep, prefill_dp_attention, prefill_num_workers, decode_tp,
    decode_ep, decode_dp_attention, decode_num_workers, num_prefill_gpu, num_decode_gpu)
    VALUES ('mi455x', 'vllm', 'dsr1', 'fp4', 'none', false, false, 8, 1, false, 0, 8, 1, false, 0,
      8, 8)`);
  for (const run of runs) {
    await db.exec(`
      INSERT INTO workflow_runs (github_run_id, run_attempt, name, status, conclusion, created_at,
        run_started_at, date)
      VALUES (${run.githubId}, ${run.attempt}, 'Run Sweep', 'completed', 'success',
        '2026-09-11T${run.started}:00Z', '2026-09-11T${run.started}:00Z', '2026-09-11');
      INSERT INTO benchmark_results (workflow_run_id, config_id, benchmark_type, date, isl, osl,
        conc, metrics, offload_mode, image)
      SELECT wr.id, c.id, 'single_turn', '2026-09-11', 1024, 1024, conc,
        jsonb_build_object('tput_per_gpu', conc), 'off', 'img'
      FROM workflow_runs wr, configs c, unnest(array[${run.concs.join(',')}]) AS conc
      WHERE wr.github_run_id = ${run.githubId} AND wr.run_attempt = ${run.attempt};
      INSERT INTO run_stats (workflow_run_id, date, hardware, n_success, total)
      SELECT id, '2026-09-11', 'mi455x', ${run.concs.length}, ${run.concs.length}
      FROM workflow_runs WHERE github_run_id = ${run.githubId} AND run_attempt = ${run.attempt};
      INSERT INTO eval_results (workflow_run_id, config_id, task, date, conc, metrics)
      SELECT wr.id, c.id, 'gsm8k', '2026-09-11', ${run.concs[0]},
        jsonb_build_object('em', ${run.concs[0]})
      FROM workflow_runs wr, configs c
      WHERE wr.github_run_id = ${run.githubId} AND wr.run_attempt = ${run.attempt};
    `);
  }
}

function canonical(rows: object[]): string[] {
  return rows.map((row) => JSON.stringify(row)).toSorted();
}

function evalView(rows: EvalRow[]): string[] {
  return canonical(
    rows.map(({ task, conc, date, metrics, timestamp }) => ({
      task,
      conc,
      date,
      metrics,
      timestamp,
    })),
  );
}

function historyView(rows: BenchmarkRow[]): string[] {
  return canonical(
    rows.map(({ conc, curve_date, curve_run_started_at, metrics }) => ({
      conc,
      curve_date,
      curve_run_started_at,
      metrics,
    })),
  );
}

describe('a run both databases hold', () => {
  const dbs: PGlite[] = [];
  let combined: PgliteSql;
  let split: PgliteSql[];

  beforeAll(async () => {
    dbs.push(await migratedPglite(), await migratedPglite(), await migratedPglite());
    await loadAttempts(dbs[0]!, [R, X, Y, Z1, Z2]);
    await loadAttempts(dbs[1]!, [PARTLY_COPIED_R, X, Z1]);
    await loadAttempts(dbs[2]!, [R, Y, Z2]);
    combined = await pgliteDriverSql(dbs[0]!);
    split = [await pgliteDriverSql(dbs[1]!), await pgliteDriverSql(dbs[2]!)];
  }, 60_000);

  afterAll(async () => {
    await Promise.all([combined, ...(split ?? [])].map((sql) => sql?.end()));
    await Promise.all(dbs.map((db) => db.close()));
  });

  it('counts its run_stats once, from the latest attempt and the own copy', async () => {
    const merged = mergeReliabilityStats(await Promise.all(split.map(getReliabilityStats)));
    expect(canonical(merged)).toEqual(
      canonical(mergeReliabilityStats([await getReliabilityStats(combined)])),
    );
    expect(merged.reduce((sum, row) => sum + row.total, 0)).toBe(5);
  });

  it('lists its eval results once', async () => {
    const merged = mergeEvalResults(await Promise.all(split.map(getAllEvalResults)));
    expect(evalView(merged)).toEqual(
      evalView(mergeEvalResults([await getAllEvalResults(combined)])),
    );
    expect(merged.map((row) => row.conc).toSorted((a, b) => a! - b!)).toEqual([4, 16, 32, 128]);
  });

  it('counts its datapoints once in submission summaries and volumes', async () => {
    const summaries = mergeSubmissionSummaries(await Promise.all(split.map(getSubmissionSummary)));
    expect(summaries).toEqual(mergeSubmissionSummaries([await getSubmissionSummary(combined)]));
    expect(summaries).toMatchObject([
      {
        total_datapoints: 5,
        distinct_concurrencies: 5,
        distinct_sequences: 1,
        scenarios: ['1k/1k'],
        max_concurrency: 128,
      },
    ]);
    const volumes = mergeSubmissionVolumes(await Promise.all(split.map(getSubmissionVolume)));
    expect(volumes).toEqual(mergeSubmissionVolumes([await getSubmissionVolume(combined)]));
    expect(volumes).toEqual([{ date: '2026-09-11', hardware: 'mi455x', datapoints: 5 }]);
  });

  it('lists each history point of the run once, from the own copy', async () => {
    const parts = await Promise.all(
      [...split, combined].map((sql) => getAllBenchmarksForHistory(sql, 'dsr1', 1024, 1024)),
    );
    const merged = mergeBenchmarkHistory(parts.slice(0, 2));
    expect(historyView(merged)).toEqual(historyView(mergeBenchmarkHistory(parts.slice(2))));
    expect(merged.map((row) => row.conc).toSorted((a, b) => a - b)).toEqual([4, 8, 16, 32, 128]);
  });
});

it('finds the latest points of a run promoted while the own query stalls', async () => {
  const [pub, own] = [await migratedPglite(), await migratedPglite()];
  await loadAttempts(own, [R]);
  const [pubSql, ownSql] = [await pgliteDriverSql(pub), await pgliteDriverSql(own)];
  try {
    const ownQueried = Promise.withResolvers<void>();
    const ownConnection = Promise.withResolvers<void>();
    const stalledOwn = ((strings: TemplateStringsArray, ...values: never[]) => {
      ownQueried.resolve();
      return ownConnection.promise.then(() => ownSql(strings, ...values));
    }) as unknown as PgliteSql;
    let publicQueried = false;
    const watchedPublic = ((strings: TemplateStringsArray, ...values: never[]) => {
      publicQueried = true;
      return pubSql(strings, ...values);
    }) as unknown as PgliteSql;
    const latest = getLatestBenchmarksAcross([watchedPublic, stalledOwn], 'dsr1');
    await ownQueried.promise;
    // Public is asked only after the own database answers, so it sees whatever the promotion
    // committed before that.
    expect(publicQueried).toBe(false);
    // The promotion copies R to public, then purges it downstream.
    await loadAttempts(pub, [R]);
    const [{ id }] = await ownSql`SELECT id FROM workflow_runs WHERE github_run_id = ${R.githubId}`;
    await ownSql.begin((tx) => purgeRuns(tx as unknown as Sql, [Number(id)]));
    ownConnection.resolve();
    const rows = await latest;
    expect(rows.map((row) => row.conc).toSorted((a, b) => a - b)).toEqual(R.concs);
  } finally {
    await Promise.all([pubSql.end(), ownSql.end()]);
    await Promise.all([pub.close(), own.close()]);
  }
}, 60_000);

it('takes the latest points of a run both databases hold from the own copy', async () => {
  const [pub, own] = [await migratedPglite(), await migratedPglite()];
  const [pubSql, ownSql] = [await pgliteDriverSql(pub), await pgliteDriverSql(own)];
  try {
    await reserveDownstreamIds(ownSql as unknown as Sql);
    await loadAttempts(pub, [PARTLY_COPIED_R]);
    await loadAttempts(own, [R]);
    const rows = await getLatestBenchmarksAcross([pubSql, ownSql], 'dsr1');
    expect(rows.map((row) => row.conc).toSorted((a, b) => a - b)).toEqual(R.concs);
  } finally {
    await Promise.all([pubSql.end(), ownSql.end()]);
    await Promise.all([pub.close(), own.close()]);
  }
}, 60_000);

// Each row is its own run unless the test says otherwise.
function evalRow(overrides: Partial<EvalRow & RunIdentity>): EvalRow & RunIdentity {
  return {
    github_run_id: overrides.id ?? 1,
    run_attempt: 1,
    id: 1,
    config_id: 1,
    hardware: 'b200',
    framework: 'vllm',
    model: MODEL,
    precision: 'fp8',
    spec_method: 'none',
    spec_algorithm: null,
    spec_draft_model: null,
    disagg: false,
    is_multinode: false,
    prefill_tp: 8,
    prefill_ep: 1,
    prefill_dp_attention: false,
    prefill_num_workers: 0,
    decode_tp: 8,
    decode_ep: 1,
    decode_dp_attention: false,
    decode_num_workers: 0,
    num_prefill_gpu: 8,
    num_decode_gpu: 8,
    task: 'gsm8k',
    date: '2026-09-11',
    conc: 8,
    metrics: {},
    timestamp: '2026-09-11T00:00:00Z',
    run_url: null,
    ...overrides,
  };
}

describe('mergeEvalResults', () => {
  it('gives a downstream row the public id of its config, or one no public config has', () => {
    const merged = mergeEvalResults([
      [evalRow({ id: 1, config_id: 7 }), evalRow({ id: 2, config_id: 5, hardware: 'h100' })],
      [
        evalRow({ id: OWN, config_id: 5 }),
        evalRow({ id: OWN + 1, config_id: 7, hardware: 'mi455x' }),
      ],
    ]);
    const configOf = Object.fromEntries(merged.map((row) => [row.id, row.config_id]));
    expect(configOf[OWN]).toBe(7);
    expect(configOf[OWN + 1]).not.toBe(5);
    expect(configOf[OWN + 1]).not.toBe(7);
  });

  it('keeps the public config id for a run the own database wins', () => {
    const [merged] = mergeEvalResults([
      [evalRow({ id: 1, github_run_id: 42, config_id: 7 })],
      [evalRow({ id: OWN, github_run_id: 42, config_id: 5 })],
    ]);
    expect(merged).toMatchObject({ id: OWN, config_id: 7 });
  });

  it('orders rows newest first, then by hardware', () => {
    const merged = mergeEvalResults([
      [evalRow({ id: 1, date: '2026-09-10', hardware: 'b200' })],
      [
        evalRow({ id: OWN, date: '2026-09-11', hardware: 'mi455x' }),
        evalRow({ id: OWN + 1, date: '2026-09-10', hardware: 'a100' }),
      ],
    ]);
    expect(merged.map((row) => row.id)).toEqual([OWN, OWN + 1, 1]);
  });
});

const SUMMARY_CONFIG = {
  model: MODEL,
  hardware: 'b200',
  framework: 'vllm',
  precision: 'fp8',
  spec_method: 'none',
  disagg: false,
  is_multinode: false,
  num_prefill_gpu: 8,
  num_decode_gpu: 8,
  prefill_tp: 8,
  prefill_ep: 1,
  decode_tp: 8,
  decode_ep: 1,
  date: '2026-09-11',
};

function summaryRun(overrides: Partial<SubmissionSummaryRunRow>): SubmissionSummaryRunRow {
  return {
    ...SUMMARY_CONFIG,
    github_run_id: 1,
    run_attempt: 1,
    total_datapoints: 10,
    sequences: ['single_turn/1024/1024'],
    concurrencies: [8, 64],
    max_concurrency: 64,
    image: null,
    ...overrides,
  };
}

describe('mergeSubmissionSummaries', () => {
  it('adds up the runs of a config on one date and keeps other configs apart', () => {
    const merged = mergeSubmissionSummaries([
      [summaryRun({})],
      [
        summaryRun({
          github_run_id: 2,
          total_datapoints: 4,
          sequences: ['agentic_traces', 'single_turn/1024/1024'],
          concurrencies: [64, 128],
          max_concurrency: 128,
          image: 'img',
        }),
        summaryRun({ github_run_id: 2, hardware: 'mi455x', total_datapoints: 1 }),
      ],
    ]);
    expect(merged).toEqual([
      {
        ...SUMMARY_CONFIG,
        total_datapoints: 14,
        distinct_sequences: 2,
        scenarios: ['1k/1k', 'agentic-traces'],
        distinct_concurrencies: 3,
        max_concurrency: 128,
        image: 'img',
      },
      {
        ...SUMMARY_CONFIG,
        hardware: 'mi455x',
        total_datapoints: 1,
        distinct_sequences: 1,
        scenarios: ['1k/1k'],
        distinct_concurrencies: 2,
        max_concurrency: 64,
        image: null,
      },
    ]);
  });
});

function workflowRun(githubId: number, createdAt: string, attempt = 1): WorkflowRunRow {
  return {
    github_run_id: githubId,
    name: 'Run Sweep',
    conclusion: 'success',
    run_attempt: attempt,
    html_url: null,
    created_at: createdAt,
    date: '2026-09-11',
  };
}

describe('mergeWorkflowRuns', () => {
  it('lists a run attempt held by both databases once, in creation order', () => {
    expect(
      mergeWorkflowRuns([
        [workflowRun(1, '2026-09-11T12:00:00Z'), workflowRun(3, '2026-09-11T16:00:00Z')],
        [
          workflowRun(2, '2026-09-11T14:00:00Z'),
          workflowRun(3, '2026-09-11T16:00:00Z'),
          workflowRun(3, '2026-09-11T17:00:00Z', 2),
        ],
      ]).map((row) => `${row.github_run_id}#${row.run_attempt}`),
    ).toEqual(['1#1', '2#1', '3#1', '3#2']);
  });
});
