import type postgres from 'postgres';

import type { Sql } from '../etl/db-utils';
import { REDACTED } from '../etl/log-redaction';
import { nonPublicRepository, sanitizeLogText } from '../etl/repo-visibility';
import { lockServerLogFile, writeTextAsBlocks } from '../etl/server-log-block-writer';
import { readServerLogBlocks } from '../server-log-blocks';
import { recordRedactedRunUrls, type RedactedRunUrl } from './redacted-run-urls';

export interface StoredServerLogFile {
  logId: string;
  fileName: string;
  /** The file lives in `server_logs.server_log` rather than `server_log_files`. */
  primary: boolean;
  /** A child sharing its primary's name, whose blocks belong to the primary. */
  shadowed: boolean;
  /** Repositories that are not public among the runs using the log. */
  repositories: string[];
}

/**
 * Server-log files of the run `runId`, or of every run, newest log first. With
 * `checkRepositories` false (a downstream database, whose own private runs are its
 * business) no file carries repositories and GitHub is never asked.
 */
export async function listStoredServerLogFiles(
  sql: Sql,
  runId: number | undefined,
  checkRepositories = true,
): Promise<StoredServerLogFile[]> {
  const files = await sql<
    {
      log_id: string;
      file_name: string;
      is_primary: boolean;
      shadowed: boolean;
      run_urls: string[];
    }[]
  >`
    with scoped as (
      select s.id, s.file_name from server_logs s
      where ${runId ?? null}::bigint is null or exists (
        select 1 from benchmark_results br
        join workflow_runs wr on wr.id = br.workflow_run_id
        where br.server_log_id = s.id and wr.github_run_id = ${runId ?? null}::bigint)
    ), urls as (
      select br.server_log_id as id, array_agg(distinct wr.html_url) as run_urls
      from benchmark_results br join workflow_runs wr on wr.id = br.workflow_run_id
      where br.server_log_id is not null and wr.html_url is not null
      group by br.server_log_id
    )
    select log_id, file_name, is_primary, shadowed, coalesce(urls.run_urls, '{}') as run_urls from (
      select id::text as log_id, file_name, true as is_primary, false as shadowed, id from scoped
      union all
      select f.server_log_id::text, f.file_name, false, f.file_name = scoped.file_name, f.server_log_id
      from server_log_files f join scoped on scoped.id = f.server_log_id
    ) files left join urls using (id)
    order by id desc, is_primary desc, file_name
  `;
  return Promise.all(
    files.map(async (file) => {
      const repositories = checkRepositories
        ? await Promise.all(file.run_urls.map(nonPublicRepository))
        : [];
      return {
        logId: file.log_id,
        fileName: file.file_name,
        primary: file.is_primary,
        shadowed: file.shadowed,
        repositories: repositories.filter((repository) => repository !== null),
      };
    }),
  );
}

/**
 * Count of runs in scope from repositories that are not public. `write` records their URLs in the
 * operator-only `urlMapFile` (see `recordRedactedRunUrls`) and then clears them. A run with a
 * server log outside `sanitizedLogIds` (stored after the logs were listed) keeps its URL, so a
 * rerun still knows which repository to remove from that log.
 */
export async function sanitizeRunUrls(
  sql: Sql,
  runId: number | undefined,
  write: boolean,
  urlMapFile: string,
  sanitizedLogIds: readonly string[],
): Promise<number> {
  const runs = await sql<RedactedRunUrl[]>`
    select github_run_id::text, run_attempt, html_url from workflow_runs wr
    where html_url is not null
      and (${runId ?? null}::bigint is null or github_run_id = ${runId ?? null}::bigint)
      and not exists (
        select 1 from benchmark_results br
        where br.workflow_run_id = wr.id
          and br.server_log_id is not null
          and not (br.server_log_id = any(${sanitizedLogIds}::bigint[]))
      )
    order by id
  `;
  const redacted: RedactedRunUrl[] = [];
  for (const run of runs) {
    if ((await nonPublicRepository(run.html_url)) !== null) redacted.push(run);
  }
  if (!write || redacted.length === 0) return redacted.length;
  recordRedactedRunUrls(urlMapFile, redacted);
  await sql`
    update workflow_runs wr set html_url = null
    where html_url = any(${redacted.map((run) => run.html_url)}::text[])
      and not exists (
        select 1 from benchmark_results br
        where br.workflow_run_id = wr.id
          and br.server_log_id is not null
          and not (br.server_log_id = any(${sanitizedLogIds}::bigint[]))
      )
  `;
  return redacted.length;
}

