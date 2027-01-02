import type { TransactionSql } from 'postgres';

import type { DbClient } from '../connection';
import type { Sql } from '../etl/db-utils';

export interface VisualPublication {
  id: string;
  runId: string;
  artifactId: number;
  mergeRunId: string;
  manifestSha256: string;
  sha256sumsSha256: string;
}

function publication(row: Record<string, unknown>): VisualPublication {
  return {
    id: String(row.id),
    runId: String(row.source_run_id),
    artifactId: Number(row.artifact_id),
    mergeRunId: String(row.merge_run_id),
    manifestSha256: String(row.manifest_sha256),
    sha256sumsSha256: String(row.sha256sums_sha256),
  };
}

export async function visualSpending(sql: Sql | TransactionSql) {
  const [row] = await sql`
    SELECT coalesce(sum(attempts), 0) AS reserved, bool_or(status = 'running') AS running,
      bool_or(status = 'blocked') AS blocked FROM vgx_visual_jobs WHERE billable
  `;
  return {
    reserved: Number(row.reserved),
    running: Boolean(row.running),
    blocked: Boolean(row.blocked),
  };
}

// Wait for concurrent reservations before reading a fresh snapshot. Every attempt
// counts, even for a withdrawn job or a previous revision. No provider calls inside this lock.
async function remaining(tx: TransactionSql, limit: number) {
  if (!Number.isSafeInteger(limit) || limit < 0) throw new Error('Invalid visual request limit');
  await tx`LOCK TABLE vgx_visual_jobs IN SHARE ROW EXCLUSIVE MODE`;
  const { reserved, blocked, running } = await visualSpending(tx);
  return blocked || running ? 0 : limit - reserved;
}

const ready = (tx: TransactionSql) => tx`
  status IN ('pending','paused') AND
  (attempts = 0 OR (attempts = 1 AND updated_at < now() - interval '5 minutes'))
`;

// History IDs keep a mixed run's other artifacts out of the batch and its coverage counts.
async function visualSelection(sql: Sql | TransactionSql, scope: string, paid: boolean) {
  if (scope.includes('.')) {
    if (paid) throw new Error('History IDs cannot select paid model checks');
    const ids = scope.split(',');
    if (!ids.every((id) => /^[1-9]\d{0,14}\.[1-9]\d{0,14}$/u.test(id)))
      throw new Error('Expected a list of run.artifact History IDs');
    const rows = await sql`
      SELECT a.id, a.source_run_id
      FROM vgx_artifacts a
      JOIN vgx_documents approval ON approval.artifact = a.id AND approval.kind = 'approval'
        AND approval.doc->>'version' = '2'
      JOIN vgx_documents idx ON idx.artifact = a.id AND idx.kind = 'index'
      WHERE a.receipt_version = 2
        AND (a.source_run_id::text || '.' || a.artifact_id::text) = ANY(${ids}::text[])
    `;
    if (rows.length !== ids.length)
      throw new Error('Each History ID needs a unique publication with v2 approval and index');
    return {
      floor: null,
      runs: rows.map((row) => String(row.source_run_id)),
      filter: sql`a.id = ANY(${rows.map((row) => row.id)}::bigint[])`,
    };
  }

  const floor = scope.startsWith('from:') ? scope.slice(5) : null;
  const runs = floor === null ? scope.split(',') : [];
  if (!(floor === null ? runs : [floor]).every((id) => /^[1-9]\d{0,14}$/u.test(id)))
    throw new Error('Expected source run IDs or from:<first source run ID>');
  return {
    floor,
    runs,
    filter: sql`(a.source_run_id >= ${floor}::bigint OR a.source_run_id = ANY(${runs}::bigint[]))`,
  };
}

