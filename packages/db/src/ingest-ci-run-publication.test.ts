// Runs the real ingest-ci-run script against PGlite several times, one GitHub run per import,
// and checks what readers of the published benchmark state see during and after each ingest.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import type { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, beforeEach, describe, expect, it, mock, spyOn } from 'bun:test';

import { migratedPglite, pgliteDriverSql } from './lib/test-pglite';

const FIXED_DIR = 'bmk_dsr1_1k1k_fp8_vllm_tp8-ep1-dpafalse';
const RUNS = {
  R1: { id: 99999999101, createdAt: '2026-09-10T12:00:00Z' },
  R2: { id: 99999999102, createdAt: '2026-09-11T12:00:00Z' },
  R3: { id: 99999999103, createdAt: '2026-09-12T12:00:00Z' },
  R4: { id: 99999999104, createdAt: '2026-09-13T12:00:00Z' },
} as const;
type RunName = keyof typeof RUNS;

let db: PGlite;
let endDriver: (() => Promise<void>) | undefined;
let onEnd: () => void = () => {};
let imports = 0;

const benchmarkRow = (conc: number) => ({
  infmax_model_prefix: 'dsr1',
  hw: 'h200-nv',
  framework: 'vllm',
  precision: 'fp8',
  isl: 1024,
  osl: 1024,
  conc,
  tp: 8,
  ep: 1,
  dp_attention: false,
  tput_per_gpu: 100 * conc,
  median_ttft: 0.05,
  mean_tpot: 0.012,
});

const agenticRow = (users: number) => ({
  infmax_model_prefix: 'dsr1',
  hw: 'h200-nv',
  framework: 'vllm',
  precision: 'fp8',
  scenario_type: 'agentic-coding',
  users,
  num_requests_successful: 2,
  tp: 8,
  ep: 1,
  tput_per_gpu: 500,
});

function writeFile(dir: string, relative: string, contents: string): void {
  const file = path.join(dir, relative);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, contents);
}

/** One per-job benchmark file per concurrency, so the run's curve spans several files. */
function fixedSequenceFiles(dir: string, concs: number[]): void {
  for (const conc of concs) {
    writeFile(
      dir,
      `${FIXED_DIR}_conc${conc}_h200/results.json`,
      JSON.stringify([benchmarkRow(conc)]),
    );
  }
}

async function ingest(name: RunName, writeArtifacts: (dir: string) => void) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ingest-ci-run-publication-'));
  writeArtifacts(dir);
  const reportPath = path.join(dir, 'ingest-report.json');
  Object.assign(process.env, {
    INGEST_RUN_ID: String(RUNS[name].id),
    INGEST_RUN_ATTEMPT: '1',
    INGEST_ARTIFACTS_PATH: dir,
    INGEST_REPORT_OUTPUT: reportPath,
  });
  const { promise: ended, resolve } = Promise.withResolvers<void>();
  onEnd = resolve;
  // The query gives each ingest its own module instance, so the script runs again.
  imports += 1;
  await import(`./ingest-ci-run?ingest=${imports}`);
  await ended;
  process.exitCode = undefined;
  const report = JSON.parse(fs.readFileSync(reportPath, 'utf8')) as Record<string, any>;
  fs.rmSync(dir, { recursive: true, force: true });
  return report;
}

async function ingestPublished(name: RunName): Promise<void> {
  const report = await ingest(name, (dir) => fixedSequenceFiles(dir, [1, 2]));
  expect(report.status).toBe('succeeded');
}

async function latestCurve(): Promise<string[]> {
  const result = await db.query<{ point: string }>(
    `SELECT wr.name || '@' || br.conc AS point FROM latest_benchmark_points p
     JOIN benchmark_results br ON br.id = p.id
     JOIN workflow_runs wr ON wr.id = br.workflow_run_id
     WHERE br.benchmark_type = 'single_turn' ORDER BY br.conc`,
  );
  return result.rows.map((row) => row.point);
}

async function publishedDates(): Promise<string[]> {
  const result = await db.query<{ date: string }>(
    `SELECT DISTINCT date::text AS date FROM published_availability ORDER BY date`,
  );
  return result.rows.map((row) => row.date);
}

