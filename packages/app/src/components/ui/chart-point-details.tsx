'use client';

import { Ellipsis, X } from 'lucide-react';
import type * as React from 'react';
import { useEffect, useRef } from 'react';

import { Button } from '@/components/ui/button';
import { Popover, PopoverTrigger, PopoverContent } from '@/components/ui/popover';
import { track } from '@/lib/analytics/analytics';
import { useIsMobileViewport } from '@/hooks/useMediaQuery';
import { useLocale } from '@/lib/i18n/use-locale';
import { cn } from '@/lib/shared/utils';

const STRINGS = {
  en: { title: 'Point Details', close: 'Close point details', more: 'More actions' },
  zh: { title: '数据点详情', close: '关闭数据点详情', more: '更多操作' },
} as const;

const STRIP_VALUE_MAX = 8;
const STRIP_LABEL_MAX = 14;

export interface ChartPointDetailsMetric {
  value: string;
  label: string;
  exact?: string;
}

export interface ChartPointDetailsRow {
  label: string;
  value: string;
  wide?: boolean;
}

export interface ChartPointDetailsLink<A extends string = string> {
  action: A;
  label: string;
  href?: string;
  external?: boolean;
  secondary?: boolean;
}

export interface ChartPointDetailsProps<A extends string = string> {
  className?: string;
  /** Identifies a point when its metrics are rendered as custom children. */
  pointKey?: string;
  title: string;
  subtitle?: string;
  color?: string;
  date?: string;
  warning?: string;
  metrics: readonly ChartPointDetailsMetric[];
  rows?: readonly ChartPointDetailsRow[];
  links?: readonly ChartPointDetailsLink<A>[];
  onClose: () => void;
  onAction?: (action: A, event: React.MouseEvent<HTMLElement>) => void;
  /** Leads the details, so it shows in full above them when the panel opens. */
  media?: React.ReactNode;
  children?: React.ReactNode;
}

