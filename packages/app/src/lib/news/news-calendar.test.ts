import { describe, expect, it } from 'bun:test';

import type { NewsEntry } from './news';
import {
  addMonths,
  buildNewsMonthGrid,
  groupNewsByDate,
  newsMonthRange,
  newsTimelineMonths,
  timelineIndex,
} from './news-calendar';

function entry(id: string, date: string): NewsEntry {
  return {
    id,
    date,
    tag: 'feature',
    logo: '/x.svg',
    en: { title: `${id} en`, summary: '' },
    zh: { title: `${id} zh`, summary: '' },
  };
}

describe('news calendar', () => {
  it('keeps a selected month when the viewport cannot scroll any further', () => {
    expect(timelineIndex([100, 300, 500], 0, 0, 1)).toBe(1);
    expect(timelineIndex([100, 300, 500], 250, 250, 1)).toBe(1);
    expect(timelineIndex([100, 300, 500], 300, 300, -1)).toBe(1);
    expect(timelineIndex([100, 300, 500], 420, 420, 0)).toBe(2);
    // A later article in the middle month, not its first row, hits the scroll limit.
    expect(timelineIndex([100, 300, 500], 420, 420, 1, 460)).toBe(1);
    expect(timelineIndex([100, 300, 500], 210, 420, 2)).toBe(0);
  });

  it('counts matching rows by publication month and skips empty months across years', () => {
    const days = groupNewsByDate(
      [
        entry('hidden', '2026-12-09'),
        entry('first', '2026-12-09'),
        entry('second', '2026-12-01'),
        entry('filtered', '2026-11-15'),
        entry('2026-01-01-backdated', '2025-12-20'),
      ],
      'en',
    );
    expect(newsTimelineMonths(days)[0]).toEqual({ month: '2026-12', id: 'hidden', count: 3 });
    expect(newsTimelineMonths(days, new Set(['first', 'second', '2026-01-01-backdated']))).toEqual([
      { month: '2026-12', id: 'first', count: 2 },
      { month: '2025-12', id: '2026-01-01-backdated', count: 1 },
    ]);
    expect(newsTimelineMonths(days, new Set())).toEqual([]);
  });

  it('groups entries by day in feed order', () => {
    const byDate = groupNewsByDate(
      [entry('a', '2026-12-09'), entry('b', '2026-12-09'), entry('c', '2026-12-11')],
      'zh',
    );
    expect(byDate['2026-12-09'].map((item) => item.id)).toEqual(['a', 'b']);
    expect(byDate['2026-12-11'][0].title).toBe('c zh');
  });

  it('steps months across year boundaries', () => {
    expect(addMonths('2026-01', -1)).toBe('2025-12');
    expect(addMonths('2025-12', 1)).toBe('2026-01');
    expect(addMonths('2026-12', -14)).toBe('2025-10');
  });

  it('finds the first and last month with news', () => {
    expect(newsMonthRange([])).toBeNull();
    expect(newsMonthRange(['2026-12-11', '2025-10-03', '2026-05-01'])).toEqual({
      first: '2025-10',
      last: '2026-12',
    });
  });

  it('starts a week on Sunday and ends it on Saturday', () => {
    const { weeks } = buildNewsMonthGrid('2026-11', {});
    expect(weeks[0][0]?.date).toBe('2026-11-01');
    expect(weeks[0][6]?.date).toBe('2026-11-07');
    expect(weeks[1][0]?.date).toBe('2026-11-08');
  });

  it('pads a partial first week and counts the month', () => {
    const byDate = groupNewsByDate([entry('a', '2026-12-01'), entry('b', '2026-12-31')], 'en');
    const grid = buildNewsMonthGrid('2026-12', byDate);
    // December 1, 2026 is a Tuesday.
    expect(grid.weeks[0][0]).toBeNull();
    expect(grid.weeks[0][1]).toBeNull();
    expect(grid.weeks[0][2]?.date).toBe('2026-12-01');
    expect(grid.weeks.every((week) => week.length === 7)).toBe(true);
    expect(grid.weeks.flat().filter(Boolean)).toHaveLength(31);
    expect(grid.total).toBe(2);
  });
});