beforeAll(async () => {
  db = await migratedPglite();
  // Records the published state as each benchmark row is written. Earlier statements of the
  // ingest have committed by then, so this is what any reader saw between two files.
  await db.exec(`
    CREATE TABLE published_while_ingesting (
      seq serial, point text, curve text[], dates text[]);
    CREATE FUNCTION record_published_while_ingesting() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN
      INSERT INTO published_while_ingesting (point, curve, dates)
      SELECT (SELECT name FROM workflow_runs WHERE id = NEW.workflow_run_id) || '@' || NEW.conc,
        (SELECT coalesce(array_agg(wr.name || '@' || br.conc ORDER BY br.conc), '{}')
          FROM latest_benchmark_points p
          JOIN benchmark_results br ON br.id = p.id
          JOIN workflow_runs wr ON wr.id = br.workflow_run_id
          WHERE br.benchmark_type = 'single_turn'),
        (SELECT coalesce(array_agg(DISTINCT date::text), '{}') FROM published_availability);
      RETURN NEW;
    END $$;
    CREATE TRIGGER record_published_while_ingesting BEFORE INSERT ON benchmark_results
      FOR EACH ROW EXECUTE FUNCTION record_published_while_ingesting();
    CREATE TABLE failing_concurrencies (conc int);
    CREATE FUNCTION fail_benchmark_insert() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN
      IF EXISTS (SELECT 1 FROM failing_concurrencies WHERE conc = NEW.conc) THEN
        RAISE EXCEPTION 'write of concurrency % failed', NEW.conc;
      END IF;
      RETURN NEW;
    END $$;
    CREATE TRIGGER fail_benchmark_insert BEFORE INSERT ON benchmark_results
      FOR EACH ROW EXECUTE FUNCTION fail_benchmark_insert();`);

  const sql = await pgliteDriverSql(db);
  // Each ingest ends its client when done. Keep the real end, which also stops the socket server.
  endDriver = sql.end;
  mock.module('./etl/db-utils', () => ({
    createAdminSql: () => Object.assign(sql, { end: () => Promise.resolve(onEnd()) }),
  }));
  spyOn(globalThis, 'fetch').mockImplementation(((input: string | URL | Request) => {
    const url = String(input);
    const entry = Object.entries(RUNS).find(([, run]) => url.endsWith(`/actions/runs/${run.id}`));
    if (!entry) return Promise.resolve(new Response('', { status: 404 }));
    const [name, run] = entry;
    return Promise.resolve(
      Response.json({
        name,
        status: 'completed',
        conclusion: 'success',
        html_url: `https://github.com/SemiAnalysisAI/InferenceX/actions/runs/${run.id}`,
        created_at: run.createdAt,
        run_started_at: run.createdAt,
        head_sha: 'f'.repeat(40),
        head_branch: 'main',
        run_attempt: 1,
        head_commit: { message: name },
        pull_requests: [],
        repository: { html_url: 'https://github.com/SemiAnalysisAI/InferenceX' },
      }),
    );
  }) as typeof fetch);
  for (const method of ['log', 'warn', 'error'] as const) {
    spyOn(console, method).mockImplementation(() => {});
  }
  Object.assign(process.env, {
    DATABASE_WRITE_URL: 'postgres://unused:unused@127.0.0.1:1/unused',
    GITHUB_TOKEN: 'unused',
    INGEST_REPO: 'SemiAnalysisAI/InferenceX',
    INGEST_TRACE_WORKERS: '1',
  });
}, 60_000);

afterAll(async () => {
  await endDriver?.();
  await db?.close();
});

beforeEach(async () => {
  await db.exec(`TRUNCATE workflow_runs, configs, availability, pending_run_ingests,
    published_while_ingesting, failing_concurrencies RESTART IDENTITY CASCADE`);
});