export interface ServerLogRedaction {
  /** The text changed, or its blocks no longer matched it. */
  changed: boolean;
  /** The file had blocks, which a write rebuilt from the sanitized text. */
  blockBacked: boolean;
}

/**
 * Whether a file's blocks decode to exactly `text`. Only text that already holds a redaction is
 * checked this way: a compaction that raced an earlier backfill could have built its blocks from
 * the raw text, with the same length when every replacement kept it.
 */
async function blocksMatchText(
  tx: postgres.TransactionSql,
  logId: string,
  fileName: string,
  text: string,
  chars: number,
): Promise<boolean> {
  const blocks = await tx<
    { char_offset: number; char_count: number; ascii: boolean; data: Uint8Array }[]
  >`
    select char_offset, char_count, ascii, data from server_log_blocks
    where server_log_id = ${logId} and file_name = ${fileName}
    order by block_index
  `;
  const decoded = readServerLogBlocks(
    blocks.map((block) => ({
      charOffset: block.char_offset,
      charCount: block.char_count,
      ascii: block.ascii,
      data: block.data,
    })),
    0,
    chars,
  );
  return decoded === text;
}

/**
 * Sanitize one stored server-log file. With `write`, the text column is replaced
 * and any blocks are rebuilt from the sanitized text in the same transaction, so
 * block offsets, sizes and bloom filters keep describing the stored text. Blocks
 * that no longer describe already-sanitized text (built from the raw text by a
 * compaction that raced an earlier run) are rebuilt too: a different character
 * count gives them away, and for text holding a redaction so does decoding them.
 * The file's advisory lock keeps `compact-server-logs` from building blocks meanwhile.
 */
export async function redactStoredServerLogFile(
  tx: postgres.TransactionSql,
  file: StoredServerLogFile,
  write: boolean,
): Promise<ServerLogRedaction> {
  const { logId, fileName, primary, shadowed, repositories } = file;
  if (write) await lockServerLogFile(tx, logId, fileName);
  const lock = write ? tx`for update` : tx``;
  const [row] = primary
    ? await tx<{ text: string; chars: string }[]>`
        select server_log as text, char_length(server_log)::text as chars
        from server_logs where id = ${logId} ${lock}`
    : await tx<{ text: string; chars: string }[]>`
        select log_text as text, char_length(log_text)::text as chars from server_log_files
        where server_log_id = ${logId} and file_name = ${fileName} ${lock}`;
  if (!row) return { changed: false, blockBacked: false };
  const redacted = sanitizeLogText(row.text, repositories);
  const [marker] = shadowed
    ? []
    : await tx<{ char_count: string }[]>`
        select char_count::text from server_log_block_files
        where server_log_id = ${logId} and file_name = ${fileName}
      `;
  const textChanged = redacted !== row.text;
  const staleBlocks =
    marker !== undefined &&
    (marker.char_count !== row.chars ||
      (row.text.includes(REDACTED) &&
        !(await blocksMatchText(tx, logId, fileName, row.text, Number(row.chars)))));
  if (!textChanged && !staleBlocks) return { changed: false, blockBacked: false };
  if (!write) return { changed: true, blockBacked: Boolean(marker) };
  if (textChanged) {
    await (primary
      ? tx`update server_logs set server_log = ${redacted} where id = ${logId}`
      : tx`
          update server_log_files set log_text = ${redacted}
          where server_log_id = ${logId} and file_name = ${fileName}
        `);
  }
  if (marker) {
    await tx`
      delete from server_log_blocks where server_log_id = ${logId} and file_name = ${fileName}
    `;
    await tx`
      delete from server_log_block_files where server_log_id = ${logId} and file_name = ${fileName}
    `;
    await writeTextAsBlocks(tx, logId, fileName, redacted);
  }
  return { changed: true, blockBacked: Boolean(marker) };
}

