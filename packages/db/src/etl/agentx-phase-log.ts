import { createReadStream } from 'node:fs';
import { lstat } from 'node:fs/promises';
import path from 'node:path';
import { createInterface } from 'node:readline';

const runner =
  /^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d\.\d{3} - PhaseRunner - NOTICE - Phase profiling \(profiling\) (?<event>.*)$/u;
const sending =
  /^sending complete \| sent=(?<sent>[\d,]+), completed=(?<done>[\d,]+), in_flight=(?<active>[\d,]+)(?: \| sessions: sent=[\d,]+, completed=[\d,]+)?(?: \| timeout_triggered=(?:True|False))?$/u;
// AgentX 1.1.1 renamed the final_request_errors label from errors to worker_errors.
const complete =
  /^complete \| completed=(?<done>[\d,]+), cancelled=(?<cancelled>[\d,]+), (?:worker_)?errors=(?<failed>[\d,]+)(?: \| sessions: completed=[\d,]+, cancelled=[\d,]+)? \| elapsed=[\d,]+(?:\.\d+)?s(?: \| grace_period_timeout=(?:True|False))?$/u;

function requestCount(value: string | undefined) {
  if (!value || !/^(?:0|[1-9]\d*|[1-9]\d{0,2}(?:,\d{3})+)$/u.test(value)) return NaN;
  return Number(value.replaceAll(',', ''));
}

export interface AgentxPhaseProof {
  sent: number;
  /** PhaseRunner completions include the requests rejected by response validation. */
  completed: number;
  cancelled: number;
  errors: number;
  /** Error records PhaseRunner counted as failed requests, with no response to validate. */
  requestErrors?: number;
}

export async function phaseCount(
  lines: AsyncIterable<string>,
  completed: number,
): Promise<AgentxPhaseProof | null> {
  if (!Number.isSafeInteger(completed) || completed <= 0) return null;
  let started = false;
  let sent: number | undefined;
  let atSend = 0;
  let finalCompleted: number | undefined;
  let cancelled: number | undefined;
  let failed = 0;
  let errors: number | undefined;
  for await (const line of lines) {
    if (line.includes('PhaseRecordsStats(phase=CreditPhase.PROFILING')) {
      if (errors !== undefined || cancelled === undefined || !line.endsWith(')')) return null;
      const fields = new Map<string, string>();
      for (const pair of line
        .slice(line.indexOf('PhaseRecordsStats(') + 'PhaseRecordsStats('.length, -1)
        .split(', ')) {
        const [key, value, extra] = pair.split('=');
        if (
          !key ||
          !value ||
          extra !== undefined ||
          fields.has(key) ||
          (key.includes('overflow') && value !== '0' && value !== 'False')
        )
          return null;
        fields.set(key, value);
      }
      if (
        fields.get('phase_name') !== "'profiling'" ||
        fields.get('phase_kind') !== "'profiling'" ||
        fields.get('final_requests_completed') !== String(finalCompleted) ||
        fields.get('final_requests_cancelled') !== String(cancelled) ||
        !['None', String(sent)].includes(fields.get('final_requests_sent') ?? '') ||
        fields.get('final_request_errors') !== String(failed) ||
        fields.get('was_cancelled') !== 'False'
      )
        return null;
      // success_records can lag the export at phase completion. Bind the
      // exact successful population to the full JSONL stream instead.
      errors = requestCount(fields.get('error_records'));
      if (!Number.isSafeInteger(errors)) return null;
      continue;
    }
    if (!line.includes('Phase profiling (profiling)')) continue;
    const event = runner.exec(line)?.groups?.event;
    if (!event) return null;
    if (event.startsWith('started | ')) {
      if (started || sent !== undefined) return null;
      started = true;
      continue;
    }
    const snapshot = sending.exec(event)?.groups;
    if (snapshot) {
      if (sent !== undefined) return null;
      sent = requestCount(snapshot.sent);
      atSend = requestCount(snapshot.done);
      if (!Number.isSafeInteger(sent) || atSend + requestCount(snapshot.active) !== sent)
        return null;
      continue;
    }
    const final = complete.exec(event)?.groups;
    if (!final || cancelled !== undefined || sent === undefined) return null;
    finalCompleted = requestCount(final.done);
    cancelled = requestCount(final.cancelled);
    failed = requestCount(final.failed);
    if (
      !Number.isSafeInteger(failed) ||
      atSend > finalCompleted ||
      finalCompleted + cancelled !== sent
    )
      return null;
  }
  if (
    sent === undefined ||
    finalCompleted === undefined ||
    cancelled === undefined ||
    failed > (errors ?? 0) ||
    finalCompleted - completed !== (errors ?? 0)
  )
    return null;
  return {
    sent,
    completed: finalCompleted,
    cancelled,
    errors: errors ?? 0,
    ...(failed ? { requestErrors: failed } : {}),
  };
}

// Never borrow a log from a parent run, sibling concurrency or rotated file.
// Absence permits legacy evidence; a present but invalid log must veto it.
export async function readAgentxPhaseLog(
  profileJsonl: string,
  completed: number,
): Promise<AgentxPhaseProof | null | undefined> {
  if (
    !Number.isSafeInteger(completed) ||
    completed <= 0 ||
    path.basename(profileJsonl) !== 'profile_export.jsonl'
  )
    return null;
  const logs = path.join(path.dirname(profileJsonl), 'logs');
  const file = path.join(logs, 'aiperf.log');
  try {
    const profile = await lstat(profileJsonl);
    if (!profile.isFile()) return null;
  } catch {
    return null;
  }
  try {
    const directory = await lstat(logs);
    if (!directory.isDirectory()) return null;
    const log = await lstat(file);
    if (!log.isFile()) return null;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === 'ENOENT' ? undefined : null;
  }
  const input = createReadStream(file);
  const lines = createInterface({ input, crlfDelay: Infinity });
  try {
    return await phaseCount(lines, completed);
  } catch {
    return null;
  } finally {
    lines.close();
    input.destroy();
  }
}
