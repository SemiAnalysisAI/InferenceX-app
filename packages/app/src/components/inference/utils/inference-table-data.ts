import type {
  AggDataEntry,
  InferenceData,
  PowerBasisFieldKey,
  YAxisMetricKey,
} from '@/components/inference/types';
import { remapInferencePoint } from '@/lib/charts/chart-utils';
import type { Locale } from '@/lib/i18n/i18n';
import type { CachedShareSource } from '@/lib/power/active-token-energy';
import { QUERY_WEIGHT_SOURCE_LABELS } from '@/lib/power/query-energy';
import type { SystemPowerUnsupportedReason } from '@/lib/power/modeled-system-power';

/** Table candidates keep GPU measurements even when the all-in model cannot run. */
export function allInMeasuredTableData(
  data: readonly InferenceData[],
  metricKey: YAxisMetricKey,
  xAxisField: keyof AggDataEntry,
): InferenceData[] {
  return data
    .filter((point) => Number.isFinite(point.measuredAvgPower?.y) && point.measuredAvgPower!.y > 0)
    .map((point) => ({
      ...remapInferencePoint(point, metricKey, xAxisField),
      // InferenceData requires a number. This sentinel is table-only; exports use null/blank.
      y: point[metricKey]?.y ?? NaN,
    }));
}

export function inferenceTableYValue(point: InferenceData, yPath?: string): number | null {
  const key = yPath?.split('.')[0] as YAxisMetricKey | undefined;
  const value = point.powerVariant || !key ? point.y : point[key]?.y;
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

export type AllInUnavailableReason =
  | SystemPowerUnsupportedReason
  | 'energy'
  | 'idle'
  | 'model-unavailable';

const ALL_IN_MEASURED_ENERGY_FIELDS: ReadonlySet<string> = new Set<PowerBasisFieldKey>([
  'itModeledJPerOutputToken',
  'itModeledJPerTotalToken',
  'itModeledWhPerSuccessfulQuery',
  'itModeledMedianWhPerSuccessfulQuery',
  'itModeledP90WhPerSuccessfulQuery',
  'utilityModeledJPerOutputToken',
  'utilityModeledJPerTotalToken',
  'utilityModeledWhPerSuccessfulQuery',
  'utilityModeledMedianWhPerSuccessfulQuery',
  'utilityModeledP90WhPerSuccessfulQuery',
]);

export function allInMeasuredUnavailableReason(
  point: InferenceData,
  metricKey: string,
): AllInUnavailableReason | null {
  if (Number.isFinite(point[metricKey as YAxisMetricKey]?.y)) return null;
  if (point.modeledSystemPower?.status === 'unsupported') return point.modeledSystemPower.reason;
  if (point.utilization?.removed.includes(metricKey)) return 'idle';
  if (
    point.modeledSystemPower?.status === 'supported' &&
    ALL_IN_MEASURED_ENERGY_FIELDS.has(metricKey)
  )
    return 'energy';
  return 'model-unavailable';
}

const REASONS: Record<AllInUnavailableReason, Record<Locale, string>> = {
  workload: { en: 'Unsupported workload', zh: '不支持此工作负载' },
  hardware: { en: 'Unsupported hardware', zh: '不支持此硬件' },
  telemetry: { en: 'GPU telemetry missing or invalid', zh: 'GPU 遥测缺失或无效' },
  'gpu-count': { en: 'GPU count missing or inconsistent', zh: 'GPU 数量缺失或不一致' },
  topology: { en: 'Unsupported topology', zh: '不支持此拓扑' },
  'role-power': { en: 'Role power incomplete', zh: 'Prefill 或 decode 功耗不完整' },
  'model-domain': { en: 'Outside model range', zh: '超出模型适用范围' },
  energy: { en: 'Measured energy unavailable', zh: '缺少实测能耗' },
  idle: { en: 'No idle window for this utilization', zh: '此服务时长占比下缺少空闲窗口' },
  'model-unavailable': { en: 'All-in estimate unavailable', zh: '整体功耗估算不可用' },
};

export function allInMeasuredReasonLabel(reason: AllInUnavailableReason, locale: Locale): string {
  return REASONS[reason][locale];
}

export function allInMeasuredStatusLabel(
  point: InferenceData,
  metricKey: string,
  locale: Locale,
): string {
  const reason = allInMeasuredUnavailableReason(point, metricKey);
  return reason === null
    ? locale === 'zh'
      ? '可用'
      : 'Available'
    : allInMeasuredReasonLabel(reason, locale);
}

const CACHED_SHARE_SOURCE: Record<CachedShareSource, Record<Locale, string>> = {
  measured: { en: 'Measured', zh: '实测' },
  assumed: { en: 'Assumed', zh: '假设' },
};

export function cachedShareSourceLabel(source: CachedShareSource, locale: Locale): string {
  return CACHED_SHARE_SOURCE[source][locale];
}

/** The prompt share a J per active token point drops as cached, with its source: `98.4% (Measured)`. */
export function cachedShareLabel(point: InferenceData, locale: Locale): string {
  const energy = point.active_token_energy;
  if (!energy) return '';
  const share = `${(energy.cachedShare * 100).toFixed(1)}%`;
  const source = cachedShareSourceLabel(energy.cachedShareSource, locale);
  return locale === 'zh' ? `${share}（${source}）` : `${share} (${source})`;
}

/** The request split behind a median or P90 per query, in the cards' words: `all tokens (Assumed)`. */
export function querySplitLabel(point: InferenceData, locale: Locale): string {
  const split = point.query_energy;
  return split ? QUERY_WEIGHT_SOURCE_LABELS[split.weightSource][locale] : '';
}