export interface LogRedactionBackfillOptions {
  /** GitHub run ID to scope the backfill to; every run when undefined. */
  runId: number | undefined;
  write: boolean;
  /** Files sanitized at once, each in its own transaction. */
  concurrency: number;
  /**
   * Operator-only file that receives the URLs of private-repository runs before they are cleared.
   */
  urlMapFile: string;
  /**
   * A downstream database: keep its private repository names and run URLs, apply only the shared
   * rules, and never ask GitHub.
   */
  downstream?: boolean;
  log?: (line: string) => void;
  error?: (line: string) => void;
}

export interface LogRedactionBackfillResult {
  files: number;
  changed: number;
  blockBacked: number;
  failed: number;
  /**
   * Run URLs from repositories that are not public; null when a failed file left them alone or
   * `downstream` skipped them.
   */
  runUrls: number | null;
}

/**
 * Sanitize every stored server-log file in scope, one transaction per file, then the run URLs of
 * repositories that are not public. Logs are sanitized against those URLs, so the URLs change only
 * after every file succeeded and a rerun still knows which repositories to remove.
 */
export async function backfillLogRedaction(
  sql: Sql,
  {
    runId,
    write,
    concurrency,
    urlMapFile,
    downstream = false,
    log = console.log,
    error = console.error,
  }: LogRedactionBackfillOptions,
): Promise<LogRedactionBackfillResult> {
  const files = await listStoredServerLogFiles(sql, runId, !downstream);
  log(`Scanning ${files.length} server-log file(s)`);
  let changed = 0;
  let blockBacked = 0;
  let failed = 0;
  let next = 0;
  await Promise.all(
    Array.from({ length: concurrency }, async () => {
      while (next < files.length) {
        const file = files[next++]!;
        try {
          const result = await sql.begin((tx) => redactStoredServerLogFile(tx, file, write));
          if (!result.changed) continue;
          changed++;
          if (result.blockBacked) blockBacked++;
          log(`  ${file.logId} ${file.fileName}: ${write ? 'sanitized' : 'would change'}`);
        } catch (error_) {
          failed++;
          error(`  ✗ ${file.logId} ${file.fileName}: ${String(error_)}`);
        }
      }
    }),
  );
  const runUrls =
    failed > 0 || downstream
      ? null
      : await sanitizeRunUrls(
          sql,
          runId,
          write,
          urlMapFile,
          files.map((file) => file.logId),
        );
  return { files: files.length, changed, blockBacked, failed, runUrls };
}

/**
 * Print the summary of a backfill and return its exit code: 1 whenever a file failed, in every
 * mode, so a partial run never looks complete.
 */
export function reportLogRedaction(
  result: LogRedactionBackfillResult,
  {
    write,
    downstream = false,
    urlMapFile,
    log = console.log,
    error = console.error,
  }: Pick<LogRedactionBackfillOptions, 'write' | 'downstream' | 'urlMapFile' | 'log' | 'error'>,
): number {
  log(
    `${result.changed} of ${result.files} file(s) ${write ? 'sanitized' : 'would change'}, ` +
      `${result.blockBacked} of them block-backed${write ? ' (blocks rebuilt)' : ''}, ` +
      `${result.failed} failed`,
  );
  if (downstream) {
    log('Run URLs kept (--downstream)');
  } else if (result.runUrls === null) {
    error('Run URLs left unchanged because a file failed; rerun after fixing it');
  } else {
    log(`${result.runUrls} run URL(s) ${write ? 'sanitized' : 'would change'}`);
    if (write && result.runUrls > 0) {
      log(`Their previous URLs are in ${urlMapFile} (operator-only; do not share)`);
    }
  }
  if (result.failed > 0) error(`${result.failed} file(s) failed; rerun after fixing them`);
  if (write) {
    log('Purge cached log responses now: bun run admin:cache:invalidate -- <app-url> --immediate');
  }
  return result.failed > 0 ? 1 : 0;
}
