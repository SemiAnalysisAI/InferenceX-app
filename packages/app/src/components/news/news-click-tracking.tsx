'use client';

import type { ComponentProps } from 'react';

import { track } from '@/lib/analytics/analytics';
import { placementFor } from '@/lib/analytics/placement';

/**
 * One click listener for the server-rendered news links inside it. A link names its event in
 * `data-news-event`, and the nearest `data-news-entry` supplies `entry_id`.
 */
export function NewsClickTracking({
  as: Tag = 'div',
  ...props
}: ComponentProps<'div'> & { as?: 'div' | 'main' }) {
  return (
    <Tag
      {...props}
      onClick={(event) => {
        if (!(event.target instanceof Element)) return;
        const link = event.target.closest<HTMLElement>('[data-news-event]');
        const name = link?.dataset.newsEvent;
        if (!link || !name) return;
        track(name, {
          entry_id: link.closest<HTMLElement>('[data-news-entry]')?.dataset.newsEntry,
          placement: placementFor(link),
        });
      }}
    />
  );
}
