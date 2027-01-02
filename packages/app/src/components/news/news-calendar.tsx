import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useRef, useState } from 'react';

import { Button } from '@/components/ui/button';
import { track } from '@/lib/analytics/analytics';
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
const SWIPE_DISTANCE = 44;

const STRINGS = {
  en: {
    label: 'News calendar',
    previous: 'Previous month',
    next: 'Next month',
    weekdays: ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'],
    count: (n: number) => (n === 1 ? '1 update' : `${n} updates`),
  },
  zh: {
    label: '动态日历',
    previous: '上个月',
    next: '下个月',
    weekdays: ['日', '一', '二', '三', '四', '五', '六'],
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
  announce = false,
  byDate,
  locale,
  onSelectEntry,
  className,
}: {
  month: NewsCalendarMonth;
  announce?: boolean;
  byDate: Readonly<Record<string, readonly NewsCalendarItem[]>>;
  locale: Locale;
  onSelectEntry: (id: string) => void;
  className?: string;
}) {
  const t = STRINGS[locale];
  const grid = buildNewsMonthGrid(month, byDate);
  const dateLabel = new Intl.DateTimeFormat(locale === 'zh' ? 'zh-CN' : 'en-US', {
    dateStyle: 'long',
    timeZone: 'UTC',
  });
  return (
    <section
      className={cn('flex min-w-0 flex-1 flex-col gap-1', className)}
      data-testid={`news-calendar-month-${month}`}
    >
      <header
        aria-live={announce ? 'polite' : undefined}
        aria-atomic={announce || undefined}
        className={cn(
          'flex min-h-11 flex-wrap content-center items-baseline justify-center gap-x-2 px-11 sm:min-h-0 sm:justify-between sm:px-0',
          announce && 'lg:min-h-11 lg:justify-center lg:px-10',
        )}
      >
        <h2 className="text-sm font-semibold text-foreground">{monthLabel(month, locale)}</h2>
        <span className="text-xs text-muted-foreground tabular-nums">{t.count(grid.total)}</span>
      </header>
      <table className="w-full table-fixed border-separate border-spacing-0 text-center">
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
                        <span key={item.id} className="size-1 shrink-0 rounded-full bg-brand" />
                      ))}
                    </span>
                  </>
                );
                const cellClass =
                  'flex h-11 flex-col items-center justify-center gap-0.5 rounded-md text-sm sm:h-7 sm:gap-0 sm:text-xs sm:pointer-coarse:h-11';
                return (
                  <td key={col}>
                    {count > 0 ? (
                      <a
                        href={`#${cell.items[0].id}`}
                        onClick={(event) => {
                          track('news_calendar_day_selected', {
                            date: cell.date,
                            entry_count: count,
                          });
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
                        aria-label={`${dateLabel.format(new Date(cell.date))}${locale === 'zh' ? '：' : ': '}${t.count(count)}`}
                        data-testid={`news-calendar-day-${cell.date}`}
                        data-count={count}
                        className={cn(
                          cellClass,
                          'font-semibold text-brand hover:bg-brand/20 focus-visible:bg-accent focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-foreground',
                          count >= 3 ? 'bg-brand/10' : count === 2 ? 'bg-brand/5' : '',
                        )}
                      >
                        {content}
                      </a>
                    ) : (
                      <span className={cn(cellClass, 'text-muted-foreground')}>{content}</span>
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
  const touchStart = useRef<{ x: number; y: number } | null>(null);
  function moveMonth(delta: -1 | 1, method: 'button' | 'swipe') {
    const next = addMonths(end, delta);
    if (next < first || next > last) return;
    setEnd(next);
    track('news_calendar_month_changed', {
      direction: delta < 0 ? 'previous' : 'next',
      method,
    });
  }
  const months = [addMonths(end, -2), addMonths(end, -1), end];
  const gridProps = { byDate, locale, onSelectEntry };
  return (
    <div
      role="group"
      aria-label={t.label}
      data-testid="news-calendar"
      className="relative flex touch-pan-y touch-pinch-zoom items-start border-t border-border pb-1 sm:gap-3 sm:py-2 lg:pt-0"
      onTouchStart={(event) => {
        const touch = event.touches[0];
        touchStart.current =
          event.touches.length === 1 ? { x: touch.clientX, y: touch.clientY } : null;
      }}
      onTouchMove={(event) => {
        const start = touchStart.current;
        if (!start) return;
        const touch = event.touches[0];
        const dy = Math.abs(touch.clientY - start.y);
        // Once a scroll or pinch starts, horizontal drift must not change the month.
        if (event.touches.length > 1 || (dy > 10 && dy > Math.abs(touch.clientX - start.x))) {
          touchStart.current = null;
        }
      }}
      onTouchCancel={() => {
        touchStart.current = null;
      }}
      onTouchEnd={(event) => {
        const start = touchStart.current;
        touchStart.current = null;
        if (!start || event.touches.length > 0) return;
        const touch = event.changedTouches[0];
        const dx = touch.clientX - start.x;
        const dy = touch.clientY - start.y;
        if (Math.abs(dx) < SWIPE_DISTANCE || Math.abs(dx) < 1.5 * Math.abs(dy)) return;
        // A swipe that starts on a date must not also follow its link.
        if (event.cancelable) event.preventDefault();
        moveMonth(dx < 0 ? 1 : -1, 'swipe');
      }}
    >
      <Button
        variant="ghost"
        size="icon"
        aria-label={t.previous}
        className="top-0 left-0 max-sm:absolute lg:absolute lg:min-h-11"
        disabled={end <= first}
        onClick={() => moveMonth(-1, 'button')}
        data-testid="news-calendar-previous"
      >
        <ChevronLeft aria-hidden="true" className="size-4" />
      </Button>
      <div className="flex min-w-0 flex-1 gap-6 sm:max-lg:flex-row-reverse lg:flex-col">
        <MonthGrid month={months[2]} {...gridProps} announce />
        <MonthGrid month={months[1]} {...gridProps} className="max-sm:hidden" />
        <MonthGrid month={months[0]} {...gridProps} className="max-lg:hidden" />
      </div>
      <Button
        variant="ghost"
        size="icon"
        aria-label={t.next}
        className="top-0 right-0 max-sm:absolute lg:absolute lg:min-h-11"
        disabled={end >= last}
        onClick={() => moveMonth(1, 'button')}
        data-testid="news-calendar-next"
      >
        <ChevronRight aria-hidden="true" className="size-4" />
      </Button>
    </div>
  );
}
