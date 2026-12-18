import { PGlite } from '@electric-sql/pglite';
import { readFileSync, readdirSync } from 'node:fs';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test';
import {
  benchmarkCurveScope,
  curveLineImages,
  extendCurveLineImages,
  MODEL_REGISTRY,
  type BenchmarkCurveInput,
} from '@semianalysisai/inferencex-constants';
import { getStagedChartScopes } from './staged-chart-links';
import { pgliteDriverSql, type PgliteSql } from '../lib/test-pglite';
import { stablePowerPointIdentity } from '../etl/power-publication';
import { applyBenchmarkPointBackfill } from '../etl/run-overrides';
import { getAllBenchmarksForHistory, getBenchmarksForRun, getLatestBenchmarks } from './benchmarks';

let db: PGlite;
let sql: PgliteSql;
let legacyCount: number;
let retainedCount: number;
const ids = (rows: { id: number }[]) => rows.map((r) => Number(r.id)).toSorted((a, b) => a - b);
const currentIds = [2, 3, 4, 5, 6, 7];
async function addRun(
  id: number,
  options: {
    date?: string;
    started?: string;
    append?: boolean;
    status?: string;
    conclusion?: string;
    githubId?: number;
    attempt?: number;
  } = {},
) {
  const date = options.date ?? `2026-09-${String(id).padStart(2, '0')}`;
  await sql`INSERT INTO workflow_runs
    (id, github_run_id, run_attempt, name, status, conclusion, created_at, run_started_at, date, append_only, html_url)
    VALUES (${id}, ${options.githubId ?? id}, ${options.attempt ?? 1}, 'Run Sweep',
      ${options.status ?? 'completed'}, ${options.conclusion ?? 'success'},
      ${date}::timestamptz, ${options.started ?? `${date}T12:00:00Z`}::timestamptz,
      ${date}::date, ${options.append ?? false}, ${`https://github.com/SemiAnalysisAI/InferenceX/actions/runs/${options.githubId ?? id}`})`;
}
async function addPoint(
  id: number,
  run: number,
  config: number,
  conc: number,
  options: {
    image?: string | null;
    offload?: string;
    fingerprint?: string | null;
    error?: string;
    type?: string;
    isl?: number | null;
    osl?: number | null;
    tput?: number;
  } = {},
) {
  await sql`INSERT INTO benchmark_results
    (id, workflow_run_id, config_id, benchmark_type, date, isl, osl, conc, offload_mode, image, recipe_fingerprint, metrics, error)
    SELECT ${id}, id, ${config}, ${options.type ?? 'agentic_traces'}, date,
      ${options.isl ?? null}, ${options.osl ?? null}, ${conc}, ${options.offload ?? 'on'},
      ${options.image === undefined ? 'trt:rc26' : options.image}, ${options.fingerprint === undefined ? `recipe-${id}` : options.fingerprint},
      jsonb_build_object('tput_per_gpu', ${options.tput ?? 100}::numeric), ${options.error ?? null}
    FROM workflow_runs WHERE id = ${run}`;
}
async function seed() {
  await db.exec(`TRUNCATE workflow_runs, configs RESTART IDENTITY CASCADE;
    INSERT INTO configs (id, model, hardware, framework, precision, spec_method, disagg,
      prefill_tp, decode_tp, num_prefill_gpu, num_decode_gpu)
    VALUES (1, 'glm5.2', 'gb300', 'dynamo-trt', 'fp4', 'mtp', false, 8, 8, 8, 8),
      (2, 'glm5.2', 'gb300', 'dynamo-trt', 'fp4', 'mtp', true, 4, 8, 4, 8),
      (3, 'glm5.2', 'gb300', 'sglang', 'fp4', 'none', false, 8, 8, 8, 8),
      (4, 'glm5.2', 'gb300', 'dynamo-trt', 'fp8', 'none', false, 8, 8, 8, 8),
      (5, 'glm5.2', 'gb300', 'dynamo-trt', 'fp4', 'none', false, 8, 8, 8, 8);`);
  await addRun(1, { githubId: 33219706372 });
  await addPoint(1, 1, 1, 1, { offload: 'off', image: 'trt:rc22' });
  await addRun(11, { githubId: 34413290524 });
  for (const [i, conc] of [1, 20, 30, 60, 227, 260].entries()) await addPoint(i + 2, 11, 2, conc);
}
async function expectScopeParity(row: BenchmarkCurveInput) {
  const [result] = await sql`SELECT benchmark_curve_scope(${row.model}, ${row.hardware},
    ${row.framework}, ${row.precision}, ${row.benchmark_type}, ${row.isl ?? null}, ${row.osl ?? null},
    ${row.spec_method}, ${row.disagg}, ${row.offload_mode ?? null}) AS scope`;
  expect(result.scope).toEqual(JSON.parse(benchmarkCurveScope(row)));
}
const CURVE_MODEL = 'glm5.2';
interface CurveEntry {
  scope: string;
  point: string;
  run: number;
  snapshot: number;
}
const byEntry = (a: CurveEntry, b: CurveEntry) =>
  a.scope.localeCompare(b.scope) || a.point.localeCompare(b.point) || a.run - b.run;

