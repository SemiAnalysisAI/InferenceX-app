import { afterEach, beforeEach, describe, expect, it, mock } from 'bun:test';

import type { DbClient } from '../connection.js';
import { DOWNSTREAM_ID_START } from './downstream-ids';
import type * as PayloadDb from './payload-db';
import { stubEnv, unstubAllEnvs } from './test-helpers';

const own = { unreserved: [] as string[] };
const client = (isOwn: boolean) =>
  ((strings: TemplateStringsArray) => {
    const text = strings.join('?');
    if (text.includes('pg_sequences')) {
      return Promise.resolve(isOwn ? own.unreserved.map((name) => ({ name })) : []);
    }
    return Promise.resolve([]);
  }) as never;
const clients = { own: client(true), public: client(false) };

mock.module('../connection', () => ({
  getDb: (overrides?: { url?: string }) => (overrides?.url ? clients.public : clients.own),
}));

const ownDb = clients.own as DbClient;
const publicDb = clients.public as DbClient;
const BELOW = DOWNSTREAM_ID_START - 1;
const echo = (sql: DbClient, ids: number[]) => Promise.resolve([sql, ids]);

// bun:test has no vi.resetModules(); a unique query string loads a copy with fresh module state.
let generation = 0;
const load = () => import(`./payload-db?fresh=${++generation}`) as Promise<typeof PayloadDb>;

function setPublicDb(set: boolean) {
  stubEnv('PUBLIC_DATABASE_READONLY_URL', set ? 'postgres://public.example/db' : '');
}

beforeEach(() => {
  own.unreserved = [];
});

afterEach(() => {
  unstubAllEnvs();
  clients.own = ownDb as never;
  clients.public = publicDb as never;
});

/** Stands in for both databases, each answering a read by its query text. */
function stubDatabases(
  answerOwn: (text: string) => Promise<unknown>,
  answerPublic: (text: string) => Promise<unknown>,
) {
  clients.own = ((strings: TemplateStringsArray) => {
    const text = strings.join('?');
    return text.includes('pg_sequences') ? Promise.resolve([]) : answerOwn(text);
  }) as never;
  clients.public = ((strings: TemplateStringsArray) => answerPublic(strings.join('?'))) as never;
}

describe('reads while a promotion moves a run to public', () => {
  it('finds the run when the copy and the purge both commit while the own query stalls', async () => {
    setPublicDb(true);
    const { readEachDb } = await load();
    // The promotion copies R to public, then purges it downstream.
    let promoted = false;
    const ownQueried = Promise.withResolvers<void>();
    const ownConnection = Promise.withResolvers<void>();
    stubDatabases(
      () => {
        ownQueried.resolve();
        return ownConnection.promise.then(() => (promoted ? [] : ['R']));
      },
      () => Promise.resolve(promoted ? ['R'] : []),
    );
    const reading = readEachDb((sql) => sql`select runs` as Promise<unknown[]>);
    await ownQueried.promise;
    promoted = true;
    ownConnection.resolve();
    const parts = await reading;
    expect(parts.flat()).toEqual(['R']);
  });

  it('answers from the own database first, so a partial public copy never hides its rows', async () => {
    setPublicDb(true);
    const { readFirstFound } = await load();
    stubDatabases(
      (text) => Promise.resolve(text.includes('copied') ? [{ conversations: 1500 }] : []),
      () => Promise.resolve([{ conversations: 1000 }]),
    );
    const listOf = (query: 'copied' | 'public only') =>
      readFirstFound(async (sql) => {
        const [found] = (await (query === 'copied' ? sql`copied` : sql`public only`)) as {
          conversations: number;
        }[];
        return found ?? null;
      });
    await expect(listOf('copied')).resolves.toEqual({ conversations: 1500 });
    await expect(listOf('public only')).resolves.toEqual({ conversations: 1000 });
  });
});

describe('database routing', () => {
  it('reads everything from the own database when no public database is set', async () => {
    setPublicDb(false);
    const { getPayloadDb, getReadDbs, readFromPayloadDbs } = await load();
    await expect(getPayloadDb(1)).resolves.toBe(ownDb);
    await expect(getReadDbs()).resolves.toEqual([ownDb]);
    await expect(readFromPayloadDbs([1, DOWNSTREAM_ID_START], echo)).resolves.toEqual([
      [ownDb, [1, DOWNSTREAM_ID_START]],
    ]);
  });

  it('reads public-range ids from the public database and the rest from the own one', async () => {
    setPublicDb(true);
    const { getPayloadDb, getReadDbs, readFromPayloadDbs } = await load();
    await expect(getPayloadDb(BELOW)).resolves.toBe(publicDb);
    await expect(getPayloadDb(DOWNSTREAM_ID_START)).resolves.toBe(ownDb);
    await expect(getReadDbs()).resolves.toEqual([publicDb, ownDb]);
    await expect(readFromPayloadDbs([3, DOWNSTREAM_ID_START + 1, BELOW], echo)).resolves.toEqual([
      [publicDb, [3, BELOW]],
      [ownDb, [DOWNSTREAM_ID_START + 1]],
    ]);
  });

  it('skips a database that holds none of the ids', async () => {
    setPublicDb(true);
    const { readFromPayloadDbs } = await load();
    await expect(readFromPayloadDbs([DOWNSTREAM_ID_START], echo)).resolves.toEqual([
      [ownDb, [DOWNSTREAM_ID_START]],
    ]);
    await expect(readFromPayloadDbs([3], echo)).resolves.toEqual([[publicDb, [3]]]);
  });

  it('merges id-keyed records from both databases', async () => {
    setPublicDb(true);
    const { readRecordFromPayloadDbs } = await load();
    const record = await readRecordFromPayloadDbs([3, DOWNSTREAM_ID_START], (sql, ids) =>
      Promise.resolve(Object.fromEntries(ids.map((id) => [id, sql === ownDb ? 'own' : 'public']))),
    );
    expect(record).toEqual({ 3: 'public', [DOWNSTREAM_ID_START]: 'own' });
  });

  it('refuses the public database until the own database reserves its ids, then allows it', async () => {
    setPublicDb(true);
    own.unreserved = ['workflow_runs', 'benchmark_results'];
    const { getReadDbs, getPayloadDb } = await load();
    await expect(getReadDbs()).rejects.toThrow(
      /workflow_runs, benchmark_results\).*migrate --yes --downstream/,
    );
    await expect(getPayloadDb(BELOW)).rejects.toThrow(/does not reserve its ids/);
    own.unreserved = [];
    await expect(getReadDbs()).resolves.toEqual([publicDb, ownDb]);
  });
});
