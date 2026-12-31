'use client';

import { useQuery } from '@tanstack/react-query';
import { ArrowRight, ChevronRight } from 'lucide-react';
import { useMemo, useState, type ReactNode } from 'react';

import { BenchmarkPlot } from '@/components/inference/benchmark/BenchmarkPlot';
import {
  compareAt,
  comparisonDomain,
  formatValue,
  percent,
  readingsAt,
  reversalAtTick,
  type Pair,
} from '@/components/inference/benchmark/benchmark-scale';
import { comparisonHref } from '@/components/inference/benchmark/benchmark-entry';
import { benchmarkWarnings } from '@/components/inference/benchmark/benchmark-warnings';
import shared from '@/components/inference/benchmark/benchmark.module.css';
import { placementFor } from '@/lib/analytics/placement';
import { track } from '@/lib/analytics/analytics';
import { getModelLabel } from '@/lib/catalog/data-mappings';
import { inferenceChartPath } from '@/lib/routing/inference-model-slug';
import { type Locale, localePath } from '@/lib/i18n/i18n';
import {
  featuredComparison,
  fetchAcceleratorSnapshot,
  landingTestDate,
  LANDING_MODEL,
  type AcceleratorSnapshot,
} from './accelerator-data';
import styles from './landing.module.css';

const STRINGS = {
  en: {
    title: 'Accelerator benchmarks',
    metric: 'Tokens per dollar',
    basis: 'Owned · Provisioned',
    interaction: 'P90 interactivity (tok/s/user)',
    preview: 'Preview',
    open: 'Open comparison',
    all: 'All accelerators',
    loading: 'Loading benchmarks…',
    retry: 'Try again',
    empty: 'No two accelerators have comparable results for this workload.',
    error: 'The comparison couldn’t load. You can still explore the dashboard.',
    gap: 'Outside the shared range',
    estimate: 'Best per SKU · Estimates',
    tests: 'Test date',
    multipleDates: 'Multiple dates',
  },
  zh: {
    title: '加速器基准测试',
    metric: '每美元对应的 token 数',
    basis: '自有 · 按配置',
    interaction: 'P90 交互性 (tok/s/user)',
    preview: '预览',
    open: '查看对比',
    all: '全部加速器',
    loading: '正在加载基准测试…',
    retry: '重试',
    empty: '该工作负载下暂无两款加速器可供对比。',
    error: '无法加载对比。你仍可前往仪表板查看其他结果。',
    gap: '超出共同实测范围',
    estimate: '各芯片最优曲线 · 估算值',
    tests: '测试日期',
    multipleDates: '多个日期',
  },
};

function resultText(name: string, change: number, speed: number, locale: Locale) {
  const delta = percent(Math.abs(change)).slice(1);
  const at = `${speed} tok/s/user`;
  if (locale === 'zh') {
    if (change === 0) return `在 ${at} 时表现相同`;
    return `在 ${at} 时，${name} ${change > 0 ? '领先' : '落后'} ${delta}`;
  }
  if (change === 0) return `Even at ${at}`;
  return `${name} ${change > 0 ? 'leads' : 'trails'} by ${delta} at ${at}`;
}

function DashboardLink({ href, locale }: { href: string; locale: Locale }) {
  // A client-side dashboard visit restores the previous hardware and vendor filters.
  // Both landing actions start a fresh document so “All accelerators” includes every vendor.
  return (
    <a
      data-testid="compare-agentx-dashboard-link"
      href={href}
      className={styles.all}
      onClick={(event) =>
        track('compare_agentx_dashboard_clicked', {
          target: LANDING_MODEL,
          surface: 'landing',
          placement: placementFor(event.currentTarget),
        })
      }
    >
      {STRINGS[locale].all} <ChevronRight aria-hidden="true" size={16} />
    </a>
  );
}

interface LandingProps {
  locale: Locale;
  marks?: Record<string, ReactNode>;
}

function Metric({ locale }: LandingProps) {
  const t = STRINGS[locale];
  return (
    <div className={styles.metric}>
      <h2>{t.metric}</h2>
      <span>{t.basis}</span>
    </div>
  );
}

function prepareComparison(snapshot: AcceleratorSnapshot) {
  const initial = featuredComparison(snapshot.curves);
  if (!initial) return null;
  const { pair, speed: initialSpeed } = initial;
  const curves = snapshot.curves.filter((c) => c.gpu === pair.subject || c.gpu === pair.baseline);
  const { maximum, anchor } = comparisonDomain(curves, pair, initialSpeed);
  const at = (value: number) => compareAt(readingsAt(curves, value), pair);
  const scope = `${snapshot.date}-${pair.subject}-${pair.baseline}-${initialSpeed}`;
  return { scope, pair, curves, initialSpeed, maximum, anchor, at };
}

