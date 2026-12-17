// Diagnostic only. Partial response sums never become benchmark counters.
import { strict as assert } from 'node:assert';
import { writeFile } from 'node:fs/promises';
import { agentxEvidence } from './agentx-evidence.js';
import { createAdminSql } from './etl/db-utils.js';
import { parseScrapeCsv, sumStat } from './etl/agentx-server-metrics/scrape.js';
import { readTraceProfileLines } from './lib/trace-profile-storage.js';
import { checkChild } from './review-agentx-counters.js';

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function counter(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

function tokens(value: unknown) {
  if (record(value) && value.unit !== undefined && value.unit !== 'tokens') return null;
  const n = record(value) ? value.value : value;
  return counter(n) ? n : null;
}

function phaseCounts() {
  return { valid: 0, prompt: 0, completion: 0, missing: 0, invalid: 0, error: 0, skipped: 0 };
}

export async function summarizeUsage(lines: AsyncIterable<string> | Iterable<string>) {
  const counts = { warmup: phaseCounts(), profiling: phaseCounts(), unknown_invalid: 0 };
  for await (const line of lines) {
    if (!line.trim()) continue;
    let row: unknown;
    try {
      row = JSON.parse(line);
    } catch {
      counts.unknown_invalid++;
      continue;
    }
    if (!record(row) || !record(row.metadata)) {
      counts.unknown_invalid++;
      continue;
    }
    const meta = row.metadata;
    const phase = meta.benchmark_phase;
    if (phase !== 'warmup' && phase !== 'profiling') {
      counts.unknown_invalid++;
      continue;
    }
    // Mutually exclusive reasons: skips, failures, absent usage, malformed usage.
    const c = counts[phase];
    const m = row.metrics;
    if (meta.was_cancelled || meta.context_overflow_skip) c.skipped++;
    else if (meta.was_failed || meta.error || row.error) c.error++;
    else if (m === null || m === undefined) c.missing++;
    else if (!record(m)) c.invalid++;
    else if (
      m.usage_prompt_tokens === null ||
      m.usage_prompt_tokens === undefined ||
      m.usage_completion_tokens === null ||
      m.usage_completion_tokens === undefined
    )
      c.missing++;
    else {
      const prompt = tokens(m.usage_prompt_tokens);
      const completion = tokens(m.usage_completion_tokens);
      if (
        prompt === null ||
        completion === null ||
        !counter(prompt + completion) ||
        (m.usage_total_tokens !== undefined && tokens(m.usage_total_tokens) !== prompt + completion)
      ) {
        c.invalid++;
        continue;
      }
      c.valid++;
      c.prompt += prompt;
      c.completion += completion;
      assert.ok(counter(c.prompt) && counter(c.completion));
    }
  }
  return counts;
}

interface Row {
  id: string;
  trace: string | null;
  has_csv: boolean;
  metrics: Record<string, unknown>;
}

export function histograms(csv?: Buffer) {
  const scrape = csv && parseScrapeCsv(csv.toString('utf8'));
  const result: Record<string, number | ''> = {};
  for (const [prefix, name] of Object.entries({
    vllm_prompt: 'vllm:request_prompt_tokens',
    vllm_completion: 'vllm:request_generation_tokens',
    dynamo_prompt: 'dynamo_frontend_input_sequence_tokens',
    dynamo_completion: 'dynamo_frontend_output_sequence_tokens',
  })) {
    const series = scrape?.get(name);
    for (const stat of ['count', 'sum'] as const) {
      const value =
        scrape && series?.length && series.every((r) => counter(r.stats[stat]))
          ? sumStat(scrape, name, undefined, [stat])
          : null;
      result[`${prefix}_${stat}`] = counter(value) ? value : '';
    }
  }
  return result;
}

function numericId(value: string) {
  assert.ok(/^[1-9][0-9]*$/u.test(value) && counter(Number(value)));
  return Number(value);
}

function phaseFields(prefix: string, counts: ReturnType<typeof phaseCounts>) {
  return Object.fromEntries(Object.entries(counts).map(([key, n]) => [`${prefix}_${key}`, n]));
}

async function main() {
  const args = process.argv.slice(2);
  assert.ok(args.length === 0 || args.length === 2);
  const shard = Number(args[0] ?? process.env.PARITY_SHARD ?? 0);
  const shards = Number(args[1] ?? process.env.PARITY_SHARDS ?? 1);
  assert.ok(counter(shard) && counter(shards) && shard < shards);
  const url = process.env.REVIEW_CHILD_URL ?? '';
  const { branch, endpoint } = checkChild(
    url,
    process.env.REVIEW_BRANCH_ID ?? '',
    process.env.REVIEW_CHILD_IDENTITY ?? '',
  );
  const sql = createAdminSql({ url, max: 1, onnotice: () => {} });
  const csv = [
    [
      'id',
      'trace_id',
      'has_csv',
      'missing',
      'mismatch',
      'unverified',
      'expected',
      'coverage_match',
      'unknown_invalid',
      ...Object.keys(phaseFields('warmup', phaseCounts())),
      ...Object.keys(phaseFields('profiling', phaseCounts())),
      ...Object.keys(histograms()),
    ].join(','),
  ];
  try {
    await sql.begin('isolation level repeatable read read only', async (tx) => {
      const [proof] = await tx`
        select current_database() db, current_setting('neon.branch_id') br,
          current_setting('neon.endpoint_id') ep, current_setting('transaction_read_only') ro`;
      assert.ok(
        proof?.db === 'neondb' && proof.br === branch && proof.ep === endpoint && proof.ro === 'on',
      );
      const rows = await tx<Row[]>`
        select b.id::text id, a.id::text trace, a.server_metrics_csv is not null as has_csv, b.metrics
        from benchmark_results b left join agentic_trace_replay a on a.id=b.trace_replay_id
        where b.benchmark_type='agentic_traces' and mod(b.id, ${shards}::bigint)=${shard}
        order by b.id`;
      for (const row of rows) {
        const { status } = agentxEvidence(row.metrics);
        if (status === 'verified' || (status === 'unverified' && row.has_csv)) continue;
        const trace = row.trace === null ? 0 : numericId(row.trace);
        const usage = await summarizeUsage(trace ? readTraceProfileLines(tx, trace) : []);
        let histogram = histograms();
        if (row.has_csv) {
          const [data] = await tx<{ csv: Buffer }[]>`
            select server_metrics_csv csv from agentic_trace_replay where id=${trace}`;
          assert.ok(data?.csv);
          histogram = histograms(data.csv);
        }
        const expected = row.metrics.total_requests_completed;
        csv.push(
          [
            numericId(row.id),
            trace,
            Number(row.has_csv),
            Number(status === 'missing'),
            Number(status === 'mismatch'),
            Number(status === 'unverified'),
            counter(expected) ? expected : '',
            Number(usage.profiling.valid > 0 && usage.profiling.valid === expected),
            usage.unknown_invalid,
            ...Object.values(usage.warmup),
            ...Object.values(usage.profiling),
            ...Object.values(histogram),
          ].join(','),
        );
      }
    });
  } finally {
    await sql.end();
  }
  const output = `${csv.join('\n')}\n`;
  if (args.length > 0) process.stdout.write(output);
  else await writeFile(`usage-${shard}.csv`, output);
}

if (import.meta.main)
  main().catch(() => {
    console.error('Child usage review failed');
    process.exitCode = 1;
  });
