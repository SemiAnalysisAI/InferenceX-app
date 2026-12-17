import { describe, expect, it } from 'bun:test';
import type { TransactionSql } from 'postgres';
import { encodeServerLogBlocks } from '../server-log-blocks';
import { readStoredPhase } from './agentx-stored-phase';

const proof = { sent: 10920, completed: 10907, cancelled: 13, errors: 0 };
const runner = '2026-12-16 17:52:11.108 - PhaseRunner - NOTICE - Phase profiling (profiling)';
const body = [
  `${runner} sending complete | sent=10,920, completed=10,862, in_flight=58 | sessions: sent=163, completed=88 | timeout_triggered=True`,
  `${runner} complete | completed=10,907, cancelled=13, errors=0 | sessions: completed=88, cancelled=0 | elapsed=3640.00s | grace_period_timeout=True`,
].join('\r\n');
const primary = 'agentic/conc_96/aiperf_artifacts/logs/aiperf.log';
const single = 'srt-single-node-logs/logs/agentic/aiperf_artifacts/logs/aiperf.log';
const meta = (file_name: string) => ({
  file_name,
  is_primary: file_name === primary,
  bytes: Buffer.byteLength(body),
  files_complete: true,
  block_count: null,
  char_count: null,
});

function fixture(files: unknown[], text = body, blocks: unknown[] = []) {
  const reads: unknown[][] = [];
  const tx = (parts: TemplateStringsArray, ...values: unknown[]) => {
    const query = parts.join('?');
    expect(values).toContain(123);
    if (query.includes('server_log_block_files')) return Promise.resolve(files);
    reads.push(values);
    return Promise.resolve(query.includes('from server_log_blocks') ? blocks : [{ body: text }]);
  };
  const read = (conc = 96, completed = 10907) =>
    readStoredPhase(tx as unknown as TransactionSql, 123, conc, completed);
  return { read, reads };
}

describe('stored AIPerf evidence', () => {
  it('selects only the matching concurrency or a unique unscoped file', async () => {
    const other = meta(primary.replace('conc_96', 'conc_960'));
    const { read, reads } = fixture([other, meta(primary)]);
    expect(await read()).toEqual(proof);
    expect(reads[0]).toContain(primary);
    expect(reads[0]).not.toContain(other.file_name);
    expect(await read(8)).toBeUndefined();
    expect(await fixture([meta(single)]).read()).toEqual(proof);
    expect(
      await fixture([meta(single.replace('/logs/aiperf.log', '/run_0/logs/aiperf.log'))]).read(),
    ).toEqual(proof);
    expect(await fixture([]).read()).toBeUndefined();
  });
  it('refuses collisions, unsupported blocks, incomplete bundles and oversized bodies before fetch', async () => {
    for (const files of [
      [meta(single), meta(primary)],
      [meta(primary), meta(primary)],
      [meta(primary), meta(primary.replace('/logs/', '/run_1/logs/'))],
      [meta(primary.replace('agentic/', 'conc_8/'))],
      [{ ...meta(primary), is_primary: null, bytes: null, block_count: 1 }],
      [{ ...meta(primary), files_complete: false }],
      [{ ...meta(primary), bytes: 9 * 1024 * 1024 }],
    ]) {
      const { read, reads } = fixture(files);
      expect(await read()).toBeNull();
      expect(reads).toHaveLength(0);
    }
  });
  it('rejects mismatched, truncated and duplicate phase evidence', async () => {
    expect(await fixture([meta(primary)]).read(96, 10906)).toBeNull();
    expect(await fixture([meta(primary)], body.slice(1)).read()).toBeNull();
    for (const text of [
      `[InferenceX ingest truncated this log: original ...]\n${body}`,
      `${body}\n${body}`,
    ])
      expect(
        await fixture([{ ...meta(primary), bytes: Buffer.byteLength(text) }], text).read(),
      ).toBeNull();
  });
  it('checks the compacted copy without double counting, rejecting missing, corrupt or stale blocks', async () => {
    const file = { ...meta(primary), block_count: 1, char_count: String(body.length) };
    const block = {
      block_index: 0,
      char_offset: '0',
      char_count: body.length,
      data: encodeServerLogBlocks(body)[0]!.data,
    };
    expect(await fixture([file], body, [block]).read()).toEqual(proof);
    for (const blocks of [
      [],
      [{ ...block, char_offset: '1' }],
      [{ ...block, data: Buffer.from('bad') }],
      [
        {
          ...block,
          data: encodeServerLogBlocks(body.replace('cancelled=13', 'cancelled=14'))[0]!.data,
        },
      ],
    ])
      expect(await fixture([file], body, blocks).read()).toBeNull();
  });
});
