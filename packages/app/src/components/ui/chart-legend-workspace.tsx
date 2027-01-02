'use client';

import { ChevronDown, PanelRightClose, PanelRightOpen, RotateCcw, X } from 'lucide-react';
import { useId, useRef, useState, type ReactNode } from 'react';

import { useMediaQuery } from '@/hooks/useMediaQuery';
import { track } from '@/lib/analytics/analytics';
import { useLocale } from '@/lib/i18n/use-locale';
import { NUDGE_SLOTS, useInlineNudge } from '@/lib/nudges/inline-slot';
import { cn } from '@/lib/shared/utils';

import { Button } from './button';
import type { ChartLegendProps, CommonLegendItemProps } from './chart-legend';
import styles from './chart-legend-workspace.module.css';
import { InlineNotice } from './inline-notice';
import { InfoHelp } from './option-info';

export const SERIES_PREVIEW_SIZE = 3;

const STRINGS = {
  en: {
    series: 'Series',
    visible: (count: number, total: number) => `${count} of ${total} shown`,
    isolate: 'Select a series to isolate it',
    highlight: 'Select a series to highlight it',
    dismiss: 'Dismiss',
    system: 'Accelerator',
    points: 'Points',
    pointHelp:
      'Select a count to inspect the measurements for that series. The count matches the rows in its table, including any filters you applied.',
    shown: (count: number, total: number) => `${count} of ${total} series visible`,
    showAll: (total: number) => `View all ${total} series`,
    fewer: 'Show fewer series',
    reset: 'Reset filter',
    hide: 'Hide legend',
    show: 'Show legend',
    display: 'Display',
    enabled: (count: number) => `${count} enabled`,
  },
  zh: {
    series: '数据系列',
    visible: (count: number, total: number) => `已显示 ${count}/${total}`,
    isolate: '选择一个系列即可单独查看',
    highlight: '选择一个系列即可高亮显示',
    dismiss: '关闭',
    system: '加速器',
    points: '数据点',
    pointHelp: '选择数字可查看对应系列的测量结果。数字表示应用当前筛选条件后，数据表中显示的行数。',
    shown: (count: number, total: number) => `已显示 ${count} 个系列，共 ${total} 个`,
    showAll: (total: number) => `查看全部 ${total} 个系列`,
    fewer: '收起系列列表',
    reset: '重置筛选',
    hide: '隐藏图例',
    show: '显示图例',
    display: '显示设置',
    enabled: (count: number) => `已开启 ${count} 项`,
  },
} as const;

function SeriesGuide({ showPoints, neon }: { showPoints: boolean; neon: boolean }) {
  const locale = useLocale();
  const t = STRINGS[locale];
  const entry = useInlineNudge(NUDGE_SLOTS.inferenceLegend);
  const hint = entry?.def.id === 'filter-hint' ? entry : null;
  const content = entry?.def.content;
  const guidance = neon ? t.highlight : t.isolate;
  return (
    <>
      {entry && !hint && content && (
        <InlineNotice
          icon={content.icon}
          testId={content.testId}
          title={locale === 'zh' && content.titleZh ? content.titleZh : content.title}
          description={
            locale === 'zh' && content.descriptionZh ? content.descriptionZh : content.description
          }
          action={
            content.action && {
              label:
                locale === 'zh' && content.action.labelZh
                  ? content.action.labelZh
                  : content.action.label,
              icon: content.action.icon,
              onClick: entry.onAction,
            }
          }
          onDismiss={entry.onDismiss}
        />
      )}
      {(hint || showPoints) && (
        <div className="no-export flex shrink-0 items-center justify-between text-xs text-muted-foreground">
          {hint ? (
            <div data-testid={hint.def.content.testId} role="status" className="flex items-center">
              {guidance}
              <Button
                type="button"
                variant="ghost"
                size="icon-xs"
                className="max-lg:size-11"
                aria-label={t.dismiss}
                onClick={() => {
                  track('toast_dismissed', { title: guidance });
                  hint.onDismiss();
                }}
              >
                <X className="size-3.5" aria-hidden="true" />
              </Button>
            </div>
          ) : (
            <span className="py-2">{t.system}</span>
          )}
          {showPoints && (
            <div className="ml-auto flex shrink-0 items-center">
              <InfoHelp
                label={t.points}
                value="inference_legend_points"
                triggerTestId="legend-measurements-help"
                triggerClassName="size-11 my-0 lg:size-8"
              >
                {t.pointHelp}
              </InfoHelp>
              <span className="w-11 text-center">{t.points}</span>
            </div>
          )}
        </div>
      )}
    </>
  );
}

type WorkspaceLegendProps = Pick<
  ChartLegendProps,
  'actions' | 'reset' | 'switches' | 'busy' | 'collapsible'
> & {
  expanded: boolean;
  onToggle: () => void;
  series: CommonLegendItemProps[];
  display: ReactNode;
  children: ReactNode;
};

