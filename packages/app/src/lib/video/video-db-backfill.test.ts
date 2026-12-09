import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  mock,
  vi,
} from 'bun:test';
import { BlobNotFoundError, head, list, type HeadBlobResult } from '@vercel/blob';
import {
  pgliteDriverSql,
  pgliteFromMigrations,
  type PgliteSql,
} from '@semianalysisai/inferencex-db/lib/test-pglite';
import { insertVideoPublication } from '@semianalysisai/inferencex-db/queries/videogenx';
import type { StoredArtifact } from '@/components/video-benchmark/stored';
import { mocked, stubEnv, unstubAllEnvs } from '@/test/helpers';
import { servingArtifact } from '../../../cypress/support/video-artifacts';

const actualBlob = { ...(await import('@vercel/blob')) };
mock.module('@vercel/blob', () => ({ ...actualBlob, list: vi.fn(), head: vi.fn() }));
const actualProvenance = { ...(await import('./video-provenance')) };
mock.module('./video-provenance', () => ({
  ...actualProvenance,
  inferenceXGithub: vi.fn(() => Response.json({ artifacts: [{ id: 70 }, { id: 71 }] })),
  firstArtifactPage: vi.fn(),
  runArtifacts: vi.fn(() => Promise.resolve([])),
  mergeSelection: vi.fn(),
}));

const { backfillVideoPublications, videoParityMismatches } = await import('./video-db-backfill');
const { indexColumns } = await import('./video-db-ingest');
const { mergeSelection } = await import('./video-provenance');
const { approvalPath, indexPath, publicationReceipt, qualityPath } =
  await import('./video-storage');

const MIGRATIONS = new URL('../../../../db/migrations-videogenx/', import.meta.url);
let db: Awaited<ReturnType<typeof pgliteFromMigrations>>;
let sql: PgliteSql;

beforeAll(async () => {
  db = await pgliteFromMigrations(MIGRATIONS);
  sql = await pgliteDriverSql(db);
});
afterAll(async () => {
  await sql.end();
  await db.close();
});

const blobs = new Map<string, { body: string; uploadedAt: Date }>();
let clock = Date.UTC(2026, 10, 1);
function save(path: string, body: string) {
  clock += 60_000;
  blobs.set(path, { body, uploadedAt: new Date(clock) });
}
const meta = (pathname: string) =>
  ({
    pathname,
    url: `https://blob.test/${pathname}`,
    uploadedAt: blobs.get(pathname)!.uploadedAt,
  }) as HeadBlobResult;

const manifest = (saved: StoredArtifact) =>
  new Map(saved.sources[0].checksums).get('manifest.json')!;
const SUMS = 'e'.repeat(64);
const selectionOf = (saved: StoredArtifact, sha256sumsSha256: string) => ({
  selectedAt: '2026-11-01T00:00:00.000Z',
  artifacts: [{ artifact: saved.artifact, manifestSha256: manifest(saved), sha256sumsSha256 }],
});

/** Run 101 approved by a version 1 receipt, with quality; 102 and 103 by version 2 receipts. */
function publish() {
  const [v1, v2, live, unapproved] = [101, 102, 103, 104].map((id) =>
    servingArtifact(id, id + 900),
  );
  for (const saved of [v1, v2, live, unapproved])
    save(indexPath(saved.runId, saved.artifact), JSON.stringify(saved));
  save(
    approvalPath(v1.runId, v1.artifact),
    JSON.stringify({
      version: 1,
      runId: v1.runId,
      artifactId: v1.artifact.id,
      artifactName: v1.artifact.name,
      artifactDigest: null,
      mergeRunId: '8',
      sources: [{ id: v1.runId, kind: 'observation', sha256: manifest(v1), checkoutSha: 'c' }],
    }),
  );
  // Spacing that JSON.stringify would not write, so a copy that re-serializes shows up.
  save(qualityPath(v1.runId, v1.artifact), '{"version": 1, "pairs": []}');
  for (const saved of [v2, live]) {
    const receipt = publicationReceipt(saved, '9', {
      manifestSha256: manifest(saved),
      sha256sumsSha256: SUMS,
    });
    save(approvalPath(saved.runId, saved.artifact), JSON.stringify(receipt));
  }
  // Merge run 9 uploaded two selections; only 71 names these bundles with their digests.
  mocked(mergeSelection).mockImplementation((_merge, selection, runId) =>
    Promise.resolve(
      selectionOf(runId === v2.runId ? v2 : live, selection === '71' ? SUMS : 'f'.repeat(64)),
    ),
  );
  return { v1, v2, live };
}

/** What the ingest stored for `saved` when it was published, at the selection's creation time. */
const ingested = (saved: StoredArtifact) => ({
  sourceRunId: saved.runId,
  artifactId: saved.artifact.id,
  artifactName: saved.artifact.name,
  mergeRunId: '9',
  receiptVersion: 2 as const,
  selectionArtifactId: '60',
  manifestSha256: manifest(saved),
  sha256sumsSha256: SUMS,
  ...indexColumns(saved, '2026-11-01T00:00:00.000Z'),
  index: JSON.stringify(saved),
  approval: blobs.get(approvalPath(saved.runId, saved.artifact))!.body,
  quality: null,
  publishedAt: '2026-11-01T00:00:00.000Z',
});

