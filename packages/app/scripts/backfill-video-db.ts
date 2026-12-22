import { env } from 'node:process';
import { parseArgs } from 'node:util';
import { createAdminSql } from '@semianalysisai/inferencex-db/etl/db-utils';
import {
  backfillVideoPublications,
  videoParityMismatches,
} from '../src/lib/video/video-db-backfill';

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: { yes: { type: 'boolean' }, run: { type: 'string' }, 'no-ssl': { type: 'boolean' } },
});
const verify = positionals.join(' ') === 'verify';
if (
  (positionals.length > 0 && !verify) ||
  (verify ? values.yes : values.run) ||
  (values.run !== undefined && !/^[1-9]\d*$/u.test(values.run))
)
  throw new Error('Usage: backfill-video-db.ts [--yes] | verify [--run RUN]');
if (!env.BLOB_READ_WRITE_TOKEN) throw new Error('BLOB_READ_WRITE_TOKEN is not set');

async function expireVideoCache(appUrl: string, secret: string) {
  const bypass = env.VERCEL_PROTECTION_BYPASS_SECRET;
  const response = await fetch(`${appUrl.replace(/\/+$/u, '')}/api/v1/invalidate?scope=video`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${secret}`,
      ...(bypass ? { 'x-vercel-protection-bypass': bypass } : {}),
    },
    signal: AbortSignal.timeout(30_000),
  });
  if (!response.ok) throw new Error(`Video cache invalidation failed: HTTP ${response.status}`);
  console.log('Expired the video cache');
}

const sql = createAdminSql({
  envVar: 'DATABASE_VIDEOGENX_WRITE_URL',
  noSsl: values['no-ssl'],
  max: 1,
  onnotice: () => {},
});
try {
  if (verify) {
    const mismatches = await videoParityMismatches(sql, values.run);
    for (const line of mismatches) console.log(line);
    console.log(`${mismatches.length} mismatches`);
    if (mismatches.length > 0) process.exitCode = 1;
  } else if (values.yes) {
    const { APP_URL: appUrl, VERCEL_INVALIDATE_SECRET: secret } = env;
    if (!appUrl || !secret)
      throw new Error(
        'APP_URL and VERCEL_INVALIDATE_SECRET are required to expire the video cache',
      );
    try {
      await backfillVideoPublications(sql, { write: true });
    } catch (error) {
      await expireVideoCache(appUrl, secret).catch(console.error);
      throw error;
    }
    await expireVideoCache(appUrl, secret);
  } else await backfillVideoPublications(sql, { write: false });
} finally {
  await sql.end();
}
