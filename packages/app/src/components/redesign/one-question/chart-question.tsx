'use client';

import * as DialogPrimitive from '@radix-ui/react-dialog';
import {
  ArrowUpRight,
  Check,
  Download,
  Link2,
  Quote,
  Settings2,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { type ReactNode, useCallback, useEffect, useRef, useState } from 'react';

import {
  useInferenceActions,
  useInferenceData,
  useInferenceFilters,
} from '@/components/inference/InferenceContext';
import ChartControls from '@/components/inference/ui/ChartControls';
import { useIsMobileViewport } from '@/hooks/useMediaQuery';
import { track } from '@/lib/analytics/analytics';
import { metricChartTitle, metricLabel } from '@/lib/charts/chart-utils';
import { localePath, type Locale } from '@/lib/i18n/i18n';
import { useLocale } from '@/lib/i18n/use-locale';
import { formatQuestionNumber, leadRatio } from '@/lib/redesign/question';
import { inferenceModelPath, inferenceModelSlugForModel } from '@/lib/routing/inference-model-slug';
import { buildShareUrl, DEFAULT_Y_AXIS_METRIC } from '@/lib/routing/url-state';
import { cn, updateRepoUrl } from '@/lib/shared/utils';

import { useQuestion, type QuestionState } from './question-context';
import { formatDay, OQ, QUESTION_METRICS } from './strings';

function metricValue(question: QuestionState, value: number, locale: Locale): string {
  return `${question.metric?.prefix ?? ''}${formatQuestionNumber(value, locale)}`;
}

/** What the number counts: the tab's short unit, or the chart's own label for any other metric. */
function metricUnit(question: QuestionState, locale: Locale): string {
  if (question.metric) return question.metric.unit[locale];
  return question.graph
    ? metricLabel(question.graph.chartDefinition, question.metricKey, locale)
    : '';
}

/** The stated result: one sentence, every number computed from the series the chart plots. */
export function QuestionHeadline({
  as: Tag = 'h1',
  className,
}: {
  as?: 'h1' | 'h2';
  className?: string;
}) {
  const question = useQuestion();
  const locale = useLocale();
  if (!question) return null;
  const t = OQ[locale];
  const { featured, answer, metric, modelLabel } = question;
  if (!featured) {
    return (
      <Tag
        className={cn('oq-headline', className)}
        data-testid="question-headline"
        data-state={question.loading ? 'loading' : 'empty'}
      >
        {question.loading ? t.loading : t.noData}
      </Tag>
    );
  }
  const [leader, runnerUp] = answer.chips;
  const rank = answer.chips.indexOf(featured) + 1;
  const ratio = rank === 1 ? leadRatio(leader, runnerUp, answer.direction) : null;
  const value = metricValue(question, featured.best, locale);
  const unit = metricUnit(question, locale);
  const hardware = (
    <>
      <b className="oq-featured">{question.label(featured.hwKey)}</b>
      {question.previewKeys.has(featured.hwKey) && (
        <>
          {' '}
          <span className="oq-preview-mark" data-testid="question-preview-mark">
            {t.preview}
          </span>
        </>
      )}
    </>
  );
  const number = <b className="oq-num">{value}</b>;
  const times = ratio === null ? null : <b className="oq-num">{ratio.toFixed(2)}x</b>;
  const zh = locale === 'zh';

  let tail: ReactNode = zh ? '。' : '.';
  if (rank > 1) {
    tail = zh ? (
      <>
        ，{t.ranked(rank, answer.chips.length)}。第一名 {question.label(leader.hwKey)} 为{' '}
        <b className="oq-num">{metricValue(question, leader.best, locale)}</b>。
      </>
    ) : (
      <>
        , {t.ranked(rank, answer.chips.length)}. {question.label(leader.hwKey)} leads at{' '}
        <b className="oq-num">{metricValue(question, leader.best, locale)}</b>.
      </>
    );
  } else if (times && runnerUp) {
    const next = question.label(runnerUp.hwKey);
    tail =
      answer.direction === 'lower' ? (
        zh ? (
          <>
            。第二名 {next} 的成本是它的 {times.props.children.replace('x', '')} 倍。
          </>
        ) : (
          <>
            . The next chip, {next}, costs {times} as much.
          </>
        )
      ) : zh ? (
        <>
          ，是第二名 {next} 的 <b className="oq-num">{ratio?.toFixed(2)}</b> 倍。
        </>
      ) : (
        <>
          , {times} the next chip, {next}.
        </>
      );
  }

  return (
    <Tag
      className={cn('oq-headline', className)}
      data-testid="question-headline"
      data-state="ready"
    >
      {zh ? (
        <>
          在 <b>{modelLabel}</b> 上，{hardware} {metric ? metric.verb.zh : `${unit} 领先，数值为`}{' '}
          {number} {metric ? unit : ''}
          {tail}
        </>
      ) : metric ? (
        <>
          On <b>{modelLabel}</b>, {hardware} {metric.verb.en} {number} {unit}
          {tail}
        </>
      ) : (
        <>
          On <b>{modelLabel}</b>, {hardware} leads on {unit} at {number}
          {tail}
        </>
      )}
    </Tag>
  );
}

/** The fine print under the sentence: what "best" means and how much data stands behind it. */
export function QuestionFinePrint({ className }: { className?: string }) {
  const question = useQuestion();
  const locale = useLocale();
  if (!question?.featured) return null;
  return (
    <p className={cn('oq-fineprint', className)} data-testid="question-fineprint">
      {OQ[locale].finePrint(question.answer.chips.length, question.setupCount)}
    </p>
  );
}

export function QuestionMetricTabs({ className }: { className?: string }) {
  const question = useQuestion();
  const locale = useLocale();
  const { setSelectedYAxisMetric } = useInferenceActions();
  if (!question) return null;
  const definition = question.graph?.chartDefinition as Record<string, unknown> | undefined;
  const tabs = QUESTION_METRICS.filter((metric) => !definition || metric.key in definition);
  const custom =
    !question.metric && question.graph
      ? metricChartTitle(question.graph.chartDefinition, question.metricKey, locale)
      : null;
  return (
    <div
      role="tablist"
      aria-label={OQ[locale].metricTabs}
      className={cn('oq-tabs', className)}
      data-testid="question-metric-tabs"
    >
      {tabs.map((metric) => (
        <button
          key={metric.key}
          type="button"
          role="tab"
          aria-selected={metric.key === question.metricKey}
          data-testid={`question-metric-${metric.key}`}
          className="oq-tab"
          onClick={() => {
            track('uiv_metric_tab_selected', { metric: metric.key });
            setSelectedYAxisMetric(metric.key);
          }}
        >
          <span className="oq-tab-long">{metric.tab[locale]}</span>
          <span className="oq-tab-short" aria-hidden>
            {metric.short[locale]}
          </span>
        </button>
      ))}
      {custom && (
        <button type="button" role="tab" aria-selected className="oq-tab">
          {custom}
        </button>
      )}
    </div>
  );
}

/**
 * The one compact filter row above the chart. Desktop shows the model and precision selects and
 * a Settings button; a phone shows one Filters button that opens the same panel as a sheet.
 */
export function QuestionFilterBar({ onOpenSettings }: { onOpenSettings: () => void }) {
  const question = useQuestion();
  const locale = useLocale();
  const isMobile = useIsMobileViewport();
  const { selectedPrecisions } = useInferenceFilters();
  if (!question) return null;
  const t = OQ[locale];
  return (
    <div className="oq-filterbar" data-testid="question-filter-bar">
      {isMobile ? (
        <button
          type="button"
          className="oq-filter-button"
          data-testid="question-filters-open"
          onClick={onOpenSettings}
        >
          <SlidersHorizontal aria-hidden className="size-4 shrink-0" />
          <span className="font-medium">{t.filters}</span>
          <span className="oq-filter-summary">
            {question.modelLabel}
            {selectedPrecisions.length > 0 && ` · ${selectedPrecisions.join(', ').toUpperCase()}`}
          </span>
        </button>
      ) : (
        <ChartControls layout="bar" />
      )}
      <QuestionMetricTabs />
      {!isMobile && (
        <button
          type="button"
          className="oq-settings-button"
          data-testid="question-settings-open"
          onClick={onOpenSettings}
        >
          <Settings2 aria-hidden className="size-4" />
          {t.settings}
        </button>
      )}
    </div>
  );
}

/** The closed-by-default panel holding every other control: a right drawer, or a bottom sheet on a phone. */
export function QuestionSettings({
  open,
  onOpenChange,
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  children: ReactNode;
}) {
  const locale = useLocale();
  const isMobile = useIsMobileViewport();
  const t = OQ[locale];
  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="oq-sheet-overlay" />
        <DialogPrimitive.Content
          className="oq-sheet"
          data-side={isMobile ? 'bottom' : 'right'}
          data-testid="question-settings"
        >
          <header className="oq-sheet-header">
            <div className="min-w-0">
              <DialogPrimitive.Title className="oq-sheet-title">
                {isMobile ? t.filters : t.settings}
              </DialogPrimitive.Title>
              <DialogPrimitive.Description className="oq-sheet-hint">
                {t.settingsHint}
              </DialogPrimitive.Description>
            </div>
            <DialogPrimitive.Close className="oq-icon-button" aria-label={t.close}>
              <X aria-hidden className="size-4" />
            </DialogPrimitive.Close>
          </header>
          <div className="oq-sheet-body">{children}</div>
          <footer className="oq-sheet-footer">
            <DialogPrimitive.Close
              className="oq-primary-button"
              data-testid="question-settings-done"
            >
              {t.done}
            </DialogPrimitive.Close>
          </footer>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

function useCopied(): [boolean, (text: string) => void] {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const id = window.setTimeout(() => setCopied(false), 1600);
    return () => window.clearTimeout(id);
  }, [copied]);
  const copy = useCallback((text: string) => {
    void navigator.clipboard?.writeText(text).then(
      () => setCopied(true),
      () => setCopied(false),
    );
  }, []);
  return [copied, copy];
}

