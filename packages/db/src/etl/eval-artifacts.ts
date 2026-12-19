import { configCacheKey } from './config-cache';
import { mapEvalRow, type EvalParams } from './eval-mapper';
import type { SkipTracker } from './skip-tracker';

export interface EvalArtifactRow {
  params: EvalParams;
  samplesName: string;
  resultName: string;
  timestampNs: bigint;
}

export function evalPointKey(row: EvalParams): string {
  return JSON.stringify([configCacheKey(row.config), row.task, row.isl, row.osl, row.conc]);
}

function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

// Same UTC filename, legacy mtime and name tie-break as infx.results.evals.result_order.
function timestamp(name: string, modifiedMs: number | undefined): bigint {
  const match =
    /(?<date>\d{4}-\d{2}-\d{2})T(?<time>\d{2}-\d{2}-\d{2})(?:\.(?<fraction>\d+))?/u.exec(
      name,
    )?.groups;
  if (match) {
    const iso = `${match.date}T${match.time.replaceAll('-', ':')}Z`;
    const ms = Date.parse(iso);
    if (Number.isFinite(ms) && new Date(ms).toISOString() === iso.replace('Z', '.000Z')) {
      const nanosPerMs = 1_000_000;
      return (
        BigInt(ms) * BigInt(nanosPerMs) + BigInt((match.fraction ?? '').padEnd(9, '0').slice(0, 9))
      );
    }
  }
  return BigInt(Math.trunc((modifiedMs ?? 0) * 1e6));
}

interface Result {
  resultName: string;
  timestampNs: bigint;
  data: Record<string, unknown>;
}

export function newerEval(
  a: Pick<Result, 'timestampNs' | 'resultName'>,
  b: Pick<Result, 'timestampNs' | 'resultName'>,
): boolean {
  return a.timestampNs === b.timestampNs
    ? a.resultName > b.resultName
    : a.timestampNs > b.timestampNs;
}

function gateMetrics(files: ReadonlyMap<string, unknown>): Record<string, number> {
  const metrics: Record<string, number> = {};
  const names = [...files.keys()].filter(
    (name) => name.startsWith('al_gate_') && name.endsWith('.json'),
  );
  if (names.length !== 1) return metrics;
  const gate = files.get(names[0]);
  if (!record(gate)) return metrics;
  for (const key of [
    'draft_tokens',
    'golden_acceptance_length',
    'acceptance_length',
    'ratio',
    'accepted_tokens',
    'verifications',
  ]) {
    const value = gate[key];
    if (typeof value === 'number' && Number.isFinite(value)) metrics[`al_gate_${key}`] = value;
  }
  if (
    ['pass', 'below', 'above', 'no-counters', 'no-drafting', 'error'].includes(String(gate.status))
  ) {
    metrics.al_gate_pass = gate.status === 'pass' ? 1 : 0;
  }
  return metrics;
}

/** One eval_* upload. GPQA is a task in the selected result, not a second score from gpqa_report. */
export function mapEvalArtifact(
  files: ReadonlyMap<string, unknown>,
  tracker: SkipTracker,
  runId?: string | number | null,
  modifiedMs?: ReadonlyMap<string, number>,
): EvalArtifactRow[] {
  const meta = files.get('meta_env.json');
  if (!record(meta)) return [];
  const batched = Array.isArray(meta.eval_concs);
  const completed = 'completed_eval_concs' in meta ? meta.completed_eval_concs : meta.eval_concs;
  const allowed = Array.isArray(completed) ? new Set(completed.map(Number)) : null;
  const latest = new Map<number, Result>();
  for (const [resultName, data] of files) {
    if (resultName === 'meta_env.json' || !resultName.endsWith('.json') || !record(data)) continue;
    if (!('lm_eval_version' in data) && data.result_format !== 'inferencex-eval-v1') continue;
    const conc = batched
      ? Number(/_conc(?<conc>\d+)(?:_\d+)?\.json$/u.exec(resultName)?.groups?.conc)
      : 0;
    if (batched && (!Number.isSafeInteger(conc) || (allowed && !allowed.has(conc)))) continue;
    const candidate = {
      resultName,
      data,
      timestampNs: timestamp(resultName, modifiedMs?.get(resultName)),
    };
    const previous = latest.get(conc);
    if (!previous || newerEval(candidate, previous)) latest.set(conc, candidate);
  }
  const gate = gateMetrics(files);
  const rows: EvalArtifactRow[] = [];
  for (const [conc, { resultName, timestampNs, data }] of [...latest].toSorted(
    ([a], [b]) => a - b,
  )) {
    const paramsList = mapEvalRow(batched ? { ...meta, conc } : meta, data, tracker, runId);
    const suffix = resultName.replace(/^results/u, '').slice(0, -5);
    const tasks = Object.keys((data.results as object) ?? {});
    for (const [index, params] of paramsList.entries()) {
      Object.assign(params.metrics, gate);
      rows.push({
        params,
        samplesName: `samples_${tasks[index]}${suffix}.jsonl`,
        resultName,
        timestampNs,
      });
    }
  }
  return rows;
}
