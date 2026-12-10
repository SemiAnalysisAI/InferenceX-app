/** What a filter change did to the visible runs, counted by full run identity. */
export interface RunDiff<T> {
  beforeRuns: number;
  afterRuns: number;
  /** Distinct hardware series (legend entries) with a visible run. */
  beforeFamilies: number;
  afterFamilies: number;
  /** Runs visible before and gone after. */
  removed: T[];
  /** Runs visible after that were not visible before. */
  added: T[];
}

interface Run {
  runId: string;
  hw: string;
}

const uniqueRuns = <T extends Run>(runs: readonly T[]): Map<string, T> => {
  const out = new Map<string, T>();
  for (const r of runs) if (!out.has(r.runId)) out.set(r.runId, r);
  return out;
};

const familyCount = (runs: Iterable<Run>): number => {
  const hw = new Set<string>();
  for (const r of runs) if (r.hw) hw.add(r.hw);
  return hw.size;
};

/** Compares two visible-run snapshots; duplicate entries for one run count once. */
export function diffVisibleRuns<T extends Run>(
  before: readonly T[],
  after: readonly T[],
): RunDiff<T> {
  const b = uniqueRuns(before);
  const a = uniqueRuns(after);
  return {
    beforeRuns: b.size,
    afterRuns: a.size,
    beforeFamilies: familyCount(b.values()),
    afterFamilies: familyCount(a.values()),
    removed: [...b.values()].filter((r) => !a.has(r.runId)),
    added: [...a.values()].filter((r) => !b.has(r.runId)),
  };
}
