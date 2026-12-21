'use client';

import { Check, Copy, Download, ExternalLink, FileText, Settings2 } from 'lucide-react';
import { useState } from 'react';

import {
  useInferenceActions,
  useInferenceData,
  useInferenceDisplay,
  useInferenceFilters,
} from '@/components/inference/InferenceContext';
import type { MetricConfigKey } from '@/components/inference/metric-registry';
import { isPreviewResult } from '@/components/ui/official-preview-notice';
import { getHardwareConfig } from '@/lib/catalog/constants';
import { getModelLabel } from '@/lib/catalog/data-mappings';
import { useLocale } from '@/lib/i18n/use-locale';
import { track } from '@/lib/analytics/analytics';

import { ReplaySeriesToggle, useReplaySeriesToggle } from './replay-dashboard-series';
import {
  formatReplayMetric,
  formatReplayNumber,
  replayDataDate,
  replayMetricUnit,
  replayEvidence,
  replayPeak,
  replayRunUrl,
  replaySeriesCount,
} from './replay-result';

const COPY = {
  en: {
    loading: 'Loading measured results…',
    noData: 'No measured point matches this comparison.',
    at: 'at',
    userSpeed: 'tok/s/user',
    series: 'series shown',
    settings: 'Settings',
    close: 'Close',
    speed: 'Speed per user',
    throughput: 'Throughput',
    cost: 'Cost',
    power: 'Power',
    data: 'Data',
    preview: 'Preview: results may change as validation continues.',
    run: 'Open run',
    export: 'Export',
    cite: 'Cite',
    copied: 'Copied',
    copy: 'Copy link',
    runs: 'Pinned evidence',
    current: 'Latest',
    baseline: 'Baseline',
    noShared: 'No measured point at the same concurrency; no delta calculated.',
    throughputDelta: 'Result Δ',
    speedDelta: 'User-speed Δ',
    conditions: 'Measured configuration',
  },
  zh: {
    loading: '正在加载实测结果……',
    noData: '此对比没有匹配的实测点。',
    at: '@',
    userSpeed: 'tok/s/用户',
    series: '条曲线',
    settings: '设置',
    close: '关闭',
    speed: '单用户速度',
    throughput: '吞吐量',
    cost: '成本',
    power: '功耗',
    data: '数据日期',
    preview: '预览：验证和发布期间结果可能调整。',
    run: '打开运行记录',
    export: '导出',
    cite: '引用',
    copied: '已复制',
    copy: '复制链接',
    runs: '固定的运行证据',
    current: '最新',
    baseline: '基线',
    noShared: '相同并发数下没有实测点，因此不计算差值。',
    throughputDelta: '结果变化',
    speedDelta: '单用户速度变化',
    conditions: '实测配置',
  },
} as const;

export function ReplayResultStatement() {
  const locale = useLocale();
  const t = COPY[locale];
  const { graphs: inferenceGraphs } = useInferenceData();
  const series = useReplaySeriesToggle();
  const graphs = series?.graphs ?? inferenceGraphs;
  const { selectedYAxisMetric, selectedXAxisMode } = useInferenceDisplay();
  const speedUnit =
    selectedXAxisMode === 'interactivity' ? t.userSpeed : locale === 'zh' ? '秒/请求' : 's/request';
  const peak = replayPeak(graphs);
  const count = replaySeriesCount(graphs);
  return (
    <div className="r2-result-line" data-testid="replay-result" aria-live="polite">
      {peak ? (
        <>
          <span className="r2-result-value">
            {getHardwareConfig(peak.point.hwKey, peak.point.model).label} ·{' '}
            {formatReplayMetric(peak.point.y, selectedYAxisMetric as MetricConfigKey, locale)}{' '}
            {replayMetricUnit(selectedYAxisMetric as MetricConfigKey, locale)}
          </span>
          <span className="r2-result-context">
            {t.at} {formatReplayNumber(peak.point.x, locale)} {speedUnit} ·{' '}
            {formatReplayNumber(peak.point.conc, locale)} concurrent · {count} {t.series}
          </span>
        </>
      ) : (
        <span>{t.loading}</span>
      )}
    </div>
  );
}