// Independent TypeScript model of the curve selection that latest_benchmarks implements in SQL.
// Its input already comes from latest_workflow_runs, so only the latest attempt of each run is seen.
interface CurvePoint {
  identity: Record<string, unknown>;
  image: string | null;
  workflowRunId: number;
  date: string;
  runStartedAt: string | null;
  appendOnly: boolean;
}
const curveInput = (point: CurvePoint) => point.identity as unknown as BenchmarkCurveInput;
const runLineImages = (points: readonly CurvePoint[]) =>
  curveLineImages(points.map((point) => ({ ...curveInput(point), image: point.image })));
function publishedCurve(points: readonly CurvePoint[]): Map<string, CurvePoint[]> {
  const scopes = new Map<string, Map<string, CurvePoint[]>>();
  for (const point of points) {
    const key = benchmarkCurveScope(curveInput(point));
    const runs = scopes.get(key) ?? new Map<string, CurvePoint[]>();
    const runDate = JSON.stringify([point.workflowRunId, point.date]);
    runs.set(runDate, [...(runs.get(runDate) ?? []), point]);
    scopes.set(key, runs);
  }
  const result = new Map<string, CurvePoint[]>();
  for (const [key, runs] of scopes) {
    const byRun = new Map<number, CurvePoint[]>();
    for (const group of runs.values())
      for (const point of group)
        byRun.set(point.workflowRunId, [...(byRun.get(point.workflowRunId) ?? []), point]);
    const ranked = [...runs.values()].sort(
      (a, b) =>
        b[0].date.localeCompare(a[0].date) ||
        (b[0].runStartedAt ? Date.parse(b[0].runStartedAt) : -Infinity) -
          (a[0].runStartedAt ? Date.parse(a[0].runStartedAt) : -Infinity) ||
        b[0].workflowRunId - a[0].workflowRunId,
    );
    const selected = new Map<string, CurvePoint>();
    let chain = runLineImages(ranked[0]);
    for (let index = 0; index < ranked.length; index++) {
      const current = ranked[index];
      for (const point of byRun.get(current[0].workflowRunId) ?? []) {
        const id = stablePowerPointIdentity(point.identity);
        if (!selected.has(id)) selected.set(id, point);
      }
      const older = ranked[index + 1];
      chain =
        current[0].appendOnly && older ? extendCurveLineImages(chain, runLineImages(older)) : null;
      if (!chain) break;
    }
    result.set(key, [...selected.values()]);
  }
  return result;
}
async function loadCurvePoints(): Promise<CurvePoint[]> {
  const rows = await sql`
    SELECT c.*, br.benchmark_type, br.isl, br.osl, br.conc, br.offload_mode,
      br.recipe_fingerprint, br.image, br.date::text AS point_date,
      wr.id AS workflow_run_id, wr.run_started_at::text, wr.append_only
    FROM benchmark_results br
    JOIN configs c ON c.id = br.config_id
    JOIN latest_workflow_runs wr ON wr.id = br.workflow_run_id
    WHERE br.error IS NULL AND c.model = ${CURVE_MODEL}`;
  return rows.map((row) => ({
    identity: row,
    image: row.image as string | null,
    workflowRunId: Number(row.workflow_run_id),
    date: String(row.point_date),
    runStartedAt: row.run_started_at as string | null,
    appendOnly: Boolean(row.append_only),
  }));
}
async function expectSameCurve(state: string) {
  const projected = [...publishedCurve(await loadCurvePoints())]
    .flatMap(([scope, points]) =>
      points.map((point) => ({
        scope,
        point: stablePowerPointIdentity(point.identity),
        run: point.workflowRunId,
        snapshot: points[0].workflowRunId,
      })),
    )
    .toSorted(byEntry);
  expect(projected.length, state).toBeGreaterThan(0);
  for (const [path, rows] of [
    ['latest_benchmarks', await getLatestBenchmarks(sql, CURVE_MODEL)],
    ['dated query', await getLatestBenchmarks(sql, CURVE_MODEL, '9999-12-31')],
  ] as const) {
    const published = rows
      .map((row) => ({
        scope: benchmarkCurveScope(row),
        point: stablePowerPointIdentity({ ...row }),
        run: Number(row.workflow_run_id),
        snapshot: Number(row.curve_workflow_run_id),
      }))
      .toSorted(byEntry);
    expect(published, `${state} (${path})`).toEqual(projected);
  }
}
beforeAll(async () => {
  db = await PGlite.create();
  sql = await pgliteDriverSql(db);
  const dir = new URL('../../migrations/', import.meta.url);
  const migrations = readdirSync(dir)
    .filter((name) => name.endsWith('.sql'))
    .toSorted();
  for (const name of migrations.filter((filename) => filename < '014_'))
    await db.exec(readFileSync(new URL(name, dir), 'utf8'));
  await seed();
  await db.exec('REFRESH MATERIALIZED VIEW latest_benchmarks');
  const [legacy] = await sql`SELECT count(*)::int AS count FROM latest_benchmarks lb
    JOIN configs c ON c.id = lb.config_id WHERE c.model = 'glm5.2'`;
  legacyCount = Number(legacy.count);
  for (const name of migrations.filter((filename) => filename >= '014_'))
    await db.exec(readFileSync(new URL(name, dir), 'utf8'));
  const retained = await db.query<{ count: number }>(
    'SELECT count(*)::int AS count FROM benchmark_results',
  );
  retainedCount = retained.rows[0].count;
}, 20_000);
beforeEach(seed);
afterAll(async () => {
  await sql?.end();
  await db?.close();
});

