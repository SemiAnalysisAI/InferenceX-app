// @test-environment jsdom

import { expect, it, vi } from 'bun:test';
import { act } from 'react';
import { createRoot } from 'react-dom/client';

import { registerAnalyticsClient } from '@/lib/analytics/analytics';
import { NewsCalendar } from './news-calendar';

it('tracks month changes and day picks, but not a swipe past the first month', () => {
  const capture = vi.fn();
  registerAnalyticsClient({ capture });
  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);
  try {
    act(() =>
      root.render(
        <NewsCalendar
          first="2025-12"
          last="2026-01"
          locale="en"
          byDate={{ '2025-12-07': [{ id: 'first', title: 'First', tag: 'feature' }] }}
          onSelectEntry={() => {}}
        />,
      ),
    );
    const calendar = container.querySelector('[data-testid="news-calendar"]')!;
    const swipeRight = () => {
      for (const [type, x] of [
        ['touchstart', 0],
        ['touchend', 100],
      ] as const) {
        const point = { clientX: x, clientY: 0 };
        const event = Object.assign(new Event(type, { bubbles: true, cancelable: true }), {
          touches: type === 'touchend' ? [] : [point],
          changedTouches: [point],
        });
        act(() => {
          calendar.dispatchEvent(event);
        });
      }
    };
    swipeRight();
    swipeRight();
    act(() => container.querySelector<HTMLElement>('[data-testid="news-calendar-next"]')!.click());
    act(() => container.querySelector<HTMLElement>('a[href="#first"]')!.click());
    expect(capture.mock.calls.filter(([name]) => name !== '$pageview')).toEqual([
      ['news_calendar_month_changed', { direction: 'previous', method: 'swipe' }],
      ['news_calendar_month_changed', { direction: 'next', method: 'button' }],
      ['news_calendar_day_selected', { date: '2025-12-07', entry_count: 1 }],
    ]);
  } finally {
    act(() => root.unmount());
    container.remove();
  }
});

it('includes the visible day in localized link names and keeps the first entry as the target', () => {
  const container = document.createElement('div');
  const root = createRoot(container);
  try {
    for (const [locale, label] of [
      ['en', 'December 7, 2026: 2 updates'],
      ['zh', '2026年12月7日：2 条更新'],
    ] as const) {
      act(() =>
        root.render(
          <NewsCalendar
            first="2026-12"
            last="2026-12"
            locale={locale}
            byDate={{
              '2026-12-07': [
                { id: 'first', title: 'First', tag: 'feature' },
                { id: 'second', title: 'Second', tag: 'results' },
              ],
            }}
            onSelectEntry={() => {}}
          />,
        ),
      );
      const day = container.querySelector('a[href="#first"]');
      expect(day?.textContent).toBe('7');
      expect(day?.getAttribute('aria-label')).toBe(label);
    }
  } finally {
    act(() => root.unmount());
  }
});

it('moves one month per swipe and ignores pinches, cancellations and scroll drift', () => {
  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);
  try {
    act(() =>
      root.render(
        <NewsCalendar
          first="2025-12"
          last="2026-01"
          locale="en"
          byDate={{}}
          onSelectEntry={() => {}}
        />,
      ),
    );
    const calendar = container.querySelector('[data-testid="news-calendar"]')!;
    expect(calendar.querySelectorAll('[aria-live="polite"]')).toHaveLength(1);
    const month = () => calendar.querySelector('[aria-live="polite"] h2')?.textContent;
    const touch = (type: string, x = 0, y = 0, count = 1) => {
      const point = { clientX: x, clientY: y };
      const event = Object.assign(new Event(type, { bubbles: true, cancelable: true }), {
        touches: type === 'touchend' ? [] : Array.from({ length: count }, () => point),
        changedTouches: [point],
      });
      act(() => {
        calendar.dispatchEvent(event);
      });
      return event.defaultPrevented;
    };
    touch('touchstart');
    expect(touch('touchend', 20)).toBe(false);
    touch('touchstart');
    touch('touchmove', 4, 40);
    expect(touch('touchend', 100, 45)).toBe(false);
    touch('touchstart');
    touch('touchstart', 20, 0, 2);
    touch('touchend', 90);
    touch('touchstart');
    touch('touchcancel');
    touch('touchend', 90);
    expect(month()).toBe('January 2026');
    touch('touchstart');
    expect(touch('touchend', 100, 5)).toBe(true);
    expect(month()).toBe('December 2025');
    touch('touchstart');
    touch('touchend', 100);
    expect(month()).toBe('December 2025');
    touch('touchstart', 100);
    touch('touchend', 10);
    expect(month()).toBe('January 2026');
  } finally {
    act(() => root.unmount());
    container.remove();
  }
});