/**
 * The row under a chart that says where its numbers come from: the data date, the benchmark run
 * on GitHub, how much of the data is drawn, and export, cite and copy-link.
 */
export function QuestionProvenance({ embedded = false }: { embedded?: boolean }) {
  const question = useQuestion();
  const locale = useLocale();
  const rowRef = useRef<HTMLDivElement>(null);
  const { selectedRunDate, selectedRunId } = useInferenceFilters();
  const { availableRuns } = useInferenceData();
  const [linkCopied, copyLink] = useCopied();
  const [citeCopied, copyCite] = useCopied();
  if (!question) return null;
  const t = OQ[locale];
  const run = availableRuns[selectedRunId];
  const date = run?.runDate || selectedRunDate;

  const slug = inferenceModelSlugForModel(question.model as never);
  const fullChart = `${localePath(slug ? inferenceModelPath(slug) : '/infx/inference', locale)}${
    question.metricKey === DEFAULT_Y_AXIS_METRIC ? '' : `?i_metric=${question.metricKey}`
  }`;
  const viewUrl = () => (embedded ? `${window.location.origin}${fullChart}` : buildShareUrl());
  const title = question.graph
    ? `${metricChartTitle(question.graph.chartDefinition, question.metricKey, locale)}, ${question.modelLabel}`
    : question.modelLabel;

  return (
    <div ref={rowRef} className="oq-provenance" data-testid="question-provenance">
      <dl className="oq-provenance-facts">
        {date && (
          <div>
            <dt>{t.data}</dt>
            <dd>
              <time dateTime={date.slice(0, 10)}>{formatDay(date, locale)}</time>
            </dd>
          </div>
        )}
        {run?.runUrl && (
          <div>
            <dt>{t.run}</dt>
            <dd>
              <a
                href={updateRepoUrl(run.runUrl)}
                target="_blank"
                rel="noopener noreferrer"
                data-testid="question-run-link"
                className="oq-link"
              >
                #{run.runId}
                <ArrowUpRight aria-hidden className="size-3.5" />
              </a>
            </dd>
          </div>
        )}
        {question.setupCount > 0 && (
          <div>
            <dd>{t.shown(question.activeCount, question.setupCount)}</dd>
            <dd>
              <button
                type="button"
                className="oq-link"
                data-testid="question-show-all"
                onClick={() => {
                  track('uiv_show_all_toggled', { enabled: !question.showAll });
                  question.setShowAll(!question.showAll);
                }}
              >
                {question.showAll ? t.showTop : t.showAll(question.setupCount)}
              </button>
            </dd>
          </div>
        )}
      </dl>
      <div className="oq-provenance-actions">
        {embedded && (
          <a href={fullChart} className="oq-chip-button" data-testid="question-open-full">
            {t.openDashboard}
            <ArrowUpRight aria-hidden className="size-3.5" />
          </a>
        )}
        <button
          type="button"
          className="oq-chip-button"
          data-testid="question-export"
          onClick={() => {
            const trigger = rowRef.current
              ?.closest('figure')
              ?.querySelector<HTMLElement>('[data-testid="export-button"]');
            trigger?.scrollIntoView({ block: 'nearest' });
            trigger?.click();
          }}
        >
          <Download aria-hidden className="size-3.5" />
          {t.export}
        </button>
        <button
          type="button"
          className="oq-chip-button"
          data-testid="question-cite"
          onClick={() => {
            track('uiv_cite_copied', {});
            copyCite(t.citation(title, date ? formatDay(date, locale) : '', viewUrl()));
          }}
        >
          {citeCopied ? (
            <Check aria-hidden className="size-3.5" />
          ) : (
            <Quote aria-hidden className="size-3.5" />
          )}
          {citeCopied ? t.copied : t.cite}
        </button>
        <button
          type="button"
          className="oq-chip-button"
          data-testid="question-copy-link"
          onClick={() => {
            track('uiv_link_copied', {});
            copyLink(viewUrl());
          }}
        >
          {linkCopied ? (
            <Check aria-hidden className="size-3.5" />
          ) : (
            <Link2 aria-hidden className="size-3.5" />
          )}
          {linkCopied ? t.copied : t.copyLink}
        </button>
      </div>
      {question.previewNotes.map((note) => (
        <p key={note.id} className="oq-provenance-note" data-testid="question-preview-note">
          <span className="oq-preview-mark">{t.preview}</span>
          <span>
            <b>{note.chips.join(locale === 'zh' ? '、' : ', ')}</b>
            {locale === 'zh' ? '：' : ': '}
            {note.title[locale]}
            {locale === 'zh' ? '。' : '. '}
            {note.detail[locale]}
          </span>
        </p>
      ))}
    </div>
  );
}

