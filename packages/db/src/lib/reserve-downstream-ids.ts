import type postgres from 'postgres';

import type { Sql } from '../etl/db-utils.js';
import { DOWNSTREAM_ID_START, RESERVED_ID_TABLES } from './downstream-ids';

interface IdState {
  table: string;
  sequence: string;
  start: string;
  lowest: string | null;
}

async function readIdStates(tx: postgres.TransactionSql): Promise<IdState[]> {
  const states: IdState[] = [];
  for (const table of RESERVED_ID_TABLES) {
    const [state] = await tx<IdState[]>`
      select ${table} as table, seq.name as sequence,
        (select s.start_value::text from pg_sequences s
          where quote_ident(s.schemaname) || '.' || quote_ident(s.sequencename) = seq.name
        ) as start,
        (select min(id)::text from ${tx(table)} where id < ${DOWNSTREAM_ID_START}) as lowest
      from (select pg_get_serial_sequence(${table}, 'id') as name) seq
    `;
    if (!state?.sequence) throw new Error(`${table}.id has no sequence`);
    states.push(state);
  }
  return states;
}

export function reserveDownstreamIds(sql: Sql): Promise<string[]> {
  return sql.begin(async (tx) => {
    let states = await readIdStates(tx);
    const unreserved = states.some((state) => Number(state.start) < DOWNSTREAM_ID_START);
    if (unreserved) {
      // Inserts wait until the restart commits, so none can take a public-range id after the
      // check below. A database in use fails fast instead of queueing every write behind it.
      await tx`set local lock_timeout = '5s'`;
      await tx`lock table ${tx([...RESERVED_ID_TABLES])} in share mode`;
      states = await readIdStates(tx);
    }
    for (const { table, lowest } of states) {
      if (lowest !== null) {
        throw new Error(
          `${table} already holds ids below ${DOWNSTREAM_ID_START} (lowest ${lowest}). ` +
            'A downstream database must hold only its own runs, reserved before its first ingest.',
        );
      }
    }
    const pending = states
      .filter((state) => Number(state.start) < DOWNSTREAM_ID_START)
      .map((state) => state.sequence);
    for (const sequence of pending) {
      await tx.unsafe(`alter sequence ${sequence} start with ${DOWNSTREAM_ID_START} restart`);
    }
    return pending;
  });
}
