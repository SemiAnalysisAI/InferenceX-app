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
  let skipped = false;

  function accept(row: unknown): boolean {
    if (!record(row) || !record(row.metadata)) return false;
    const m = row.metadata;
    if (m.benchmark_phase === 'warmup') return true;
    if (m.benchmark_phase !== 'profiling') return false;
    for (const flag of [m.was_failed, m.was_cancelled, m.context_overflow_skip]) {
      if (flag !== undefined && typeof flag !== 'boolean') return false;
    }
    let failed = m.was_failed === true || m.context_overflow_skip === true;
    for (const error of [m.error, row.error]) {
      if (error === null || error === undefined || error === false || error === '') continue;
      if (
        error === true ||
        (typeof error === 'string' && error.trim()) ||
        (record(error) && Object.keys(error).length > 0)
      )
        failed = true;
      else return false;
    }
    if (failed) {
      skipped = true;
      return true;
    }

    // AIPerf emits x_request_id per request; conversation and correlation
    // IDs repeat across turns. Older exports can use request_id instead.
    const id = m.x_request_id ?? m.request_id ?? row.request_id;
    if (typeof id !== 'string' && !Number.isSafeInteger(id)) return false;
    const key = String(id).trim();
    if (!key || seen.has(key)) return false;
    seen.add(key);
    if (m.was_cancelled === true) cancelled++;
    else successful++;
    return successful <= completed && Number.isSafeInteger(completed + cancelled);
  }

  return {
    add(line: string): void {
      if (!valid || !line.trim()) return;
      try {
        valid = accept(JSON.parse(line));
      } catch {
        valid = false;
      }
    },
    result(logged?: number | null): number {
      if (!valid || successful !== completed) return 0;
      if (logged === undefined) return cancelled;
      if (
        logged === null ||
        skipped ||
        !Number.isSafeInteger(logged) ||
        logged < 0 ||
        !Number.isSafeInteger(completed + logged) ||
        (cancelled > 0 && cancelled !== logged)
      )
        return 0;
      return logged;
    },
  };
}
