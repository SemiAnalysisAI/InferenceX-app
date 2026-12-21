'use client';

import { useMemo, useState } from 'react';
import { ArrowUpRight, Maximize2 } from 'lucide-react';
import { useInferenceDisplay, useInferenceFilters } from '@/components/inference/InferenceContext';
import type { InferenceData, RenderableGraph } from '@/components/inference/types';
import ScatterGraph from '@/components/inference/ui/ScatterGraph';
import { getHardwareConfig } from '@/lib/catalog/constants';
import { getModelLabel } from '@/lib/catalog/data-mappings';
import { getDisplayLabel, updateRepoUrl } from '@/lib/shared/utils';
import { metricLabel, xAxisLabel } from '@/lib/charts/chart-utils';
import { useLocale } from '@/lib/i18n/use-locale';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import { track } from '@/lib/analytics/analytics';
import { atlasSeries } from './selection';
import { atlasMetrics } from './controls';
import { Provenance } from './provenance';
import { useAtlas } from './use-atlas';

function format(value: number) {
  return value.toLocaleString('en-US', {
    notation: value >= 100000 ? 'compact' : 'standard',
    maximumFractionDigits: 2,
  });
}
function name(point: InferenceData) {
  return getDisplayLabel(getHardwareConfig(point.hwKey, point.model));
}
const tones = [
  '--atlas-tone-1',
  '--atlas-tone-2',
  '--atlas-tone-3',
  '--atlas-tone-4',
  '--atlas-tone-5',
];

export function AtlasChart({
  chartId,
  graph,
  home,
  rows,
  expand,
}: {
  chartId: string;
  graph: RenderableGraph;
  home: boolean;
  rows: InferenceData[];
  expand: () => void;
}) {
  const locale = useLocale(),
    zh = locale === 'zh';
  const { selectedYAxisMetric } = useInferenceDisplay();
  const { selectedModel } = useInferenceFilters();
  const variant = useAtlas();
  const phone = useMediaQuery('(max-width: 700px)');
  const [highlight, setHighlight] = useState('');
  const { points, selected, total } = useMemo(() => atlasSeries(rows), [rows]);
  const featured = selected.find((p) => p.hwKey === highlight) ?? selected[0];
  const colors = useMemo(
    () =>
      new Map(
        selected.map((p, index) => [p.hwKey, featured === p ? '--atlas-accent' : tones[index]]),
      ),
    [selected, featured],
  );
  if (!featured) return null;
  const metric = atlasMetrics.find((m) => m.key === selectedYAxisMetric);
  const xLabel = xAxisLabel(graph.chartDefinition, locale);
  const xUnit = xLabel.match(/\((?<unit>[^()]*)\)$/u)?.groups?.unit ?? xLabel;
  const yLabel = metricLabel(graph.chartDefinition, selectedYAxisMetric, locale);
  const featuredRows = [featured, ...points.filter((p) => p !== featured)];
  const change = (point: InferenceData) => {
    setHighlight(point.hwKey);
    track('atlas_hardware_highlighted', { gpu: point.hwKey });
  };
  return (
    <figure
      data-testid="chart-figure"
      className={home ? 'atlas-figure' : 'atlas-figure atlas-analysis'}
    >
      <div className="atlas-result" aria-live="polite">
        <span>
          {name(featured)} {zh ? '峰值' : 'reaches'}{' '}
          <strong>
            {format(featured.y)} {metric?.unit}
          </strong>
          {zh ? '，对应' : ' at'} {format(featured.x)} {xUnit}
        </span>
        {!home && (
          <button onClick={expand}>
            <Maximize2 size={14} />
            {zh ? '全部曲线' : 'All series'} ({total})
          </button>
        )}
      </div>
      <div className="atlas-chart-body">
        <div className="atlas-key">
          <div className="atlas-key-title">
            {zh ? '各曲线峰值' : 'Series peaks'}
            <span>{metric?.unit}</span>
          </div>
          {selected.map((p, index) => (
            <button
              key={p.hwKey}
              title={`${name(p)} · ${p.precision}`}
              aria-label={`${name(p)} · ${p.precision} · ${format(p.y)} ${metric?.unit}`}
              aria-pressed={featured === p}
              onClick={() => change(p)}
            >
              <i style={{ background: `var(${colors.get(p.hwKey)})` }} />
              <span>{getHardwareConfig(p.hwKey, p.model).label}</span>
              <b>{format(p.y)}</b>
              <small>
                {index === 0 ? (zh ? '所示最高' : 'Highest shown') : p.precision.toUpperCase()}
              </small>
            </button>
          ))}
        </div>
        <div className="atlas-plot">
          <ScatterGraph
            chartId={chartId}
            modelLabel={graph.model}
            caption={
              <div className="atlas-export-key">
                <strong>
                  {getModelLabel(selectedModel)} ·{' '}
                  {featured.actualDate || featured.curve_date || featured.date}
                </strong>
                {selected.map((p) => (
                  <span key={p.hwKey}>
                    <i style={{ background: `var(${colors.get(p.hwKey)})` }} />
                    {name(p)} · {p.precision.toUpperCase()}
                  </span>
                ))}
              </div>
            }
            atlasColors={colors}
            data={points}
            xLabel={xLabel}
            yLabel={yLabel}
            chartDefinition={graph.chartDefinition}
            plotHeight={phone ? (home ? 280 : 310) : home ? (variant === 2 ? 333 : 315) : 420}
          />
        </div>
      </div>
      <Provenance chartId={chartId} graph={graph} rows={featuredRows} home={home} compact />
      {!home && (
        <div className="atlas-score">
          <div className="atlas-section">
            <h2>{zh ? '峰值配置' : 'Peak configurations'}</h2>
            <button onClick={expand}>
              {zh ? '完整图表' : 'Full chart'} <ArrowUpRight size={15} />
            </button>
          </div>
          <table>
            <thead>
              <tr>
                <th>{zh ? '系统' : 'System'}</th>
                <th>{metric?.unit}</th>
                <th>{xUnit}</th>
                <th>{zh ? '精度' : 'Precision'}</th>
                <th>{zh ? '并发数' : 'Concurrency'}</th>
                <th>{zh ? '测试记录' : 'Run'}</th>
              </tr>
            </thead>
            <tbody>
              {selected.map((p) => (
                <tr key={p.hwKey}>
                  <th>
                    <button aria-pressed={p === featured} onClick={() => change(p)}>
                      {name(p)}
                    </button>
                  </th>
                  <td data-atlas-score={p.y === selected[0].y ? '' : undefined}>{format(p.y)}</td>
                  <td>{format(p.x)}</td>
                  <td>{p.precision.toUpperCase()}</td>
                  <td>{p.conc}</td>
                  <td>
                    {p.run_url && /^https?:\/\//u.test(p.run_url) ? (
                      <a href={updateRepoUrl(p.run_url)}>
                        {p.actualDate || p.curve_date || p.date}
                        <ArrowUpRight size={13} />
                      </a>
                    ) : (
                      p.date
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </figure>
  );
}
