import { GPU_CHART_METRICS, type GpuSpec } from './gpu-specs';

type ChartMetric = (typeof GPU_CHART_METRICS)[number];

/** URL-safe chip key derived from the display name, e.g. `H100 SXM` → `h100-sxm`. */
export function chipKey(spec: GpuSpec): string {
  return spec.name.toLowerCase().replaceAll(/\s+/gu, '-');
}

/** The radar's axes, in drawing order. */
export const RADAR_METRICS = GPU_CHART_METRICS.filter(
  (m) => m.key !== 'scaleUpWorldSize' && m.key !== 'scaleOutBandwidth',
);

/** The value each axis is scaled by: the largest among `specs`, at least 1. */
export function radarMaximums(
  specs: readonly GpuSpec[],
  metrics: readonly ChartMetric[] = RADAR_METRICS,
): number[] {
  return metrics.map((metric) => {
    const values = specs
      .map((spec) => metric.getValue(spec))
      .filter((v): v is number => v !== null);
    return Math.max(...values, 1);
  });
}

/** Pass every chip and filter the result: a subset would rescale the axes. */
export function normalizeGpuValues(
  specs: readonly GpuSpec[],
  metrics: readonly ChartMetric[] = RADAR_METRICS,
): { gpu: GpuSpec; values: (number | null)[] }[] {
  const maxValues = radarMaximums(specs, metrics);
  return specs.map((gpu) => ({
    gpu,
    values: metrics.map((metric, i) => {
      const raw = metric.getValue(gpu);
      return raw === null ? null : raw / maxValues[i];
    }),
  }));
}