function useComparison(snapshot: AcceleratorSnapshot | undefined) {
  const prepared = useMemo(() => snapshot && prepareComparison(snapshot), [snapshot]);
  const [choice, setChoice] = useState<{ scope: string; speed: number } | null>(null);
  const [preview, setPreview] = useState<{ pair: Pair; speed: number } | null>(null);
  if (!prepared) return null;
  const { scope, pair, curves, initialSpeed, maximum, anchor, at } = prepared;
  const chosen = choice?.scope === scope ? choice.speed : initialSpeed;
  // Drop an unfinished gesture when a refresh replaces the plotted curves.
  const drag = preview?.pair === pair ? preview.speed : null;
  // A refresh can remove the overlap at the last chosen speed.
  const selection = at(chosen);
  const committed = selection ? chosen : initialSpeed;
  const confirmed = selection ?? at(initialSpeed);
  const speed = drag ?? committed;
  const comparison = drag === null ? confirmed : at(drag);
  const plotted = comparison ?? confirmed;
  if (!plotted) return null;
  const rows = [plotted.subject, plotted.baseline];
  const other = drag === null ? reversalAtTick(curves, pair, committed, anchor, maximum) : null;
  function update(next: number, commit: boolean) {
    if (!commit) {
      setPreview({ pair, speed: next });
      return;
    }
    setPreview(null);
    if (next === committed || !at(next)) return;
    setChoice({ scope, speed: next });
    track('landing_interactivity_changed', { interactivity: next, model: LANDING_MODEL });
  }
  return { rows, pair, speed, comparison, committed, anchor, maximum, other, update, drag };
}

type Example = NonNullable<ReturnType<typeof useComparison>>;

function AcceleratorExample({ locale, marks, example }: LandingProps & { example: Example }) {
  const t = STRINGS[locale];
  const { rows, speed, comparison, committed, anchor, maximum, other, update, drag } = example;
  const alternateLeader = other && (other.change > 0 ? rows[0].name : rows[1].name);
  const days = useMemo(
    () =>
      new Intl.DateTimeFormat(locale === 'zh' ? 'zh-CN' : 'en-GB', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
        timeZone: 'UTC',
      }),
    [locale],
  );
  function testDay(date: string | null) {
    if (date === null) return <span className={styles.testDay}>{t.multipleDates}</span>;
    if (!date) return <span className={styles.testDay}>—</span>;
    const stamp = new Date(`${date}T00:00:00Z`);
    return (
      <time className={styles.testDay} dateTime={date}>
        <span className="sr-only">{t.tests} </span>
        {Number.isFinite(stamp.valueOf()) ? days.format(stamp) : date}
      </time>
    );
  }
  return (
    <>
      <div className={styles.comparison}>
        <Metric locale={locale} />
        <dl className={styles.pair}>
          {rows.map((row) => (
            <div key={row.gpu}>
              <dt>
                <span>
                  {marks?.[row.vendor]}
                  {row.vendor} {row.name}
                </span>
                {row.preview && <small>{t.preview}</small>}
              </dt>
              <dd>
                {comparison ? formatValue(row.value) : '—'}
                {testDay(comparison ? landingTestDate(row, speed) : '')}
              </dd>
            </div>
          ))}
        </dl>
        <p className={styles.outcome}>
          {comparison
            ? resultText(comparison.subject.name, comparison.change, speed, locale)
            : t.gap}
        </p>
        {benchmarkWarnings(rows, LANDING_MODEL, locale).map((warning) => (
          <p className={styles.warning} key={warning.text}>
            {warning.text}
            {warning.href && warning.ref && (
              <>
                {' '}
                <a
                  href={warning.href}
                  onClick={() => track('landing_warning_opened', { model: LANDING_MODEL })}
                >
                  {warning.ref}
                </a>
              </>
            )}
          </p>
        ))}
        <span className="sr-only" aria-live="polite">
          {comparison &&
            drag === null &&
            `${resultText(comparison.subject.name, comparison.change, speed, locale)}. ${rows.map((r) => `${r.name} ${formatValue(r.value)}${r.preview ? ` ${t.preview}` : ''}`).join(', ')} ${t.metric}`}
        </span>
      </div>
      <figure className={styles.graph}>
        <BenchmarkPlot
          curves={rows}
          pairMode
          speed={speed}
          committed={committed}
          anchor={anchor}
          maximum={maximum}
          onSpeed={update}
        />
        <figcaption className={styles.axis}>{t.interaction}</figcaption>
      </figure>
      <div className={styles.footnote}>
        <span>{t.estimate}</span>
        {other && (
          <button type="button" onClick={() => update(other.target, true)}>
            {locale === 'zh'
              ? `${other.target} 时 ${alternateLeader} 领先`
              : `${alternateLeader} leads at ${other.target}`}
            <ChevronRight size={15} aria-hidden="true" />
          </button>
        )}
      </div>
    </>
  );
}

