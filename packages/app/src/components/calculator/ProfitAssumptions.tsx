import { ChevronDown, SlidersHorizontal } from 'lucide-react';
import { useEffect, useId, useState, type ReactNode, type RefObject } from 'react';

import { Button } from '@/components/ui/button';
import { track } from '@/lib/analytics/analytics';
import type { Locale } from '@/lib/i18n/i18n';
import { cn } from '@/lib/shared/utils';

const STRINGS = {
  en: {
    edit: 'Edit assumptions',
    close: 'Close assumptions',
    result: 'View estimate',
    changed: (count: number) => `${count} changed`,
  },
  zh: {
    edit: '修改估算假设',
    close: '收起估算假设',
    result: '查看估算结果',
    changed: (count: number) => `已更改 ${count} 项`,
  },
} as const;

export function ProfitAssumptions({
  locale,
  costTier,
  priceSource,
  changed,
  estimate,
  summaryRef,
  children,
}: {
  locale: Locale;
  costTier: string;
  priceSource: string;
  changed: number;
  estimate?: string;
  summaryRef: RefObject<HTMLElement | null>;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [above, setAbove] = useState(false);
  const contentId = useId();
  const t = STRINGS[locale];
  // While editing a long set of rates, carry the result in the disclosure
  // only after the full estimate has scrolled out of view.
  useEffect(() => {
    const summary = summaryRef.current;
    if (!open || !summary || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(([entry]) => {
      if (entry) setAbove(!entry.isIntersecting && entry.boundingClientRect.bottom <= 0);
    });
    observer.observe(summary);
    return () => observer.disconnect();
  }, [open, summaryRef]);
  const showEstimate = open && above && estimate;
  const toggle = () => {
    setAbove(false);
    setOpen(!open);
    track('selector_secondary_controls_toggled', {
      section: 'profit-secondary-controls',
      enabled: !open,
    });
  };
  const viewEstimate = () => {
    toggle();
    summaryRef.current?.focus({ preventScroll: true });
    summaryRef.current?.scrollIntoView({ block: 'center' });
    track('profit_estimate_viewed');
  };
  return (
    <div className="min-w-0 lg:contents" data-testid="profit-secondary-controls">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={contentId}
        onClick={showEstimate ? viewEstimate : toggle}
        className={cn(
          'flex min-h-11 w-full items-center gap-3 border-t pt-3 text-left text-sm hover:text-brand focus-visible:outline-2 focus-visible:outline-ring lg:min-h-16 lg:self-center lg:border-t-0 lg:border-l lg:pt-0 lg:pl-5 lg:hover:bg-muted',
          open &&
            'max-lg:sticky max-lg:top-14 max-lg:z-10 max-lg:border-b max-lg:bg-background max-lg:pb-3',
        )}
      >
        <SlidersHorizontal aria-hidden="true" className="size-4 shrink-0 text-brand" />
        <span className="min-w-0 flex-1">
          <span className="font-semibold text-brand">
            {showEstimate ? t.result : open ? t.close : t.edit}
          </span>
          {changed > 0 && (
            <span className="ml-2 text-xs text-muted-foreground">{t.changed(changed)}</span>
          )}
          {showEstimate ? (
            <span
              data-testid="profit-sticky-estimate"
              className="block text-base font-semibold tabular-nums [overflow-wrap:anywhere]"
            >
              {estimate}
            </span>
          ) : (
            <span className="mt-0.5 block text-xs text-muted-foreground">
              {costTier} · {priceSource}
            </span>
          )}
        </span>
        <ChevronDown
          aria-hidden="true"
          className={cn('size-4 shrink-0 text-brand', open && 'rotate-180')}
        />
      </button>
      <div
        id={contentId}
        className={cn(
          'col-span-full min-w-0 flex-col gap-5 pt-4 max-lg:[&_:focus]:scroll-mt-36 lg:border-t lg:pt-5',
          open ? 'flex' : 'hidden',
        )}
      >
        {children}
        <Button type="button" variant="brand" className="md:self-end" onClick={viewEstimate}>
          {t.result}
        </Button>
      </div>
    </div>
  );
}
