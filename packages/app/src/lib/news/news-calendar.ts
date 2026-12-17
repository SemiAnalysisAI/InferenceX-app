import type { NewsEntry, NewsTag } from './news';

/** One shipped entry, as the calendar marks it on its day. */
export interface NewsCalendarItem {
  id: string;
  tag: NewsTag;
  title: string;
}

/** A calendar month as `YYYY-MM`. */
export type NewsCalendarMonth = string;

export interface TimelineMonth {
  month: NewsCalendarMonth;
  id: string;
  count: number;
}

/** Several month starts can share the same clamped scroll position at the end of the page. */
export function timelineIndex(
  starts: readonly number[],
  top: number,
  max: number,
  selected: number,
  selectedStart = starts[selected],
) {
  const aligned = Math.max(
    0,
    starts.findLastIndex((start) => start <= top + 1),
  );
  if (top < max - 1) return aligned;
  if (selected >= 0 && selectedStart >= max - 1) return selected;
  if (max <= 1 || Math.abs(starts[aligned] - top) <= 1) return aligned;
  return starts.length - 1;
}

/** The first matching entry in feed order is the target, even for a backdated update. */
export function newsTimelineMonths(
  byDate: Readonly<Record<string, readonly NewsCalendarItem[]>>,
  visible?: ReadonlySet<string>,
): TimelineMonth[] {
  const groups = new Map<string, TimelineMonth>();
  for (const [date, items] of Object.entries(byDate)) {
    const month = date.slice(0, 7);
    for (const { id } of items) {
      if (visible && !visible.has(id)) continue;
      const group = groups.get(month);
      if (group) group.count++;
      else groups.set(month, { month, id, count: 1 });
    }
  }
  return [...groups.values()];
}

export interface NewsCalendarDay {
  /** `YYYY-MM-DD`. */
  date: string;
  day: number;
  items: readonly NewsCalendarItem[];
}

export interface NewsCalendarMonthGrid {
  month: NewsCalendarMonth;
  /** Sunday-first weeks. Days outside the month are `null`. */
  weeks: readonly (NewsCalendarDay | null)[][];
  total: number;
}

/** Entries grouped by their `YYYY-MM-DD` date, in feed order. */
export function groupNewsByDate(
  entries: readonly NewsEntry[],
  locale: 'en' | 'zh',
): Record<string, NewsCalendarItem[]> {
  const byDate: Record<string, NewsCalendarItem[]> = {};
  for (const entry of entries) {
    (byDate[entry.date] ??= []).push({
      id: entry.id,
      tag: entry.tag,
      title: entry[locale].title,
    });
  }
  return byDate;
}

export function addMonths(month: NewsCalendarMonth, delta: number): NewsCalendarMonth {
  const [year, m] = month.split('-').map(Number);
  const index = year * 12 + (m - 1) + delta;
  return `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, '0')}`;
}

/** Earliest and latest months with an entry, or `null` when there are none. */
export function newsMonthRange(
  dates: readonly string[],
): { first: NewsCalendarMonth; last: NewsCalendarMonth } | null {
  if (dates.length === 0) return null;
  const months = dates.map((date) => date.slice(0, 7)).toSorted();
  return { first: months[0], last: months.at(-1)! };
}

export function buildNewsMonthGrid(
  month: NewsCalendarMonth,
  byDate: Readonly<Record<string, readonly NewsCalendarItem[]>>,
): NewsCalendarMonthGrid {
  const [year, m] = month.split('-').map(Number);
  const daysInMonth = new Date(Date.UTC(year, m, 0)).getUTCDate();
  const lead = new Date(Date.UTC(year, m - 1, 1)).getUTCDay();
  const cells: (NewsCalendarDay | null)[] = Array.from({ length: lead }, () => null);
  let total = 0;
  for (let day = 1; day <= daysInMonth; day++) {
    const date = `${month}-${String(day).padStart(2, '0')}`;
    const items = byDate[date] ?? [];
    total += items.length;
    cells.push({ date, day, items });
  }
  while (cells.length % 7 !== 0) cells.push(null);
  const weeks: (NewsCalendarDay | null)[][] = [];
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));
  return { month, weeks, total };
}