const rows = async () => {
  const { rows: stored } = await db.query<Record<string, unknown>>(`
    SELECT source_run_id::text AS run, receipt_version, selection_artifact_id::text AS selection,
      sha256sums_sha256 IS NULL AS no_sums, to_char(published_at AT TIME ZONE 'UTC',
      'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS published
    FROM vgx_artifacts ORDER BY source_run_id`);
  return stored;
};
const uploaded = (saved: StoredArtifact) =>
  blobs.get(indexPath(saved.runId, saved.artifact))!.uploadedAt.toISOString();
const quiet = () => {};
const id = (saved: StoredArtifact) => `${saved.runId}.${saved.artifact.id}`;

beforeEach(async () => {
  stubEnv('BLOB_READ_WRITE_TOKEN', 'synthetic-test-token');
  blobs.clear();
  await db.exec('TRUNCATE vgx_artifacts CASCADE');
  mocked(list).mockImplementation((options) =>
    Promise.resolve({
      blobs: [...blobs.keys()].filter((path) => path.startsWith(options!.prefix!)).map(meta),
      hasMore: false,
      folders: [],
    } as never),
  );
  mocked(head).mockImplementation((path) =>
    blobs.has(path) ? Promise.resolve(meta(path)) : Promise.reject(new BlobNotFoundError()),
  );
  vi.spyOn(globalThis, 'fetch').mockImplementation((url) =>
    Promise.resolve(new Response(blobs.get(String(url).replace('https://blob.test/', ''))!.body)),
  );
});
afterEach(() => {
  unstubAllEnvs();
  vi.restoreAllMocks();
});

describe('VideoGenX backfill', () => {
  it('copies each approved artifact Postgres lacks once, and verify then finds both stores equal', async () => {
    const { v1, v2, live } = publish();
    await insertVideoPublication(sql, [ingested(live)]);

    expect(await backfillVideoPublications(sql, false, quiet)).toBe(2);
    expect(await rows()).toHaveLength(1);

    expect(await backfillVideoPublications(sql, true, quiet)).toBe(2);
    expect(await rows()).toEqual([
      { run: '101', receipt_version: 1, selection: null, no_sums: true, published: uploaded(v1) },
      { run: '102', receipt_version: 2, selection: '71', no_sums: false, published: uploaded(v2) },
      {
        run: '103',
        receipt_version: 2,
        selection: '60',
        no_sums: false,
        published: '2026-11-01T00:00:00.000Z',
      },
    ]);
    mocked(mergeSelection).mockClear();
    expect(await backfillVideoPublications(sql, true, quiet)).toBe(0);
    expect(mergeSelection).not.toHaveBeenCalled();

    expect(await videoParityMismatches(sql, null)).toEqual([]);
    expect(await videoParityMismatches(sql, live.runId)).toEqual([]);
  });

  it('verify names every row, column, document and History difference', async () => {
    const { v1, v2, live } = publish();
    await backfillVideoPublications(sql, true, quiet);
    await insertVideoPublication(sql, [{ ...ingested(live), sourceRunId: '105' }]);
    await db.exec(`
      UPDATE vgx_documents SET doc = '{"version":1,"pairs":[]}'
        WHERE kind = 'quality' AND artifact = (SELECT id FROM vgx_artifacts WHERE source_run_id = 101);
      UPDATE vgx_artifacts SET media_urls = '{}' WHERE source_run_id = 101;
      UPDATE vgx_documents SET doc = '{"storageVersion":1}'
        WHERE kind = 'index' AND artifact = (SELECT id FROM vgx_artifacts WHERE source_run_id = 102);
      UPDATE vgx_artifacts SET manifest_sha256 = repeat('0', 64),
        history = json_build_object('id', 'stale', 'publishedAt', null)
        WHERE source_run_id = 102;
      DELETE FROM vgx_documents WHERE artifact = (SELECT id FROM vgx_artifacts WHERE source_run_id = 103);
      DELETE FROM vgx_artifacts WHERE source_run_id = 103;`);

    expect(await videoParityMismatches(sql, null)).toEqual([
      `${id(v1)}: quality document differs as text only`,
      `${id(v1)}: media URLs differ from the index assets`,
      `${id(v2)}: manifestSha256 is ${'0'.repeat(64)}, the receipt says ${manifest(v2)}`,
      `${id(v2)}: index document differs`,
      `${id(v2)}: history differs from the Blob History entry`,
      `${id(live)}: approved in Blob, missing in Postgres`,
      `105.${live.artifact.id}: in Postgres, not approved in Blob`,
    ]);
    expect(await videoParityMismatches(sql, v2.runId)).toHaveLength(3);
  });
});
