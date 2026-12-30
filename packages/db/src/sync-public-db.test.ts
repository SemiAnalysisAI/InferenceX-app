// Runs the real `sync-public-db.ts` CLI as a child process against two PGlite databases served
// over Unix sockets. The child gets only PATH, NODE_ENV, HOME and the socket URLs, starts with
// `--no-env-file` in a scratch directory and has a stubbed fetch, so it can reach no other
// database or service.
import { type ChildProcess, spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import type { PGlite } from '@electric-sql/pglite';
import { PGLiteSocketServer } from '@electric-sql/pglite-socket';
import { afterEach, describe, expect, it } from 'bun:test';

import type { Sql } from './etl/db-utils';
import { purgeBenchmarkResults, purgeRuns } from './lib/run-purge';
import { migratedPglite, pgliteDriverSql } from './lib/test-pglite';
import { readServerLogBlocks, type ServerLogBlock } from './server-log-blocks';

const CLI = fileURLToPath(new URL('sync-public-db.ts', import.meta.url));
const MIB = 1024 * 1024;

/**
 * Downstream run 4242 attempt 1 with two points (conc 4 and 8, tput_per_gpu equal to conc). The
 * conc 4 point has a server log with an extra file, a trace replay with jsonb and bytea payloads
 * and a profile chunk, and a GPU telemetry series with samples and a blob. The run also has an
 * eval row with two samples, a run_stats row and a changelog entry.
 */
const SEED_RUN_SQL = `
INSERT INTO configs (hardware, framework, model, precision, spec_method, disagg, is_multinode,
  prefill_tp, prefill_ep, prefill_dp_attention, prefill_num_workers,
  decode_tp, decode_ep, decode_dp_attention, decode_num_workers, num_prefill_gpu, num_decode_gpu)
VALUES ('mi455x', 'vllm', 'dsr1', 'fp4', 'none', false, false, 8, 1, false, 0, 8, 1, false, 0, 8, 8);
INSERT INTO workflow_runs (github_run_id, run_attempt, name, status, conclusion, created_at,
  run_started_at, date)
VALUES (4242, 1, 'Run Sweep', 'completed', 'success', '2026-09-11T12:00:00Z',
  '2026-09-11T12:00:00Z', '2026-09-11');
INSERT INTO benchmark_results (workflow_run_id, config_id, benchmark_type, date, isl, osl, conc,
  metrics, offload_mode, image)
SELECT wr.id, c.id, 'single_turn', '2026-09-11', 1024, 1024, conc,
  jsonb_build_object('tput_per_gpu', conc), 'off', 'img'
FROM workflow_runs wr, configs c, unnest(array[4, 8]) AS conc;
WITH log AS (
  INSERT INTO server_logs (server_log, file_name, files_complete)
  VALUES ('engine started', 'server.log', true) RETURNING id
), files AS (
  INSERT INTO server_log_files (server_log_id, file_name, log_text)
  SELECT id, 'worker.log', 'worker ready' FROM log
), trace AS (
  INSERT INTO agentic_trace_replay (server_metrics_csv, server_metrics_csv_size, aggregate_stats,
    request_count, profile_export_chunk_count)
  VALUES ('\\x0102', 2, '{"version": 3, "p50": 1.5}', 10, 1) RETURNING id
), chunk AS (
  INSERT INTO agentic_trace_profile_chunks (trace_replay_id, part, data)
  SELECT id, 0, '\\xabcd' FROM trace
)
UPDATE benchmark_results SET server_log_id = (SELECT id FROM log),
  trace_replay_id = (SELECT id FROM trace)
WHERE conc = 4;
INSERT INTO run_stats (workflow_run_id, date, hardware, n_success, total)
SELECT id, '2026-09-11', 'mi455x', 2, 2 FROM workflow_runs;
INSERT INTO changelog_entries (workflow_run_id, date, base_ref, head_ref, config_keys, description)
SELECT id, '2026-09-11', 'main', 'sweep', '{dsr1-fp4-mi455x-vllm}', 'sweep' FROM workflow_runs;
INSERT INTO eval_results (workflow_run_id, config_id, task, date, metrics)
SELECT wr.id, c.id, 'gsm8k', '2026-09-11', '{"em": 0.9}' FROM workflow_runs wr, configs c;
INSERT INTO eval_samples (eval_result_id, doc_id, prompt, target, response, passed, score)
SELECT id, doc, 'q' || doc, 'a', 'a', true, 0.75 FROM eval_results, unnest(array[1, 2]) AS doc;
WITH series AS (
  INSERT INTO gpu_metric_series (workflow_run_id, artifact_name, config_key, file_name, vendor,
    csv_sha256, sample_interval_s, sample_count, gpu_count, started_at, ended_at)
  SELECT id, 'gpu_metrics_a', 'a', 'gpu.csv', 'amd', 'aa', 0.1, 2, 1, '2026-09-11T12:00:00Z',
    '2026-09-11T12:10:00Z' FROM workflow_runs RETURNING id
), samples AS (
  INSERT INTO gpu_metric_samples (series_id, gpu_index, sampled_at, power_w, temperature_c)
  SELECT id, 0, '2026-09-11T12:00:00Z'::timestamptz + make_interval(secs => s), 350.1 + s, 61.7
  FROM series, unnest(array[0, 1]) AS s
), blob AS (
  INSERT INTO gpu_metric_sample_blobs (series_id, format_version, sample_count, ingested_at, data)
  SELECT id, 1, 2, '2026-09-11T12:20:00Z', '\\x0011' FROM series
)
INSERT INTO benchmark_result_gpu_metrics (benchmark_result_id, series_id)
SELECT b.id, s.id FROM benchmark_results b, series s WHERE b.conc = 4;
`;

/** Every row of run 4242 in `db`, without database-assigned ids, for comparing two databases. */
async function runContent(db: PGlite) {
  const { rows } = await db.query<{ content: unknown }>(`
    SELECT jsonb_build_object(
      'points', (SELECT jsonb_agg(jsonb_build_array(b.conc, b.metrics, l.server_log, f.log_text,
          t.aggregate_stats, encode(t.server_metrics_csv, 'hex'), encode(p.data, 'hex'))
          ORDER BY b.conc)
        FROM benchmark_results b
        LEFT JOIN server_logs l ON l.id = b.server_log_id
        LEFT JOIN server_log_files f ON f.server_log_id = l.id
        LEFT JOIN agentic_trace_replay t ON t.id = b.trace_replay_id
        LEFT JOIN agentic_trace_profile_chunks p ON p.trace_replay_id = t.id),
      'evals', (SELECT jsonb_agg(jsonb_build_array(e.task, s.doc_id, s.score) ORDER BY e.task, s.doc_id)
        FROM eval_results e LEFT JOIN eval_samples s ON s.eval_result_id = e.id),
      'gpu', (SELECT jsonb_agg(jsonb_build_array(m.sampled_at, m.power_w, encode(bl.data, 'hex'))
          ORDER BY m.sampled_at)
        FROM gpu_metric_series g
        JOIN gpu_metric_samples m ON m.series_id = g.id
        JOIN gpu_metric_sample_blobs bl ON bl.series_id = g.id),
      'stats', (SELECT count(*) FROM run_stats),
      'changelog', (SELECT count(*) FROM changelog_entries)
    ) AS content
  `);
  return rows[0]!.content;
}

async function count(db: PGlite, sql: string) {
  const { rows } = await db.query<{ n: number }>(sql);
  return Number(rows[0]!.n);
}

const runsIn = (db: PGlite) => count(db, 'SELECT count(*) AS n FROM workflow_runs');

/** R's points in `db`, by concurrency, with their tput_per_gpu metric. */
async function points(db: PGlite) {
  const { rows } = await db.query<{ conc: number; tput: number }>(
    `SELECT conc, (metrics->>'tput_per_gpu')::int AS tput FROM benchmark_results ORDER BY conc`,
  );
  return rows;
}

// Makes the public telemetry copy throw, as any GPU telemetry failure does.
const FAIL_TELEMETRY_SQL = `
CREATE FUNCTION test_fail_telemetry() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'injected telemetry failure'; END $$;
CREATE TRIGGER test_fail_telemetry BEFORE INSERT ON gpu_metric_series
  FOR EACH ROW EXECUTE FUNCTION test_fail_telemetry();
`;

interface Database {
  db: PGlite;
  url: string;
}

const open: {
  children: ChildProcess[];
  dbs: PGlite[];
  servers: PGLiteSocketServer[];
  dirs: string[];
} = { children: [], dbs: [], servers: [], dirs: [] };

afterEach(async () => {
  // A CLI still running after a timed-out test would hold the sockets open.
  for (const child of open.children.splice(0)) child.kill('SIGKILL');
  for (const server of open.servers.splice(0)) await server.stop();
  for (const db of open.dbs.splice(0)) await db.close();
  for (const dir of open.dirs.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
});

function scratchDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ix-promote-'));
  open.dirs.push(dir);
  return dir;
}

/** A migrated PGlite served on a socket that the CLI's pools can share. */
async function database(seed = ''): Promise<Database> {
  const db = await migratedPglite();
  open.dbs.push(db);
  if (seed) await db.exec(seed);
  const dir = scratchDir();
  const server = new PGLiteSocketServer({
    db,
    path: path.join(dir, '.s.PGSQL.5432'),
    maxConnections: 10,
  });
  await server.start();
  open.servers.push(server);
  return { db, url: `postgres://postgres:postgres@/postgres?host=${dir}` };
}

/**
 * The CLI, spawned without blocking because the socket servers it talks to run in this process.
 * Its fetch answers every GitHub visibility check with 404 (private) and logs the URL to
 * `fetchLog`.
 */
function runCli(args: string[], env: Record<string, string>, fetchLog = '/dev/null') {
  const home = scratchDir();
  const stub = path.join(home, 'fetch-stub.ts');
  fs.writeFileSync(
    stub,
    `import fs from 'node:fs';
     globalThis.fetch = (async (input: unknown) => {
       fs.appendFileSync(${JSON.stringify(fetchLog)}, String(input) + '\\n');
       return new Response('{}', { status: 404 });
     }) as typeof fetch;`,
  );
  const child = spawn(process.execPath, ['--no-env-file', '--preload', stub, CLI, ...args], {
    cwd: home,
    env: { PATH: process.env.PATH, NODE_ENV: 'test', HOME: home, DATABASE_SSL: 'false', ...env },
  });
  open.children.push(child);
  let log = '';
  child.stdout.on('data', (chunk: Buffer) => (log += chunk.toString()));
  child.stderr.on('data', (chunk: Buffer) => (log += chunk.toString()));
  const { promise, resolve, reject } = Promise.withResolvers<{
    code: number | null;
    log: string;
  }>();
  child.on('error', reject);
  child.on('close', (code) => resolve({ code, log }));
  return promise;
}

/** `bun run admin:db:promote-to-public --run-id <ids> --yes`. */
const promote = (down: Database, pub: Database, runIds = '4242', fetchLog?: string) =>
  runCli(
    ['--to-public', '--run-id', runIds, '--yes'],
    { DATABASE_WRITE_URL: down.url, PUBLIC_DATABASE_WRITE_URL: pub.url },
    fetchLog,
  );

/**
 * Runs `sql` on `db` once, right before the first protocol message `match` accepts reaches it. The
 * socket server hands PGlite one message at a time under its lock, so `sql` goes in as a raw
 * simple query and lands between two statements of the CLI, as a concurrent writer's commit would.
 */
function runBefore(db: PGlite, match: (message: string) => boolean, sql: string) {
  const state = { fired: false };
  const original = db.execProtocolRawStream.bind(db);
  db.execProtocolRawStream = (async (message: Uint8Array, options: never) => {
    if (!state.fired && match(Buffer.from(message).toString('latin1'))) {
      state.fired = true;
      const body = Buffer.from(`${sql}\0`);
      const query = Buffer.alloc(5 + body.length);
      query.write('Q', 0, 'latin1');
      query.writeInt32BE(4 + body.length, 1);
      body.copy(query, 5);
      const chunks: Uint8Array[] = [];
      await original(new Uint8Array(query), { onRawData: (data: Uint8Array) => chunks.push(data) });
      const reply = Buffer.concat(chunks);
      for (let at = 0; at < reply.length; at += 1 + reply.readInt32BE(at + 1)) {
        if (reply[at] === 0x45) throw new Error(`injected statement failed: ${reply.toString()}`);
      }
    }
    return original(message, options);
  }) as typeof db.execProtocolRawStream;
  return state;
}

/** The first statement the purge transaction sends. */
const purgeBegins = (message: string) => /^Q....begin \0$/su.test(message);

describe('promote to public', () => {
  it('moves a run in full on the first attempt', async () => {
    const down = await database(SEED_RUN_SQL);
    const pub = await database();
    const before = await runContent(down.db);

    const run = await promote(down, pub);

    expect(run.code, run.log).toBe(0);
    expect(run.log).toContain('verified in public and deleted from this database: 4242#1');
    expect(await runContent(pub.db)).toEqual(before);
    expect(await runsIn(down.db)).toBe(0);
  }, 60_000);

  it('keeps the changelog entries of a run in file order', async () => {
    // A table scan returns rows as they lie on disk, where updating the first entry moves it last.
    const down = await database(`${SEED_RUN_SQL}
      SET enable_indexscan = off;
      SET enable_bitmapscan = off;
      DELETE FROM changelog_entries;
      INSERT INTO changelog_entries
        (workflow_run_id, date, base_ref, head_ref, entry_index, config_keys, description)
      SELECT id, date, 'main', 'feature-sha', i, '{dsr1-fp8-h200-vllm}', 'entry ' || i
      FROM workflow_runs, generate_series(0, 2) AS i ORDER BY i;
      UPDATE changelog_entries SET pr_link = 'https://example.com/1' WHERE entry_index = 0;
    `);
    const pub = await database();

    const run = await promote(down, pub);

    expect(run.code, run.log).toBe(0);
    const { rows } = await pub.db.query<{ description: string }>(
      'SELECT description FROM changelog_entries ORDER BY id',
    );
    expect(rows.map((row) => row.description)).toEqual(['entry 0', 'entry 1', 'entry 2']);
  }, 60_000);

  it('moves a run whose log text the copy redacts, with search blocks of the redacted text', async () => {
    const token = `hf_${'a1B2c3D4e5'.repeat(4)}`;
    const down = await database(`${SEED_RUN_SQL}
      UPDATE server_logs SET server_log = 'engine started with ${token}';
      UPDATE server_log_files SET log_text = 'worker ready with ${token}';
    `);
    const pub = await database();

    const run = await promote(down, pub);

    expect(run.code, run.log).toBe(0);
    expect(await runsIn(down.db)).toBe(0);
    const { rows } = await pub.db.query<{ text: string } & ServerLogBlock>(
      `SELECT f.text, b.char_offset::int AS "charOffset", b.char_count AS "charCount", b.ascii, b.data
       FROM (SELECT id, file_name, server_log AS text FROM server_logs
             UNION ALL SELECT server_log_id, file_name, log_text FROM server_log_files) f
       JOIN server_log_block_files m ON m.server_log_id = f.id AND m.file_name = f.file_name
       JOIN server_log_blocks b ON b.server_log_id = f.id AND b.file_name = f.file_name`,
    );
    expect(rows).toHaveLength(2);
    for (const { text, ...block } of rows) {
      expect(text).not.toContain(token);
      expect(readServerLogBlocks([block], 0, block.charCount)).toBe(text);
    }
  }, 60_000);

  it('finishes a run on the rerun after a failed attempt copied it unchanged', async () => {
    const down = await database(SEED_RUN_SQL);
    const pub = await database(FAIL_TELEMETRY_SQL);
    const before = await runContent(down.db);

    const first = await promote(down, pub);
    expect(first.code, first.log).toBe(1);
    expect(first.log).toContain('injected telemetry failure');
    expect(await runsIn(down.db)).toBe(1);

    await pub.db.exec('DROP TRIGGER test_fail_telemetry ON gpu_metric_series');
    const second = await promote(down, pub);

    expect(second.code, second.log).toBe(0);
    expect(second.log).toContain('verified in public and deleted from this database: 4242#1');
    expect(await runContent(pub.db)).toEqual(before);
    expect(await runsIn(down.db)).toBe(0);
  }, 60_000);

  it('keeps a run whose point was rewritten here after an earlier attempt copied it', async () => {
    const down = await database(SEED_RUN_SQL);
    const pub = await database(FAIL_TELEMETRY_SQL);
    const first = await promote(down, pub);
    expect(first.code, first.log).toBe(1);
    await pub.db.exec('DROP TRIGGER test_fail_telemetry ON gpu_metric_series');
    // A re-ingest or override backfill rewrites one point. Row counts stay the same.
    await down.db.exec(
      `UPDATE benchmark_results SET metrics = '{"tput_per_gpu": 40}' WHERE conc = 4`,
    );

    const rerun = await promote(down, pub);

    expect(rerun.code, rerun.log).toBe(1);
    expect(rerun.log).toContain('4242#1 differs in public: benchmark_results');
    expect(rerun.log).not.toContain('deleted from this database:');
    expect(await points(down.db)).toEqual([
      { conc: 4, tput: 40 },
      { conc: 8, tput: 8 },
    ]);
  }, 60_000);

  it('keeps a run whose point was purged here after an earlier attempt copied it', async () => {
    const down = await database(SEED_RUN_SQL);
    const pub = await database(FAIL_TELEMETRY_SQL);
    const first = await promote(down, pub);
    expect(first.code, first.log).toBe(1);
    await pub.db.exec('DROP TRIGGER test_fail_telemetry ON gpu_metric_series');
    // A registered point purge removes the conc 8 point, as apply-overrides does.
    const sql = await pgliteDriverSql(down.db);
    try {
      const [removed] = await sql<{ id: string }[]>`
        SELECT id::text FROM benchmark_results WHERE conc = 8
      `;
      await sql.begin((tx) => purgeBenchmarkResults(tx as unknown as Sql, [Number(removed!.id)]));
    } finally {
      await sql.end();
    }

    const rerun = await promote(down, pub);

    expect(rerun.code, rerun.log).toBe(1);
    expect(rerun.log).toContain('4242#1 differs in public: benchmark_results');
    expect(await points(down.db)).toEqual([{ conc: 4, tput: 4 }]);
  }, 60_000);

  it('keeps a run whose point was rewritten after the copy read it', async () => {
    const down = await database(SEED_RUN_SQL);
    const pub = await database();
    // The eval read of the copy (`order by e.id`) comes after its benchmark read.
    const injected = runBefore(
      down.db,
      (message) => message.startsWith('P') && message.includes('order by e.id'),
      `UPDATE benchmark_results SET metrics = '{"tput_per_gpu": 40}' WHERE conc = 4`,
    );

    const run = await promote(down, pub);

    expect(injected.fired).toBe(true);
    expect(run.code, run.log).toBe(1);
    expect(run.log).toContain('4242#1 differs in public: benchmark_results');
    expect(await points(down.db)).toEqual([
      { conc: 4, tput: 40 },
      { conc: 8, tput: 8 },
    ]);
  }, 60_000);

  it('keeps a run that gained an eval row after it was verified', async () => {
    const down = await database(SEED_RUN_SQL);
    const pub = await database();
    const injected = runBefore(
      down.db,
      purgeBegins,
      `INSERT INTO eval_results (workflow_run_id, config_id, task, date, metrics)
       SELECT wr.id, c.id, 'mmlu', '2026-09-11', '{"em": 0.7}' FROM workflow_runs wr, configs c`,
    );

    const run = await promote(down, pub);

    expect(injected.fired).toBe(true);
    expect(run.code, run.log).toBe(1);
    expect(run.log).toContain(
      '4242#1 changed in this database while it was promoted: eval_results',
    );
    const { rows } = await down.db.query<{ task: string }>(
      'SELECT task FROM eval_results ORDER BY task',
    );
    expect(rows.map((row) => row.task)).toEqual(['gsm8k', 'mmlu']);
  }, 60_000);

  it('keeps a run whose point gained a log and trace after it was verified', async () => {
    const down = await database(SEED_RUN_SQL);
    const pub = await database();
    const injected = runBefore(
      down.db,
      purgeBegins,
      `WITH log AS (INSERT INTO server_logs (server_log) VALUES ('late log') RETURNING id),
            trace AS (INSERT INTO agentic_trace_replay DEFAULT VALUES RETURNING id)
       UPDATE benchmark_results SET server_log_id = (SELECT id FROM log),
         trace_replay_id = (SELECT id FROM trace)
       WHERE conc = 8`,
    );

    const run = await promote(down, pub);

    expect(injected.fired).toBe(true);
    expect(run.code, run.log).toBe(1);
    expect(run.log).toContain('4242#1 changed in this database while it was promoted');
    expect(
      await count(
        down.db,
        'SELECT count(*) AS n FROM benchmark_results WHERE server_log_id IS NOT NULL',
      ),
    ).toBe(2);
    expect(await count(down.db, 'SELECT count(*) AS n FROM agentic_trace_replay')).toBe(2);
  }, 60_000);

  it('keeps a run whose trace payload differs in public', async () => {
    const down = await database(`${SEED_RUN_SQL}
      UPDATE agentic_trace_replay SET request_timeline_gz = decode(repeat('aa', ${5 * MIB}), 'hex'),
        request_timeline_version = 1;
    `);
    const pub = await database(FAIL_TELEMETRY_SQL);
    const first = await promote(down, pub);
    expect(first.code, first.log).toBe(1);
    await pub.db.exec('DROP TRIGGER test_fail_telemetry ON gpu_metric_series');
    // A recompute rewrites the payload in one statement. The count of non-null payloads stays.
    await down.db.exec(`UPDATE agentic_trace_replay
      SET request_timeline_gz = decode(repeat('bb', ${5 * MIB}), 'hex'), request_timeline_version = 2`);

    const run = await promote(down, pub);

    expect(run.code, run.log).toBe(1);
    expect(run.log).toContain('4242#1 differs in public: agentic_trace_replay');
    const { rows } = await down.db.query<{ rewritten: boolean; version: number }>(
      `SELECT request_timeline_gz = decode(repeat('bb', ${5 * MIB}), 'hex') AS rewritten,
              request_timeline_version AS version
       FROM agentic_trace_replay`,
    );
    expect(rows).toEqual([{ rewritten: true, version: 2 }]);
  }, 60_000);

  it('treats a rerun after the purge committed as done', async () => {
    const down = await database(SEED_RUN_SQL);
    const pub = await database();
    const first = await promote(down, pub);
    expect(first.code, first.log).toBe(0);

    const rerun = await promote(down, pub);

    expect(rerun.code, rerun.log).toBe(0);
    expect(rerun.log).toContain('already promoted: 4242');
    expect(await points(pub.db)).toEqual([
      { conc: 4, tput: 4 },
      { conc: 8, tput: 8 },
    ]);
  }, 60_000);

  it('still refuses a run neither database has', async () => {
    const down = await database(SEED_RUN_SQL);
    const pub = await database();

    const run = await promote(down, pub, '4243');

    expect(run.code, run.log).toBe(1);
    expect(run.log).toContain('Not in the source database: 4243');
    expect(await runsIn(down.db)).toBe(1);
  }, 60_000);

  it('refuses a run that only the public database has', async () => {
    const down = await database();
    const pub = await database(SEED_RUN_SQL);

    const run = await promote(down, pub);

    expect(run.code, run.log).toBe(1);
    expect(run.log).toContain('Not in the source database: 4242');
  }, 60_000);

  it('refuses a run purged here by other means after an earlier attempt copied it', async () => {
    const down = await database(SEED_RUN_SQL);
    const pub = await database(FAIL_TELEMETRY_SQL);
    const first = await promote(down, pub);
    expect(first.code, first.log).toBe(1);
    await pub.db.exec('DROP TRIGGER test_fail_telemetry ON gpu_metric_series');
    // A registered run purge removes the run as bad data, as apply-overrides does.
    const sql = await pgliteDriverSql(down.db);
    try {
      await sql.begin((tx) => purgeRuns(tx as unknown as Sql, [1]));
    } finally {
      await sql.end();
    }

    const rerun = await promote(down, pub);

    expect(rerun.code, rerun.log).toBe(1);
    expect(rerun.log).toContain('Not in the source database: 4242');
  }, 60_000);

  it('moves a run whose points share one server log', async () => {
    const down = await database(`${SEED_RUN_SQL}
      UPDATE benchmark_results SET server_log_id = (SELECT id FROM server_logs) WHERE conc = 8;
    `);
    const pub = await database();

    const run = await promote(down, pub);

    expect(run.code, run.log).toBe(0);
    expect(await count(pub.db, 'SELECT count(*) AS n FROM server_logs')).toBe(1);
    expect(
      await count(
        pub.db,
        'SELECT count(*) AS n FROM benchmark_results WHERE server_log_id IS NOT NULL',
      ),
    ).toBe(2);
  }, 60_000);

  it('keeps a run whose point stopped sharing a log after an earlier attempt copied it', async () => {
    const down = await database(`${SEED_RUN_SQL}
      UPDATE benchmark_results SET server_log_id = (SELECT id FROM server_logs) WHERE conc = 8;
    `);
    const pub = await database(FAIL_TELEMETRY_SQL);
    const first = await promote(down, pub);
    expect(first.code, first.log).toBe(1);
    await pub.db.exec('DROP TRIGGER test_fail_telemetry ON gpu_metric_series');
    await down.db.exec('UPDATE benchmark_results SET server_log_id = NULL WHERE conc = 8');

    const rerun = await promote(down, pub);

    expect(rerun.code, rerun.log).toBe(1);
    expect(rerun.log).toContain('4242#1 differs in public: server_logs, server_log_files');
    expect(await runsIn(down.db)).toBe(1);
  }, 60_000);

  it('asks GitHub about a private repository once and redacts it, attempts included', async () => {
    const down = await database(`${SEED_RUN_SQL}
      UPDATE workflow_runs SET html_url = 'https://github.com/acme/secret-sweeps/actions/runs/4242';
      UPDATE server_logs SET server_log = 'cloned acme/secret-sweeps into /work/secret-sweeps';
    `);
    const pub = await database(FAIL_TELEMETRY_SQL);
    const fetchLog = path.join(scratchDir(), 'fetches.log');
    const first = await promote(down, pub, '4242', fetchLog);
    expect(first.code, first.log).toBe(1);
    await pub.db.exec('DROP TRIGGER test_fail_telemetry ON gpu_metric_series');

    const rerun = await promote(down, pub, '4242', fetchLog);

    expect(rerun.code, rerun.log).toBe(0);
    expect(fs.readFileSync(fetchLog, 'utf8').trim().split('\n')).toEqual([
      'https://api.github.com/repos/acme/secret-sweeps',
    ]);
    const { rows } = await pub.db.query<{ html_url: string | null; server_log: string }>(
      'SELECT html_url, server_log FROM workflow_runs, server_logs',
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]!.html_url).toBeNull();
    expect(rows[0]!.server_log).not.toContain('secret-sweeps');
    expect(await runsIn(down.db)).toBe(0);
  }, 60_000);

  it('refuses to promote a run that is still being ingested', async () => {
    const down = await database(`${SEED_RUN_SQL}
      INSERT INTO pending_run_ingests (github_run_id, run_attempt) VALUES (4242, 1);
    `);
    const pub = await database();

    const run = await promote(down, pub);

    expect(run.code, run.log).toBe(1);
    expect(run.log).toContain('Still being ingested, so not promoted: 4242#1');
    expect(await runsIn(pub.db)).toBe(0);
    expect(await runsIn(down.db)).toBe(1);
  }, 60_000);
});

describe('sync from public', () => {
  it('leaves out a run the source is still ingesting', async () => {
    const source = await database(`${SEED_RUN_SQL}
      INSERT INTO pending_run_ingests (github_run_id, run_attempt) VALUES (4242, 1);
      INSERT INTO workflow_runs (github_run_id, run_attempt, name, created_at, date)
      VALUES (4300, 1, 'Run Sweep', '2026-09-12T12:00:00Z', '2026-09-12');
    `);
    const target = await database();

    const run = await runCli(['--yes'], {
      PUBLIC_DATABASE_READONLY_URL: source.url,
      DATABASE_WRITE_URL: target.url,
    });

    expect(run.code, run.log).toBe(0);
    const { rows } = await target.db.query<{ github_run_id: string }>(
      'SELECT github_run_id::text FROM workflow_runs',
    );
    expect(rows).toEqual([{ github_run_id: '4300' }]);
    expect(await count(target.db, 'SELECT count(*) AS n FROM benchmark_results')).toBe(0);
  }, 60_000);
});
