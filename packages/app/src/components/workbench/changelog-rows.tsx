'use client';

import { ArrowUpRight } from 'lucide-react';
import Link from 'next/link';

import { track } from '@/lib/analytics/analytics';
import { useLocale } from '@/lib/i18n/use-locale';
import type { WorkbenchNewsItem } from '@/lib/redesign/site-content';
import { cn } from '@/lib/shared/utils';

const STRINGS = {
  en: { open: 'Open comparison' },
  zh: { open: '打开对比' },
} as const;

/** Dated change rows: what moved, by how much, and a link to the exact comparison behind it. */
export function ChangelogRows({
  items,
  compact = false,
  className,
}: {
  items: readonly WorkbenchNewsItem[];
  compact?: boolean;
  className?: string;
}) {
  const locale = useLocale();
  const t = STRINGS[locale];
  return (
    <ol data-testid="wb-changelog" className={cn('wb-changelog divide-y', className)}>
      {items.map((item) => (
        <li
          key={item.id}
          className={cn(
            'wb-change grid items-baseline gap-x-3 gap-y-1 py-2.5',
            compact
              ? 'grid-cols-[4.5rem_minmax(0,1fr)]'
              : 'grid-cols-[5.5rem_minmax(0,1fr)] sm:grid-cols-[6.5rem_7rem_minmax(0,1fr)_auto]',
          )}
        >
          <time dateTime={item.date} className="wb-muted font-mono text-xs tabular-nums">
            {compact ? item.date.slice(5) : item.date}
          </time>
          {!compact && <span className="wb-tag hidden truncate text-xs sm:block">{item.tag}</span>}
          <div className="min-w-0">
            <Link
              href={item.href}
              prefetch={false}
              className="wb-change-title text-sm leading-snug font-medium hover:underline"
              onClick={() =>
                track('redesign_change_clicked', { news_id: item.id, target: 'story' })
              }
            >
              {item.delta && <span className="wb-delta mr-2 font-mono text-xs">{item.delta}</span>}
              {item.title}
            </Link>
            {compact && item.evidenceHref && (
              <Link
                href={item.evidenceHref}
                prefetch={false}
                className="wb-link mt-0.5 flex items-center gap-1 text-xs"
                onClick={() =>
                  track('redesign_change_clicked', { news_id: item.id, target: 'comparison' })
                }
              >
                {t.open} <ArrowUpRight className="size-3" aria-hidden />
              </Link>
            )}
          </div>
          {!compact && (
            <div className="col-start-2 flex gap-3 text-xs sm:col-start-auto sm:justify-end">
              {item.evidenceHref && (
                <Link
                  href={item.evidenceHref}
                  prefetch={false}
                  className="wb-link flex items-center gap-1 whitespace-nowrap"
                  onClick={() =>
                    track('redesign_change_clicked', { news_id: item.id, target: 'comparison' })
                  }
                >
                  {t.open} <ArrowUpRight className="size-3" aria-hidden />
                </Link>
              )}
            </div>
          )}
        </li>
      ))}
    </ol>
  );
}
