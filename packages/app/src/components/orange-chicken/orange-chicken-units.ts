import {
  chartDefinitions,
  costMetricFamily,
  isMetricKey,
  metricCostTier,
  METRIC_REGISTRY,
  type MetricKey,
} from '@/components/inference/metric-registry';
import type { KitchenRun } from './orange-chicken-order-board';

/** The chart controls retain their machine-readable value even in the closed phone drawer. */
export function chartMetric() {
  const value = document
    .querySelector<HTMLElement>('[data-testid="yaxis-metric-selector"]')
    ?.dataset.value?.replace(/^y_/u, '');
  return value && isMetricKey(value) ? value : undefined;
}

export function kitchenPrice(metric?: MetricKey) {
  const family = metric && costMetricFamily(metric);
  const plotted = family === 'cost' || family === 'costInput' || family === 'costOutput';
  const secondary = metric && metricCostTier(metric) === 'rental' ? 'costr' : 'costh';
  return {
    plotted,
    unit: plotted && metric ? metric : secondary,
    value: (run: KitchenRun) => (plotted ? run.y : run[secondary]?.y),
  } as const;
}

/** Keep compact receipt units in sync with the stock axis definitions. */
export function stockUnit(metric: 'throughput' | 'user' | 'value', zh = false) {
  const chart = chartDefinitions[0]!;
  const title =
    metric === 'throughput'
      ? METRIC_REGISTRY.tpPerGpu[zh ? 'labelZh' : 'label']
      : metric === 'value'
        ? METRIC_REGISTRY.tokensPerDollarH[zh ? 'labelZh' : 'label']
        : String(zh ? chart.x_labelZh : chart.x_label);
  return title.match(/[（(](?<unit>[^()（）]+)[)）]$/)?.groups?.unit ?? title;
}
