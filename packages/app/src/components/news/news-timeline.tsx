import { type CSSProperties, type RefObject, useLayoutEffect, useState } from 'react';

import { track } from '@/lib/analytics/analytics';
import { localeTag, type Locale } from '@/lib/i18n/i18n';
import { timelineIndex, type TimelineMonth } from '@/lib/news/news-calendar';
import {
  CLIENT_SEARCH_CHANGE_EVENT,
  notifyClientSearchChange,
} from '@/lib/routing/client-navigation';
import { cn } from '@/lib/shared/utils';

const targetRow = (id: string) => document.querySelector<HTMLElement>(`li[id="${id}"]`);

export function NewsTimeline({
  months,
  locale,
  fragment,
}: {
  months: TimelineMonth[];
  locale: Locale;
  fragment: RefObject<string | null>;
}) {
  const [currentIndex, setCurrent] = useState(0);
  const active = Math.min(currentIndex, months.length - 1);

  useLayoutEffect(() => {
    const targets = months.map(({ id }) => targetRow(id)).filter((row) => row !== null);
    const list = targets[0]?.parentElement;
    if (!list || targets.length !== months.length) return;

    // Cache row positions after reflow. Scrolling only compares the viewport to month starts.
    let starts: number[] = [];
    let frame = 0;
    let previous = -1;
    fragment.current ??= window.location.hash;
    let lastTop = window.scrollY;
    let margin = 0;
    const sync = () => {
      frame = 0;
      const top = window.scrollY;
      const max = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
      // Leaving the destination cancels the anchor, even if the URL still contains it.
      if (top < lastTop && top < max - 1) fragment.current = '';
      lastTop = top;
      const row =
        top >= max - 1 && fragment.current
          ? targetRow(CSS.escape(fragment.current.slice(1)))
          : null;
      const anchored = row?.parentElement === list && row.offsetParent !== null ? row : null;
      const published = anchored?.querySelector('time')?.dateTime.slice(0, 7);
      const selected = published ? months.findIndex(({ month }) => month === published) : -1;
      const index = timelineIndex(
        starts,
        top,
        max,
        selected,
        anchored ? anchored.getBoundingClientRect().top + top - margin : undefined,
      );
      if (previous !== index) {
        previous = index;
        setCurrent(index);
      }
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(sync);
    };
    const onNavigate = () => {
      lastTop = window.scrollY;
      onScroll();
    };
    const measure = () => {
      margin = parseFloat(getComputedStyle(targets[0]).scrollMarginTop);
      starts = targets.map((row) => row.getBoundingClientRect().top + window.scrollY - margin);
      cancelAnimationFrame(frame);
      sync();
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(list);
    observer.observe(document.body);
    window.addEventListener('resize', measure);
    window.addEventListener('scroll', onScroll, { passive: true });
    // A short filtered list can already be at the requested scroll position.
    window.addEventListener(CLIENT_SEARCH_CHANGE_EVENT, onNavigate);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
      window.removeEventListener('resize', measure);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener(CLIENT_SEARCH_CHANGE_EVENT, onNavigate);
    };
  }, [months, fragment]);

  if (months.length === 0) return null;
  const jump = (index: number) => {
    const { month, id } = months[index];
    const target = targetRow(id);
    if (!target) return;
    window.history.replaceState(window.history.state, '', `#${id}`);
    fragment.current = window.location.hash;
    notifyClientSearchChange(window.location.href);
    target.scrollIntoView({
      behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches
        ? 'instant'
        : 'smooth',
      block: 'start',
    });
    track('news_month_selected', { month });
  };
  const long = new Intl.DateTimeFormat(localeTag(locale), { month: 'long', timeZone: 'UTC' });
  const short = new Intl.DateTimeFormat(localeTag(locale), { month: 'short', timeZone: 'UTC' });
  const full = new Intl.DateTimeFormat(localeTag(locale), {
    year: 'numeric',
    month: 'long',
    timeZone: 'UTC',
  });
  // Keep one extra row on either edge for the entrance and exit transitions.
  const first = Math.max(0, active - 3);
  const center = Math.min(2, active);
  return (
    <nav
      aria-label={locale === 'zh' ? '动态时间轴' : 'News timeline'}
      data-testid="news-timeline"
      className="sticky top-14 z-20 h-14 min-w-0 self-start overflow-hidden rounded-xl border border-border/40 bg-card shadow-sm lg:top-[max(5rem,22dvh)] lg:h-[min(17.5rem,calc(100dvh-6rem))] lg:rounded-none lg:border-0 lg:bg-transparent lg:shadow-none"
    >
      {months.slice(first, active + 4).map(({ month, id, count }, offset) => {
        const index = first + offset;
        const distance = Math.abs(index - active);
        const current = distance === 0;
        const hidden = distance > 2;
        const date = new Date(`${month}-01`);
        return (
          <a
            key={month}
            href={`#${id}`}
            data-month={month}
            aria-label={full.format(date)}
            aria-current={current ? 'date' : undefined}
            inert={hidden}
            style={{ '--shift': `${(index - active + center) * 100}%` } as CSSProperties}
            onClick={(event) => {
              if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
              event.preventDefault();
              jump(index);
            }}
            className={cn(
              'group absolute top-0 left-0 flex h-full w-1/5 translate-x-(--shift) items-center justify-center px-0.5 py-1 focus-visible:outline-2 focus-visible:-outline-offset-2 lg:h-1/5 lg:w-full lg:translate-x-0 lg:translate-y-(--shift) lg:justify-start lg:gap-3 lg:px-2 lg:py-0',
              'motion-safe:transition-[translate,opacity] motion-safe:duration-300 motion-safe:ease-out',
              hidden ? 'pointer-events-none opacity-0' : 'opacity-100',
            )}
          >
            <span
              aria-hidden
              className="relative hidden h-full w-3 shrink-0 items-center justify-center lg:flex"
            >
              <span
                className={cn(
                  'absolute w-px bg-border',
                  index === 0 ? 'top-1/2' : 'top-0',
                  index === months.length - 1 ? 'bottom-1/2' : 'bottom-0',
                )}
              />
              <span
                className={cn(
                  'relative rounded-full transition-colors motion-reduce:transition-none',
                  current
                    ? 'size-3 border-2 border-background bg-brand ring-2 ring-brand/50'
                    : 'size-2 bg-muted-foreground/50 group-hover:bg-brand',
                )}
              />
            </span>
            <span
              className={cn(
                'flex h-full w-full flex-col items-center justify-center rounded-lg text-xs lg:h-auto lg:items-start lg:px-3 lg:py-1.5 lg:text-sm',
                current
                  ? 'bg-brand/10 font-semibold text-foreground'
                  : 'text-muted-foreground group-hover:bg-muted group-hover:text-foreground',
              )}
            >
              <span className="hidden lg:inline">{long.format(date)}</span>
              <span className="lg:hidden">{short.format(date)}</span>
              <span className="text-xs font-normal tabular-nums">{month.slice(0, 4)}</span>
            </span>
            <span className="absolute right-4 hidden text-xs tabular-nums text-muted-foreground lg:block">
              {count}
            </span>
          </a>
        );
      })}
    </nav>
  );
}
