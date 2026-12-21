'use client';

import { ArrowRight, ArrowUpRight, Layers, Sparkles } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useMemo, useRef, useState } from 'react';

import {
  InferenceProvider,
  useInferenceActions,
  useInferenceData,
  useInferenceDisplay,
  useInferenceFilters,
} from '@/components/inference/InferenceContext';
import InferenceChartDisplay from '@/components/inference/ui/ChartDisplay';
import { NEWS_ABOUT_FACTS } from '@/components/news/news-about';
import { isPreviewResult } from '@/components/ui/official-preview-notice';
import { SavedUrlStateContext } from '@/hooks/useUrlState';
import { getHardwareConfig } from '@/lib/catalog/constants';
import { getModelLabel, getPrecisionLabel, type Precision } from '@/lib/catalog/data-mappings';
import { isZhPathname, localePath, type Locale } from '@/lib/i18n/i18n';
import { getAllNews, newsEntryHref, NEWS_TAGS } from '@/lib/news/news';
import { UI_VARIANT_MAP } from '@/lib/redesign/ui-variant';
import {
  computeStatedResult,
  extractNewsDelta,
  formatIsoDate,
  groupNewsByWeek,
  selectCuratedSeries,
} from '@/lib/redesign/weeks-curve-helpers';
import { DEFAULT_INFERENCE_MODEL_SLUG, getDashboardRoute } from '@/lib/routing/dashboard-routes';
import { getInferenceModelBySlug } from '@/lib/routing/inference-model-slug';
import type { UrlStateParams } from '@/lib/routing/url-state';
import { cn } from '@/lib/shared/utils';
import { GlobalFilterProvider, useGlobalFilterRun } from '@/providers/GlobalFilterContext';
import { UnofficialRunProvider } from '@/providers/unofficial-run-provider';
import { ChartProvenanceRow } from './chart-provenance-row';
import { QUICK_METRICS } from './compact-filter-bar';
import { CompactProofMasthead } from './compact-proof-masthead';
import { useUiVariant } from './use-ui-variant';

const EMPTY_SAVED_PARAMS: UrlStateParams = {};
const DASHBOARD_DEFAULT_PATH = `${getDashboardRoute('inference').path}/${DEFAULT_INFERENCE_MODEL_SLUG}`;

