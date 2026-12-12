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
import { spawnSync } from 'node:child_process';
import { execPath } from 'node:process';
import { fileURLToPath } from 'node:url';
import { BlobNotFoundError, head, list, type HeadBlobResult } from '@vercel/blob';
import {
  pgliteDriverSql,
  pgliteFromMigrations,
  type PgliteSql,
} from '@semianalysisai/inferencex-db/lib/test-pglite';
import {
  insertVideoPublication,
  storedVideoArtifacts,
} from '@semianalysisai/inferencex-db/queries/videogenx';
import { fidelityFixture } from '@/components/video-benchmark/fidelity.fixture';
import { storedFidelityBundle, type StoredArtifact } from '@/components/video-benchmark/stored';
import { mocked, stubEnv, unstubAllEnvs } from '@/test/helpers';
import { servingArtifact } from '../../../cypress/support/video-artifacts';

const actualBlob = { ...(await import('@vercel/blob')) };
mock.module('@vercel/blob', () => ({ ...actualBlob, list: vi.fn(), head: vi.fn() }));
const actualProvenance = { ...(await import('./video-provenance')) };
mock.module('./video-provenance', () => ({
  ...actualProvenance,
  inferenceXGithub: vi.fn(() => Response.json({ artifacts: [{ id: 71 }, { id: 70 }] })),
  firstArtifactPage: vi.fn(),
  runArtifacts: vi.fn(() => Promise.resolve([])),
  mergeSelection: vi.fn(),
}));

const { backfillVideoPublications, videoParityMismatches } = await import('./video-db-backfill');
const { indexColumns } = await import('./video-db-ingest');
const { inferenceXGithub, mergeSelection } = await import('./video-provenance');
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
const SELECTION_ID = '71';
const SELECTED_AT = '2026-11-01T00:02:30.000Z';
const SPACED_QUALITY = '{"version": 1, "pairs": []}';
/** Gives the result a workload plan that a quality family scores, so its attachment has a path. */
function planned(saved: StoredArtifact, planId: string) {
  const document = new Map(saved.sources[0].documents).get('manifest.json') as {
    workload_plan: object;
  };
  Object.assign(document.workload_plan, { plan_id: planId });
}
const digest = (artifactId: number) => String(artifactId).padEnd(64, '0');
const selectionOf = (sha256sumsSha256: string, ...selected: StoredArtifact[]) => ({
  selectedAt: SELECTED_AT,
  artifacts: selected.map((saved) => ({
    artifact: saved.artifact,
    manifestSha256: manifest(saved),
    sha256sumsSha256,
  })),
});

const observation = (saved: StoredArtifact) => ({
  id: saved.runId,
  kind: 'observation',
  sha256: manifest(saved),
  checkoutSha: 'c',
});
const approveVersion1 = (saved: StoredArtifact, sources: object[]) =>
  save(
    approvalPath(saved.runId, saved.artifact),
    JSON.stringify({
      version: 1,
      runId: saved.runId,
      artifactId: saved.artifact.id,
      artifactName: saved.artifact.name,
      artifactDigest: null,
      mergeRunId: '8',
      sources,
    }),
  );
const approveVersion2 = (saved: StoredArtifact) =>
  save(
    approvalPath(saved.runId, saved.artifact),
    JSON.stringify(
      publicationReceipt(saved, '9', { manifestSha256: manifest(saved), sha256sumsSha256: SUMS }),
    ),
  );

function publish() {
  const [v1, v2, live, unapproved] = [101, 102, 103, 104].map((id) =>
    servingArtifact(id, id + 900),
  );
  planned(v1, 'h3-shared-release-v2');
  planned(live, 'h3-native-engine-release-v2');
  for (const saved of [v1, v2, live, unapproved])
    save(indexPath(saved.runId, saved.artifact), JSON.stringify(saved));
  approveVersion1(v1, [observation(v1)]);
  // Only the attachment of the result's own family is copied, not an older h3-quality record.
  save(qualityPath(v1.runId, v1.artifact, 'h3-quality'), '{"version": 1, "pairs": [], "old": 1}');
  save(qualityPath(v1.runId, v1.artifact, 'h3-v2-release-v2-quality'), SPACED_QUALITY);
  [v2, live].forEach(approveVersion2);
  mocked(mergeSelection).mockImplementation((_merge, selection, runId) =>
    Promise.resolve(
      selectionOf(
        selection === SELECTION_ID ? SUMS : 'f'.repeat(64),
        runId === v2.runId ? v2 : live,
      ),
    ),
  );
  return { v1, v2, live };
}

