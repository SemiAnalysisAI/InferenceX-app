import type { AgentxPhaseProof } from './agentx-phase-log';

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

// Only a complete profiling population can justify widening the admission
// window. Cancelled requests need not have returned response usage.
export function cancellationAccumulator(completed: number) {
  const seen = new Set<string>();
  let valid = Number.isSafeInteger(completed) && completed > 0;
  let successful = 0;
  let cancelled = 0;
  let errors = 0;
  let errorPromptTokens: number | null = 0;

  function accept(row: unknown): boolean {
    if (!record(row) || !record(row.metadata)) return false;
    const m = row.metadata;
    if (m.benchmark_phase === 'warmup') return true;
    if (m.benchmark_phase !== 'profiling') return false;
    for (const flag of [m.was_failed, m.was_cancelled, m.context_overflow_skip]) {
      if (flag !== undefined && typeof flag !== 'boolean') return false;
    }
    if (
      m.was_failed ||
      m.context_overflow_skip ||
      (m.error !== undefined && m.error !== null && m.error !== false && m.error !== '')
    )
      return false;

    // AIPerf emits x_request_id per request; conversation and correlation
    // IDs repeat across turns. Older exports can use request_id instead.
    const id = m.x_request_id ?? m.request_id ?? row.request_id;
    if (typeof id !== 'string' && !Number.isSafeInteger(id)) return false;
    const key = String(id).trim();
    if (!key || seen.has(key)) return false;
    seen.add(key);
    // PhaseRunner counts an invalid inference response as completed. Only
    // explicit response errors are evidence, not bare failure flags or skips.
    const error = row.error;
    if (error !== undefined && error !== null && error !== false && error !== '') {
      if (
        m.was_cancelled ||
        !record(error) ||
        typeof error.type !== 'string' ||
        !error.type.trim() ||
        typeof error.message !== 'string' ||
        !error.message.trim()
      )
        return false;
      errors++;
      const input = record(row.metrics) ? row.metrics.error_isl : undefined;
      const n = record(input) && input.unit === 'tokens' ? input.value : input;
      if (
        errorPromptTokens === null ||
        error.type !== 'InvalidInferenceResultError' ||
        typeof n !== 'number' ||
        !Number.isSafeInteger(n) ||
        n < 0 ||
        !Number.isSafeInteger(errorPromptTokens + n)
      )
        errorPromptTokens = null;
      else errorPromptTokens += n;
    } else if (m.was_cancelled === true) cancelled++;
    else {
      if (record(row.metrics) && row.metrics.error_isl !== undefined) return false;
      successful++;
    }
    return successful <= completed && Number.isSafeInteger(completed + cancelled + errors);
  }

  return {
    errorInputs: () => errorPromptTokens,
    add(line: string): void {
      if (!valid || !line.trim()) return;
      try {
        valid = accept(JSON.parse(line));
      } catch {
        valid = false;
      }
    },
    result(logged?: AgentxPhaseProof | number | null): number {
      if (!valid || successful !== completed || logged === null) return 0;
      if (logged === undefined) return errors === 0 ? cancelled : 0;
      if (typeof logged === 'number') {
        // Legacy fingerprints bind cancellations only, never response errors.
        if (
          errors ||
          !Number.isSafeInteger(logged) ||
          logged < 0 ||
          !Number.isSafeInteger(completed + logged) ||
          (cancelled && cancelled !== logged)
        )
          return 0;
        return logged;
      }
      if (
        ![logged.sent, logged.completed, logged.cancelled, logged.errors].every(
          (n) => Number.isSafeInteger(n) && n >= 0,
        ) ||
        logged.errors !== errors ||
        logged.completed !== successful + errors ||
        logged.sent !== logged.completed + logged.cancelled ||
        (cancelled > 0 && cancelled !== logged.cancelled)
      )
        return 0;
      // Explicitly cancelled rows, when exported, describe the same credits.
      return logged.sent - successful;
    },
  };
}
