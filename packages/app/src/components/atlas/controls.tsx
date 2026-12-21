'use client';

import { useState, type ReactNode } from 'react';
import { SlidersHorizontal, ChevronDown, ArrowUpRight } from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogTrigger,
  DialogClose,
} from '@/components/ui/dialog';
import { ModelLogo } from '@/components/ui/model-logo';
import {
  useInferenceFilters,
  useInferenceActions,
  useInferenceDisplay,
} from '@/components/inference/InferenceContext';
import { getModelLabel, getScenarioLabel } from '@/lib/catalog/data-mappings';
import { localePath } from '@/lib/i18n/i18n';
import { useLocale } from '@/lib/i18n/use-locale';
import { inferenceModelPath, inferenceModelSlugForModel } from '@/lib/routing/inference-model-slug';
import { track } from '@/lib/analytics/analytics';

export const atlasMetrics = [
  { key: 'y_tokensPerDollarH', en: 'Tokens / $', zh: '每美元 token 数', unit: 'tok/$' },
  { key: 'y_tpPerGpu', en: 'Throughput', zh: '吞吐量', unit: 'tok/s/chip' },
  { key: 'y_tpPerMw', en: 'Power', zh: '功耗效率', unit: 'tok/s/MW' },
];

export function useChartHref() {
  const { selectedModel, selectedRunId, selectedRunDate, selectedPrecisions, selectedScenario } =
    useInferenceFilters();
  const { selectedXAxisMode, selectedYAxisMetric } = useInferenceDisplay();
  const locale = useLocale();
  const params = new URLSearchParams({
    i_xmode: selectedXAxisMode,
    i_metric: selectedYAxisMetric,
    i_seq: selectedScenario,
    i_prec: selectedPrecisions.join(','),
  });
  if (selectedRunDate) params.set('g_rundate', selectedRunDate);
  if (selectedRunId) params.set('g_runid', selectedRunId);
  return `${localePath(inferenceModelPath(inferenceModelSlugForModel(selectedModel) ?? ''), locale)}?${params.toString()}`;
}

export function AtlasControls({
  children,
  home,
  full,
  setFull,
}: {
  children?: ReactNode;
  home: boolean;
  full: boolean;
  setFull: (value: boolean) => void;
}) {
  const locale = useLocale(),
    zh = locale === 'zh';
  const [open, setOpen] = useState(false);
  const { selectedModel, selectedScenario, selectedPrecisions } = useInferenceFilters();
  const { selectedYAxisMetric, selectedXAxisMode } = useInferenceDisplay();
  const { setSelectedYAxisMetric, setSelectedXAxisMode } = useInferenceActions();
  const href = useChartHref();
  const model = (
    <>
      <ModelLogo model={selectedModel} className="size-6" />
      {getModelLabel(selectedModel)}
    </>
  );
  const title = zh ? '图表设置' : 'Settings';
  const metrics = (
    <div className="atlas-tabs" role="group" aria-label={zh ? '指标' : 'Metric'}>
      {atlasMetrics.map((m) => (
        <button
          key={m.key}
          aria-pressed={m.key === selectedYAxisMetric}
          onClick={() => {
            track('atlas_metric_selected', { metric: m.key });
            setSelectedYAxisMetric(m.key);
          }}
        >
          {m[locale]}
        </button>
      ))}
    </div>
  );
  return (
    <div className="atlas-controls">
      {home ? (
        <>
          <div className="atlas-model-head">
            <h1>{model}</h1>
            <a href={href} aria-label={zh ? '打开仪表板' : 'Open dashboard'}>
              <span>{zh ? '打开仪表板' : 'Open dashboard'}</span>
              <ArrowUpRight size={16} />
            </a>
          </div>
          <div className="atlas-home-tabs">
            {metrics}
            <span>
              {getScenarioLabel(selectedScenario, locale)} ·{' '}
              {selectedPrecisions.join(' / ').toUpperCase()}
            </span>
          </div>
        </>
      ) : (
        <>
          <button className="atlas-model" onClick={() => setOpen(true)}>
            {model}
            <ChevronDown size={15} />
          </button>
          <button className="atlas-context" onClick={() => setOpen(true)}>
            {getScenarioLabel(selectedScenario, locale)} ·{' '}
            {selectedPrecisions.join(' / ').toUpperCase()}
            <ChevronDown size={14} />
          </button>
          <div className="atlas-axis">
            <button
              aria-pressed={selectedXAxisMode === 'interactivity'}
              onClick={() => setSelectedXAxisMode('interactivity')}
            >
              {zh ? '交互速度' : 'Interactivity'}
            </button>
            <button
              aria-pressed={selectedXAxisMode === 'e2e'}
              onClick={() => setSelectedXAxisMode('e2e')}
            >
              {zh ? '端到端延迟' : 'E2E latency'}
            </button>
          </div>
          {metrics}
          <Dialog
            open={open}
            onOpenChange={(value) => {
              track('atlas_settings_toggled', { enabled: value });
              setOpen(value);
            }}
          >
            <DialogTrigger className="atlas-settings">
              <SlidersHorizontal size={16} />
              {title}
            </DialogTrigger>
            <DialogContent
              className="atlas-sheet atlas-drawer translate-x-0 translate-y-0"
              aria-describedby={undefined}
            >
              <DialogTitle>{title}</DialogTitle>
              <div className="atlas-switch">
                <label>
                  <input
                    type="checkbox"
                    checked={full}
                    onChange={(e) => setFull(e.target.checked)}
                  />
                  {zh ? '完整图例和分析工具' : 'Full legend and analysis tools'}
                </label>
                <small>
                  {zh
                    ? '概览按峰值选取最多五条带测试记录的曲线。历史对比和非官方测试保留完整图表。'
                    : 'Overview shows up to five systems with linked runs, ranked by peak value. History comparisons and unofficial runs keep the full chart.'}
                </small>
              </div>
              {children}
              <DialogClose className="atlas-done">{zh ? '返回图表' : 'Back to chart'}</DialogClose>
            </DialogContent>
          </Dialog>
        </>
      )}
    </div>
  );
}
