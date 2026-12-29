'use client';

import Link from 'next/link';

import { useInferenceDisplay } from '@/components/inference/InferenceContext';
import { useThemeColors } from '@/hooks/useThemeColors';
import { localePath, type Locale } from '@/lib/i18n/i18n';
import { DEFAULT_INFERENCE_MODEL_SLUG, getDashboardRoute } from '@/lib/routing/dashboard-routes';

import { setCuratedSeries, useCuratedSeries } from './curated-store';
import { compactNumber, formatInteractivity, metricTabFor, useRankRows } from './rank';

/** Ranked systems above the frame; clicking one focuses it and mutes the rest. */
export function RankStrip({
  locale,
  limit = 5,
  compact = false,
}: {
  locale: Locale;
  limit?: number;
  compact?: boolean;
}) {
  const { selectedYAxisMetric } = useInferenceDisplay();
  const rows = useRankRows(selectedYAxisMetric);
  const { featured, muted, curated } = useCuratedSeries();
  const tab = metricTabFor(selectedYAxisMetric);
  const shown = rows.slice(0, limit);
  const { resolveColor, getCssColor } = useThemeColors({
    highContrast: false,
    activeKeys: shown.map((row) => row.hwKey),
  });
  if (rows.length < 2) return null;

  const focus = (key: string) => {
    if (key === featured) return;
    setCuratedSeries({
      curated,
      featured: key,
      muted: shown.map((row) => row.hwKey).filter((row) => row !== key),
    });
  };

  if (compact) {
    return (
      <ol data-r2="ribbon" aria-label={tab.label}>
        {shown.map((row, index) => (
          <li
            key={row.hwKey}
            data-r2="ribbon-item"
            data-active={row.hwKey === featured || undefined}
          >
            <button type="button" onClick={() => focus(row.hwKey)} title={row.label}>
              <span data-r2="ribbon-rank">{index + 1}</span>
              <span data-r2="ribbon-name">{row.label}</span>
              <span data-r2="ribbon-value">{compactNumber(row.value)}</span>
            </button>
          </li>
        ))}
      </ol>
    );
  }

  return (
    <div data-r2="rank">
      <ol data-r2="rank-list">
        {shown.map((row, index) => {
          const active = row.hwKey === featured;
          return (
            <li key={row.hwKey} data-r2="rank-row" data-active={active || undefined}>
              <button type="button" onClick={() => focus(row.hwKey)} title={row.label}>
                <span data-r2="rank-index">{index + 1}</span>
                <span data-r2="rank-name">
                  <i
                    data-r2="rank-dot"
                    data-muted={!active || undefined}
                    style={{
                      background: active ? getCssColor(resolveColor(row.hwKey)) : undefined,
                    }}
                    aria-hidden
                  />
                  {row.label}
                </span>
                <span data-r2="rank-value">{tab.phrase(row.value, locale)}</span>
                <span data-r2="rank-x">{formatInteractivity(row.x, locale)}</span>
                <span data-r2="rank-gap">
                  {row.ratio && row.ratio > 1.005 ? `${row.ratio.toFixed(1)}x` : '—'}
                </span>
              </button>
            </li>
          );
        })}
      </ol>
      <p data-r2="rank-foot">
        {locale === 'zh'
          ? `${tab.labelZh}；与下一名一列为倍数${muted.length > 0 ? '，其余曲线已淡化' : ''}。`
          : `${tab.label}. The vs-next column is the ratio to the system below${muted.length > 0 ? '; the rest of the plot is muted' : ''}.`}
      </p>
    </div>
  );
}

/** Three buyer picks, each the real leader for that job. */
export function PersonaPicks({ locale }: { locale: Locale }) {
  const jobs = [
    {
      key: 'capacity',
      title: locale === 'zh' ? '容量规划' : 'Capacity planner',
      job: locale === 'zh' ? '每兆瓦能产出多少 token' : 'Tokens per MW of all-in power',
      metric: 'y_tpPerMw',
    },
    {
      key: 'chip',
      title: locale === 'zh' ? '芯片厂商' : 'Chip vendor',
      job: locale === 'zh' ? '每颗芯片的吞吐' : 'Throughput per chip',
      metric: 'y_tpPerGpu',
    },
    {
      key: 'engineer',
      title: locale === 'zh' ? '推理工程师' : 'Inference engineer',
      job: locale === 'zh' ? '每 1 美元 TCO 的 token' : 'Tokens per $1 of TCO',
      metric: 'y_tokensPerDollarH',
    },
  ] as const;

  return (
    <div data-r2="picks">
      {jobs.map((job) => (
        <PersonaPick key={job.key} locale={locale} job={job} />
      ))}
    </div>
  );
}

function PersonaPick({
  locale,
  job,
}: {
  locale: Locale;
  job: { key: string; title: string; job: string; metric: string };
}) {
  const rows = useRankRows(job.metric);
  const tab = metricTabFor(job.metric);
  const leader = rows[0];
  const href = localePath(
    `${getDashboardRoute('inference').path}/${DEFAULT_INFERENCE_MODEL_SLUG}?i_metric=${job.metric}`,
    locale,
  );
  return (
    <Link href={href} data-r2="pick" data-pick={job.key} prefetch={false}>
      <span data-r2="pick-title">{job.title}</span>
      <span data-r2="pick-job">{job.job}</span>
      <strong data-r2="pick-name">{leader ? leader.label : '—'}</strong>
      <span data-r2="pick-value">{leader ? tab.phrase(leader.value, locale) : ''}</span>
    </Link>
  );
}
