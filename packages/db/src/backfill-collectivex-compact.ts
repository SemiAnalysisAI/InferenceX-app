import { hasNoSslFlag, hasYesFlag } from './cli-utils';
import { COLLECTIVEX_READER_VERSION } from './collectivex/types';
import type { DbClient } from './connection';
import { createAdminSql } from './etl/db-utils';
import {
  collectiveXDatasetFromRow,
  encodeCompactDataset,
  getStoredCollectiveXRun,
} from './queries/collectivex';

const sql = createAdminSql({
  envVar: 'DATABASE_COLLECTIVEX_WRITE_URL',
  noSsl: hasNoSslFlag(),
  max: 1,
  onnotice: () => {},
});

async function main(): Promise<void> {
  const runs = await sql<{ run_id: string }[]>`
    SELECT run_id::text FROM cx_runs
    WHERE compact_version IS DISTINCT FROM ${COLLECTIVEX_READER_VERSION}
    ORDER BY run_id DESC
  `;
  console.log(
    `${runs.length} CollectiveX runs lack the compact form of reader ${COLLECTIVEX_READER_VERSION}.`,
  );
  if (!hasYesFlag()) {
    console.log('Dry run. Pass --yes to write it, newest run first.');
    return;
  }
  for (const { run_id: runId } of runs) {
    const run = await getStoredCollectiveXRun(sql as unknown as DbClient, runId);
    if (!run) continue;
    const compact = encodeCompactDataset(collectiveXDatasetFromRow(run));
    await sql`
      UPDATE cx_runs SET compact_br = ${compact}, compact_version = ${COLLECTIVEX_READER_VERSION}
      WHERE run_id = ${runId}
    `;
    console.log(`  run ${runId}: ${compact.byteLength} bytes`);
  }
}

main()
  .catch((error: unknown) => {
    console.error('CollectiveX compact backfill failed:', error);
    process.exitCode = 1;
  })
  .finally(() => sql.end());
