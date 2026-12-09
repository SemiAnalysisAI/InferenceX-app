import path from 'path';

import { confirm, hasNoSslFlag, hasYesFlag } from './cli-utils';
import { createAdminSql } from './etl/db-utils';
import { runMigrations } from './lib/migration-runner';

const MIGRATIONS_DIR = path.join(import.meta.dirname, '..', 'migrations-videogenx');

const sql = createAdminSql({
  envVar: 'DATABASE_VIDEOGENX_WRITE_URL',
  noSsl: hasNoSslFlag(),
  max: 1,
  onnotice: () => {},
});

async function migrate(): Promise<void> {
  console.log('=== db:migrate:videogenx ===');
  console.log(
    'This will apply any pending SQL migrations from migrations-videogenx/ to the\n' +
      'VideoGenX database. Already-applied migrations are skipped.\n',
  );

  if (!hasYesFlag()) {
    const ok = await confirm('Continue? (y/N) ');
    if (!ok) {
      console.log('Aborted.');
      return;
    }
  }

  // Ingest jobs of different selections each migrate first. The lock is held on the one connection
  // until sql.end() closes it.
  await sql`select pg_advisory_lock(hashtext('videogenx migrations'))`;
  await runMigrations(sql, MIGRATIONS_DIR);

  console.log('\n=== db:migrate:videogenx complete ===');
}

migrate()
  .catch((error) => {
    console.error('db:migrate:videogenx failed:', error);
    process.exitCode = 1;
  })
  .finally(() => sql.end());
