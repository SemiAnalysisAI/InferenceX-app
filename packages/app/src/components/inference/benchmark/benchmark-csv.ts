import { buildCsv } from '@/lib/export/csv-export';
import type { Locale } from '@/lib/i18n/i18n';
import type { QuickFilters } from '../types';
import { comparisonEntryDate } from '../utils/comparisonEntry';
import { bracket, overlayDate, type Curve, type Match, type Reading } from './benchmark-data';
import { benchmarkWarnings } from './benchmark-warnings';

interface ExportScope {
  locale?: Locale;
  model: string;
  date: string;
  metric: string;
  tcoBasis: string;
  memoryBasis: string;
  speed: number;
  bestPerSku: boolean;
  selectedRunId: string;
  selectedPrecisions: readonly string[];
  quickFilters: QuickFilters;
  curves: readonly Curve[];
  ranked: Reading[];
  comparison: Match | null;
}

/** Keep unrounded estimates and both hardware keys. The full chart exports the underlying measurements. */
export function benchmarkCsv({
  locale = 'en',
  model,
  date,
  metric,
  tcoBasis,
  memoryBasis,
  speed,
  bestPerSku,
  selectedRunId,
  selectedPrecisions,
  quickFilters,
  curves,
  ranked,
  comparison,
}: ExportScope) {
  const headers = [
    'model',
    'date',
    'scenario',
    'source',
    'p90_tok/s/user',
    'metric',
    'tco_basis',
    'memory_basis',
    'selection',
    'gpu',
    'hw_key',
    'precision',
    'value',
    'preview',
    'baseline_gpu',
    'baseline_hw_key',
    'baseline_precision',
    'baseline_value',
    'baseline_preview',
    'change_fraction',
    'best_per_sku',
    'snapshot_run_id',
    'curve_date',
    'baseline_curve_date',
    'measurement_dates',
    'baseline_measurement_dates',
  ];
  function measurementDates(reading: Reading) {
    const dates = bracket(reading.points, speed).map((p) =>
      comparisonEntryDate(p.actualDate ?? p.date),
    );
    return [...new Set(dates)].join('|');
  }
  const unofficialDate = overlayDate(curves);
  const row = (a: Reading, b?: Reading, delta?: number) => [
    model,
    a.source === 'official' ? date : unofficialDate,
    'agentic-traces',
    a.source,
    speed,
    metric,
    tcoBasis,
    memoryBasis,
    'best_visible_at_speed',
    a.gpu,
    a.hwKey,
    a.precision,
    a.value,
    a.preview,
    b?.gpu,
    b?.hwKey,
    b?.precision,
    b?.value,
    b?.preview,
    delta,
    bestPerSku,
    a.source === 'official' ? selectedRunId : undefined,
    comparisonEntryDate(a.date),
    b && comparisonEntryDate(b.date),
    measurementDates(a),
    b && measurementDates(b),
  ];
  const rows = comparison
    ? [row(comparison.subject, comparison.baseline, comparison.change)]
    : ranked.map((a) => row(a));
  const exported = comparison ? [comparison.subject, comparison.baseline] : ranked;
  const visible = [...new Set(curves.map((curve) => curve.hwKey))].toSorted();
  // Only the comments are localized. Consumers can parse the same columns in both languages.
  const notes =
    locale === 'zh'
      ? [
          '每款加速器取当前可见配置在目标速度下的最高读数。没有读数的系统不列入结果。',
          'best_per_sku 记录排名前应用的图表筛选条件。各读数可能来自不同的配置。',
          'date 表示官方快照日期或非官方测试日期。非官方测试跨多个日期时，此项留空。',
          'measurement_dates 表示目标速度对应的实测点日期。若读数为估算值，则列出相邻实测点的日期。',
          'preview 和 baseline_preview 标记整条曲线是否包含预览数据。目标速度处的读数可能只用到已发布的数据。',
          `所选精度：${selectedPrecisions.join('|')}`,
          `当前可见的硬件标识：${visible.join('|')}`,
        ]
      : [
          'Each accelerator contributes its highest visible reading at this speed. Systems without a reading are omitted.',
          'best_per_sku records the chart filter applied before ranking. Readings may come from different configurations.',
          'date is the official snapshot or the unofficial run date. It is blank for runs with multiple dates.',
          'measurement_dates are the test dates at or bracketing the target speed.',
          'preview and baseline_preview flag the entire curve if any run is a preview. The value at the target speed may use only published runs.',
          `Selected precisions: ${selectedPrecisions.join('|')}`,
          `Visible hardware keys: ${visible.join('|')}`,
        ];
  return buildCsv(headers, rows, [
    ...notes,
    ...Object.entries(quickFilters)
      .filter(([, values]) => values?.length)
      .map(([key, values]) =>
        locale === 'zh'
          ? `筛选条件 ${key}：${values.join('|')}`
          : `Filter ${key}: ${values.join('|')}`,
      ),
    ...benchmarkWarnings(exported, model, locale, speed).map(({ text, href }) =>
      href ? `${text} ${href}` : text,
    ),
  ]);
}