describe('AgentX curve snapshots in PostgreSQL', () => {
  it('replaces the old AGG/offload-off point in both latest paths without deleting history', async () => {
    expect(legacyCount).toBe(7);
    expect(retainedCount).toBe(7);
    expect(ids(await getLatestBenchmarks(sql, 'glm5.2'))).toEqual(currentIds);
    expect(ids(await getLatestBenchmarks(sql, 'glm5.2', '2026-09-11'))).toEqual(currentIds);
    expect(ids(await getBenchmarksForRun(sql, 'glm5.2', 34413290524))).toEqual(currentIds);
    expect(ids(await getLatestBenchmarks(sql, 'glm5.2', '2026-09-01'))).toEqual([1]);
    expect(ids(await getBenchmarksForRun(sql, 'glm5.2', 33219706372))).toEqual([1]);
    expect(
      ids(await getAllBenchmarksForHistory(sql, 'glm5.2', null, null, 'agentic_traces')),
    ).toEqual([1, ...currentIds]);
  });
  it('retains power audits in maintained and dated snapshots without reviving replaced points', async () => {
    await sql`UPDATE benchmark_results SET power_invalid_reasons = '["sampling_gap_exceeded"]'::jsonb,
      power_audit = '{"expected_gpu_count":16}'::jsonb WHERE id IN (1, 2)`;
    for (const rows of [
      await getLatestBenchmarks(sql, 'glm5.2'),
      await getLatestBenchmarks(sql, 'glm5.2', '2026-09-11'),
    ]) {
      expect(ids(rows)).toEqual(currentIds);
      expect(rows.find((row) => Number(row.id) === 2)).toMatchObject({
        power_invalid_reasons: ['sampling_gap_exceeded'],
        power_audit: { expected_gpu_count: 16 },
      });
      expect(rows.find((row) => Number(row.id) === 3)).toMatchObject({
        power_invalid_reasons: null,
        power_audit: null,
      });
    }
    const historicalRows = await getBenchmarksForRun(sql, 'glm5.2', 33219706372);
    expect(ids(historicalRows.slice(0, 1))).toEqual([1]);
    expect(historicalRows[0]).toMatchObject({
      power_invalid_reasons: ['sampling_gap_exceeded'],
      power_audit: { expected_gpu_count: 16 },
    });
  });
  it('uses the same scope in SQL and TypeScript and preserves point attributes', async () => {
    const old = await getBenchmarksForRun(sql, 'glm5.2', 33219706372);
    for (const row of [...old, ...(await getLatestBenchmarks(sql, 'glm5.2'))]) {
      await expectScopeParity(row);
    }
    expect(old[0]).toMatchObject({ disagg: false, offload_mode: 'off', prefill_tp: 8 });
    const latestRows = await getLatestBenchmarks(sql, 'glm5.2');
    expect(latestRows[0]).toMatchObject({
      disagg: true,
      offload_mode: 'on',
      prefill_tp: 4,
    });
  });
  it('keeps the SQL migration in sync with registered drafter methods', async () => {
    const base = {
      hardware: 'mi355x',
      precision: 'fp4',
      benchmark_type: 'agentic_traces',
      disagg: true,
    };
    for (const { dbKeys, drafterVariants } of Object.values(MODEL_REGISTRY)) {
      for (const variant of drafterVariants ?? []) {
        for (const framework of variant.drafterEngines ?? []) {
          for (const spec_method of [...(variant.drafterSpecMethods ?? []), 'none']) {
            for (const model of dbKeys)
              await expectScopeParity({ ...base, model, framework, spec_method });
          }
        }
      }
    }
  });
  it('replaces Kimi TokenSpeed points within each drafter, including across topology changes', async () => {
    await db.exec(`INSERT INTO configs (id, model, hardware, framework, precision, spec_method,
      disagg, prefill_tp, decode_tp, num_prefill_gpu, num_decode_gpu)
      VALUES (6, 'kimik3.1', 'mi355x', 'tokenspeed', 'fp4', 'mtp', false, 8, 8, 8, 8),
             (7, 'kimik3.1', 'mi355x', 'tokenspeed', 'fp4', 'draft_model', false, 8, 8, 8, 8),
             (8, 'kimik3.1', 'mi355x', 'tokenspeed', 'fp4', 'mtp', true, 8, 8, 8, 8),
             (9, 'kimik3.1', 'mi355x', 'tokenspeed', 'fp4', 'draft_model', true, 8, 8, 8, 8)`);
    const latest = async (date?: string) => ids(await getLatestBenchmarks(sql, 'kimik3.1', date));
    await addRun(12);
    await addPoint(20, 12, 6, 32);
    await addPoint(21, 12, 7, 32);
    await addRun(13, { append: true });
    await addPoint(22, 13, 8, 264);
    expect(await latest()).toEqual([20, 21, 22]);
    expect(ids(await getBenchmarksForRun(sql, 'kimik3.1', 13))).toEqual([20, 22]);

    await addRun(14);
    await addPoint(23, 14, 9, 264, { image: 'tokenspeed:new' });
    expect(await latest()).toEqual([20, 22, 23]);
    await addRun(15);
    await addPoint(24, 15, 8, 264);
    expect(await latest()).toEqual([23, 24]);
    expect(await latest('2026-09-14')).toEqual([20, 22, 23]);
    expect(await latest('2026-09-12')).toEqual([20, 21]);
  });
  it('keeps mixed AGG/disagg and offload points submitted in the same sweep', async () => {
    await addPoint(8, 11, 1, 2, { offload: 'off' });
    expect(ids(await getLatestBenchmarks(sql, 'glm5.2'))).toEqual([...currentIds, 8]);
  });
  it('reconstructs append-only chains across point properties with producer provenance', async () => {
    await addRun(12, { append: true });
    await addPoint(8, 12, 1, 300, { offload: 'off' });
    await addRun(13, { append: true });
    await addPoint(9, 13, 2, 400);
    const rows = await getLatestBenchmarks(sql, 'glm5.2');
    expect(ids(rows)).toEqual([...currentIds, 8, 9]);
    expect(rows.every((r) => Number(r.curve_workflow_run_id) === 13)).toBe(true);
    expect(rows.find((r) => Number(r.id) === 2)?.run_url).toContain('/34413290524/attempts/1');
    expect(ids(await getBenchmarksForRun(sql, 'glm5.2', 12))).toEqual([...currentIds, 8]);
    expect(ids(await getLatestBenchmarks(sql, 'glm5.2', '2026-09-13'))).toEqual(ids(rows));
  });
  it('keeps the 13-point Kimi GB300 curve when four aggregate points are refreshed', async () => {
    await db.exec(`TRUNCATE workflow_runs, configs RESTART IDENTITY CASCADE;
      INSERT INTO configs (id, model, hardware, framework, precision, spec_method, disagg,
        is_multinode, prefill_tp, prefill_num_workers, decode_tp, decode_num_workers,
        num_prefill_gpu, num_decode_gpu)
      VALUES (5, 'kimik3', 'gb300', 'dynamo-vllm', 'fp4', 'mtp', false,
          true, 8, 1, 8, 1, 8, 8),
        (6, 'kimik3', 'gb300', 'dynamo-vllm', 'fp4', 'none', false,
          true, 8, 1, 8, 1, 8, 8),
        (7, 'kimik3', 'gb300', 'dynamo-vllm', 'fp4', 'mtp', true,
          true, 8, 1, 8, 1, 8, 8),
        (8, 'kimik3', 'gb300', 'dynamo-vllm', 'fp4', 'mtp', true,
          true, 8, 1, 8, 2, 8, 16),
        (9, 'kimik3', 'gb300', 'dynamo-vllm', 'fp4', 'mtp', true,
          true, 8, 1, 8, 3, 8, 24);`);
    await addRun(20, { date: '2026-09-12', githubId: 33701025625, attempt: 3 });
    const image = 'vllm/vllm-openai:nightly-dev-arm64-cu13-3696c77';
    const aggregate = [
      [441055, 5, 1, '78c06441e0d4b36f799c18e85c74924c3c47f5e4ce41ca6fa7096dbb1ae3c5c0'],
      [441056, 5, 4, '78c06441e0d4b36f799c18e85c74924c3c47f5e4ce41ca6fa7096dbb1ae3c5c0'],
      [441054, 6, 48, '67563905f379e1c6f83fa12c355ed3299e7c6efbb40b311c0ec64f6da1064d53'],
      [441065, 6, 70, '67563905f379e1c6f83fa12c355ed3299e7c6efbb40b311c0ec64f6da1064d53'],
    ] as const;
    const disaggregated = [
      [441066, 7, 48, '6fd4e09344f47784e503f149eb5721d48d6ef46697dc5fdd64f70e8e97919769'],
      [441064, 7, 52, '6fd4e09344f47784e503f149eb5721d48d6ef46697dc5fdd64f70e8e97919769'],
      [441062, 7, 56, '6fd4e09344f47784e503f149eb5721d48d6ef46697dc5fdd64f70e8e97919769'],
      [441058, 8, 32, '654ab7326aedae681b751505b125bc2303b9784ea3de15270a73541cb1f163a1'],
      [441060, 8, 48, '654ab7326aedae681b751505b125bc2303b9784ea3de15270a73541cb1f163a1'],
      [441061, 8, 64, '654ab7326aedae681b751505b125bc2303b9784ea3de15270a73541cb1f163a1'],
      [441059, 9, 1, 'de789edf167f3d472b9d1ba8b9cec6b4de4b11ae0a59d674f03f0c909411b0d5'],
      [441057, 9, 32, '6c780787606fa74f3ca74f785d1e35fb94f6e8b330f8c376e7a04631eb8b0b4e'],
      [441063, 9, 48, '6c780787606fa74f3ca74f785d1e35fb94f6e8b330f8c376e7a04631eb8b0b4e'],
    ] as const;
    for (const [id, config, conc, fingerprint] of [...aggregate, ...disaggregated])
      await addPoint(id, 20, config, conc, { image, fingerprint });

    await addRun(21, { date: '2026-09-13', githubId: 34744429340, append: true });
    const refreshed = aggregate.map((aggregatePoint, index) => {
      const [, config, conc, fingerprint] = aggregatePoint;
      return [441857 + index, config, conc, fingerprint] as const;
    });
    for (const [id, config, conc, fingerprint] of refreshed)
      await addPoint(id, 21, config, conc, { image, fingerprint });
    await sql`UPDATE benchmark_results SET metrics = metrics || '{"power_valid":1}'::jsonb
      WHERE workflow_run_id = 21`;

    const rows = await getLatestBenchmarks(sql, 'kimik3');
    expect(ids(rows)).toEqual([
      441057, 441058, 441059, 441060, 441061, 441062, 441063, 441064, 441066, 441857, 441858,
      441859, 441860,
    ]);
    expect(rows.filter((row) => row.run_url?.includes('/34744429340/'))).toHaveLength(4);
    expect(rows.filter((row) => row.run_url?.includes('/33701025625/'))).toHaveLength(9);
    expect(rows.filter((row) => row.metrics.power_valid === 1)).toHaveLength(4);
    expect(rows.every((row) => Number(row.curve_workflow_run_id) === 21)).toBe(true);
  });
  it('keeps 35 Kimi H200 points while ten identified latency points are refreshed', async () => {
    await db.exec(`TRUNCATE workflow_runs, configs RESTART IDENTITY CASCADE;
      INSERT INTO configs (id, model, hardware, framework, precision, spec_method, disagg,
        is_multinode, prefill_tp, prefill_ep, prefill_dp_attention, prefill_num_workers,
        decode_tp, decode_ep, decode_dp_attention, decode_num_workers,
        num_prefill_gpu, num_decode_gpu)
      VALUES (10, 'kimik3', 'h200', 'vllm', 'fp4', 'mtp', false,
          true, 16, 32, true, 2, 16, 32, true, 2, 32, 32),
        (11, 'kimik3', 'h200', 'vllm', 'fp4', 'mtp', false,
          true, 8, 32, true, 4, 8, 32, true, 4, 32, 32);`);
    const image = 'vllm/vllm-openai:kimi-k3';
    const latencyRecipe = 'a6aa413ff9af529330e547e9fe13ef32c3d5e83a18887c3ee795df596ce3ecb5';
    const latencyPoints = [
      [438866, 1, 67.62136],
      [438864, 2, 56.78213],
      [438869, 3, 74.38737],
      [438873, 4, 77.1117],
      [438895, 5, 91.94298],
      [438871, 6, 104.97152],
      [438890, 7, 121.47138],
      [438872, 8, 126.20408],
      [438877, 10, 126.53461],
      [438874, 12, 78.83973],
    ] as const;
    const balancedConcurrencies = [1, 2, 3, 4, 5, 6, 7, 8, 10, 12, 14, 16];
    const simpleConcurrencies = [8, 10, 12, 14, 16, 18, 20, 22, 24, 26, 28, 30, 32];
    const latencyConfig = {
      hardware: 'h200',
      framework: 'vllm',
      model: 'kimik3',
      precision: 'fp4',
      specMethod: 'mtp',
      disagg: false,
      isMultinode: true,
      prefillTp: 16,
      prefillEp: 32,
      prefillDpAttn: true,
      prefillNumWorkers: 2,
      decodeTp: 16,
      decodeEp: 32,
      decodeDpAttn: true,
      decodeNumWorkers: 2,
      numPrefillGpu: 32,
      numDecodeGpu: 32,
    } as const;

    await addRun(30, { date: '2026-09-12', githubId: 30781313910, attempt: 3 });
    for (const [id, conc, tput] of latencyPoints) {
      const applied = applyBenchmarkPointBackfill(30781313910, 3, {
        configId: 10,
        config: latencyConfig,
        benchmarkType: 'agentic_traces',
        isl: null,
        osl: null,
        conc,
        offloadMode: 'off',
        recipeFingerprint: null,
        metrics: { tput_per_gpu: tput },
      });
      expect(applied.backfillId).toBe(
        `run-30781313910-kimi-h200-tp16-conc-${conc}-recipe-identity`,
      );
      await addPoint(id, 30, 10, conc, {
        image,
        fingerprint: applied.point.recipeFingerprint,
        offload: 'off',
        tput,
      });
    }
    for (const [index, conc] of balancedConcurrencies.entries())
      await addPoint(510 + index, 30, 11, conc, { image, fingerprint: null, offload: 'off' });
    for (const [index, conc] of simpleConcurrencies.entries())
      await addPoint(522 + index, 30, 11, conc, { image, fingerprint: null, offload: 'on' });

    await addRun(31, { date: '2026-09-13', githubId: 34744300699, append: true });
    for (const [index, [, conc]] of latencyPoints.entries())
      await addPoint(600 + index, 31, 10, conc, {
        image,
        fingerprint: latencyRecipe,
        offload: 'off',
      });
    await sql`UPDATE benchmark_results SET metrics = metrics || '{"power_valid":1}'::jsonb
      WHERE workflow_run_id = 31`;

    const rows = await getLatestBenchmarks(sql, 'kimik3');
    expect(rows).toHaveLength(35);
    expect(rows.filter((row) => row.run_url?.includes('/34744300699/'))).toHaveLength(10);
    expect(rows.filter((row) => row.run_url?.includes('/30781313910/'))).toHaveLength(25);
    expect(rows.filter((row) => row.metrics.power_valid === 1)).toHaveLength(10);
    expect(rows.every((row) => Number(row.curve_workflow_run_id) === 31)).toBe(true);
    expect(await getBenchmarksForRun(sql, 'kimik3', 30781313910)).toHaveLength(35);
    expect(await getLatestBenchmarks(sql, 'kimik3', '2026-09-12')).toHaveLength(35);
  });
  it('stops append-only inheritance at an image change or new full snapshot', async () => {
    await addRun(12, { append: true });
    await addPoint(8, 12, 2, 300, { image: 'trt:rc27' });
    expect(ids(await getBenchmarksForRun(sql, 'glm5.2', 12))).toEqual([8]);
    await addRun(13);
    await addPoint(9, 13, 2, 400, { image: 'trt:rc27' });
    await addRun(14, { append: true });
    await addPoint(10, 14, 2, 500, { image: 'trt:rc27' });
    expect(ids(await getBenchmarksForRun(sql, 'glm5.2', 14))).toEqual([9, 10]);
  });
  it('extends a mixed AGG/disagg curve when each shared topology keeps its image', async () => {
    await addRun(12);
    for (const [id, config, conc, image] of [
      [8, 1, 1, 'agg:a'],
      [9, 1, 4, 'agg:a'],
      [10, 1, 16, 'agg:a'],
      [11, 2, 2884, 'disagg:d'],
      [12, 2, 4096, 'disagg:d'],
      [13, 2, 7480, 'disagg:d'],
    ] as const)
      await addPoint(id, 12, config, conc, { image });
    await addRun(13, { append: true });
    await addPoint(14, 13, 1, 32, { image: 'agg:a' });
    await addPoint(15, 13, 2, 1228, { image: 'disagg:d' });
    const curve = [8, 9, 10, 11, 12, 13, 14, 15];
    expect(ids(await getBenchmarksForRun(sql, 'glm5.2', 13))).toEqual(curve);
    await expectSameCurve('append-only run extends a mixed-image AGG/disagg curve');
    expect(ids(await getLatestBenchmarks(sql, 'glm5.2'))).toEqual(curve);

    await addRun(14, { append: true });
    await addPoint(16, 14, 1, 64, { image: 'agg:b' });
    await addPoint(17, 14, 2, 8192, { image: 'disagg:d' });
    expect(ids(await getBenchmarksForRun(sql, 'glm5.2', 14))).toEqual([16, 17]);
    await expectSameCurve('an AGG image change stops the mixed-image chain');
  });
  it('extends a run whose line mixes images, still checking its single-image lines', async () => {
    await addRun(12);
    await addPoint(8, 12, 2, 352, { image: 'disagg:old' });
    await addPoint(9, 12, 2, 2884, { image: 'disagg:d' });
    await addPoint(10, 12, 1, 1, { image: 'agg:a' });
    await addRun(13, { append: true });
    await addPoint(11, 13, 2, 4096, { image: 'disagg:d' });
    expect(ids(await getBenchmarksForRun(sql, 'glm5.2', 13))).toEqual([8, 9, 10, 11]);
    await expectSameCurve('append-only run extends a run whose disagg line mixes images');

    await addRun(14, { append: true });
    await addPoint(12, 14, 1, 16, { image: 'agg:b' });
    expect(ids(await getBenchmarksForRun(sql, 'glm5.2', 14))).toEqual([11, 12]);
    await expectSameCurve('an AGG image change still stops the chain at the mixed run');
  });
  it('checks each older run against every topology image already in the chain', async () => {
    await addRun(12);
    await addPoint(8, 12, 1, 1, { image: 'agg:y' });
    await addPoint(9, 12, 2, 2884, { image: 'disagg:z' });
    await addRun(13, { append: true });
    await addPoint(10, 13, 2, 4096, { image: 'disagg:z' });
    await addRun(14, { append: true });
    await addPoint(11, 14, 1, 16, { image: 'agg:x' });
    expect(ids(await getBenchmarksForRun(sql, 'glm5.2', 14))).toEqual([10, 11]);
    await expectSameCurve('an AGG image change two runs back stops the chain');
  });
  it('treats AgentX speculative-decoding variants as one image line', async () => {
    await addRun(12);
    await addPoint(8, 12, 1, 1, { image: 'agg:a' });
    await addRun(13, { append: true });
    await addPoint(9, 13, 5, 4, { image: 'agg:b' });
    expect(ids(await getBenchmarksForRun(sql, 'glm5.2', 13))).toEqual([9]);
    await expectSameCurve('a non-MTP image change stops the chain');
  });
  it('preserves accepted rows regardless of overall workflow conclusion', async () => {
    await addRun(12, { conclusion: 'failure' });
    await addPoint(8, 12, 1, 1, { offload: 'off' });
    expect(ids(await getLatestBenchmarks(sql, 'glm5.2'))).toEqual([8]);
    expect(ids(await getLatestBenchmarks(sql, 'glm5.2', '2026-09-12'))).toEqual([8]);
    expect(
      ids(await getAllBenchmarksForHistory(sql, 'glm5.2', null, null, 'agentic_traces')),
    ).toEqual([1, ...currentIds, 8]);
  });
  it('ignores runs without successful result rows', async () => {
    await addRun(12);
    await addPoint(8, 12, 1, 1, { error: 'benchmark failed' });
    expect(ids(await getLatestBenchmarks(sql, 'glm5.2'))).toEqual(currentIds);
    expect(ids(await getLatestBenchmarks(sql, 'glm5.2', '2026-09-12'))).toEqual(currentIds);
    expect(await getBenchmarksForRun(sql, 'glm5.2', 12)).toEqual([]);
  });
  it('uses the latest stored attempt as before', async () => {
    await addRun(12, { githubId: 34413290524, attempt: 2 });
    await addPoint(8, 12, 1, 1, { offload: 'off' });
    expect(ids(await getLatestBenchmarks(sql, 'glm5.2'))).toEqual([8]);
    expect(ids(await getLatestBenchmarks(sql, 'glm5.2', '2026-09-12'))).toEqual([8]);
    expect(ids(await getBenchmarksForRun(sql, 'glm5.2', 34413290524))).toEqual([8]);
  });
  it.each([null, 'mixed'])(
    'stops at an incomplete image but inherits past a mixed image within a topology: %s',
    async (image) => {
      await addRun(12, { append: true });
      await addPoint(8, 12, 2, 300, { image });
      if (image === 'mixed') await addPoint(9, 12, 2, 400);
      expect(ids(await getBenchmarksForRun(sql, 'glm5.2', 12))).toEqual(
        image === null ? [8] : [...currentIds, 8, 9],
      );
    },
  );
  it('keeps recipe variants at the same topology and concurrency', async () => {
    await addRun(12, { append: true });
    await addPoint(8, 12, 2, 1, { fingerprint: 'alternate-recipe' });
    await addPoint(9, 12, 2, 20, { fingerprint: 'recipe-3' });
    expect(ids(await getBenchmarksForRun(sql, 'glm5.2', 12))).toEqual([2, 4, 5, 6, 7, 8, 9]);
  });
  it('preserves unrelated engines, precisions and fixed-sequence variants', async () => {
    await addPoint(8, 1, 3, 1);
    await addPoint(9, 1, 4, 1);
    await addPoint(10, 1, 1, 1, { type: 'single_turn', isl: 1024, osl: 1024, offload: 'off' });
    await addPoint(11, 11, 2, 1, { type: 'single_turn', isl: 1024, osl: 1024 });
    expect(ids(await getLatestBenchmarks(sql, 'glm5.2'))).toEqual([...currentIds, 8, 9, 10, 11]);
    expect(ids(await getLatestBenchmarks(sql, 'glm5.2', '2026-09-11'))).toEqual([
      ...currentIds,
      8,
      9,
      10,
      11,
    ]);
  });
  it('respects same-day as-of and exact-date selectors', async () => {
    await addRun(12, { date: '2026-09-11', started: '2026-09-11T18:00:00Z' });
    await addPoint(8, 12, 1, 1, { offload: 'off' });
    expect(
      ids(await getLatestBenchmarks(sql, 'glm5.2', '2026-09-11', false, '34413290524')),
    ).toEqual(currentIds);
    expect(ids(await getLatestBenchmarks(sql, 'glm5.2', '2026-09-11', true))).toEqual([8]);
  });
  it('matches an independent curve model in latest_benchmarks and the dated query', async () => {
    await addPoint(100, 1, 3, 1);
    await addPoint(101, 1, 4, 1);
    await expectSameCurve('agentic scope collapses topology and offload variants');
    await addRun(12, { append: true });
    await addPoint(8, 12, 2, 1, { fingerprint: 'alternate-recipe' });
    await addPoint(9, 12, 2, 20, { fingerprint: 'recipe-3' });
    await expectSameCurve('recipe fingerprint distinguishes points');
    await addRun(13, { append: true });
    await addPoint(10, 13, 1, 300, { offload: 'off' });
    await expectSameCurve('same-image append-only chain inherits earlier points');
    await addRun(14, { date: '2026-09-13', started: '2026-09-13T06:00:00Z' });
    await addPoint(11, 14, 2, 500);
    await expectSameCurve('same-date tie resolved by run_started_at');
    await addRun(15, { date: '2026-09-13', append: true });
    await sql`UPDATE workflow_runs SET run_started_at = NULL WHERE id = 15`;
    await addPoint(12, 15, 2, 600);
    await expectSameCurve('NULL run_started_at sorts last');
    await addRun(16, { append: true });
    await addPoint(13, 16, 2, 700, { image: 'trt:rc27' });
    await expectSameCurve('image mismatch stops the chain');
    await addRun(17, { append: true });
    await addPoint(14, 17, 2, 800, { image: 'trt:rc27' });
    await addPoint(15, 17, 2, 900, { image: 'trt:rc28' });
    await expectSameCurve('mixed-image seed publishes only itself');
    await addRun(18, { append: true });
    await addPoint(16, 18, 2, 1000, { image: 'trt:rc27' });
    await expectSameCurve('mixed-image older run is not inherited');
    await addRun(19, { append: true });
    await addPoint(17, 19, 2, 1100, { image: 'trt:rc27' });
    await addPoint(18, 19, 2, 1200, { image: null });
    await expectSameCurve('partially NULL-image seed publishes only itself');
    await addRun(20, { append: true });
    await addPoint(19, 20, 2, 1300, { image: 'trt:rc27' });
    await expectSameCurve('partially NULL-image older run is not inherited');
    await addRun(21, { date: '2026-09-20', githubId: 20, attempt: 2 });
    await addPoint(20, 21, 2, 1400, { image: 'trt:rc27' });
    await expectSameCurve('newer attempt supersedes the older attempt');
  });
  it('keeps every point of a run whose rows carry different dates', async () => {
    await addRun(12);
    await addPoint(8, 12, 1, 1, { offload: 'off' });
    await addPoint(9, 12, 1, 2, { offload: 'off' });
    await sql`UPDATE benchmark_results SET date = '2026-09-11' WHERE id = 9`;
    expect(ids(await getLatestBenchmarks(sql, 'glm5.2'))).toEqual([8, 9]);
    expect(ids(await getLatestBenchmarks(sql, 'glm5.2', '2026-09-12'))).toEqual([8, 9]);
    expect(ids(await getBenchmarksForRun(sql, 'glm5.2', 12))).toEqual([8, 9]);
  });
  it('keeps stored curve lines equal to a full rebuild after every kind of write', async () => {
    const lines = () => sql`SELECT * FROM benchmark_curve_run_lines
      ORDER BY workflow_run_id, date, curve_scope::text`;
    const expectRebuilt = async (write: string) => {
      const maintained = await lines();
      await sql`SELECT refresh_benchmark_curve_run_lines(array(SELECT id FROM workflow_runs))`;
      expect(maintained, write).toEqual(await lines());
    };
    await expectRebuilt('inserts');
    expect(await lines()).toHaveLength(2);
    await sql`UPDATE benchmark_results SET image = 'trt:rc27' WHERE id = 3`;
    await expectRebuilt('image change');
    await sql`UPDATE benchmark_results SET error = 'failed' WHERE id = 4`;
    await expectRebuilt('point marked failed');
    await sql`UPDATE benchmark_results SET offload_mode = 'off' WHERE id = 5`;
    await expectRebuilt('offload change');
    await addRun(12);
    await sql`UPDATE benchmark_results SET workflow_run_id = 12 WHERE id = 6`;
    await expectRebuilt('point moved to another run');
    await sql`UPDATE configs SET precision = 'fp8' WHERE id = 1`;
    await expectRebuilt('config change');
    await sql`DELETE FROM benchmark_results WHERE id = 7`;
    await expectRebuilt('delete');
    await sql`TRUNCATE benchmark_results CASCADE`;
    expect(await lines()).toEqual([]);
  });
});

describe('staged chart scope discovery in PostgreSQL', () => {
  it('reads successful lines from the latest attempt and preserves workload/precision identity', async () => {
    await addRun(12, { githubId: 34413290524, attempt: 2, conclusion: 'failure' });
    await addPoint(20, 12, 3, 1);
    await addPoint(21, 12, 3, 2);
    await addPoint(22, 12, 4, 3, { type: 'single_turn', isl: 8192, osl: 1024 });
    await addPoint(23, 12, 1, 4, { error: 'failed' });
    const scopes = await getStagedChartScopes(sql, '34413290524');
    expect(scopes).toHaveLength(2);
    expect(scopes).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          framework: 'sglang',
          precision: 'fp4',
          benchmark_type: 'agentic_traces',
          isl: null,
          osl: null,
          date: '2026-09-12',
        }),
        expect.objectContaining({
          framework: 'dynamo-trt',
          precision: 'fp8',
          benchmark_type: 'single_turn',
          isl: 8192,
          osl: 1024,
          date: '2026-09-12',
        }),
      ]),
    );
    expect(await getStagedChartScopes(sql, '999999999')).toEqual([]);
  });
});
