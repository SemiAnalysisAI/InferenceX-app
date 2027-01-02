'use client';

import { useQuery } from '@tanstack/react-query';
import { ArrowRight, ArrowUpRight } from 'lucide-react';
import { useMemo, useState } from 'react';

import { AdvantagePlot } from './AdvantagePlot';
import {
  compareAt,
  comparisonDomain,
  formatValue,
  percent,
  readingsAt,
  reversalAtTick,
  type Pair,
} from '@/components/inference/benchmark/benchmark-scale';
import { comparisonHref, rankingHref } from '@/components/inference/benchmark/benchmark-entry';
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
    interaction: 'P90 interactivity',
    estimate:
      'Estimated total tokens per dollar using Best per SKU. Owned hardware with provisioned host memory.',
    next: 'Try',
    preview: 'Preview',
    open: 'Open comparison',
    all: 'All accelerators',
    loading: 'Loading benchmarks…',
    retry: 'Try again',
    empty: 'No two accelerators have comparable results for this workload.',
    error: 'The comparison couldn’t load. You can still explore the dashboard.',
    gap: 'Outside the shared range',
    tests: 'Test date',
    multipleDates: 'Multiple dates',
  },
  zh: {
    title: '加速器基准测试',
    interaction: 'P90 交互性',
    estimate:
      '按仪表板的“各芯片最优曲线”筛选结果估算每美元对应的 token 总数。硬件为自有，主机内存按配置计费。',
    next: '试试',
    preview: '预览',
    open: '查看对比',
    all: '全部加速器',
    loading: '正在加载基准测试…',
    retry: '重试',
    empty: '该工作负载下暂无两款加速器可供对比。',
    error: '无法加载对比。你仍可前往仪表板查看其他结果。',
    gap: '超出共同实测范围',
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
      {STRINGS[locale].all} <ArrowUpRight aria-hidden="true" size={16} />
    </a>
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
  // These are examples, not the live cursor. Keep both stops still while scrubbing.
  const other = reversalAtTick(curves, pair, initialSpeed, anchor, maximum);
  const first = at(initialSpeed);
  const targets =
    first && other
      ? [{ target: initialSpeed, change: first.change }, other].sort((a, b) => a.target - b.target)
      : null;
  return { scope, pair, curves, targets, initialSpeed, at };
}

function useComparison(snapshot: AcceleratorSnapshot | undefined) {
  const prepared = useMemo(() => snapshot && prepareComparison(snapshot), [snapshot]);
  const [choice, setChoice] = useState<{ scope: string; speed: number } | null>(null);
  const [preview, setPreview] = useState<{ pair: Pair; speed: number } | null>(null);
  if (!prepared) return null;
  const { scope, pair, curves, targets, initialSpeed, at } = prepared;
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
  return {
    rows,
    pair,
    speed,
    comparison,
    committed,
    curves,
    initialSpeed,
    targets,
    update,
    drag,
  };
}

type Example = NonNullable<ReturnType<typeof useComparison>>;

function Finding({ example, locale }: { example: Example; locale: Locale }) {
  const { comparison, speed } = example;
  if (!comparison) return <p className={styles.finding}>{STRINGS[locale].gap}</p>;
  const { change, subject, baseline } = comparison;
  let summary;
  if (change === 0) {
    summary =
      locale === 'zh'
        ? '两款加速器每美元对应的 token 总数相同。'
        : 'Both accelerators deliver the same tokens per dollar.';
  } else if (locale === 'zh') {
    summary = `每美元对应的 token 总数，${subject.name} 比 ${baseline.name} ${change > 0 ? '多' : '少'} ${percent(Math.abs(change)).slice(1)}。`;
  } else {
    summary = (
      <>
        {change > 0 ? 'More' : 'Fewer'} tokens per dollar on <b>{subject.name}</b> than on{' '}
        <b>{baseline.name}</b>.
      </>
    );
  }
  return (
    <p className={styles.finding} data-lead={change > 0 ? 'a' : change < 0 ? 'b' : undefined}>
      <strong aria-hidden="true">{percent(change)}</strong>
      <span>
        {locale === 'en' && (
          <span className="sr-only">{change === 0 ? '' : percent(Math.abs(change)).slice(1)} </span>
        )}
        {summary}
        <span className="sr-only"> {speed} tok/s/user</span>
      </span>
    </p>
  );
}