const ingested = (saved: StoredArtifact) => ({
  sourceRunId: saved.runId,
  artifactId: saved.artifact.id,
  artifactName: saved.artifact.name,
  mergeRunId: '9',
  receiptVersion: 2 as const,
  selectionArtifactId: SELECTION_ID,
  manifestSha256: manifest(saved),
  sha256sumsSha256: SUMS,
  ...indexColumns(saved, SELECTED_AT),
  index: JSON.stringify(saved),
  approval: blobs.get(approvalPath(saved.runId, saved.artifact))!.body,
  quality: null,
  publishedAt: SELECTED_AT,
});

const rows = async () => {
  const { rows: stored } = await db.query<Record<string, unknown>>(`
    SELECT source_run_id::text AS run, receipt_version AS version,
      selection_artifact_id::text AS selection, sha256sums_sha256 IS NULL AS no_sums,
      to_char(published_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS published
    FROM vgx_artifacts ORDER BY source_run_id`);
  return stored;
};
const uploaded = (saved: StoredArtifact) =>
  blobs.get(indexPath(saved.runId, saved.artifact))!.uploadedAt.toISOString();
const id = (saved: StoredArtifact) => `${saved.runId}.${saved.artifact.id}`;

let printed: string[];
beforeEach(async () => {
  printed = [];
  clock = Date.UTC(2026, 10, 1);
  vi.spyOn(console, 'log').mockImplementation((line: string) => printed.push(line));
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

    expect(await backfillVideoPublications(sql, { write: false })).toBe(2);
    expect(await rows()).toHaveLength(1);
    const insert = (saved: StoredArtifact, receipt: string) =>
      `  insert ${saved.artifact.id} ${saved.artifact.name}: ${receipt}, published ${uploaded(saved)}`;
    expect(printed).toEqual([
      'run 101',
      insert(v1, 'receipt v1, merge run 8, selection none'),
      'run 102',
      insert(v2, `receipt v2, merge run 9, selection ${SELECTION_ID}`),
      'run 103',
      `  present ${live.artifact.id} ${live.artifact.name}`,
      'Would insert 2 artifacts; 1 already stored',
    ]);

    expect(await backfillVideoPublications(sql, { write: true })).toBe(2);
    expect(await rows()).toEqual([
      { run: '101', version: 1, selection: null, no_sums: true, published: uploaded(v1) },
      { run: '102', version: 2, selection: SELECTION_ID, no_sums: false, published: uploaded(v2) },
      { run: '103', version: 2, selection: SELECTION_ID, no_sums: false, published: SELECTED_AT },
    ]);
    mocked(mergeSelection).mockClear();
    expect(await backfillVideoPublications(sql, { write: true })).toBe(0);
    expect(mergeSelection).not.toHaveBeenCalled();

    expect(await videoParityMismatches(sql)).toEqual([]);
    expect(await videoParityMismatches(sql, live.runId)).toEqual([]);

    await db.exec(`UPDATE vgx_artifacts SET published_at = published_at + interval '75 seconds'
      WHERE source_run_id = 101`);
    expect(await videoParityMismatches(sql)).toEqual([
      'Publication order differs at publication 2: Blob shows run 102, Postgres run 101',
    ]);
  });

  it.each([
    ['different cells, so verify finds nothing', 'NVIDIA B200', []],
    ['one cell, so verify names it', 'NVIDIA H200', [1, 2, 4]],
  ])('orders a live publication of two artifacts in %s', async (_, hardware, cells) => {
    // 1072 is uploaded first, so Blob lists 1071 first. Both rows share the selection time, so
    // Postgres lists the higher artifact ID first.
    const pair = [1072, 1071].map((artifactId) => {
      const saved = servingArtifact(107, artifactId, artifactId === 1072 ? hardware : undefined);
      const sums = new Map(saved.sources[0].checksums).set('manifest.json', digest(artifactId));
      saved.sources[0].checksums = [...sums];
      return saved;
    });
    for (const saved of pair) save(indexPath(saved.runId, saved.artifact), JSON.stringify(saved));
    pair.forEach(approveVersion2);
    mocked(mergeSelection).mockResolvedValue(selectionOf(SUMS, ...pair));
    await insertVideoPublication(sql, pair.map(ingested));
    expect(await videoParityMismatches(sql)).toEqual(
      cells.map(
        (c) =>
          `Latest point of a cell differs: Blob shows 107.1071 ${digest(1071)}:c${c}, Postgres 107.1072 ${digest(1072)}:c${c}`,
      ),
    );
  });

  it('verify names every row, column, document and History difference', async () => {
    const { v1, v2, live } = publish();
    await backfillVideoPublications(sql, { write: true });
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

    expect(await videoParityMismatches(sql)).toEqual([
      `${id(v1)}: quality document differs as text only`,
      `${id(v1)}: media URLs differ from the index assets`,
      `${id(v2)}: manifestSha256 is ${'0'.repeat(64)}, the receipt says ${manifest(v2)}`,
      `${id(v2)}: selection ${SELECTION_ID} of merge run 9 does not name it with its digests`,
      `${id(v2)}: index document differs`,
      `${id(v2)}: history differs from the Blob History entry`,
      `${id(live)}: approved in Blob, missing in Postgres`,
      `105.${live.artifact.id}: in Postgres, not approved in Blob`,
    ]);
    save(indexPath(v1.runId, v1.artifact), '{');
    expect(await videoParityMismatches(sql, v2.runId)).toHaveLength(4);
  });

  it('verify reports a stored selection that does not name the row', async () => {
    const { v2 } = publish();
    await backfillVideoPublications(sql, { write: true });
    await db.exec('UPDATE vgx_artifacts SET selection_artifact_id = 99 WHERE source_run_id = 102');
    expect(await videoParityMismatches(sql)).toEqual([
      `${id(v2)}: selection 99 of merge run 9 does not name it with its digests`,
    ]);
  });

  it('refuses an artifact that two selections of a rerun merge run both name', async () => {
    const { v2, live } = publish();
    mocked(mergeSelection).mockImplementation((_merge, _selection, runId) =>
      Promise.resolve(selectionOf(SUMS, runId === v2.runId ? v2 : live)),
    );
    await expect(backfillVideoPublications(sql, { write: false })).rejects.toThrow(
      `${id(v2)}: selections 70, 71 all name it with its digests`,
    );
  });

  it('refuses a merge run whose selections fill a listing page', async () => {
    publish();
    const artifacts = Array.from({ length: 100 }, (_, index) => ({ id: index + 1 }));
    mocked(inferenceXGithub).mockImplementationOnce(() =>
      Promise.resolve(Response.json({ total_count: 100, artifacts })),
    );
    await expect(backfillVideoPublications(sql, { write: false })).rejects.toThrow('listing page');
  });

  it('stores a version 1 receipt that also seals a fidelity source under its observation', async () => {
    const { published: fidelity } = await fidelityFixture();
    const observed = servingArtifact(106, 1006);
    const mixed = { ...observed, sources: [fidelity, ...observed.sources] };
    save(indexPath(mixed.runId, mixed.artifact), JSON.stringify(mixed));
    const { comparisonSha256 } = storedFidelityBundle(fidelity);
    approveVersion1(mixed, [
      observation(observed),
      { id: fidelity.id, kind: 'fidelity', sha256: comparisonSha256, checkoutSha: 'd' },
    ]);
    expect(await backfillVideoPublications(sql, { write: true })).toBe(1);
    const [row] = await storedVideoArtifacts(sql);
    expect(row).toMatchObject({
      receiptVersion: 1,
      manifestSha256: manifest(observed),
      mediaUrls: indexColumns(observed, SELECTED_AT).mediaUrls,
    });
    expect(await videoParityMismatches(sql)).toEqual([]);
  });

  it('leaves a row the ingest stores during the backfill as the ingest wrote it', async () => {
    const { live } = publish();
    save(qualityPath(live.runId, live.artifact, 'h3-quality'), SPACED_QUALITY);
    const listBlobs = mocked(list).getMockImplementation()!;
    mocked(list).mockImplementationOnce(async (options) => {
      await insertVideoPublication(sql, [ingested(live)]);
      return listBlobs(options);
    });
    expect(await backfillVideoPublications(sql, { write: true })).toBe(2);
    const { rows: quality } = await db.query(`
      SELECT a.source_run_id::text AS run FROM vgx_documents d JOIN vgx_artifacts a ON a.id = d.artifact
      WHERE d.kind = 'quality'`);
    expect(quality).toEqual([{ run: '101' }]);
  });
});

const backfillScript = (...args: string[]) =>
  spawnSync(execPath, ['--no-env-file', 'scripts/backfill-video-db.ts', '--no-ssl', ...args], {
    cwd: fileURLToPath(new URL('../../../', import.meta.url)),
    encoding: 'utf8',
    env: {
      NODE_ENV: 'test',
      BLOB_READ_WRITE_TOKEN: 'synthetic-test-token',
      DATABASE_VIDEOGENX_WRITE_URL: 'postgres://synthetic@127.0.0.1:1/none',
      APP_URL: 'http://127.0.0.1:1',
      VERCEL_INVALIDATE_SECRET: 'synthetic-test-secret',
    },
  });

describe('backfill-video-db script', () => {
  it('rejects a run ID Postgres and Blob would read differently', () => {
    const { status, stderr } = backfillScript('verify', '--run', '0102');
    expect(status).toBe(1);
    expect(stderr).toContain('Usage: backfill-video-db.ts');
  });

  it('reports why --yes failed when the cache expiry fails too', () => {
    const { stderr } = backfillScript('--yes');
    expect(stderr).toContain('/api/v1/invalidate?scope=video');
    expect(stderr).toContain('error: connect ECONNREFUSED 127.0.0.1:1');
  });
});