describe('ingest-ci-run publishes a run once all of it has landed', () => {
  it('publishes the curve and date of a complete ingest', async () => {
    const report = await ingest('R1', (dir) => fixedSequenceFiles(dir, [1, 2]));

    expect(report.status).toBe('succeeded');
    expect(await latestCurve()).toEqual(['R1@1', 'R1@2']);
    expect(await publishedDates()).toEqual(['2026-09-10']);
  });

  it('keeps the older curve and dates published until a newer run has written every file', async () => {
    await ingestPublished('R1');
    await db.exec('TRUNCATE published_while_ingesting');
    const report = await ingest('R2', (dir) => fixedSequenceFiles(dir, [1, 2]));

    expect(report.status).toBe('succeeded');
    const seen = await db.query<{ point: string; curve: string[]; dates: string[] }>(
      'SELECT point, curve, dates FROM published_while_ingesting ORDER BY seq',
    );
    expect(seen.rows).toEqual(
      ['R2@1', 'R2@2'].map((point) => ({
        point,
        curve: ['R1@1', 'R1@2'],
        dates: ['2026-09-10'],
      })),
    );
    expect(await latestCurve()).toEqual(['R2@1', 'R2@2']);
    expect(await publishedDates()).toEqual(['2026-09-10', '2026-09-11']);
  });

  it('keeps the older curve published when a file of a newer run fails to write, until a rerun completes it', async () => {
    await ingestPublished('R2');
    await db.exec('INSERT INTO failing_concurrencies VALUES (2)');
    const failed = await ingest('R3', (dir) => fixedSequenceFiles(dir, [1, 2]));
    await db.exec('DELETE FROM failing_concurrencies');

    expect(failed.status).toBe('failed');
    expect(failed.counts.benchmark).toMatchObject({ new: 1, failed: 1 });
    expect(await latestCurve()).toEqual(['R2@1', 'R2@2']);
    expect(await publishedDates()).toEqual(['2026-09-11']);

    const rerun = await ingest('R3', (dir) => fixedSequenceFiles(dir, [1, 2]));

    expect(rerun.status).toBe('succeeded');
    expect(await latestCurve()).toEqual(['R3@1', 'R3@2']);
    expect(await publishedDates()).toEqual(['2026-09-11', '2026-09-12']);
  });

  it('keeps the older curve published when a benchmark file of a newer run is unreadable, until a rerun reads it', async () => {
    await ingestPublished('R1');
    const unreadable = await ingest('R2', (dir) => {
      fixedSequenceFiles(dir, [1]);
      writeFile(dir, `${FIXED_DIR}_conc2_h200/results.json`, '[{"conc": 2');
    });

    expect(unreadable.detail.unreadableBenchmarkFiles).toBe(1);
    expect(await latestCurve()).toEqual(['R1@1', 'R1@2']);
    expect(await publishedDates()).toEqual(['2026-09-10']);

    await ingestPublished('R2');

    expect(await latestCurve()).toEqual(['R2@1', 'R2@2']);
    expect(await publishedDates()).toEqual(['2026-09-10', '2026-09-11']);
  });

  it('reports the trace links of earlier files when a later file stops the ingest', async () => {
    const report = await ingest('R4', (dir) => {
      for (const [suffix, users] of [
        ['dsr1_fp8_vllm_tp8_h200_a', 16],
        ['dsr1_fp8_vllm_tp8_h200_b', 32],
      ] as const) {
        writeFile(dir, `bmk_agentic_${suffix}/results.json`, JSON.stringify([agenticRow(users)]));
        writeFile(
          dir,
          `agentic_${suffix}/trace_replay/profile_export.jsonl`,
          JSON.stringify({
            metadata: { benchmark_phase: 'profiling', conversation_id: 'c', turn_index: 1 },
            metrics: {
              input_sequence_length: { value: 1000 },
              output_sequence_length: { value: 100 },
              request_latency: { value: 2000 },
              time_to_first_token: { value: 200 },
            },
          }),
        );
      }
      // The second file's server metrics CSV cannot be read, which rejects the whole ingest.
      fs.mkdirSync(
        path.join(dir, 'agentic_dsr1_fp8_vllm_tp8_h200_b/trace_replay/server_metrics_export.csv'),
        { recursive: true },
      );
    });

    expect(report.status).toBe('failed');
    expect(report.error).toMatch(/EISDIR/u);
    expect(report.counts.trace).toMatchObject({ new: 1, failed: 0 });
    const linked = await db.query<{ conc: number }>(
      `SELECT br.conc FROM benchmark_results br JOIN workflow_runs wr ON wr.id = br.workflow_run_id
       WHERE wr.name = 'R4' AND br.trace_replay_id IS NOT NULL`,
    );
    expect(linked.rows).toEqual([{ conc: 16 }]);
  });
});