function Readings({ example, locale }: { example: Example; locale: Locale }) {
  const t = STRINGS[locale];
  const { rows, speed, comparison, drag } = example;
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
      <dl className={styles.pair}>
        {rows.map((row) => (
          <div key={row.gpu}>
            <dt>
              <span>
                {row.vendor} <b>{row.name}</b>
              </span>
              {row.preview && <small>{t.preview}</small>}
            </dt>
            <dd>
              <span>
                {comparison ? formatValue(row.value) : '—'}
                {comparison && <span className={styles.unit}> tok/$</span>}
              </span>
              {testDay(comparison ? landingTestDate(row, speed) : '')}
            </dd>
          </div>
        ))}
      </dl>
      <span className="sr-only" aria-live="polite">
        {comparison &&
          drag === null &&
          `${resultText(comparison.subject.name, comparison.change, speed, locale)}. ${rows.map((r) => `${r.name} ${formatValue(r.value)}${r.preview ? ` ${t.preview}` : ''}`).join(', ')}. ${t.estimate}`}
      </span>
    </>
  );
}

function Interactivity({ example, locale }: { example: Example; locale: Locale }) {
  const { curves, pair, initialSpeed, speed, comparison, committed, targets, update, drag } =
    example;
  const [traceStart, setTraceStart] = useState<number | null>(null);
  const t = STRINGS[locale];
  // Always offer an example on the other side of the crossover, even after dragging.
  const offer =
    targets?.find(({ change }) => comparison && change * comparison.change < 0) ??
    targets?.find(({ target }) => target !== speed);
  return (
    <figure className={styles.graph}>
      <AdvantagePlot
        {...{ curves, pair, initialSpeed, speed, committed, locale }}
        traceStart={traceStart}
        onSpeed={(value, commit) => {
          setTraceStart(null);
          update(value, commit);
        }}
      />
      <figcaption className={styles.axis}>
        <span className={styles.readout}>
          <span>{t.interaction}</span>
          <span>
            <b>{speed}</b> tok/s/user
          </span>
        </span>
        {offer && (
          <button
            type="button"
            disabled={drag !== null}
            onClick={() => {
              setTraceStart(committed);
              update(offer.target, true);
            }}
          >
            {t.next} {offer.target}
            <span className="sr-only"> tok/s/user</span>
            <ArrowRight size={16} aria-hidden="true" />
          </button>
        )}
      </figcaption>
    </figure>
  );
}

function ComparisonNotes({ example, locale }: { example: Example | null; locale: Locale }) {
  const warnings = benchmarkWarnings(
    example?.rows ?? [],
    LANDING_MODEL,
    locale,
    example?.comparison ? example.speed : undefined,
  );
  return (
    <div className={styles.notes}>
      <p>{STRINGS[locale].estimate}</p>
      {warnings.map((warning) => (
        <p role="note" className={styles.warning} key={warning.text}>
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
    </div>
  );
}

export function LandingAccelerators({ locale }: { locale: Locale }) {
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

  const [first, second] = example?.rows ?? [];
  const compact =
    first &&
    second &&
    first.name.length + second.name.length <= 12 &&
    Math.max(first.name.length, second.name.length) <= 7;
  return (
    <div className={`${styles.feature} ${shared.shared}`} data-testid="landing-accelerators">
      <div className={styles.heading} data-long={example && !compact ? '' : undefined}>
        <div className={styles.kicker}>
          <h1>{t.title}</h1>
          <DashboardLink
            href={example?.comparison ? rankingHref(href, example.speed) : href}
            locale={locale}
          />
        </div>
        {first && second ? (
          <h2>
            {first.name} <span>vs</span> {second.name}
          </h2>
        ) : loading ? (
          <div className={styles.pendingTitle} aria-hidden="true" />
        ) : null}
        {(example || loading) && (
          <img
            className={styles.sculpture}
            src="/brand/inferencex.webp"
            alt=""
            width={1200}
            height={822}
          />
        )}
      </div>
      <div className={styles.comparison}>
        <p className={styles.model}>
          <b>{getModelLabel(LANDING_MODEL)}</b> <span>AgentX · FP4</span>
        </p>
        {loading ? (
          <div className={styles.pending} role="status">
            {t.loading}
          </div>
        ) : example ? (
          <>
            <Finding example={example} locale={locale} />
            <Interactivity
              key={`${example.pair.subject}/${example.pair.baseline}`}
              example={example}
              locale={locale}
            />
            <Readings example={example} locale={locale} />
          </>
        ) : (
          <div role="status" className={styles.notice}>
            {isError ? t.error : t.empty}
          </div>
        )}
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
      </div>
      {(loading || example) && <ComparisonNotes example={example} locale={locale} />}
    </div>
  );
}