export function WorkspaceLegend({
  expanded,
  onToggle,
  collapsible,
  series,
  actions,
  reset,
  switches,
  busy,
  display,
  children,
}: WorkspaceLegendProps) {
  const t = STRINGS[useLocale()];
  const besidePlot = useMediaQuery('(min-width: 64rem)');
  const [allSeries, setAllSeries] = useState(false);
  const [displayChoice, setDisplayChoice] = useState<boolean>();
  const displayOpen = displayChoice ?? besidePlot;
  const seriesId = useId();
  const displayId = useId();
  const list = useRef<HTMLDivElement>(null);
  const active = series.filter((item) => item.isActive).length;
  const enabled = switches?.filter((option) => option.checked) ?? [];
  const LegendIcon = expanded ? PanelRightClose : PanelRightOpen;
  const toggle = collapsible && (
    <Button
      key="legend"
      type="button"
      variant="ghost"
      size="icon-xs"
      data-testid={expanded ? 'legend-close-button' : 'legend-open-button'}
      onClick={onToggle}
      aria-expanded={expanded}
      aria-label={expanded ? t.hide : t.show}
      title={expanded ? t.hide : t.show}
      className={cn('text-muted-foreground max-lg:size-11', !expanded && 'max-lg:w-full')}
    >
      <LegendIcon className="size-4 max-lg:hidden" aria-hidden="true" />
      {!expanded && <span className="lg:hidden">{t.show}</span>}
      <ChevronDown
        className={cn('size-4 lg:hidden', expanded && 'rotate-180')}
        aria-hidden="true"
      />
    </Button>
  );

  // Keep the same keyed button in its toolbar so collapsing the whole legend preserves focus.
  if (!expanded) {
    return (
      <div className="no-export" inert={busy} aria-busy={busy || undefined}>
        <div data-testid="legend-toolbar">{toggle}</div>
      </div>
    );
  }

  return (
    <div
      data-testid="chart-legend"
      className={cn('legend-container sidebar-legend text-sm', styles.panel)}
      aria-busy={busy || undefined}
      inert={busy}
    >
      <div
        className="no-export flex shrink-0 flex-wrap items-center gap-x-2"
        data-testid="legend-toolbar"
      >
        <div className="mr-auto flex items-baseline gap-2">
          <span className="text-base font-semibold">{t.series}</span>
          <span className="text-xs text-muted-foreground tabular-nums" aria-live="polite">
            <span className="sr-only">{t.shown(active, series.length)}</span>
            <span aria-hidden="true">{t.visible(active, series.length)}</span>
          </span>
        </div>
        {actions?.map((action) => (
          <Button
            key={action.id}
            type="button"
            variant="link"
            size="sm"
            data-testid={action.id}
            className="gap-1.5 px-0 has-[>svg]:px-0 max-lg:h-11"
            onClick={action.onClick}
          >
            {action.label}
          </Button>
        ))}
        {toggle}
      </div>
      <div
        id={seriesId}
        ref={list}
        className={cn(styles.list, 'custom-scrollbar')}
        data-preview={!allSeries && !besidePlot ? '' : undefined}
      >
        <div className="no-export z-10 border-b border-border bg-background lg:sticky lg:top-0">
          <SeriesGuide
            showPoints={series.some((item) => item.pointCount !== undefined)}
            neon={series.some((item) => item.neonSelected !== undefined)}
          />
        </div>
        {children}
      </div>
      <div className="no-export flex shrink-0 flex-wrap items-center justify-between gap-x-3">
        {!besidePlot && series.length > SERIES_PREVIEW_SIZE && (
          <Button
            type="button"
            variant="link"
            size="sm"
            className="h-11 gap-1.5 px-1 has-[>svg]:px-1"
            data-testid="legend-series-toggle"
            aria-controls={seriesId}
            aria-expanded={allSeries}
            onClick={(event) => {
              const next = !allSeries;
              const button = event.currentTarget;
              setAllSeries(next);
              track('inference_legend_series_expanded', { enabled: next });
              if (next && event.detail === 0) {
                // The button follows the list. Continue keyboard navigation at the first new row.
                requestAnimationFrame(() => {
                  list.current
                    ?.querySelector<HTMLInputElement>('[data-series-tail] input')
                    ?.focus();
                });
              } else if (!next) {
                // Closing a long list can move the button above the viewport.
                requestAnimationFrame(() => button.scrollIntoView({ block: 'nearest' }));
              }
            }}
          >
            {allSeries ? t.fewer : t.showAll(series.length)}
            <ChevronDown className={cn('size-4', allSeries && 'rotate-180')} aria-hidden="true" />
          </Button>
        )}
        {reset && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="my-1 mr-1 ml-auto gap-1.5 rounded-lg px-3 text-muted-foreground hover:text-foreground disabled:hidden max-lg:h-11"
            data-testid={reset.id}
            disabled={reset.disabled}
            onClick={reset.onClick}
          >
            <RotateCcw className="size-3.5" aria-hidden="true" />
            {reset.label ?? t.reset}
          </Button>
        )}
      </div>
      {display && (
        <div
          data-testid="legend-display-controls"
          className="no-export shrink-0 border-t border-border"
        >
          <button
            type="button"
            className="flex min-h-12 w-full cursor-pointer items-center gap-2 rounded-md text-left lg:min-h-10"
            data-testid="legend-display-toggle"
            aria-controls={displayId}
            aria-expanded={displayOpen}
            onClick={() => {
              setDisplayChoice(!displayOpen);
              track('inference_legend_display_expanded', { enabled: !displayOpen });
            }}
          >
            <span className="mr-auto text-base font-semibold">{t.display}</span>
            <span className="text-muted-foreground tabular-nums">
              {!displayOpen && enabled.length > 0
                ? enabled[0].label + (enabled.length > 1 ? ` +${enabled.length - 1}` : '')
                : t.enabled(enabled.length)}
            </span>
            <ChevronDown
              className={cn('size-4 shrink-0', displayOpen && 'rotate-180')}
              aria-hidden="true"
            />
          </button>
          <div id={displayId} hidden={!displayOpen}>
            {display}
          </div>
        </div>
      )}
    </div>
  );
}
