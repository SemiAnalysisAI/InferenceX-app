import { ChevronRight } from 'lucide-react';

import { track } from '@/lib/analytics/analytics';
import { disaggDeploymentChips, hasPoolSplit } from '@/lib/benchmarks/chip-basis';
import { getInferenceHardwareConfig } from '@/lib/benchmarks/inference-labels';
import { isKvOffloadEnabled } from '@/lib/benchmarks/kv-offload';
import { isPreviewResult } from '@/lib/benchmarks/preview-results';
import { getGpuSpecs, hardwareBaseKey, type TcoBasis } from '@/lib/catalog/constants';
import { getPrecisionLabel, type Precision } from '@/lib/catalog/data-mappings';
import { chipLabel, mixedPoolHardware, mixedPoolLabel } from '@/lib/catalog/pool-specs';
import { hiddenLayoutLabel, hidesParallelism } from '@/lib/catalog/serving-image';
import { useLocale } from '@/lib/i18n/use-locale';
import type { InferenceData } from '../types';
import { comparisonEntryDate } from '../utils/comparisonEntry';
import { pointParallelismLabel } from '../utils/parallelism-label';
import { STRINGS } from './benchmark-copy';
import {
  bracket,
  formatValue,
  percent,
  type Curve,
  type Match,
  type Pair,
  type Reading,
} from './benchmark-data';
import { ink } from './BenchmarkPlot';
import styles from './benchmark.module.css';

const DETAILS = {
  en: {
    precision: 'The two best results use different precisions.',
    both: 'The two best results use different frameworks and precisions.',
    unknown: 'A framework or precision is missing. Each system uses its best available result.',
    internal: 'Internal TCO',
    external: 'External TCO',
    mixed: 'For mixed hardware, the base rate is weighted by the chip count in each pool.',
  },
  zh: {
    precision: '两套系统的最优结果采用了不同的精度。',
    both: '两套系统的最优结果采用的框架和精度均不同。',
    unknown: '缺少框架或精度信息，按各系统的最优结果对比。',
    internal: '内部 TCO',
    external: '外部 TCO',
    mixed: '预填充和解码使用不同芯片时，基准价格按两个池的芯片数量加权计算。',
  },
};

function differences(a: Reading, b: Reading, locale: 'en' | 'zh') {
  const t = DETAILS[locale];
  if (!a.framework || !b.framework || !a.precision || !b.precision) return t.unknown;
  if (a.framework !== b.framework)
    return a.precision === b.precision ? STRINGS[locale].different : t.both;
  return a.precision === b.precision ? null : t.precision;
}

function precision(row: Pick<Reading, 'precision'>) {
  return getPrecisionLabel(row.precision as Precision);
}

function chipCount(point: InferenceData) {
  const count = point.physicalChips ?? disaggDeploymentChips(point);
  return count !== undefined && Number.isInteger(count) && count > 0 ? count : null;
}

function rate(value: number) {
  return value > 0 && Number.isFinite(value) ? `$${value.toFixed(2)}` : '—';
}