export function visualPublications(
  sql: Sql,
  revision: string,
  scope: string,
  limit: number | null,
): Promise<VisualPublication[]> {
  return sql.begin('isolation level read committed', async (tx) => {
    const { floor, filter } = await visualSelection(tx, scope, limit !== null);
    const canWork = limit === null || (await remaining(tx, limit)) > 0;
    if (limit !== null) {
      // A crashed worker may already have sent the request. Never retry an unknown outcome.
      await tx`
      UPDATE vgx_visual_jobs SET status = 'blocked', updated_at = now(), receipts = receipts || '{"reason":"expired"}'::jsonb
      WHERE status = 'running' AND updated_at < now() - interval '10 minutes'
    `;
      // Preserve updated_at so changing the limit does not reset the retry cooldown.
      await tx`
      UPDATE vgx_visual_jobs SET status = ${canWork ? 'pending' : 'paused'}
      WHERE billable AND status = ${canWork ? 'paused' : 'pending'}
    `;
    }
    const rows = await tx`
      SELECT a.id, a.source_run_id, a.artifact_id, a.merge_run_id, a.manifest_sha256, a.sha256sums_sha256
      FROM vgx_artifacts a
      JOIN vgx_documents d ON d.artifact = a.id AND d.kind = 'approval'
      LEFT JOIN vgx_visual_publications p ON p.artifact = a.id AND p.revision = ${revision}
      WHERE a.receipt_version = 2 AND ${filter}
        AND (p.artifact IS NULL OR (${canWork} AND EXISTS (
          SELECT 1 FROM vgx_visual_jobs WHERE input_sha256 = ANY(p.inputs) AND ${ready(tx)}
        )))
      ORDER BY row_number() OVER (
        PARTITION BY CASE WHEN ${floor === null} THEN a.source_run_id END
        ORDER BY (p.artifact IS NULL) DESC, CASE WHEN p.artifact IS NULL THEN a.published_at END DESC,
          a.published_at, a.artifact_id
      ), (p.artifact IS NULL) DESC, a.artifact_id
      LIMIT 16
    `;
    return rows.map(publication);
  });
}

export async function visualRunCoverage(
  sql: Sql,
  revision: string,
  model: string | null,
  names: string[],
) {
  const { runs, filter } = await visualSelection(sql, names.join(','), model !== null);
  const rows = await sql`
    WITH expected AS (SELECT DISTINCT unnest(${runs}::bigint[]) AS run_id),
    qualified AS (
      SELECT a.source_run_id, p.artifact, p.inputs
      FROM vgx_artifacts a
      JOIN vgx_documents approval ON approval.artifact = a.id AND approval.kind = 'approval'
        AND approval.doc->>'version' = '2'
      JOIN vgx_documents idx ON idx.artifact = a.id AND idx.kind = 'index'
      LEFT JOIN vgx_visual_publications p ON p.artifact = a.id AND p.revision = ${revision}
      WHERE a.receipt_version = 2 AND ${filter}
    )
    SELECT e.run_id::text AS run_id,
      count(q.source_run_id) FILTER (WHERE q.artifact IS NULL)::int AS undiscovered,
      count(DISTINCT q.artifact)::int AS publications,
      count(DISTINCT j.input_sha256)::int AS enrolled,
      count(DISTINCT j.input_sha256) FILTER (WHERE j.status = 'complete'
        AND j.result->>'status' = 'complete'
        AND j.result->>'revision' = ${revision}
        AND j.billable = ${model !== null}
        AND j.result->>'model' IS NOT DISTINCT FROM ${model}::text)::int AS completed
    FROM expected e
    LEFT JOIN qualified q ON q.source_run_id = e.run_id
    LEFT JOIN vgx_visual_jobs j ON j.input_sha256 = ANY(q.inputs) AND j.status <> 'withdrawn'
    GROUP BY e.run_id ORDER BY e.run_id
  `;
  return rows.map((row) => ({
    runId: String(row.run_id),
    undiscovered: Number(row.undiscovered),
    publications: Number(row.publications),
    enrolled: Number(row.enrolled),
    completed: Number(row.completed),
  }));
}

