import { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, beforeEach, expect, it } from 'bun:test';
import {
  captureAgentxBeforeImage,
  ensureAgentxBeforeImages,
  restoreAgentxBeforeImage,
  sealAgentxBeforeImage,
} from './agentx-before-image';
import { pgliteDriverSql, type PgliteSql } from './test-pglite';

let db: PGlite;
let sql: PgliteSql;
const target = { database: 'postgres', branch: 'br-test', endpoint: 'ep-test', apply: true };

beforeAll(async () => {
  db = await PGlite.create();
  await db.exec(`
    create role fixture_reader;
    create role fixture_broad_reader;
    grant pg_read_all_data to fixture_broad_reader;
    create table configs (id int primary key);
    create table agentic_trace_replay (
      id int primary key, chart_series jsonb, chart_series_summary_gz bytea,
      chart_series_summary_version smallint, aggregate_stats jsonb,
      sequence_length_sketches bytea, sequence_length_sketches_version smallint
    );
    create table benchmark_results (
      id int primary key, config_id int references configs,
      trace_replay_id int references agentic_trace_replay, benchmark_type text, metrics jsonb
    );
    grant select on all tables in schema public to fixture_reader;
  `);
  sql = await pgliteDriverSql(db);
  await sql`set neon.branch_id='br-test'`;
  await sql`set neon.endpoint_id='ep-test'`;
}, 30000);

afterAll(async () => {
  await sql?.end();
  await db?.close();
});

beforeEach(async () => {
  await db.exec(`
    drop schema if exists agentx_private cascade;
    truncate benchmark_results,agentic_trace_replay,configs;
    insert into configs values(1);
    insert into agentic_trace_replay values
      (2,'{"big":9007199254740993}',decode('00ff10','hex'),3,null,decode('ffff00','hex'),7),
      (3,null,null,null,null,null,null);
    insert into benchmark_results values(4,1,2,'agentic_traces','{"exact":9007199254740993,"n":null}');
  `);
});

async function snapshot() {
  return [
    ...(await sql`
    select b.metrics::text, a.chart_series::text, a.aggregate_stats::text,
      encode(a.chart_series_summary_gz,'hex') summary, a.chart_series_summary_version,
      encode(a.sequence_length_sketches,'hex') sketches, a.sequence_length_sketches_version
    from benchmark_results b, agentic_trace_replay a where b.id=4 and a.id=2`),
  ];
}

async function apply(onlyMetrics = false) {
  await sql.begin((tx) => ensureAgentxBeforeImages(tx, target));
  return sql.begin(async (tx) => {
    const image = await captureAgentxBeforeImage(tx, target, 4, 2);
    await tx`update benchmark_results set metrics='{"after":1}' where id=4`;
    if (!onlyMetrics)
      await tx`update agentic_trace_replay set chart_series=null,
      chart_series_summary_gz=null,chart_series_summary_version=null, aggregate_stats='{"n":9}',
      sequence_length_sketches=null,sequence_length_sketches_version=null where id=2`;
    await sealAgentxBeforeImage(tx, target, image);
    return image;
  });
}

function restore(image: string) {
  return sql.begin((tx) => restoreAgentxBeforeImage(tx, target, image));
}

it('requires explicit apply on the expected database and keeps snapshots private', async () => {
  for (const change of [
    { apply: false },
    { branch: 'other' },
    { endpoint: 'other' },
    { database: 'other' },
  ]) {
    await expect(
      sql.begin((tx) => ensureAgentxBeforeImages(tx, { ...target, ...change })),
    ).rejects.toThrow();
  }
  expect(await sql`select to_regnamespace('agentx_private') as name`).toEqual([{ name: null }]);
  await apply();
  await sql.begin((tx) => ensureAgentxBeforeImages(tx, target));
  expect(
    await sql`select has_schema_privilege('fixture_reader','agentx_private','usage') as accessible,
    has_table_privilege('fixture_reader','agentx_private.before_images','select') as readable`,
  ).toEqual([{ accessible: false, readable: false }]);
  await sql.begin(async (tx) => {
    await tx`set local role fixture_broad_reader`;
    expect(await tx`select image_id from agentx_private.before_images`).toHaveLength(0);
  });
});

it('restores SQL nulls, exact JSON numbers, bytea and both versions only once', async () => {
  const before = await snapshot();
  const image = await apply();
  expect(await snapshot()).not.toEqual(before);
  expect(await restore(image)).toEqual({ id: 4, trace: 2 });
  expect(await snapshot()).toEqual(before);
  await expect(restore(image)).rejects.toThrow(/stale/u);
});

it('restores a metrics-only change with an unchanged trace revision', async () => {
  const before = await snapshot();
  const revision = await sql`select xmin::text from agentic_trace_replay where id=2`;
  await restore(await apply(true));
  expect(await snapshot()).toEqual(before);
  expect(await sql`select xmin::text from agentic_trace_replay where id=2`).toEqual(revision);
});

it('does not persist either the image or the change after a transaction failure', async () => {
  const before = await snapshot();
  await sql.begin((tx) => ensureAgentxBeforeImages(tx, target));
  await expect(
    sql.begin(async (tx) => {
      const image = await captureAgentxBeforeImage(tx, target, 4, 2);
      await tx`update benchmark_results set metrics='{}'`;
      await sealAgentxBeforeImage(tx, target, image);
      throw new Error('simulated failure');
    }),
  ).rejects.toThrow('simulated failure');
  expect(await snapshot()).toEqual(before);
  expect(await sql`select image_id from agentx_private.before_images`).toHaveLength(0);
});

it('rejects an unsealed capture and a seal in a different transaction', async () => {
  await sql.begin((tx) => ensureAgentxBeforeImages(tx, target));
  const image = await sql.begin((tx) => captureAgentxBeforeImage(tx, target, 4, 2));
  await sql`update benchmark_results set metrics='{}'`;
  await expect(sql.begin((tx) => sealAgentxBeforeImage(tx, target, image))).rejects.toThrow(
    /stale/u,
  );
  await expect(restore(image)).rejects.toThrow(/stale/u);
});

it.each([
  ['benchmark revision', 'update benchmark_results set metrics=metrics'],
  ['trace revision', 'update agentic_trace_replay set aggregate_stats=null where id=2'],
  ['config revision', 'update configs set id=id'],
  ['relinked trace', 'update benchmark_results set trace_replay_id=3'],
  ['shared trace', "insert into benchmark_results values (5,1,2,'agentic_traces','{}')"],
] as const)('refuses changed %s before restoring either row', async (_reason, statement) => {
  const image = await apply();
  await db.exec(statement);
  const changed = await snapshot();
  await expect(restore(image)).rejects.toThrow(/stale|Shared/u);
  expect(await snapshot()).toEqual(changed);
});

it('refuses a copied image even when the new branch matches its caller', async () => {
  const image = await apply();
  await expect(
    sql.begin(async (tx) => {
      await tx`set local neon.branch_id='br-clone'`;
      await restoreAgentxBeforeImage(tx, { ...target, branch: 'br-clone' }, image);
    }),
  ).rejects.toThrow(/stale/u);
});