/** The ranking the sentence is read from: each chip's best setup, with a bar scaled to the leader. */
export function QuestionLedger({ limit, className }: { limit?: number; className?: string }) {
  const question = useQuestion();
  const locale = useLocale();
  if (!question?.featured) return null;
  const t = OQ[locale];
  const { chips, direction } = question.answer;
  const rows = limit ? chips.slice(0, limit) : chips;
  const leader = chips[0];
  const widest = Math.max(...chips.map((series) => series.best));
  return (
    <section className={cn('oq-ledger', className)} data-testid="question-ledger">
      <header className="oq-ledger-header">
        <h2 className="oq-section-title">{t.ledger}</h2>
        <p className="oq-fineprint">{t.ledgerHint}</p>
      </header>
      <ol className="oq-ledger-rows">
        {rows.map((series, index) => {
          const isFeatured = series.hwKey === question.featured?.hwKey;
          const share =
            direction === 'higher' ? series.best / leader.best : leader.best / series.best;
          return (
            <li key={series.hwKey}>
              <button
                type="button"
                className="oq-ledger-row"
                aria-pressed={isFeatured}
                data-testid={`question-ledger-row-${index + 1}`}
                onClick={() => {
                  track('uiv_series_featured', { rank: index + 1 });
                  question.feature(series.hwKey);
                }}
              >
                <span className="oq-ledger-rank">{index + 1}</span>
                <span className="oq-ledger-name">
                  {question.label(series.hwKey)}
                  {question.previewKeys.has(series.hwKey) && (
                    <span className="oq-preview-mark">{t.preview}</span>
                  )}
                </span>
                <span className="oq-ledger-bar" aria-hidden>
                  <span
                    style={{
                      width: `${Math.max(2, (series.best / widest) * 100)}%`,
                    }}
                  />
                </span>
                <span className="oq-ledger-value">
                  {metricValue(question, series.best, locale)}
                </span>
                <span className="oq-ledger-share">
                  {index === 0 ? t.best : `${share.toFixed(2)}x`}
                </span>
              </button>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

/** The block above the chart on the chart page: the stated result, then one filter row. */
export function QuestionHeader({ onOpenSettings }: { onOpenSettings: () => void }) {
  return (
    <header className="oq-question" data-testid="question-header">
      <QuestionHeadline />
      <QuestionFinePrint />
      <QuestionFilterBar onOpenSettings={onOpenSettings} />
    </header>
  );
}

/**
 * Where the chart's full controls card lives. The production design keeps it above the chart;
 * a redesign variant moves it into the closed Settings panel, and an embedded chart drops it.
 */
export function QuestionControlsFrame({
  question,
  embedded,
  open,
  onOpenChange,
  children,
}: {
  question: boolean;
  embedded: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  children: ReactNode;
}) {
  if (!question) return <section className="relative z-20">{children}</section>;
  if (embedded) return null;
  return (
    <QuestionSettings open={open} onOpenChange={onOpenChange}>
      {children}
    </QuestionSettings>
  );
}
