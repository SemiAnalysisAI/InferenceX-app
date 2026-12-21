import type { PGlite } from '@electric-sql/pglite';
import { afterEach, beforeEach, describe, expect, it } from 'bun:test';

import type { Sql } from '../etl/db-utils';
import { DOWNSTREAM_ID_START, RESERVED_ID_TABLES } from './downstream-ids';
import { reserveDownstreamIds } from './reserve-downstream-ids';
import { migratedPglite, pgliteDriverSql, type PgliteSql } from './test-pglite';

let db: PGlite;
let sql: PgliteSql;

beforeEach(async () => {
  db = await migratedPglite();
  sql = await pgliteDriverSql(db);
}, 30_000);

afterEach(async () => {
  await sql?.end();
  await db?.close();
});

// etl/workflow-run.ts inserts a run with a sequence id.
const INGEST_RUN = `insert into workflow_runs (github_run_id, run_attempt, name, created_at, date)
  values (424242, 1, 'first ingest', now(), current_date)`;

async function sequenceStarts(): Promise<number[]> {
  const { rows } = await db.query<{ start: string }>(
    `select s.start_value::text as start from unnest($1::text[]) with ordinality as t(name, n)
     join pg_sequences s on quote_ident(s.schemaname) || '.' || quote_ident(s.sequencename)
       = pg_get_serial_sequence(t.name, 'id')
     order by t.n`,
    [RESERVED_ID_TABLES],
  );
  return rows.map((row) => Number(row.start));
}

/** `sql` whose transactions report, right before they commit, the share locks and lock timeout they hold. */
function watchingLocks() {
  const held = { shareLocks: [] as string[], lockTimeout: '' };
  const watching = {
    begin: (fn: (tx: Sql) => Promise<string[]>) =>
      sql.begin(async (tx) => {
        const result = await fn(tx as unknown as Sql);
        const locks = await tx<{ relname: string }[]>`
          select c.relname from pg_locks l join pg_class c on c.oid = l.relation
          where l.mode = 'ShareLock' and l.pid = pg_backend_pid() order by c.relname
        `;
        const [setting] = await tx<{ value: string }[]>`
          select current_setting('lock_timeout') as value
        `;
        held.shareLocks = locks.map((lock) => lock.relname);
        held.lockTimeout = setting!.value;
        return result;
      }),
  } as unknown as Sql;
  return { held, watching };
}

describe('reserveDownstreamIds', () => {
  it('locks the id tables with a 5s lock timeout while it restarts their sequences', async () => {
    const { held, watching } = watchingLocks();
    expect(await reserveDownstreamIds(watching)).toHaveLength(3);
    expect(held).toEqual({
      shareLocks: ['benchmark_results', 'eval_results', 'workflow_runs'],
      lockTimeout: '5s',
    });
  });

  it('takes no lock on a database whose ids are already reserved', async () => {
    await reserveDownstreamIds(sql);
    const { held, watching } = watchingLocks();
    expect(await reserveDownstreamIds(watching)).toEqual([]);
    expect(held.shareLocks).toEqual([]);
  });

  it('restarts every sequence of an empty database once', async () => {
    expect(await reserveDownstreamIds(sql)).toHaveLength(3);
    expect(await sequenceStarts()).toEqual([
      DOWNSTREAM_ID_START,
      DOWNSTREAM_ID_START,
      DOWNSTREAM_ID_START,
    ]);
    expect(await reserveDownstreamIds(sql)).toEqual([]);
  });

  it('refuses a database that holds a public-range id', async () => {
    await db.exec(INGEST_RUN);
    await expect(reserveDownstreamIds(sql)).rejects.toThrow(
      `workflow_runs already holds ids below ${DOWNSTREAM_ID_START} (lowest 1)`,
    );
    expect(await sequenceStarts()).toEqual([1, 1, 1]);
  });

  it('refuses a run an ingest commits after the first check, before the lock is granted', async () => {
    // At read committed, the check under the lock sees what committed before the lock was granted.
    let statements = 0;
    const racing = {
      begin: (fn: (tx: Sql) => Promise<string[]>) =>
        sql.begin((tx) =>
          fn(
            new Proxy(tx as unknown as Sql, {
              apply(target, thisArg, args) {
                const result = Reflect.apply(target, thisArg, args) as Promise<unknown>;
                // Helper calls such as tx(table) pass a value, not a template strings array.
                if (!(Array.isArray(args[0]) && Object.hasOwn(args[0] as object, 'raw'))) {
                  return result;
                }
                statements += 1;
                if (statements !== 1) return result;
                return Promise.resolve(result).then(async (rows) => {
                  await target.unsafe(INGEST_RUN);
                  return rows;
                });
              },
            }),
          ),
        ),
    } as unknown as Sql;

    await expect(reserveDownstreamIds(racing)).rejects.toThrow(
      `workflow_runs already holds ids below ${DOWNSTREAM_ID_START}`,
    );
    expect(await sequenceStarts()).toEqual([1, 1, 1]);
  });

  it('refuses a reserved database that holds a public-range id when run again', async () => {
    await reserveDownstreamIds(sql);
    // The id an ingest took from the sequence before the restart.
    await db.exec(`insert into workflow_runs (id, github_run_id, run_attempt, name, created_at, date)
      values (1, 424242, 1, 'first ingest', now(), current_date)`);

    await expect(reserveDownstreamIds(sql)).rejects.toThrow(
      `workflow_runs already holds ids below ${DOWNSTREAM_ID_START} (lowest 1)`,
    );
  });
});