function LoadingComparison({ locale }: LandingProps) {
  const t = STRINGS[locale];
  // Reserve the actual type, spacing and plot footprint before the API responds.
  // The dashboard stays usable even when the comparison request is slow.
  return (
    <>
      <span className="sr-only" role="status">
        {t.loading}
      </span>
      <div className={styles.comparison} aria-hidden="true">
        <Metric locale={locale} />
        <div className={styles.pair}>
          {[0, 1].map((column) => (
            <div key={column}>
              <div className={styles.pendingName} />
              <div className={styles.pendingValue} />
              <div className={styles.pendingDate} />
            </div>
          ))}
        </div>
        <div className={styles.outcome}>
          <div className={styles.pendingOutcome} />
        </div>
      </div>
      <div className={styles.graph} aria-hidden="true">
        <div className={styles.pendingPlot} />
        <div className={styles.axis}>{t.interaction}</div>
      </div>
      <div className={styles.footnote} aria-hidden="true" />
    </>
  );
}

export function LandingAccelerators({ locale, marks }: LandingProps) {
  const t = STRINGS[locale];
  const href = localePath(inferenceChartPath(LANDING_MODEL), locale);
  const { data, isPending, isError, refetch, isFetching } = useQuery({
    queryKey: ['landing-accelerators', LANDING_MODEL],
    queryFn: ({ signal }) => fetchAcceleratorSnapshot(signal),
    staleTime: 5 * 60 * 1000,
    retry: false,
    refetchOnWindowFocus: false,
  });
  const loading = isPending || (isError && isFetching);
  const example = useComparison(isError || loading ? undefined : data);
  return (
    <div className={`${styles.feature} ${shared.shared}`} data-testid="landing-accelerators">
      <div className={styles.heading}>
        <h1>{t.title}</h1>
        {loading && (
          <div className={`${styles.headPair} ${styles.pendingTitle}`} aria-hidden="true" />
        )}
        {example && (
          <div className={styles.headPair}>
            {example.rows[0].name}
            <span>{locale === 'zh' ? '对比' : 'vs'}</span>
            {example.rows[1].name}
          </div>
        )}
        <p>{getModelLabel(LANDING_MODEL)} · AgentX · FP4</p>
      </div>
      {loading ? (
        <LoadingComparison locale={locale} />
      ) : example ? (
        <AcceleratorExample marks={marks} locale={locale} example={example} />
      ) : (
        <div role="status" className={styles.notice}>
          {isError ? t.error : t.empty}
        </div>
      )}
      {/* Keep the dashboard link mounted while the neighboring action resolves. */}
      <div className={styles.actions}>
        {loading ? (
          <span className={styles.open} aria-hidden="true">
            {t.open}
            <ArrowRight size={18} />
          </span>
        ) : example ? (
          // Start the dashboard from the exact URL, even after a previous visit
          // left custom filters in a shared layout.
          <a
            data-testid="open-accelerator-comparison"
            href={
              example.comparison ? comparisonHref(href, example.pair, example.speed) : undefined
            }
            aria-disabled={!example.comparison || undefined}
            className={styles.open}
            onClick={(event) => {
              if (!example.comparison) return;
              track('landing_comparison_opened', {
                placement: placementFor(event.currentTarget),
                gpus: [example.pair.subject, example.pair.baseline],
                model: LANDING_MODEL,
                interactivity: example.speed,
              });
            }}
          >
            {t.open}
            <ArrowRight size={18} aria-hidden="true" />
          </a>
        ) : isError ? (
          <button
            type="button"
            className={styles.open}
            onClick={() => {
              track('landing_comparison_retried', { model: LANDING_MODEL });
              void refetch();
            }}
          >
            {t.retry}
          </button>
        ) : null}
        <DashboardLink href={href} locale={locale} />
      </div>
    </div>
  );
}
