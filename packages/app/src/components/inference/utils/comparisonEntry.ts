const RUN_ENTRY_RE = /^(?<date>\d{4}-\d{2}-\d{2})~r(?<runId>-?\d+)(?:~\d+of\d+)?$/u;

export interface ParsedComparisonEntry {
  raw: string;
  date: string;
  runId?: string;
}

export function makeRunComparisonEntry(date: string, runId: string): string {
  return `${date}~r${runId}`;
}

export function parseComparisonEntry(raw: string): ParsedComparisonEntry {
  const m = RUN_ENTRY_RE.exec(raw);
  if (!m?.groups) return { raw, date: raw };
  return { raw, date: m.groups.date, runId: m.groups.runId };
}

/** A shared link can arrive cut off in the middle of a date, which the API rejects. */
export function isCompleteDate(date: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/u.test(date);
}

export function comparisonEntriesFromUrl(param: string): string[] {
  return param.split(',').filter((entry) => isCompleteDate(comparisonEntryDate(entry)));
}

export function isRunComparisonEntry(raw: string): boolean {
  return RUN_ENTRY_RE.test(raw);
}

export function comparisonEntryDate(raw: string): string {
  return parseComparisonEntry(raw).date;
}

export function comparisonEntrySortValue(raw: string): [number, number] {
  const { date, runId } = parseComparisonEntry(raw);
  const t = new Date(date).getTime();
  return [Number.isNaN(t) ? 0 : t, runId ? Number(runId) : 0];
}

/**
 * Number one day's runs in the given order, only when some chart system (hardware and engine) ran
 * more than once that day. A lone run gets no number, since `#1` would suggest other runs to tell
 * it apart from. Runs without `hwKeys` count as sharing one system.
 */
export function numberDayRuns(
  date: string,
  runs: readonly { runId: string; hwKeys?: readonly string[] }[],
  numbering: Map<string, number>,
): void {
  const seen = new Set<string>();
  const repeated = runs.some(({ hwKeys = [''] }) =>
    hwKeys.some((key) => {
      if (seen.has(key)) return true;
      seen.add(key);
      return false;
    }),
  );
  if (!repeated) return;
  runs.forEach(({ runId }, index) => {
    numbering.set(makeRunComparisonEntry(date, runId), index + 1);
  });
}

export function buildRunNumbering(entries: string[]): Map<string, number> {
  const byDate = new Map<string, string[]>();
  for (const raw of entries) {
    const parsed = parseComparisonEntry(raw);
    if (!parsed.runId) continue;
    const list = byDate.get(parsed.date) ?? [];
    list.push(parsed.runId);
    byDate.set(parsed.date, list);
  }
  const numbering = new Map<string, number>();
  for (const [date, runIds] of byDate) {
    numberDayRuns(
      date,
      runIds.toSorted((a, b) => Number(a) - Number(b)).map((runId) => ({ runId })),
      numbering,
    );
  }
  return numbering;
}

export function comparisonEntryLabel(raw: string, numbering?: Map<string, number>): string {
  const n = numbering?.get(raw);
  return n ? `${comparisonEntryDate(raw)} #${n}` : comparisonEntryDate(raw);
}

export function resolveComparisonEntries(
  selectedDates: string[],
  range: { startDate: string; endDate: string },
): string[] {
  const datesWithRuns = new Set(
    selectedDates.filter(isRunComparisonEntry).map(comparisonEntryDate),
  );
  const entries: string[] = [];
  if (range.startDate && range.endDate) {
    for (const d of [range.startDate, range.endDate]) {
      if (!datesWithRuns.has(d)) entries.push(d);
    }
  }
  entries.push(...selectedDates);
  return [...new Set(entries)];
}

export function buildActiveComparisonIds(
  selectedGPUs: readonly string[],
  comparisonEntries: readonly string[],
  currentDate?: string,
): Set<string> {
  const entries = currentDate ? [currentDate, ...comparisonEntries] : comparisonEntries;
  const ids = new Set<string>();
  for (const gpu of selectedGPUs) {
    for (const entry of entries) ids.add(`${entry}_${gpu}`);
  }
  return ids;
}