export function ReplayDashboardHeader({
  settingsOpen,
  onSettingsChange,
}: {
  settingsOpen: boolean;
  onSettingsChange: (open: boolean) => void;
}) {
  const locale = useLocale();
  const t = COPY[locale];
  const { selectedModel, selectedScenario, selectedPrecisions } = useInferenceFilters();
  const { selectedYAxisMetric } = useInferenceDisplay();
  const { setSelectedYAxisMetric } = useInferenceActions();
  const metrics: { key: MetricConfigKey; label: string }[] = [
    { key: 'y_tokensPerDollarH', label: t.cost },
    { key: 'y_tpPerGpu', label: t.throughput },
    { key: 'y_tpPerMw', label: t.power },
  ];
  return (
    <section className="r2-dashboard-header" data-testid="replay-dashboard-header">
      <div className="r2-condition-strip">
        <span className="r2-condition-model">{getModelLabel(selectedModel)}</span>
        <span>{selectedScenario}</span>
        <span>{selectedPrecisions.join(' · ') || 'FP4'}</span>
        <div className="r2-dashboard-actions">
          <ReplaySeriesToggle />
          <button
            type="button"
            className="r2-settings-button"
            aria-expanded={settingsOpen}
            aria-controls="r2-chart-settings"
            onClick={() => {
              onSettingsChange(!settingsOpen);
              track('replay_settings_toggled', { enabled: !settingsOpen });
            }}
          >
            <Settings2 aria-hidden /> {settingsOpen ? t.close : t.settings}
          </button>
        </div>
      </div>
      <div className="r2-metric-tabs" role="group" aria-label={t.throughput}>
        {metrics.map((metric) => (
          <button
            key={metric.key}
            type="button"
            aria-pressed={selectedYAxisMetric === metric.key}
            onClick={() => {
              setSelectedYAxisMetric(metric.key);
              track('replay_metric_changed', { metric: metric.key });
            }}
          >
            {metric.label}
          </button>
        ))}
      </div>
      <ReplayResultStatement />
    </section>
  );
}

export async function copyReplayText(value: string): Promise<void> {
  await navigator.clipboard.writeText(value);
}

export function ReplayProvenance({ sharePath }: { sharePath?: string }) {
  const locale = useLocale();
  const t = COPY[locale];
  const { graphs: inferenceGraphs } = useInferenceData();
  const series = useReplaySeriesToggle();
  const graphs = series?.graphs ?? inferenceGraphs;
  const [copied, setCopied] = useState<'cite' | 'link' | null>(null);
  const date = replayDataDate(graphs);
  const runUrl = replayRunUrl(graphs);
  const hasPreview = graphs.some((graph) => graph.data.some(isPreviewResult));
  const copy = async (kind: 'cite' | 'link') => {
    const path = sharePath ?? `${window.location.pathname}${window.location.search}`;
    const url = new URL(path, window.location.origin);
    if (document.documentElement.dataset.uiv)
      url.searchParams.set('uiv', document.documentElement.dataset.uiv);
    const text =
      kind === 'cite'
        ? `InferenceX. ${document.title}${date ? `. Data from ${date}` : ''}. ${runUrl ?? url.href}`
        : url.href;
    await copyReplayText(text);
    setCopied(kind);
    track('replay_provenance_copied', { kind });
    window.setTimeout(() => setCopied(null), 1600);
  };
  return (
    <div className="r2-provenance" data-testid="replay-provenance">
      <span>
        {t.data}: <time dateTime={date ?? undefined}>{date ?? '—'}</time>
      </span>
      {runUrl ? (
        <a href={runUrl} target="_blank" rel="noopener noreferrer">
          <ExternalLink aria-hidden /> {t.run}
        </a>
      ) : null}
      <button
        type="button"
        onClick={(event) => {
          const root = event.currentTarget.closest('[data-replay-provenance-root]');
          const button = root?.querySelector<HTMLButtonElement>('[data-testid="export-button"]');
          button?.click();
          track('replay_export_opened');
        }}
      >
        <Download aria-hidden /> {t.export}
      </button>
      <button type="button" onClick={() => void copy('cite')}>
        {copied === 'cite' ? <Check aria-hidden /> : <FileText aria-hidden />}
        {copied === 'cite' ? t.copied : t.cite}
      </button>
      <button type="button" onClick={() => void copy('link')}>
        {copied === 'link' ? <Check aria-hidden /> : <Copy aria-hidden />}
        {copied === 'link' ? t.copied : t.copy}
      </button>
      {hasPreview ? (
        <span className="r2-preview-footnote" data-testid="replay-preview-note">
          {t.preview}
        </span>
      ) : null}
    </div>
  );
}