export function displayDate(date: string, locale: 'en' | 'zh') {
  const day = new Date(`${comparisonEntryDate(date)}T00:00:00Z`);
  if (!Number.isFinite(day.valueOf())) return date;
  return new Intl.DateTimeFormat(locale === 'zh' ? 'zh-CN' : 'en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(day);
}

export function Delta({ change }: { change: number }) {
  return (
    <span className={styles.delta} data-sign={Math.sign(change)}>
      {percent(change)}
    </span>
  );
}

export function ComparisonTable({
  best,
  speed,
  units,
  onSelect,
}: {
  best: Match;
  speed: number;
  units: string;
  onSelect: (item: Match) => void;
}) {
  const locale = useLocale();
  const t = STRINGS[locale];
  function testDate(row: Reading) {
    const dates = new Set(
      bracket(row.points, speed).map((p) => comparisonEntryDate(p.actualDate ?? p.date)),
    );
    if (dates.size > 1) return t.multipleDates;
    const [date] = dates;
    return date && displayDate(date, locale);
  }
  return (
    <>
      <dl className={styles.results}>
        {[best.subject, best.baseline].map((row, i) => (
          <div key={row.gpu}>
            <dt>
              <i aria-hidden="true" style={{ backgroundColor: ink(i, row.runIndex) }} />
              <span>
                {row.name} {row.preview && <small>{t.preview}</small>}
                {best.subject.precision !== best.baseline.precision && (
                  <small>{precision(row)}</small>
                )}
              </span>
              <small className={styles.testDate}>{testDate(row)}</small>
            </dt>
            <dd>
              {formatValue(row.value)} <small>{units}</small>
            </dd>
          </div>
        ))}
      </dl>
      <button type="button" className={styles.link} onClick={() => onSelect(best)}>
        {t.measurements} <ChevronRight size={16} />
      </button>
    </>
  );
}

interface RatesProps {
  tcoBasis: TcoBasis;
  pair: Pair | null;
  curves: readonly Curve[];
  reference: readonly Curve[];
}

export function Rates({ tcoBasis, pair, curves, reference }: RatesProps) {
  const locale = useLocale();
  const t = STRINGS[locale];
  // A chip can have a published hourly rate even when a run lacks the data
  // for by-use pricing. Keep a linked pair first, even on a fresh page load.
  const available = new Set(curves.map((curve) => hardwareBaseKey(curve.gpu)));
  const chips = new Set(
    pair ? [hardwareBaseKey(pair.subject), hardwareBaseKey(pair.baseline)] : [],
  );
  const known = [...curves, ...reference];
  for (const curve of known) chips.add(hardwareBaseKey(curve.gpu));
  const missing = [...chips].filter((gpu) => !available.has(gpu));
  let hasMixed = false;
  for (const curve of known) {
    for (const point of curve.points) {
      const pools = mixedPoolHardware(point);
      if (!pools) continue;
      hasMixed = true;
      chips.add(hardwareBaseKey(pools.prefillHw));
      chips.add(hardwareBaseKey(pools.decodeHw));
    }
  }
  return (
    <>
      <p className={styles.note}>
        {DETAILS[locale][tcoBasis]} · {t.priceNote} {hasMixed && DETAILS[locale].mixed}
      </p>
      {missing.length > 0 && (
        <p className={styles.note}>
          {t.noPrice} · {missing.map(chipLabel).join(locale === 'zh' ? '、' : ', ')}
        </p>
      )}
      {chips.size === 0 ? (
        <p className={styles.note}>{t.noData}</p>
      ) : (
        <table className={styles.rates}>
          <thead>
            <tr>
              <th>{t.subject}</th>
              <th>{t.standard}</th>
              <th>{t.rental}</th>
            </tr>
          </thead>
          <tbody>
            {[...chips].map((gpu) => {
              const { costh, costr } = getGpuSpecs(gpu, tcoBasis);
              return (
                <tr key={gpu}>
                  <th scope="row">{chipLabel(gpu)}</th>
                  <td>{rate(costh)}</td>
                  <td>{rate(costr)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </>
  );
}

interface DetailProps {
  units: string;
  speed: number;
  rows: Reading[];
  onPoint: (data: { point: InferenceData; row: Reading }) => void;
}

export function MeasurementRows({ units, speed, rows, onPoint }: DetailProps) {
  const locale = useLocale();
  const t = STRINGS[locale];
  const mismatch = rows.length === 2 ? differences(rows[0], rows[1], locale) : null;
  return (
    <>
      {mismatch && <p className={styles.note}>{mismatch}</p>}
      {rows.map((row, index) => (
        <section className={styles.measurements} key={index}>
          <div className={styles.subHead}>
            <strong>
              {row.name}
              {row.preview && ` · ${t.preview}`}
            </strong>
            <strong>
              {formatValue(row.value)} {units}
            </strong>
          </div>
          <p className={styles.secondary}>
            {row.label} · {precision(row)} ·{' '}
            {row.points.some((p) => p.x === speed) ? t.measured : t.estimate} {speed} tok/s/user
          </p>
          <div className={styles.measured}>
            <span>tok/s/user</span>
            <span>{units}</span>
            <span>{t.chips}</span>
            <span>{t.tested}</span>
          </div>
          {bracket(row.points, speed).map((point, i) => (
            <button
              type="button"
              className={styles.measured}
              key={i}
              aria-label={[
                row.name,
                `${t.testSpeed} ${point.x.toFixed(2)} tok/s/user`,
                `${t.measured} ${formatValue(point.y, 5)} ${units}`,
                `${t.chips} ${chipCount(point) ?? '—'}`,
                `${t.tested} ${displayDate(point.actualDate ?? point.date, locale)}`,
              ].join(locale === 'zh' ? '，' : ', ')}
              onClick={() => {
                track('inference_benchmark_measurement_opened', {
                  gpu: row.gpu,
                  point_id: point.id,
                });
                onPoint({ point, row });
              }}
            >
              <span>{point.x.toFixed(2)}</span>
              <span>{formatValue(point.y, 5)}</span>
              <span>{chipCount(point) ?? '—'}</span>
              <span>
                {displayDate(point.actualDate ?? point.date, locale)} <ChevronRight size={14} />
              </span>
            </button>
          ))}
        </section>
      ))}
      <p className={styles.note}>
        {t.equal} {rows.length === 2 && t.evidence}
      </p>
    </>
  );
}

export function PointDetails({
  point,
  row,
  units,
}: {
  point: InferenceData;
  row: Reading;
  units: string;
}) {
  const locale = useLocale();
  const t = STRINGS[locale];
  const ttft =
    (!point.rawMetricKeys || point.rawMetricKeys.includes('p90_ttft')) &&
    Number.isFinite(point.p90_ttft) &&
    point.p90_ttft &&
    point.p90_ttft > 0
      ? `${point.p90_ttft.toFixed(3)} s`
      : null;
  const chips = chipCount(point);
  // A stitched curve can contain both public and preview measurements, or change routers.
  const preview = row.runIndex === null && isPreviewResult(point);
  const config = getInferenceHardwareConfig(point.hwKey, point.model, [point]);
  const seriesLabel = config.suffix.replaceAll(/^\(|\)$/gu, '') || point.framework || row.label;
  const mode = point.offload_mode?.trim().toLowerCase();
  const offloadKnown = point.kv_offloading?.trim() || mode === 'on' || mode === 'off';
  const hideLayout = hidesParallelism(point, chips ?? 0);
  const split =
    !hideLayout && hasPoolSplit(point)
      ? (mixedPoolLabel(point, t) ??
        `${point.num_prefill_gpu} ${t.prefill} + ${point.num_decode_gpu} ${t.decode}`)
      : null;
  const layout = hideLayout
    ? chips === null
      ? null
      : hiddenLayoutLabel(point, chips)
    : pointParallelismLabel(point);
  const fields = [
    [t.testSpeed, `${point.x.toFixed(2)} tok/s/user`],
    [t.measured, `${formatValue(point.y, 6)} ${units}`],
    [t.ttft, ttft],
    [t.chips, chips ?? '—'],
    [t.split, split],
    [t.parallelism, layout],
    [t.kv, offloadKnown ? (isKvOffloadEnabled(point) ? t.on : t.off) : null],
    [t.clients, point.conc],
    [t.tested, displayDate(point.actualDate ?? point.date, locale)],
  ];
  return (
    <>
      <p className={styles.context}>
        {row.name}
        {preview && ` · ${t.preview}`} · {seriesLabel} · {precision(point)}
      </p>
      <dl className={styles.fields}>
        {fields.map(
          ([label, value]) =>
            value !== null &&
            value !== undefined &&
            value !== '' && (
              <div key={label}>
                <dt>{label}</dt>
                <dd>{value}</dd>
              </div>
            ),
        )}
      </dl>
      {point.run_url?.startsWith('https://github.com/') && (
        <a
          className={styles.link}
          href={point.run_url}
          target="_blank"
          rel="noopener noreferrer"
          onClick={() => track('inference_benchmark_source_opened', { gpu: row.gpu })}
        >
          {t.source} ↗
        </a>
      )}
    </>
  );
}
