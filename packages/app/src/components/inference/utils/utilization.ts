import type { InferenceData, PointUtilization } from '../types';
import { getMeasuredMetricConfig } from '../measured-metric-config';
import { METRIC_CONFIG_KEYS } from '../metric-registry';
import type { Locale } from '@/lib/i18n/i18n';
import { isPositive, modeledItWattsPerGpu, type PowerBasis } from '@/lib/power/power-basis';

export const UTILIZATION_DEFAULT = 100;
export const UTILIZATION_MIN = 10;

export function parseUtilization(raw: string | null | undefined): number | null {
  if (raw === null || raw === undefined || !/^\d{1,3}$/u.test(raw)) return null;
  const value = Number(raw);
  return value >= UTILIZATION_MIN && value <= UTILIZATION_DEFAULT ? value : null;
}

export const UTILIZATION_QUALIFIER: Record<Locale, (pct: number) => string> = {
  en: (pct) => ` at an assumed ${pct}% utilization`,
  zh: (pct) => `（假设服务时长占比 ${pct}%）`,
};

export function utilizationMultiplier(utilizationPct: number, idleRatio: number): number {
  return 1 + ((100 - utilizationPct) / utilizationPct) * idleRatio;
}

const BOUNDARY_RATIO: Partial<Record<PowerBasis, keyof PointUtilization['multipliers']>> = {
  'gpu-measured': 'gpu',
  'it-modeled': 'it',
  'utility-modeled': 'it',
};

const UTILIZATION_FIELDS: ReadonlyMap<string, keyof PointUtilization['multipliers']> = new Map(
  METRIC_CONFIG_KEYS.flatMap((key) => {
    const config = getMeasuredMetricConfig(key);
    const ratio =
      config?.family === 'energy' && config.scope === 'all' ? BOUNDARY_RATIO[config.basis] : null;
    return ratio ? [[key.slice(2), ratio] as const] : [];
  }),
);

export function utilizationAppliesTo(metricConfigKey: string): boolean {
  return UTILIZATION_FIELDS.has(metricConfigKey.slice(2));
}

function idleRatios(
  point: InferenceData,
): Record<keyof PointUtilization['multipliers'], number | null> {
  const servingIt = modeledItWattsPerGpu(point);
  const idleIt =
    point.modeledSystemPower?.status === 'supported' ? point.modeledSystemPower.idle : null;
  return {
    gpu:
      isPositive(point.idle_avg_power_w) && isPositive(point.avg_power_w)
        ? point.idle_avg_power_w / point.avg_power_w
        : null,
    it: idleIt && servingIt !== null ? idleIt.itWattsPerGpu / servingIt : null,
  };
}

export function hasIdleWindow(point: InferenceData, metricConfigKey: string): boolean {
  const boundary = UTILIZATION_FIELDS.get(metricConfigKey.slice(2));
  return boundary !== undefined && idleRatios(point)[boundary] !== null;
}

export function applyUtilization(
  points: InferenceData[],
  metricConfigKey: string,
  utilizationPct: number,
): { points: InferenceData[]; hidden: number } {
  if (utilizationPct === UTILIZATION_DEFAULT || !utilizationAppliesTo(metricConfigKey)) {
    return { points, hidden: 0 };
  }
  const selected = metricConfigKey.slice(2) as keyof InferenceData;
  let hidden = 0;
  const scaled = points.map((point) => {
    const ratios = idleRatios(point);
    const multipliers = {
      gpu: ratios.gpu === null ? null : utilizationMultiplier(utilizationPct, ratios.gpu),
      it: ratios.it === null ? null : utilizationMultiplier(utilizationPct, ratios.it),
    };
    const removed: string[] = [];
    const next: InferenceData = {
      ...point,
      utilization: { pct: utilizationPct, multipliers, removed },
    };
    const fields = next as unknown as Record<string, { y: number } | undefined>;
    for (const [field, boundary] of UTILIZATION_FIELDS) {
      const value = fields[field];
      if (!value) continue;
      const multiplier = multipliers[boundary];
      if (multiplier === null) {
        delete fields[field];
        removed.push(field);
        if (field === selected) hidden++;
      } else fields[field] = { ...value, y: value.y * multiplier };
    }
    const active = next.active_token_energy;
    if (active && multipliers.gpu !== null) {
      next.active_token_energy = {
        ...active,
        joulesPerToken: active.joulesPerToken * multipliers.gpu,
        joulesPerTotalToken: active.joulesPerTotalToken * multipliers.gpu,
      };
    }
    return next;
  });
  return { points: scaled, hidden };
}
