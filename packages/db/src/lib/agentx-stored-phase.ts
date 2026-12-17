import { brotliDecompressSync } from 'node:zlib';
import type { TransactionSql } from 'postgres';
import { phaseCount, type AgentxPhaseProof } from '../etl/agentx-phase-log';
import { countCodePoints, SERVER_LOG_BLOCK_CHARS } from '../server-log-blocks';

const MAX_BYTES = 8 * 1024 * 1024;
const MAX_FILES = 128;
const phasePath = /(?:^|\/)aiperf_artifacts\/(?:run_\d+\/)?logs\/aiperf\.log$/u;

interface FileInfo {
  file_name: string;
  is_primary: boolean | null;
  bytes: number | null;
  files_complete: boolean;
  block_count: number | null;
  char_count: string | null;
}

function selectFile(files: FileInfo[], conc: number) {
  if (files.length > MAX_FILES) return null;
  const matches: FileInfo[] = [];
  for (const file of files) {
    const name = file.file_name;
    if (!phasePath.test(name)) continue;
    const parts = name.split('/');
    if (parts.some((p) => !p || p === '.' || p === '..' || p.includes('\\'))) return null;
    const scopes = parts.filter((p) => p.startsWith('conc_'));
    if (scopes.length > 1) return null;
    if (scopes.length === 0) {
      if (files.length !== 1) return null;
    } else if (scopes[0] !== `conc_${conc}`) continue;
    matches.push(file);
  }
  return matches.length > 1 ? null : matches[0];
}

// The marker describes a second representation of the same file. Never
// count it as a separate run or trust a partial or stale compaction.
async function sameBlocks(tx: TransactionSql, logId: number, file: FileInfo, text: string) {
  const chars = countCodePoints(text);
  if (
    Number(file.char_count) !== chars ||
    file.block_count !== Math.ceil(chars / SERVER_LOG_BLOCK_CHARS)
  )
    return false;
  const rows = await tx<
    { block_index: number; char_offset: string; char_count: number; data: Uint8Array | null }[]
  >`
    select block_index, char_offset::text, char_count,
      case when octet_length(data) <= ${4 * SERVER_LOG_BLOCK_CHARS + 1024} then data end as data
    from server_log_blocks where server_log_id = ${logId} and file_name = ${file.file_name}
    order by block_index limit ${file.block_count + 1}
  `;
  if (rows.length !== file.block_count) return false;
  let offset = 0;
  for (const [index, block] of rows.entries()) {
    const start = index * SERVER_LOG_BLOCK_CHARS;
    if (
      block.block_index !== index ||
      Number(block.char_offset) !== start ||
      !block.data ||
      block.char_count !== Math.min(chars - start, SERVER_LOG_BLOCK_CHARS)
    )
      return false;
    try {
      // Bound decompression before decoding even if the metadata is corrupt.
      const data = brotliDecompressSync(block.data, { maxOutputLength: 4 * block.char_count });
      const piece = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(data);
      if (countCodePoints(piece) !== block.char_count || !text.startsWith(piece, offset))
        return false;
      offset += piece.length;
    } catch {
      return false;
    }
  }
  return offset === text.length;
}

async function* lines(text: string) {
  let start = 0;
  while (start < text.length) {
    const end = text.indexOf('\n', start);
    const line = text.slice(start, end === -1 ? text.length : end);
    if (line.includes('Phase profiling (profiling)') || line.includes('PhaseRecordsStats('))
      yield line.replace(/\r$/u, '');
    if (end === -1) break;
    start = end + 1;
  }
}

export async function readStoredPhase(
  tx: TransactionSql,
  logId: number,
  conc: number,
  completed: number,
): Promise<AgentxPhaseProof | null | undefined> {
  if (![logId, conc, completed].every((n) => Number.isSafeInteger(n) && n > 0)) return null;
  const files = await tx<FileInfo[]>`
    with originals as (
      select file_name, true as is_primary, octet_length(server_log) as bytes
      from server_logs where id = ${logId}
      union all
      select file_name, false, octet_length(log_text)
      from server_log_files where server_log_id = ${logId}
    ), markers as (
      select file_name, block_count, char_count::text
      from server_log_block_files where server_log_id = ${logId}
    )
    select file_name, is_primary, bytes, block_count, char_count,
      (select files_complete from server_logs where id = ${logId}) as files_complete
    from originals full join markers using (file_name)
    where file_name like '%/logs/aiperf.log'
    limit ${MAX_FILES + 1}
  `;
  const file = selectFile(files, conc);
  if (!file) return file;
  if (!file.files_complete || file.is_primary === null || !file.bytes || file.bytes > MAX_BYTES)
    return null;
  const [row] = await tx<{ body: string }[]>`
    select server_log as body from server_logs
    where ${file.is_primary} and id = ${logId} and file_name = ${file.file_name}
      and octet_length(server_log) = ${file.bytes}
    union all
    select log_text from server_log_files
    where not ${file.is_primary} and server_log_id = ${logId} and file_name = ${file.file_name}
      and octet_length(log_text) = ${file.bytes}
  `;
  if (
    !row ||
    Buffer.byteLength(row.body) !== file.bytes ||
    row.body.includes('[InferenceX ingest truncated this log:')
  )
    return null;
  if (file.block_count !== null && !(await sameBlocks(tx, logId, file, row.body))) return null;
  return phaseCount(lines(row.body), completed);
}
