import { useEffect, useMemo, useState } from 'react';

import { track } from '@/lib/analytics/analytics';
import { computeToggle } from '@/lib/shared/toggle-set';

import { applySeriesEmphasis } from './series-emphasis';

function emphasize(chartId: string, key: string | null) {
  const svg = document
    .querySelector(`#${chartId}`)
    ?.querySelector<SVGSVGElement>('svg[data-testid="d3-chart-svg"]');
  if (svg) applySeriesEmphasis(svg, key);
}

export function useSeriesLegend(keys: readonly string[], chartId: string, test?: string) {
  const [excluded, setHidden] = useState<ReadonlySet<string>>(() => new Set());
  // A control change can replace the series without remounting its chart.
  const hidden = useMemo(() => {
    const remaining = new Set(keys.filter((key) => excluded.has(key)));
    return remaining.size === keys.length ? new Set<string>() : remaining;
  }, [keys, excluded]);
  const onItemHoverEnd = () => emphasize(chartId, null);
  const signature = JSON.stringify(keys);
  useEffect(() => () => emphasize(chartId, null), [chartId, signature]);

  const change = (key: string, hide: boolean) => {
    onItemHoverEnd();
    const active = new Set(keys.filter((name) => !hidden.has(name)));
    if (hide) {
      if (active.size <= 1) return;
      setHidden(new Set([...hidden, key]));
    } else {
      const next = computeToggle(active, key, new Set(keys));
      setHidden(new Set(keys.filter((name) => !next.has(name))));
    }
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