function LiveHomeCurveStage({ locale }: { locale: Locale }) {
  const variant = useUiVariant();
  const { graphs, loading } = useInferenceData();
  const { selectedModel, selectedPrecisions } = useInferenceFilters();
  const { selectedYAxisMetric } = useInferenceDisplay();
  const { setSelectedYAxisMetric, setHwFilter } = useInferenceActions();
  const { effectiveRunDate } = useGlobalFilterRun();

  const [curatedMode, setCuratedMode] = useState(true);
  const [pickedFeatured, setPickedFeatured] = useState<string | null>(null);
  const appliedInitialFilterRef = useRef<string>('');

  const points = useMemo(() => graphs[0]?.data ?? [], [graphs]);
  const curation = useMemo(
    () => selectCuratedSeries(points, selectedYAxisMetric, 5),
    [points, selectedYAxisMetric],
  );

  // Apply the default <=5 series curation once live data arrives for the active metric.
  useEffect(() => {
    if (!curatedMode) return;
    if (curation.keys.length === 0) return;
    const signature = `${selectedModel}|${selectedYAxisMetric}|${curation.keys.join(',')}`;
    if (appliedInitialFilterRef.current === signature) return;
    appliedInitialFilterRef.current = signature;
    setHwFilter(curation.keys);
  }, [curatedMode, curation.keys, selectedModel, selectedYAxisMetric, setHwFilter]);

  const previewHwKeys = useMemo(() => {
    const keys = new Set<string>();
    for (const point of points) {
      if (isPreviewResult(point)) keys.add(String(point.hwKey));
    }
    return keys;
  }, [points]);

  const activeFeatured =
    pickedFeatured && curation.keys.includes(pickedFeatured)
      ? pickedFeatured
      : curation.featuredKey;

  const stated = useMemo(
    () => computeStatedResult(points, selectedYAxisMetric, selectedModel, locale, activeFeatured),
    [activeFeatured, locale, points, selectedModel, selectedYAxisMetric],
  );

  const modelLabel = getModelLabel(selectedModel);
  const precisionText =
    selectedPrecisions.length > 0
      ? selectedPrecisions.map((p) => getPrecisionLabel(p as Precision)).join(' · ')
      : 'FP4';

  const latestNews = useMemo(() => getAllNews().slice(0, 6), []);
  const latestEdition = useMemo(() => groupNewsByWeek(latestNews, locale)[0], [latestNews, locale]);
  const totalNewsCount = useMemo(() => getAllNews().length, []);

  const handleToggleCurated = () => {
    if (curatedMode) {
      setCuratedMode(false);
      setHwFilter(null);
    } else {
      setCuratedMode(true);
      appliedInitialFilterRef.current = '';
      if (curation.keys.length > 0) setHwFilter(curation.keys);
    }
  };

  const fmt = (n: number) => n.toLocaleString(locale === 'zh' ? 'zh-CN' : 'en-US');
  const dashHref = localePath(DASHBOARD_DEFAULT_PATH, locale);

  const curveCard = (
    <section
      data-testid="uiv-home-live-curve"
      className="uiv-surface-card uiv-chart-stage flex min-w-0 flex-col overflow-hidden"
    >
      {/* Top bar: edition / model tag + metric tabs */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-3 py-2 sm:px-4">
        <div className="flex items-center gap-1.5 sm:gap-2">
          <span className="uiv-accent-pill inline-flex items-center gap-1 rounded px-2 py-0.5 text-xs font-semibold">
            <Sparkles className="size-3" aria-hidden />
            {locale === 'zh' ? '本周曲线' : "The Week's Curve"}
          </span>
          <span className="truncate text-xs font-semibold text-foreground">{modelLabel}</span>
          <span className="uiv-mono rounded bg-muted px-1.5 py-0.5 text-xs text-muted-foreground">
            {precisionText}
          </span>
        </div>

        <div
          className="grid w-full grid-cols-3 items-center gap-0.5 rounded-md bg-muted p-0.5 sm:flex sm:w-auto sm:gap-1"
          role="tablist"
        >
          {QUICK_METRICS.map((metric) => {
            const active = selectedYAxisMetric === metric.key;
            return (
              <button
                key={metric.key}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setSelectedYAxisMetric(metric.key)}
                className={cn(
                  'truncate rounded px-1.5 py-1 text-center text-2xs font-medium transition-colors sm:px-2.5 sm:text-xs whitespace-nowrap',
                  active
                    ? 'bg-background text-foreground shadow-xs'
                    : 'text-muted-foreground hover:text-foreground',
                )}
              >
                {locale === 'zh' ? metric.zh : metric.en}
              </button>
            );
          })}
        </div>
      </div>

      {/* Stated result headline computed directly from live API points */}
      <div className="flex flex-col gap-2 px-4 pt-3 pb-1">
        <h1
          data-testid="uiv-home-stated-result"
          className="uiv-editorial-title text-lg text-foreground sm:text-2xl"
        >
          {stated
            ? stated.headline
            : loading
              ? locale === 'zh'
                ? `正在加载 ${modelLabel} 实时推理基准曲线…`
                : `Loading live ${modelLabel} inference frontier curves…`
              : locale === 'zh'
                ? `${modelLabel} 开放推理基准实时前沿曲线`
                : `Live open-source inference frontier for ${modelLabel}`}
        </h1>

        {/* Curated <=5 series focus selector chips */}
        {curation.keys.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              {curation.keys.map((hwKey) => {
                const isFeatured = curatedMode && hwKey === activeFeatured;
                const label = getHardwareConfig(hwKey, selectedModel).label;
                const isPreview = previewHwKeys.has(hwKey);
                return (
                  <button
                    key={hwKey}
                    type="button"
                    onClick={() => {
                      if (!curatedMode) {
                        setCuratedMode(true);
                        setHwFilter(curation.keys);
                      }
                      setPickedFeatured(hwKey);
                    }}
                    className={cn(
                      'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium transition-colors',
                      isFeatured
                        ? 'uiv-accent-pill'
                        : 'border-border bg-background text-muted-foreground hover:text-foreground',
                    )}
                  >
                    <span
                      className={cn(
                        'size-2 rounded-full',
                        isFeatured ? 'bg-primary' : 'bg-muted-foreground/50',
                      )}
                      aria-hidden
                    />
                    {label}
                    {isPreview && (
                      <span className="uiv-mono rounded bg-muted/80 px-1 text-2xs font-medium text-muted-foreground">
                        {locale === 'zh' ? '预览' : 'Preview'}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            {curation.totalAvailable > 5 && (
              <button
                type="button"
                onClick={handleToggleCurated}
                className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground"
              >
                <Layers className="size-3.5" aria-hidden />
                {curatedMode
                  ? locale === 'zh'
                    ? `展开全部 ${curation.totalAvailable} 条曲线`
                    : `Show all ${curation.totalAvailable} series`
                  : locale === 'zh'
                    ? '仅看前 5 条'
                    : 'Focus top 5'}
              </button>
            )}
          </div>
        )}
      </div>

      {/* Real live inference chart component (zero fake SVG) */}
      <div className="min-w-0 px-2 pt-1 pb-2 sm:px-3">
        <InferenceChartDisplay
          embedded
          homeStage
          headerLevel="card"
          featuredHwKey={curatedMode ? activeFeatured : null}
        />
      </div>

      {/* Permanent Provenance Row under the home chart */}
      <ChartProvenanceRow
        trailingAction={
          <Link
            href={dashHref}
            className="inline-flex h-7 items-center gap-1 rounded bg-primary px-2.5 text-xs font-semibold text-primary-foreground transition-opacity hover:opacity-90"
          >
            {locale === 'zh' ? '完整仪表板' : 'Full dashboard'}
            <ArrowUpRight className="size-3.5" aria-hidden />
          </Link>
        }
      />
    </section>
  );

  const whatMovedRail = (
    <section
      aria-label={locale === 'zh' ? '本周变动' : 'What moved this week'}
      className="uiv-surface-card flex flex-col overflow-hidden"
    >
      <div className="flex items-center justify-between border-b border-border px-4 py-2.5">
        <div>
          <h2 className="text-sm font-semibold text-foreground">
            {locale === 'zh' ? '本周基准变动' : 'What Moved'}
          </h2>
          {latestEdition && (
            <p className="uiv-mono text-xs text-muted-foreground">{latestEdition.label}</p>
          )}
        </div>
        <Link
          href={localePath('/news', locale)}
          className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
        >
          {locale === 'zh' ? '全部动态' : 'All editions'}
          <ArrowRight className="size-3" aria-hidden />
        </Link>
      </div>

      <ol className="divide-y divide-border">
        {latestNews.map((entry) => {
          const delta = extractNewsDelta(entry, locale);
          const rawTarget = newsEntryHref(entry);
          const targetHref =
            rawTarget?.startsWith('/') && !isZhPathname(rawTarget)
              ? localePath(rawTarget, locale)
              : rawTarget;
          return (
            <li key={entry.id} className="flex flex-col gap-1.5 px-4 py-3">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <time dateTime={entry.date} className="uiv-mono text-muted-foreground">
                  {formatIsoDate(entry.date, locale)}
                </time>
                <span className="rounded bg-muted px-1.5 py-0.5 font-medium text-muted-foreground">
                  {NEWS_TAGS[entry.tag][locale]}
                </span>
                {delta && (
                  <span className="uiv-mono uiv-accent-pill rounded px-1.5 py-0.5 font-semibold">
                    {delta}
                  </span>
                )}
              </div>
              <Link
                href={localePath(`/news/${entry.id}`, locale)}
                className="text-sm font-medium leading-snug text-foreground hover:underline"
              >
                {entry[locale].title}
              </Link>
              <div className="flex items-center gap-3 text-xs">
                <Link
                  href={localePath(`/news/${entry.id}`, locale)}
                  className="font-medium text-muted-foreground hover:text-foreground"
                >
                  {locale === 'zh' ? '查看详情' : 'Read finding'}
                </Link>
                {targetHref && (
                  <Link
                    href={targetHref}
                    className="inline-flex items-center gap-0.5 font-medium text-primary hover:underline"
                  >
                    {locale === 'zh' ? '打开对比' : 'Open comparison'}
                    <ArrowUpRight className="size-3" aria-hidden />
                  </Link>
                )}
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );

  const fourCountsStrip = (
    <section
      aria-label={locale === 'zh' ? '基准覆盖规模' : 'Benchmark coverage'}
      className="grid grid-cols-2 gap-2.5 lg:grid-cols-4"
    >
      {[
        {
          value: fmt(NEWS_ABOUT_FACTS.chips),
          label: locale === 'zh' ? '已测加速器系统' : 'Accelerators tested',
          href: localePath('/hardware', locale),
        },
        {
          value: fmt(NEWS_ABOUT_FACTS.models),
          label: locale === 'zh' ? '在榜开源模型' : 'Models benchmarked',
          href: dashHref,
        },
        {
          value: `${fmt(1000)}+`,
          label: locale === 'zh' ? '每周新增实测点' : 'Weekly new data points',
          href: localePath(getDashboardRoute('historical').path, locale),
        },
        {
          value: fmt(totalNewsCount),
          label: locale === 'zh' ? '已发布周度更新' : 'Published milestones',
          href: localePath('/news', locale),
        },
      ].map((stat) => (
        <Link
          key={stat.label}
          href={stat.href}
          className="uiv-surface-card flex flex-col gap-0.5 px-4 py-3 transition-colors hover:bg-muted/40"
        >
          <span className="uiv-mono text-xl font-semibold text-foreground sm:text-2xl">
            {stat.value}
          </span>
          <span className="text-xs text-muted-foreground">{stat.label}</span>
        </Link>
      ))}
    </section>
  );

  if (!variant) return null;

  return (
    <main className="relative">
      <div className="container mx-auto flex flex-col gap-5 px-3 py-3 lg:px-8 lg:py-4">
        {/* Variant 2 (Warm Broadsheet): Editorial newspaper masthead rule */}
        {variant === '2' && (
          <div className="uiv-broadsheet-rule flex flex-wrap items-baseline justify-between gap-2 py-2 text-xs">
            <span className="uiv-mono font-semibold uppercase text-foreground">
              {locale === 'zh'
                ? 'InferenceX 基准特刊 · 开放实测数据'
                : 'InferenceX Benchmark Edition · Open Hardware Telemetry'}
            </span>
            <span className="uiv-mono text-muted-foreground">
              {latestEdition?.label ?? effectiveRunDate ?? '2026'}
            </span>
          </div>
        )}

        {/* Variant 3 (Precision Spec): Architectural 4-cell KPI readout strip above chart */}
        {variant === '3' && (
          <div className="uiv-surface-card grid grid-cols-2 divide-x divide-y divide-border sm:grid-cols-4 sm:divide-y-0">
            <div className="px-3.5 py-2">
              <div className="text-xs text-muted-foreground">
                {locale === 'zh' ? '当前领先系统' : 'Leading system'}
              </div>
              <div className="uiv-mono truncate text-sm font-semibold text-primary">
                {stated?.featuredLabel ?? '—'}
              </div>
            </div>
            <div className="px-3.5 py-2">
              <div className="text-xs text-muted-foreground">
                {locale === 'zh' ? '峰值指标' : 'Peak frontier'}
              </div>
              <div className="uiv-mono truncate text-sm font-semibold text-foreground">
                {stated ? `${stated.peakValueFormatted} ${stated.metricUnit}` : '—'}
              </div>
            </div>
            <div className="px-3.5 py-2">
              <div className="text-xs text-muted-foreground">
                {locale === 'zh' ? '相对次优优势' : 'Lead vs runner-up'}
              </div>
              <div className="uiv-mono truncate text-sm font-semibold text-foreground">
                {stated?.ratioFormatted ?? '—'}
              </div>
            </div>
            <div className="px-3.5 py-2">
              <div className="text-xs text-muted-foreground">
                {locale === 'zh' ? '最新数据日期' : 'Run date'}
              </div>
              <div className="uiv-mono truncate text-sm font-semibold text-foreground">
                {effectiveRunDate || '—'}
              </div>
            </div>
          </div>
        )}

        {/* Primary Fold: v2 uses 8/4 editorial broadsheet split; v1 & v3 give full width to the live curve */}
        {variant === '2' ? (
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 lg:items-start">
            <div className="min-w-0 lg:col-span-8">{curveCard}</div>
            <div className="min-w-0 lg:col-span-4">{whatMovedRail}</div>
          </div>
        ) : (
          curveCard
        )}

        {fourCountsStrip}

        {/* For v1 & v3, show What Moved below the counts strip as a full-width 3-column grid or spec table */}
        {variant !== '2' && (
          <section className="flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-base font-semibold text-foreground">
                  {locale === 'zh' ? '本周变动与发布' : 'What Moved This Week'}
                </h2>
                <p className="text-xs text-muted-foreground">
                  {UI_VARIANT_MAP[variant].tagline[locale]}
                </p>
              </div>
              <Link
                href={localePath('/news', locale)}
                className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
              >
                {locale === 'zh' ? '全部周报' : 'All weekly editions'}
                <ArrowRight className="size-3.5" aria-hidden />
              </Link>
            </div>

            <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
              {latestNews.map((entry) => {
                const delta = extractNewsDelta(entry, locale);
                const rawTarget = newsEntryHref(entry);
                const targetHref =
                  rawTarget?.startsWith('/') && !isZhPathname(rawTarget)
                    ? localePath(rawTarget, locale)
                    : rawTarget;
                return (
                  <article
                    key={entry.id}
                    className="uiv-surface-card flex flex-col justify-between gap-2.5 p-4"
                  >
                    <div className="flex flex-col gap-1.5">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <time dateTime={entry.date} className="uiv-mono text-muted-foreground">
                          {formatIsoDate(entry.date, locale)}
                        </time>
                        <div className="flex items-center gap-1.5">
                          <span className="rounded bg-muted px-1.5 py-0.5 text-muted-foreground">
                            {NEWS_TAGS[entry.tag][locale]}
                          </span>
                          {delta && (
                            <span className="uiv-mono uiv-accent-pill rounded px-1.5 py-0.5 font-semibold">
                              {delta}
                            </span>
                          )}
                        </div>
                      </div>
                      <Link
                        href={localePath(`/news/${entry.id}`, locale)}
                        className="text-sm font-semibold leading-snug text-foreground hover:underline"
                      >
                        {entry[locale].title}
                      </Link>
                      <p className="line-clamp-2 text-xs leading-relaxed text-muted-foreground">
                        {entry[locale].summary}
                      </p>
                    </div>
                    <div className="flex items-center justify-between border-t border-border pt-2 text-xs">
                      <Link
                        href={localePath(`/news/${entry.id}`, locale)}
                        className="font-medium text-muted-foreground hover:text-foreground"
                      >
                        {locale === 'zh' ? '查看发现' : 'Read finding'}
                      </Link>
                      {targetHref && (
                        <Link
                          href={targetHref}
                          className="inline-flex items-center gap-0.5 font-semibold text-primary hover:underline"
                        >
                          {locale === 'zh' ? '打开对比' : 'Open comparison'}
                          <ArrowUpRight className="size-3" aria-hidden />
                        </Link>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          </section>
        )}

        {/* Compact Dark Proof Masthead (Structural Change #6) */}
        <CompactProofMasthead locale={locale} />
      </div>
    </main>
  );
}

export function WeeksCurveHome({ locale }: { locale: Locale }) {
  const flagshipModel = getInferenceModelBySlug(DEFAULT_INFERENCE_MODEL_SLUG)?.model;
  return (
    <SavedUrlStateContext.Provider value={EMPTY_SAVED_PARAMS}>
      <UnofficialRunProvider showBanner={false}>
        <GlobalFilterProvider initialModel={flagshipModel}>
          <InferenceProvider activeTab="inference" minimalChrome quietEngineResolution>
            <LiveHomeCurveStage locale={locale} />
          </InferenceProvider>
        </GlobalFilterProvider>
      </UnofficialRunProvider>
    </SavedUrlStateContext.Provider>
  );
}