function EvidenceRow({
  measurement,
  label,
  locale,
  metric,
  valueUnit,
  speedUnit,
}: {
  measurement: NonNullable<ReturnType<typeof replayEvidence>>['current'];
  label: string;
  locale: 'en' | 'zh';
  metric: MetricConfigKey;
  valueUnit: string;
  speedUnit: string;
}) {
  const { point } = measurement;
  return (
    <div className="r2-evidence-row">
      <span className="r2-evidence-pin">{label}</span>
      <strong>{getHardwareConfig(point.hwKey, point.model).label}</strong>
      <span>{point.curve_date ?? point.date}</span>
      <span>
        {point.precision?.toUpperCase()} · {point.framework}
      </span>
      <span>
        {formatReplayMetric(point.y, metric, locale)} {valueUnit}
      </span>
      <span>
        {formatReplayNumber(point.x, locale)} {speedUnit}
      </span>
      <span>{point.conc} concurrent</span>
      {point.run_url ? (
        <a href={point.run_url} target="_blank" rel="noopener noreferrer" aria-label="Open run">
          <ExternalLink aria-hidden />
        </a>
      ) : null}
    </div>
  );
}

export function ReplayEvidencePanel() {
  const locale = useLocale();
  const t = COPY[locale];
  const { graphs: inferenceGraphs } = useInferenceData();
  const series = useReplaySeriesToggle();
  const graphs = series?.graphs ?? inferenceGraphs;
  const { selectedYAxisMetric, selectedXAxisMode } = useInferenceDisplay();
  const evidence = replayEvidence(graphs);
  if (!evidence) return null;
  const valueUnit = replayMetricUnit(selectedYAxisMetric as MetricConfigKey, locale);
  const speedUnit =
    selectedXAxisMode === 'interactivity' ? t.userSpeed : locale === 'zh' ? '秒/请求' : 's/request';
  return (
    <section className="r2-evidence-panel" aria-label={t.runs} data-testid="replay-evidence">
      <h2>{t.runs}</h2>
      <EvidenceRow
        measurement={evidence.current}
        label={t.current}
        locale={locale}
        metric={selectedYAxisMetric as MetricConfigKey}
        valueUnit={valueUnit}
        speedUnit={speedUnit}
      />
      {evidence.baseline ? (
        <EvidenceRow
          measurement={evidence.baseline}
          label={t.baseline}
          locale={locale}
          metric={selectedYAxisMetric as MetricConfigKey}
          valueUnit={valueUnit}
          speedUnit={speedUnit}
        />
      ) : null}
      <p className="r2-evidence-delta">
        {evidence.sharedConcurrency ? (
          <>
            {t.throughputDelta}{' '}
            <strong>
              {evidence.throughputDeltaPct === null
                ? '—'
                : `${evidence.throughputDeltaPct >= 0 ? '+' : ''}${formatReplayNumber(evidence.throughputDeltaPct, locale)}%`}
            </strong>
            {' · '}
            {t.speedDelta}{' '}
            <strong>
              {evidence.interactivityDeltaPct === null
                ? '—'
                : `${evidence.interactivityDeltaPct >= 0 ? '+' : ''}${formatReplayNumber(evidence.interactivityDeltaPct, locale)}%`}
            </strong>
          </>
        ) : (
          t.noShared
        )}
      </p>
    </section>
  );
}
