'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Maximize2 } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { InfoHelp } from '@/components/ui/option-info';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { track } from '@/lib/analytics/analytics';
import { useDialogCloseTracking } from '@/lib/analytics/use-dialog-close-tracking';
import { useLocale } from '@/lib/i18n/use-locale';

import { CHART_SIZES } from './chart-shared';
import { TraceChartTitle } from './chart-hover';
import {
  SeriesControls,
  useSeriesControls,
} from '@/components/agentic-workload-explorer/series-legend';

export function ExpandableChart({
  title,
  help,
  noteHelp,
  note,
  render,
  controls,
  testId,
}: {
  title: string;
  help?: string;
  noteHelp?: string;
  note?: string;
  render: (size: { width: number; height: number }) => ReactNode;
  controls?: ReactNode;
  testId?: string;
}) {
  const [open, setOpen] = useState(false);
  const seriesControls = useSeriesControls();
  useDialogCloseTracking(open, 'agentic_chart_closed', { title });
  const locale = useLocale();
  const sectionRef = useRef<HTMLElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const [inlineWidth, setInlineWidth] = useState<number>(CHART_SIZES.inline.width);
  useEffect(() => {
    const section = sectionRef.current;
    if (!section || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(([entry]) => {
      const width = Math.round(entry?.contentRect.width ?? 0);
      if (width > 0) setInlineWidth(Math.min(width, CHART_SIZES.inline.width));
    });
    observer.observe(section);
    return () => observer.disconnect();
  }, []);

  const info = help && (
    <InfoHelp
      label={title}
      value={testId ?? title}
      align="start"
      analyticsEvent="selector_help_opened"
    >
      {help}
    </InfoHelp>
  );
  const caption = note && (
    <div className="mb-2 flex items-start gap-1 text-xs text-muted-foreground">
      <p>{note}</p>
      {noteHelp && (
        <InfoHelp
          label={note}
          value={`${testId ?? title}-note`}
          align="start"
          analyticsEvent="selector_help_opened"
        >
          {noteHelp}
        </InfoHelp>
      )}
    </div>
  );
  const chart = (
    <section ref={sectionRef} className="min-w-0" data-testid={testId}>
      <div className="mb-3 flex min-h-8 flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 items-start gap-1">
          <h2 className="min-w-0 text-sm font-medium text-foreground">{title}</h2>
          {info}
        </div>
        <div className="ml-auto flex items-center gap-2">
          {controls}
          <Button
            ref={triggerRef}
            type="button"
            variant="ghost"
            size="icon-xs"
            aria-label={locale === 'zh' ? '展开图表' : 'Expand chart'}
            onClick={() => {
              track('agentic_chart_expanded', { title });
              setOpen(true);
            }}
            className="text-muted-foreground hover:text-foreground"
          >
            <Maximize2 />
          </Button>
        </div>
      </div>
      {caption}
      <TraceChartTitle.Provider value={title}>
        {render({ width: inlineWidth, height: CHART_SIZES.inline.height })}
      </TraceChartTitle.Provider>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            triggerRef.current?.focus();
          }}
          className="max-w-[min(96vw,1400px)] w-[min(96vw,1400px)] max-h-[90vh] overflow-auto"
          onEscapeKeyDown={(event) => {
            // Dismiss the focused plot's tooltip before closing the expanded chart.
            if (
              event.target instanceof Element &&
              event.target === document.activeElement &&
              event.target.matches('rect[role="slider"][aria-describedby]')
            )
              event.preventDefault();
          }}
        >
          <DialogHeader>
            <div className="flex items-center justify-between gap-3 pr-8">
              <div className="flex min-w-0 items-start gap-1">
                <DialogTitle>{title}</DialogTitle>
                {info}
              </div>
              {controls}
            </div>
            {caption}
          </DialogHeader>
          <TraceChartTitle.Provider
            value={locale === 'zh' ? `${title}（已展开）` : `${title} (expanded)`}
          >
            <div className="w-full">{render(CHART_SIZES.expanded)}</div>
          </TraceChartTitle.Provider>
        </DialogContent>
      </Dialog>
    </section>
  );
  return <SeriesControls.Provider value={seriesControls}>{chart}</SeriesControls.Provider>;
}
