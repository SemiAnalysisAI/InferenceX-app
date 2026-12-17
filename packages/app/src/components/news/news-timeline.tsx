import { ChevronDown, ChevronUp } from 'lucide-react';
import { Fragment, useLayoutEffect, useRef, useState } from 'react';

import { track } from '@/lib/analytics/analytics';
import { localeTag, type Locale } from '@/lib/i18n/i18n';
import type { TimelineMonth } from '@/lib/news/news-calendar';
import { notifyClientSearchChange } from '@/lib/routing/client-navigation';
import { cn } from '@/lib/shared/utils';

const targetRow = (id: string) => document.querySelector<HTMLElement>(`li[id="${id}"]`);

const copy = {
  en: { label: 'News timeline', newer: 'Newer month', older: 'Older month' },
  zh: { label: '动态时间轴', newer: '较新的月份', older: '较早的月份' },
};

export function NewsTimeline({ months, locale }: { months: TimelineMonth[]; locale: Locale }) {
  const [current, setCurrent] = useState(0);
  const rail = useRef<HTMLDivElement>(null);
  const t = copy[locale];
  const active = Math.min(current, months.length - 1);

  useLayoutEffect(() => {
    const targets = months.map(({ id }) => targetRow(id)).filter((row) => row !== null);
    const list = targets[0]?.parentElement;
    if (!list || targets.length !== months.length) return;

    // Cache row positions after reflow. Scrolling only compares the viewport to month starts.
    let starts: number[] = [];
    let frame = 0;
    let previous = -1;
    const sync = () => {
      frame = 0;
      const top = window.scrollY;
      const atEnd =
        top > 0 && top + window.innerHeight >= document.documentElement.scrollHeight - 1;
      const index = atEnd
        ? starts.length - 1
        : Math.max(
            0,
            starts.findLastIndex((y) => y <= top + 1),
          );
      if (previous !== index) {
        previous = index;
        setCurrent(index);
      }
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(sync);
    };
    const measure = () => {
      const margin = parseFloat(getComputedStyle(targets[0]).scrollMarginTop);
      starts = targets.map((row) => row.getBoundingClientRect().top + window.scrollY - margin);
      onScroll();
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(list);
    observer.observe(document.body);
    window.addEventListener('resize', measure);
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
      window.removeEventListener('resize', measure);
      window.removeEventListener('scroll', onScroll);
    };
  }, [months]);

  useLayoutEffect(() => {
    const panel = rail.current;
    const link = panel?.querySelector<HTMLElement>('[aria-current="date"]');
    if (!panel || !link || !panel.clientHeight) return;
    // Scroll only the rail, never the page, when a short screen clips the active month.
    const top = link.offsetTop;
    if (top < panel.scrollTop) panel.scrollTop = top;
    else if (top + link.offsetHeight > panel.scrollTop + panel.clientHeight)
      panel.scrollTop = top + link.offsetHeight - panel.clientHeight;
  }, [active, months]);

  if (months.length === 0) return null;
  const jump = (index: number) => {
    const { month, id } = months[index];
    const target = targetRow(id);
    if (!target) return;
    window.history.replaceState(window.history.state, '', `#${id}`);
    notifyClientSearchChange(window.location.href);
    target.scrollIntoView({
      behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches
        ? 'instant'
        : 'smooth',
      block: 'start',
    });
    track('news_month_selected', { month });
  };
  const short = new Intl.DateTimeFormat(localeTag(locale), { month: 'long', timeZone: 'UTC' });
  const full = new Intl.DateTimeFormat(localeTag(locale), {
    year: 'numeric',
    month: 'long',
    timeZone: 'UTC',
  });
  return (
    <nav
      aria-label={t.label}
      data-testid="news-timeline"
      className="sticky top-14 z-20 min-w-0 self-start lg:top-20"
    >
      <div
        ref={rail}
        className="relative hidden max-h-[calc(100dvh-6rem)] overflow-y-auto pr-2 lg:block"
      >
        {months.map(({ month, id, count }, index) => {
          const year = month.slice(0, 4);
          const date = new Date(`${month}-01`);
          return (
            <Fragment key={month}>
              {year !== months[index - 1]?.month.slice(0, 4) && (
                <div
                  className={cn('pb-1 text-base font-semibold tabular-nums', index > 0 && 'pt-4')}
                >
                  {year}
                </div>
              )}
              <a
                href={`#${id}`}
                data-month={month}
                aria-label={full.format(date)}
                aria-current={index === active ? 'date' : undefined}
                onClick={(event) => {
                  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
                  event.preventDefault();
                  jump(index);
                }}
                className={cn(
                  'group flex h-8 items-center gap-3 rounded-lg px-2 text-sm transition-colors motion-reduce:transition-none hover:bg-muted focus-visible:outline-2 focus-visible:-outline-offset-2',
                  index === active
                    ? 'bg-brand/10 font-semibold text-foreground'
                    : 'text-muted-foreground hover:text-foreground',
                )}
              >
                <span aria-hidden className="relative flex h-full w-2 items-center justify-center">
                  <span className="absolute inset-y-0 w-px bg-border" />
                  <span
                    className={cn(
                      'relative size-2 rounded-full',
                      index === active
                        ? 'bg-brand ring-4 ring-brand/20'
                        : 'bg-muted-foreground/40 group-hover:bg-foreground',
                    )}
                  />
                </span>
                {short.format(date)}
                <span className="ml-auto text-xs tabular-nums text-muted-foreground">{count}</span>
              </a>
            </Fragment>
          );
        })}
      </div>
      <div className="flex items-center rounded-xl border border-border/40 bg-card shadow-sm lg:hidden">
        <button
          type="button"
          aria-label={t.newer}
          disabled={active === 0}
          onClick={() => jump(active - 1)}
          className="grid size-11 place-items-center disabled:opacity-30"
        >
          <ChevronUp className="size-4" />
        </button>
        <select
          aria-label={t.label}
          value={months[active].month}
          onChange={(event) => jump(event.currentTarget.selectedIndex)}
          className="h-11 min-w-0 flex-1 cursor-pointer bg-card text-center text-sm font-medium"
        >
          {months.map(({ month }) => (
            <option key={month} value={month}>
              {full.format(new Date(`${month}-01`))}
            </option>
          ))}
        </select>
        <button
          type="button"
          aria-label={t.older}
          disabled={active === months.length - 1}
          onClick={() => jump(active + 1)}
          className="grid size-11 place-items-center disabled:opacity-30"
        >
          <ChevronDown className="size-4" />
        </button>
      </div>
    </nav>
  );
}
