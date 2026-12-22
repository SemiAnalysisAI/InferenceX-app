import { useEffect } from 'react';

import { useChartSeriesParam } from '@/hooks/useChartSeriesParam';
import { track } from '@/lib/analytics/analytics';
import { computeHiddenToggle } from '@/lib/shared/toggle-set';

import { applySeriesEmphasis } from './series-emphasis';

function emphasize(chartId: string, key: string | null) {
  const svg = document
    .querySelector(`#${chartId}`)
    ?.querySelector<SVGSVGElement>('svg[data-testid="d3-chart-svg"]');
  if (svg) applySeriesEmphasis(svg, key);
}

export function useSeriesLegend(keys: readonly string[], chartId: string, test?: string) {
  const [hidden, setHidden] = useChartSeriesParam('u_hidden', keys);
  const onItemHoverEnd = () => emphasize(chartId, null);
  const signature = JSON.stringify(keys);
  useEffect(() => () => emphasize(chartId, null), [chartId, signature]);

  const change = (key: string, hide: boolean) => {
    onItemHoverEnd();
    if (hide && keys.length - hidden.size <= 1) return;
    setHidden(computeHiddenToggle(keys, hidden, key, hide));
    if (test) track('ubenchx_series_toggled', { test, series: key });
    else track('ubenchx_gpu_toggled', { gpu: key });
  };

  return {
    hidden,
    select: (key: string) => change(key, false),
    remove: (key: string) => change(key, true),
    onItemHover: (key: string) => emphasize(chartId, key),
    onItemHoverEnd,
    reset: () => {
      onItemHoverEnd();
      setHidden(new Set());
      track('ubenchx_legend_filter_reset');
    },
  };
}