export function enrollVisual(
  sql: Sql,
  id: string,
  revision: string,
  inputs: string[],
  limit: number | null,
): Promise<string[]> {
  const keys = [...new Set(inputs)].sort();
  return sql.begin('isolation level read committed', async (tx) => {
    const canWork = limit === null || (await remaining(tx, limit)) > 0;
    await tx`
      WITH enrolled AS (
        INSERT INTO vgx_visual_publications (artifact,revision,inputs)
        SELECT a.id, ${revision}, ${keys}::text[] FROM vgx_artifacts a
        JOIN vgx_documents d ON d.artifact = a.id AND d.kind = 'approval'
        WHERE a.id = ${id} AND a.receipt_version = 2
        ON CONFLICT DO NOTHING RETURNING inputs
      )
      INSERT INTO vgx_visual_jobs (input_sha256,status,billable)
      SELECT unnest(inputs), ${canWork ? 'pending' : 'paused'}, ${limit !== null}
      FROM enrolled ON CONFLICT DO NOTHING
    `;
    if (!canWork) return [];
    const rows = await tx`
      SELECT input_sha256 FROM vgx_visual_publications p
      JOIN vgx_visual_jobs j ON j.input_sha256 = ANY(p.inputs)
      JOIN vgx_artifacts a ON a.id = p.artifact AND a.receipt_version = 2
      JOIN vgx_documents d ON d.artifact = p.artifact AND d.kind = 'approval'
      WHERE p.artifact = ${id} AND p.revision = ${revision} AND p.inputs = ${keys}::text[]
        AND j.billable = ${limit !== null} AND ${ready(tx)}
    `;
    return rows.map((row) => String(row.input_sha256));
  });
}

export function claimVisual(
  sql: Sql,
  artifact: string,
  revision: string,
  input: string,
  limit: number,
): Promise<number | null> {
  return sql.begin('isolation level read committed', async (tx) => {
    const left = await remaining(tx, limit);
    if (left <= 0) return null;
    const [row] = await tx`
      UPDATE vgx_visual_jobs SET status = 'running', attempts = attempts + 1, updated_at = now()
      WHERE input_sha256 = ${input} AND billable AND ${ready(tx)}
        AND EXISTS (
          SELECT 1 FROM vgx_visual_publications p
          JOIN vgx_artifacts a ON a.id = p.artifact AND a.receipt_version = 2
          JOIN vgx_documents d ON d.artifact = a.id AND d.kind = 'approval'
          WHERE p.artifact = ${artifact} AND p.revision = ${revision}
            AND vgx_visual_jobs.input_sha256 = ANY(p.inputs)
        )
      RETURNING attempts
    `;
    if (row && left === 1)
      await tx`UPDATE vgx_visual_jobs SET status = 'paused' WHERE billable AND status = 'pending'`;
    return row?.attempts ?? null;
  });
}

export async function finishScan(sql: Sql, input: string, result: unknown) {
  const rows = await sql`
    UPDATE vgx_visual_jobs SET status = 'complete', result = ${JSON.stringify(result)}::text::jsonb,
      updated_at = now()
    WHERE input_sha256 = ${input} AND NOT billable AND status = 'pending'
    RETURNING input_sha256
  `;
  return rows.length === 1;
}

