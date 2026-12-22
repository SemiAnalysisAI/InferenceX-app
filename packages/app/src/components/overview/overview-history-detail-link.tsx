'use client';

import { ChartSpline } from 'lucide-react';
import type { ReactNode } from 'react';

import { track } from '@/lib/analytics/analytics';

/**
 * Wraps a cell's change badge in a link to the then-vs-now curves behind it, so the change and
 * its evidence are one control instead of a separate text link under every cell.
 */
export function OverviewHistoryDetailLink({
  href,
  model,
  hardware,
  ariaLabel,
  title,
  className = '',
  children,
}: {
  href: string;
  model: string;
  hardware: string;
  ariaLabel: string;
  title: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <a
      data-testid="overview-history-detail-link"
      href={href}
      aria-label={ariaLabel}
      title={title}
      className={`group relative inline-flex w-fit items-center gap-0.5 rounded-sm underline decoration-dotted decoration-current/50 underline-offset-4 transition-colors after:absolute after:inset-x-0 after:-inset-y-3 after:content-[''] hover:bg-foreground/5 hover:decoration-solid focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring xl:after:-inset-y-1.5 ${className}`}
      onClick={() => track('overview_history_detail_clicked', { model, gpu: hardware })}
    >
      {children}
      <ChartSpline
        aria-hidden="true"
        className="size-3 shrink-0 opacity-60 transition-opacity group-hover:opacity-100 motion-reduce:transition-none"
      />
    </a>
  );
}
