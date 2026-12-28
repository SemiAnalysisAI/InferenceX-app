import { describe, expect, it } from 'bun:test';

import {
  buildActiveComparisonIds,
  buildRunNumbering,
  comparisonEntriesFromUrl,
  comparisonEntryDate,
  comparisonEntryLabel,
  comparisonEntrySortValue,
  isRunComparisonEntry,
  makeRunComparisonEntry,
  numberDayRuns,
  parseComparisonEntry,
  resolveComparisonEntries,
} from './comparisonEntry';

describe('comparisonEntry', () => {
  const runEntry = makeRunComparisonEntry('2026-06-14', '27489075807');

  it('round-trips a run entry through make/parse', () => {
    expect(runEntry).toBe('2026-06-14~r27489075807');
    expect(parseComparisonEntry(runEntry)).toEqual({
      raw: runEntry,
      date: '2026-06-14',
      runId: '27489075807',
    });
  });

  it('drops the incomplete last date of a link that was cut off', () => {
    expect(comparisonEntriesFromUrl(`2026-06-01,${runEntry},2026-06-2`)).toEqual([
      '2026-06-01',
      runEntry,
    ]);
    expect(comparisonEntriesFromUrl('')).toEqual([]);
  });

  it('round-trips a run published outside GitHub Actions, whose ID is negative', () => {
    const entry = makeRunComparisonEntry('2026-12-04', '-33');
    expect(parseComparisonEntry(entry)).toEqual({ raw: entry, date: '2026-12-04', runId: '-33' });
  });

  it('parses the legacy baked-index form, ignoring the index', () => {
    const legacy = '2026-06-14~r27489075807~3of3';
    expect(isRunComparisonEntry(legacy)).toBe(true);
    expect(parseComparisonEntry(legacy)).toEqual({
      raw: legacy,
      date: '2026-06-14',
      runId: '27489075807',
    });
  });

  it('treats a plain date as a non-run entry', () => {
    expect(parseComparisonEntry('2026-06-14')).toEqual({ raw: '2026-06-14', date: '2026-06-14' });
    expect(isRunComparisonEntry('2026-06-14')).toBe(false);
    expect(comparisonEntryDate(runEntry)).toBe('2026-06-14');
  });

  it('numbers run entries sequentially in chronological order, gap-free', () => {
    const a = makeRunComparisonEntry('2026-06-14', '27485974465');
    const b = makeRunComparisonEntry('2026-06-14', '27489075807');
    const numbering = buildRunNumbering(['2026-06-13', b, a]);
    expect(numbering.get(a)).toBe(1);
    expect(numbering.get(b)).toBe(2);
    expect(numbering.has('2026-06-13')).toBe(false);
  });

  it('labels run entries with their sequential number and plain dates as-is', () => {
    const a = makeRunComparisonEntry('2026-06-14', '27485974465');
    const b = makeRunComparisonEntry('2026-06-14', '27489075807');
    const numbering = buildRunNumbering([a, b]);
    expect(comparisonEntryLabel(a, numbering)).toBe('2026-06-14 #1');
    expect(comparisonEntryLabel(b, numbering)).toBe('2026-06-14 #2');
    expect(comparisonEntryLabel('2026-06-14', numbering)).toBe('2026-06-14');
    expect(comparisonEntryLabel(a)).toBe('2026-06-14');
  });

  it('leaves out #1 when a day has only one run', () => {
    const only = makeRunComparisonEntry('2026-12-20', '50123');
    const numbering = buildRunNumbering([only, makeRunComparisonEntry('2026-11-06', '40001')]);
    expect(comparisonEntryLabel(only, numbering)).toBe('2026-12-20');
    const map = new Map<string, number>();
    numberDayRuns('2026-12-20', [{ runId: '50123', hwKeys: ['b200_sglang'] }], map);
    expect(map.size).toBe(0);
    // Two runs that day, but each on its own system: still one submission per system.
    numberDayRuns(
      '2026-12-20',
      [
        { runId: '50123', hwKeys: ['b200_sglang'] },
        { runId: '50124', hwKeys: ['mi355x_sglang'] },
      ],
      map,
    );
    expect(map.size).toBe(0);
    numberDayRuns(
      '2026-12-20',
      [
        { runId: '50123', hwKeys: ['b200_sglang'] },
        { runId: '50124', hwKeys: ['b200_sglang', 'mi355x_sglang'] },
      ],
      map,
    );
    expect(map.get(makeRunComparisonEntry('2026-12-20', '50123'))).toBe(1);
    expect(map.get(makeRunComparisonEntry('2026-12-20', '50124'))).toBe(2);
  });

  it('sorts by date then run id (plain date first within a day)', () => {
    const later = makeRunComparisonEntry('2026-06-14', '300');
    const earlier = makeRunComparisonEntry('2026-06-14', '100');
    const sorted = ['2026-06-13', later, earlier, '2026-06-14'].toSorted((a, b) => {
      const [ta, ia] = comparisonEntrySortValue(a);
      const [tb, ib] = comparisonEntrySortValue(b);
      return ta - tb || ia - ib;
    });
    expect(sorted).toEqual(['2026-06-13', '2026-06-14', earlier, later]);
  });

  describe('resolveComparisonEntries', () => {
    const range = { startDate: '2026-06-13', endDate: '2026-06-14' };

    it('keeps both range endpoints when no run entries overlap', () => {
      expect(resolveComparisonEntries([], range)).toEqual(['2026-06-13', '2026-06-14']);
    });

    it('drops a range endpoint whose date has specific run entries', () => {
      const r1 = makeRunComparisonEntry('2026-06-14', '100');
      const r2 = makeRunComparisonEntry('2026-06-14', '200');
      expect(resolveComparisonEntries([r1, r2], range)).toEqual(['2026-06-13', r1, r2]);
    });

    it('returns just the added entries when no range is set', () => {
      const r1 = makeRunComparisonEntry('2026-06-14', '100');
      expect(resolveComparisonEntries([r1], { startDate: '', endDate: '' })).toEqual([r1]);
    });
  });

  it('keeps the current Overview snapshot active alongside its historical run', () => {
    expect(
      buildActiveComparisonIds(
        ['b200_vllm_mtp', 'b200_sglang'],
        ['2026-07-01~r28403258484'],
        '2026-07-12',
      ),
    ).toEqual(
      new Set([
        '2026-07-12_b200_vllm_mtp',
        '2026-07-12_b200_sglang',
        '2026-07-01~r28403258484_b200_vllm_mtp',
        '2026-07-01~r28403258484_b200_sglang',
      ]),
    );
  });

  it('contains no characters that break a CSS class selector', () => {
    expect(runEntry).not.toMatch(/[.#\s]/u);
  });
});