export async function scanCoverage(sql: Sql, revision: string, scope: string) {
  const { filter } = await visualSelection(sql, scope, false);
  const [coverage] = await sql`
    SELECT count(DISTINCT a.id) FILTER (WHERE p.artifact IS NULL)::int AS undiscovered,
      count(DISTINCT a.id) FILTER (WHERE cardinality(p.inputs) = 0)::int AS skipped,
      count(DISTINCT j.input_sha256) FILTER (WHERE j.status = 'complete')::int AS complete,
      count(DISTINCT j.input_sha256) FILTER (WHERE j.status = 'pending')::int AS pending,
      count(DISTINCT j.input_sha256) FILTER (WHERE j.status = 'failed')::int AS failed,
      count(DISTINCT j.input_sha256) FILTER (WHERE j.status = 'withdrawn')::int AS withdrawn,
      count(DISTINCT j.input_sha256) FILTER (WHERE j.status = 'pending'
        AND j.updated_at < now() - interval '24 hours')::int AS overdue
    FROM vgx_artifacts a
    JOIN vgx_documents d ON d.artifact = a.id AND d.kind = 'approval'
    LEFT JOIN vgx_visual_publications p ON p.artifact = a.id AND p.revision = ${revision}
    LEFT JOIN vgx_visual_jobs j ON j.input_sha256 = ANY(p.inputs) AND NOT j.billable
    WHERE a.receipt_version = 2 AND ${filter}
  `;
  return coverage;
}

export async function failVisualMedia(sql: Sql, input: string, transient = false) {
  const [row] = await sql`
    UPDATE vgx_visual_jobs
    SET status = CASE WHEN ${transient} AND NOT receipts @> '[{"reason":"media"}]'::jsonb
      THEN status ELSE 'failed' END,
      updated_at = now(), receipts = receipts || '{"reason":"media"}'::jsonb
    WHERE input_sha256 = ${input} AND status IN ('pending','paused')
    RETURNING status
  `;
  return row?.status === 'pending';
}

export async function finishVisual(
  sql: Sql,
  input: string,
  attempt: number,
  status: 'complete' | 'pending' | 'failed' | 'blocked',
  result: unknown,
  receipt: Record<string, unknown>,
) {
  const next = status === 'pending' && attempt >= 2 ? 'failed' : status;
  // Preserve billing evidence even if withdrawal or expiry wins the race.
  const [row] = await sql`
    UPDATE vgx_visual_jobs
    SET status = CASE WHEN status <> 'running' THEN status
          WHEN updated_at >= now() - interval '10 minutes' THEN ${next}
          ELSE 'blocked' END,
        result = CASE WHEN status = 'running' AND updated_at >= now() - interval '10 minutes'
          THEN ${next === 'complete' ? JSON.stringify(result) : null}::text::jsonb ELSE result END,
        receipts = receipts || ${JSON.stringify({ ...receipt, attempt })}::text::jsonb, updated_at = now()
    WHERE input_sha256 = ${input} AND billable AND attempts = ${attempt} AND status IN ('running', 'withdrawn', 'blocked')
      AND NOT receipts @> ${JSON.stringify([{ attempt }])}::text::jsonb
    RETURNING status
  `;
  return row?.status as string | undefined;
}

interface PublicJob {
  input: string;
  status: string;
  result: unknown;
}

export async function publishedVisual(
  db: DbClient,
  runId: string,
  artifactId: number,
  revision: string,
  billable: boolean,
): Promise<{ publication: VisualPublication; approval: unknown; jobs: PublicJob[] } | null> {
  const [row] = await db`
    SELECT a.id, a.source_run_id, a.artifact_id, a.merge_run_id, a.manifest_sha256, a.sha256sums_sha256, d.doc,
      coalesce((
        SELECT json_agg(json_build_object('input', input_sha256, 'status', status,
          'result', CASE WHEN status = 'complete' THEN result END))
        FROM vgx_visual_jobs WHERE input_sha256 = ANY(p.inputs) AND billable = ${billable}
          AND status != 'withdrawn'
      ), '[]'::json) AS jobs
    FROM vgx_artifacts a
    JOIN vgx_documents d ON d.artifact = a.id AND d.kind = 'approval'
    JOIN vgx_visual_publications p ON p.artifact = a.id AND p.revision = ${revision}
    WHERE a.receipt_version = 2 AND a.source_run_id = ${runId} AND a.artifact_id = ${artifactId}
  `;
  return row
    ? { publication: publication(row), approval: row.doc, jobs: row.jobs as PublicJob[] }
    : null;
}
