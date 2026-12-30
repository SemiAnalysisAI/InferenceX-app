import { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, expect, it, spyOn } from 'bun:test';

import { rescaleAgenticDisaggThroughput } from './backfill-agentic-disagg-throughput';
import { perPoolThroughputPatch } from './etl/disagg-throughput';
import { jsonbParam } from './lib/backfill-runner';
import { pgliteDriverSql, type PgliteSql } from './lib/test-pglite';

let db: PGlite;
let sql: PgliteSql;

beforeAll(async () => {
  db = await PGlite.create();
  sql = await pgliteDriverSql(db);
  spyOn(console, 'log').mockImplementation(() => {});
  await db.exec(`
    create table configs (id integer primary key, disagg boolean, num_prefill_gpu int,
      num_decode_gpu int, prefill_num_workers int, decode_num_workers int);
    create table benchmark_results (id bigint primary key, benchmark_type text,
      config_id int references configs, metrics jsonb not null);
    insert into configs values (1, true, 8, 24, 1, 3);
    insert into benchmark_results values
      (7, 'agentic_traces', 1, '{"tput_per_gpu":100,"input_tput_per_gpu":60,"output_tput_per_gpu":40}'),
      (8, 'agentic_traces', 1, '{"tput_per_gpu":100,"input_tput_per_gpu":60,"output_tput_per_gpu":40}');
  `);
});

afterAll(async () => {
  await sql?.end();
  await db?.close();
});

it('does not rescale a row a re-ingest replaced while the prompt waited', async () => {
  const fresh = {
    tput_per_gpu: 120,
    ...perPoolThroughputPatch(
      { tput_per_gpu: 120, input_tput_per_gpu: 70, output_tput_per_gpu: 50 },
      8,
      24,
    ),
  };
  await rescaleAgenticDisaggThroughput(sql, async () => {
    await sql`update benchmark_results set metrics = ${jsonbParam(sql, fresh)} where id = 7`;
    return true;
  });

  const rows = await sql`select id, metrics from benchmark_results order by id`;
  expect(rows.map((row) => row.metrics)).toEqual([
    fresh,
    {
      tput_per_gpu: 100,
      ...perPoolThroughputPatch(
        { tput_per_gpu: 100, input_tput_per_gpu: 60, output_tput_per_gpu: 40 },
        8,
        24,
      ),
    },
  ]);
});
