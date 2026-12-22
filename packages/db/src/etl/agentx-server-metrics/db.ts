import type { TransactionSql } from 'postgres';

import type { Sql } from '../db-utils.js';
import {
  capacityEngine,
  deriveAgentxKvCapacity,
  workerOfLogFile,
  type KvConfig,
  type KvLogFile,
  type KvScrape,
} from './index.js';

type Db = Sql | TransactionSql;

const STARTUP_MARKERS = {
  vllm: 'GPU KV cache size|data_parallel_size',
  sglang: 'max_total_num_tokens|dp_size|pp_size',
  atom: 'Concurrent capacity vs context length',
};

// Large LMCache logs exceed PostgreSQL's regex buffer limit. Process bounded
// chunks in SQL, resuming at the last complete newline so bare (untagged)
// capacity lines count once each, even when identical or crossing chunks.
const CHUNK_CHARS = 16 * 1024 * 1024;

async function workerLogs(sql: Db, logId: string, marker: string): Promise<KvLogFile[]> {
  const files = await sql<{ is_primary: boolean; file_name: string }[]>`
    select true as is_primary, file_name from server_logs where id = ${logId}
    union all
    select false, file_name from server_log_files where server_log_id = ${logId}
    order by file_name
  `;
  const out: KvLogFile[] = [];
  for (const { is_primary: primary, file_name: fileName } of files) {
    if (!workerOfLogFile(fileName)) continue;
    const lines: string[] = [];
    let offset = 0;
    for (;;) {
      const [part] = await sql<{ consumed: number; last: boolean; matches: string | null }[]>`
        with chunk as materialized (
          select substring(server_log from ${offset + 1}::int for ${CHUNK_CHARS + 1}::int) as body
          from server_logs where ${primary} and id = ${logId}
          union all
          select substring(log_text from ${offset + 1}::int for ${CHUNK_CHARS + 1}::int)
          from server_log_files
          where not ${primary} and server_log_id = ${logId} and file_name = ${fileName}
        ), bounds as materialized (
          select body, length(body) <= ${CHUNK_CHARS} as last,
            case when length(body) <= ${CHUNK_CHARS} then length(body)
                 else length(body) - length(split_part(body, E'\\n', -1)) end as consumed
          from chunk
        )
        select consumed, last, (
          select string_agg(line, E'\\n' order by n)
          from string_to_table(left(body, consumed), E'\\n') with ordinality as lines(line, n)
          where line ~ ${marker}
        ) as matches
        from bounds
      `;
      if (!part || (!part.last && !part.consumed)) {
        // A missing file or an overlong unterminated line cannot prove a full pool.
        lines.length = 0;
        break;
      }
      if (part.matches) lines.push(part.matches);
      if (part.last) break;
      offset += part.consumed;
    }
    out.push({ fileName, text: lines.join('\n') });
  }
  return out;
}

/** Read only the linked AgentX rows for one scrape; each shared log bundle is scanned once. */
export async function readAgentxKvCapacity(
  sql: Db,
  benchmarkIds: readonly number[],
  scrape: KvScrape = {},
): Promise<Map<number, Record<string, number>>> {
  return readAgentxWorkerLogs(sql, benchmarkIds, (row, logs) =>
    deriveAgentxKvCapacity(row, logs, scrape),
  );
}

type WorkerRow = KvConfig & { id: string; config_id: string; server_log_id: string | null };

export async function readAgentxWorkerLogs<T>(
  sql: Db,
  benchmarkIds: readonly number[],
  derive: (row: WorkerRow, logs: KvLogFile[]) => T,
): Promise<Map<number, T>> {
  const result = new Map<number, T>();
  if (benchmarkIds.length === 0) return result;
  const rows = await sql<WorkerRow[]>`
    select br.id, br.config_id, br.server_log_id, c.framework, c.disagg,
      c.prefill_tp as "prefillTp", c.decode_tp as "decodeTp",
      c.prefill_dp_attention as "prefillDpAttn", c.decode_dp_attention as "decodeDpAttn",
      c.prefill_num_workers as "prefillNumWorkers", c.decode_num_workers as "decodeNumWorkers"
    from benchmark_results br
    join configs c on c.id = br.config_id
    where br.id = any(${[...benchmarkIds]}::bigint[]) and br.benchmark_type = 'agentic_traces'
  `;
  const cache = new Map<string, KvLogFile[]>();
  for (const row of rows) {
    const engine = capacityEngine(row.framework);
    let logs: KvLogFile[] = [];
    if (engine && engine !== 'trtllm' && row.server_log_id !== null) {
      const key = `${row.server_log_id}|${engine}`;
      logs = cache.get(key) ?? (await workerLogs(sql, row.server_log_id, STARTUP_MARKERS[engine]));
      cache.set(key, logs);
    }
    result.set(Number(row.id), derive(row, logs));
  }
  return result;
}
