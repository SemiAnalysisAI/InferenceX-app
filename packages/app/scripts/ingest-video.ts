import { env } from 'node:process';
import { createAdminSql } from '@semianalysisai/inferencex-db/etl/db-utils';
import { ingestVideoPublication } from '../src/lib/video/video-db-ingest';

const { H3_RUN_ID: runId, H3_MERGE_RUN_ID: mergeRunId } = env;
const { H3_SELECTION_ARTIFACT_ID: selectionArtifactId } = env;
if (!runId || !mergeRunId || !selectionArtifactId)
  throw new Error('H3_RUN_ID, H3_MERGE_RUN_ID and H3_SELECTION_ARTIFACT_ID are required');
const sql = createAdminSql({ envVar: 'DATABASE_VIDEOGENX_WRITE_URL', max: 1, onnotice: () => {} });
try {
  const stored = await ingestVideoPublication(
    sql,
    { runId, mergeRunId, selectionArtifactId },
    AbortSignal.timeout(25 * 60_000),
  );
  console.log(`Stored ${stored} approved artifacts of video run ${runId} in Postgres`);
} finally {
  await sql.end();
}
