import { getDb, type DbClient } from '../connection';
import { DOWNSTREAM_ID_START, isPublicRowId, RESERVED_ID_TABLES } from './downstream-ids';

let ownIdsReserved: Promise<void> | undefined;

export async function getPublicDb(): Promise<DbClient | null> {
  const url = process.env.PUBLIC_DATABASE_READONLY_URL;
  if (!url) return null;
  ownIdsReserved ??= assertOwnIdsReserved().catch((error: unknown) => {
    ownIdsReserved = undefined;
    throw error;
  });
  await ownIdsReserved;
  return getDb({ url });
}

async function assertOwnIdsReserved(): Promise<void> {
  const unreserved = (await getDb()`
    SELECT t.name FROM unnest(${[...RESERVED_ID_TABLES]}::text[]) AS t(name)
    LEFT JOIN pg_sequences s
      ON quote_ident(s.schemaname) || '.' || quote_ident(s.sequencename)
        = pg_get_serial_sequence(t.name, 'id')
    WHERE coalesce(s.start_value, 0) < ${DOWNSTREAM_ID_START}::bigint
  `) as { name: string }[];
  if (unreserved.length > 0) {
    throw new Error(
      `PUBLIC_DATABASE_READONLY_URL is set, but this deployment's database does not reserve ` +
        `its ids (${unreserved.map((row) => row.name).join(', ')}). Run ` +
        '`bun run admin:db:migrate --yes --downstream` on it.',
    );
  }
}

export async function getReadDbs(): Promise<DbClient[]> {
  const publicDb = await getPublicDb();
  return publicDb ? [publicDb, getDb()] : [getDb()];
}

/**
 * One read per database of `getReadDbs()` order, the own (last) database first. A promotion copies
 * a run to public before it purges it here, so these reads can see the run twice (the merges keep
 * one copy) but never miss it.
 */
export async function readOwnFirst<T>(
  dbs: readonly DbClient[],
  read: (sql: DbClient) => Promise<T>,
): Promise<T[]> {
  const parts: T[] = [];
  for (let at = dbs.length - 1; at >= 0; at--) parts[at] = await read(dbs[at]!);
  return parts;
}

export async function readEachDb<T>(read: (sql: DbClient) => Promise<T>): Promise<T[]> {
  return readOwnFirst(await getReadDbs(), read);
}

export async function readFirstFound<T>(read: (sql: DbClient) => Promise<T | null>) {
  const publicDb = await getPublicDb();
  const own = await read(getDb());
  return own !== null || !publicDb ? own : read(publicDb);
}

/**
 * Reads one run from the own database while it holds the run, else from public, so the own copy
 * (possibly a newer attempt with nothing stored yet) is never mixed with public's. The own
 * database is asked whether it holds the run after the read. If it still does, it held the run
 * throughout the read. If not, the promotion's purge committed, and the public copy committed
 * before that.
 */
export async function readRun<T>(
  githubRunId: number,
  read: (sql: DbClient) => Promise<T>,
): Promise<T> {
  const publicDb = await getPublicDb();
  const own = await read(getDb());
  if (!publicDb) return own;
  const held =
    await getDb()`select 1 from workflow_runs where github_run_id = ${githubRunId} limit 1`;
  return held.length > 0 ? own : read(publicDb);
}

export async function getPayloadDb(id: number): Promise<DbClient> {
  return (isPublicRowId(id) && (await getPublicDb())) || getDb();
}

export async function readFromPayloadDbs<T>(
  ids: readonly number[],
  read: (sql: DbClient, ids: number[]) => Promise<T>,
): Promise<T[]> {
  const publicDb = await getPublicDb();
  const publicIds = publicDb ? ids.filter(isPublicRowId) : [];
  const ownIds = publicDb ? ids.filter((id) => !isPublicRowId(id)) : [...ids];
  const reads: Promise<T>[] = [];
  if (publicDb && publicIds.length > 0) reads.push(read(publicDb, publicIds));
  if (ownIds.length > 0) reads.push(read(getDb(), ownIds));
  return Promise.all(reads);
}

export async function readRecordFromPayloadDbs<T extends Record<number, unknown>>(
  ids: readonly number[],
  read: (sql: DbClient, ids: number[]) => Promise<T>,
): Promise<T> {
  const parts = await readFromPayloadDbs(ids, read);
  return Object.assign({}, ...parts) as T;
}
