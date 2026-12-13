import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useState } from 'react';

import { Button } from '@/components/ui/button';
import type { Locale } from '@/lib/i18n/i18n';
import {
  addMonths,
  buildNewsMonthGrid,
  type NewsCalendarItem,
  type NewsCalendarMonth,
} from '@/lib/news/news-calendar';
import { cn } from '@/lib/shared/utils';

/** Blips drawn per day. Three fit the narrowest day column; busier days show the count on hover. */
const MAX_BLIPS = 3;

const STRINGS = {
  en: {
    label: 'News calendar',
    previous: 'Previous month',
    next: 'Next month',
    weekdays: ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'],
    count: (n: number) => (n === 1 ? '1 update' : `${n} updates`),
  },
  zh: {
    label: '动态日历',
    previous: '上个月',
    next: '下个月',
    weekdays: ['一', '二', '三', '四', '五', '六', '日'],
    count: (n: number) => `${n} 条更新`,
  },
} as const;

function monthLabel(month: NewsCalendarMonth, locale: Locale): string {
  const [year, m] = month.split('-').map(Number);
  return new Intl.DateTimeFormat(locale === 'zh' ? 'zh-CN' : 'en-US', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(Date.UTC(year, m - 1, 1)));
}

function MonthGrid({
  month,
  byDate,
  locale,
  onSelectEntry,
  className,
}: {
  month: NewsCalendarMonth;
  byDate: Readonly<Record<string, readonly NewsCalendarItem[]>>;
  locale: Locale;
  onSelectEntry: (id: string) => void;
  className?: string;
}) {
  const t = STRINGS[locale];
  const grid = buildNewsMonthGrid(month, byDate);
  return (
    <section
      className={cn('flex min-w-0 flex-1 flex-col gap-2', className)}
      data-testid={`news-calendar-month-${month}`}
    >
      <header className="flex items-baseline justify-between gap-2">
        <h2 className="text-sm font-semibold text-foreground">{monthLabel(month, locale)}</h2>
        <span className="text-xs text-muted-foreground tabular-nums">{t.count(grid.total)}</span>
      </header>
      <table className="w-full table-fixed border-separate border-spacing-0.5 text-center">
        <thead>
          <tr>
            {t.weekdays.map((weekday) => (
              <th key={weekday} scope="col" className="text-xs font-normal text-muted-foreground">
                {weekday}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {grid.weeks.map((week, row) => (
            <tr key={row}>
              {week.map((cell, col) => {
                if (!cell) return <td key={col} />;
                const count = cell.items.length;
                const content = (
                  <>
                    <span className="tabular-nums">{cell.day}</span>
                    <span
                      aria-hidden="true"
                      className="flex h-1.5 max-w-full items-center justify-center gap-0.5 overflow-hidden"
                    >
                      {cell.items.slice(0, MAX_BLIPS).map((item) => (
                        <span
                          key={item.id}
                          className="size-1 shrink-0 rounded-full sm:size-1.5 bg-brand"
                        />
                      ))}
                    </span>
                  </>
                );
                const cellClass =
                  'flex h-10 flex-col items-center justify-center gap-0.5 rounded-md text-xs';
                return (
                  <td key={col}>
                    {count > 0 ? (
                      <a
                        href={`#${cell.items[0].id}`}
                        onClick={(event) => {
                          if (
                            !event.metaKey &&
                            !event.ctrlKey &&
                            !event.shiftKey &&
                            !event.altKey
                          ) {
                            onSelectEntry(cell.items[0].id);
                          }
                        }}
                        title={[t.count(count), ...cell.items.map((item) => item.title)].join('\n')}
                        aria-label={`${cell.date}: ${t.count(count)}`}
                        data-testid={`news-calendar-day-${cell.date}`}
                        data-count={count}
                        className={cn(
                          cellClass,
                          'font-medium text-foreground transition-colors hover:bg-muted focus-visible:bg-muted focus-visible:outline-none',
                        )}
                      >
                        {content}
                      </a>
                    ) : (
                      <span className={cn(cellClass, 'text-muted-foreground/60')}>{content}</span>
                    )}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

export interface NewsCalendarData {
  byDate: Readonly<Record<string, readonly NewsCalendarItem[]>>;
  first: NewsCalendarMonth;
  last: NewsCalendarMonth;
}

/**
 * Month calendars with a blip for every news entry on its day. Three months show on wide screens,
 * two on tablets and one on phones; each day with news links to its first entry below.
 */
export function NewsCalendar({
  byDate,
  first,
  last,
  locale,
  onSelectEntry,
}: NewsCalendarData & {
  locale: Locale;
  onSelectEntry: (id: string) => void;
}) {
  const t = STRINGS[locale];
  const [end, setEnd] = useState(last);
  const months = [addMonths(end, -2), addMonths(end, -1), end];
  const gridProps = { byDate, locale, onSelectEntry };
  return (
    <div
      role="group"
      aria-label={t.label}
      data-testid="news-calendar"
      className="flex items-start gap-1 rounded-xl border border-border/30 bg-card p-2 sm:gap-4 sm:p-4"
    >
      <Button
        variant="ghost"
        size="icon"
        aria-label={t.previous}
        disabled={end <= first}
        onClick={() => setEnd((month) => addMonths(month, -1))}
        data-testid="news-calendar-previous"
      >
        <ChevronLeft aria-hidden="true" className="size-4" />
      </Button>
      <div className="flex min-w-0 flex-1 gap-6">
        <MonthGrid month={months[0]} {...gridProps} className="max-lg:hidden" />
        <MonthGrid month={months[1]} {...gridProps} className="max-sm:hidden" />
        <MonthGrid month={months[2]} {...gridProps} />
      </div>
      <Button
        variant="ghost"
        size="icon"
        aria-label={t.next}
        disabled={end >= last}
        onClick={() => setEnd((month) => addMonths(month, 1))}
        data-testid="news-calendar-next"
      >
        <ChevronRight aria-hidden="true" className="size-4" />
      </Button>
    </div>
  );
}