export function ChartPointDetails<A extends string = string>({
  className,
  pointKey,
  title,
  subtitle,
  color,
  date,
  warning,
  metrics,
  rows = [],
  links = [],
  onClose,
  onAction,
  media,
  children,
}: ChartPointDetailsProps<A>) {
  const t = STRINGS[useLocale()];
  const ref = useRef<HTMLElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const mobile = useIsMobileViewport();
  // Callers often rebuild the arrays on hover. Only new values should reset a reader's scroll.
  const mobilePoint = mobile ? (pointKey ?? JSON.stringify([metrics, rows])) : undefined;

  useEffect(() => {
    const panel = ref.current;
    const body = bodyRef.current;
    if (!panel || !body) return;
    if (mobile) body.scrollTop = 0;
    const { top, bottom } = panel.getBoundingClientRect();
    if (bottom > 0 && top < window.innerHeight) {
      if (!mobile) return;
      // A sliver of the header below the plot isn't enough to read a pinned point.
      const first =
        body.querySelector('tr[aria-current]') ??
        body.querySelector(':is(.pinned-metrics, dl) > div');
      const visibleThrough = first?.getBoundingClientRect().bottom ?? bottom;
      const dockedToast =
        Number.parseFloat(getComputedStyle(document.documentElement).scrollPaddingBottom) || 0;
      if (top >= 0 && visibleThrough <= window.innerHeight - dockedToast) return;
    }
    panel.scrollIntoView?.({ block: 'nearest' });
  }, [title, subtitle, date, mobile, mobilePoint]);

  const externalLinks = links.filter((link) => link.external && link.href);
  const actions = links.filter((link) => !externalLinks.includes(link));
  const secondary = links.filter((link) => link.secondary);
  const renderLink = (link: ChartPointDetailsLink<A>) => {
    const external = externalLinks.includes(link);
    return (
      <Button
        key={link.action}
        asChild={Boolean(link.href)}
        type={link.href ? undefined : 'button'}
        variant={link.secondary ? 'ghost' : 'outline'}
        size={link.secondary ? 'sm' : '2xs'}
        data-action={link.action}
        onClick={(event: React.MouseEvent<HTMLElement>) => onAction?.(link.action, event)}
      >
        {link.href ? (
          <a
            href={link.href}
            target={external ? '_blank' : undefined}
            rel={external ? 'noopener noreferrer' : undefined}
          >
            {link.label}
          </a>
        ) : (
          link.label
        )}
      </Button>
    );
  };
  const facts = rows.filter(
    (row) =>
      !row.wide && row.value.length <= STRIP_VALUE_MAX && row.label.length <= STRIP_LABEL_MAX,
  );
  const strip = facts.length > 1 ? facts : [];
  const lines = rows.filter((row) => !strip.includes(row));

  return (
    <section
      ref={ref}
      data-testid="point-details-panel"
      aria-label={t.title}
      className={cn(
        'flex min-h-0 w-full scroll-mt-20 flex-col overflow-hidden rounded-lg border border-border/30 bg-background p-2 text-xs leading-5',
        className,
      )}
    >
      {/* The header and action row stay fixed; only the details between them scroll. */}
      <div className="shrink-0">
        {warning && <p className="mb-1 font-semibold text-destructive">{warning}</p>}
        <div className="flex items-start gap-1.5">
          {color && (
            <span
              aria-hidden
              className="mt-1.5 size-2 shrink-0 rounded-full"
              style={{ backgroundColor: color }}
            />
          )}
          <div className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-2">
            <p data-slot="point-details-title" className="text-sm font-semibold text-foreground">
              {title}
              {subtitle && (
                <>
                  {' '}
                  <span className="font-normal text-muted-foreground">{subtitle}</span>
                </>
              )}
            </p>
            {date && <p className="tabular-nums text-muted-foreground">{date}</p>}
          </div>
          <Button
            type="button"
            variant="ghost"
            size="icon-2xs"
            data-testid="point-details-close"
            aria-label={t.close}
            className="-mr-1 -mt-1 shrink-0 text-muted-foreground max-md:size-11"
            onClick={onClose}
          >
            <X />
          </Button>
        </div>
      </div>
      <div
        ref={bodyRef}
        data-slot="point-details-body"
        className="-mx-2 min-h-0 flex-1 overflow-y-auto overscroll-contain px-2 [scrollbar-width:thin]"
      >
        {media && <div className="mt-1.5">{media}</div>}
        {(metrics.length > 0 || rows.length > 0) && (
          <div className="inferencex-pinned-tooltip">
            {metrics.length > 0 && (
              <dl className="pinned-metrics">
                {metrics.map((metric) => (
                  <div key={metric.label}>
                    <dt className="pinned-metric-label">{metric.label}</dt>
                    <dd className="pinned-metric-value">{metric.value}</dd>
                    {metric.exact && metric.exact !== metric.value && (
                      <dd className="pinned-exact">{metric.exact}</dd>
                    )}
                  </div>
                ))}
              </dl>
            )}
            {strip.length > 0 && (
              <dl className="pinned-strip">
                {strip.map((row, index) => (
                  <div key={`${row.label}-${index}`}>
                    <dt>{row.label}</dt>
                    <dd>{row.value}</dd>
                  </div>
                ))}
              </dl>
            )}
            {lines.length > 0 && (
              <dl
                className={cn(
                  'pinned-lines',
                  (metrics.length > 0 || strip.length > 0) && 'pinned-section',
                )}
              >
                {lines.map((row, index) => (
                  <div
                    key={`${row.label}-${index}`}
                    className={cn('tooltip-line', row.wide && 'pinned-line-wide')}
                  >
                    <dt>{row.label}</dt>
                    <dd>{row.value}</dd>
                  </div>
                ))}
              </dl>
            )}
          </div>
        )}
        {children}
      </div>
      {links.length > 0 && (
        <div
          data-slot="point-details-actions"
          className="mt-1.5 flex shrink-0 flex-wrap gap-1 border-t border-border/50 pt-1.5"
        >
          {[...externalLinks, ...actions].filter((link) => !link.secondary).map(renderLink)}
          {secondary.length > 0 && (
            <Popover onOpenChange={(open) => track('point_actions_toggled', { enabled: open })}>
              <PopoverTrigger asChild>
                <Button
                  variant="outline"
                  size="icon-2xs"
                  aria-label={t.more}
                  className="max-md:size-11"
                >
                  <Ellipsis aria-hidden />
                </Button>
              </PopoverTrigger>
              <PopoverContent align="end" collisionPadding={8} className="grid w-44 p-1">
                {secondary.map(renderLink)}
              </PopoverContent>
            </Popover>
          )}
        </div>
      )}
    </section>
  );
}
