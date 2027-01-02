import { nice } from 'd3';
import { ChevronRight } from 'lucide-react';

import { track } from '@/lib/analytics/analytics';
import { mixedPoolLabel } from '@/lib/catalog/pool-specs';
import { hidesDeployment, hidesParallelism } from '@/lib/catalog/serving-image';
import { useLocale } from '@/lib/i18n/use-locale';
import type { InferenceData } from '../types';
import { STRINGS } from './benchmark-copy';
import { formatValue, samplingAt, type Reading } from './benchmark-data';
import { chipCount, differences, displayDate, measuredSpeed, precision } from './BenchmarkDetails';
import { ink } from './BenchmarkPlot';
import { BenchmarkReadoutMark } from './BenchmarkReadoutMark';
import styles from './TargetMeasurements.module.css';

const LABELS = {
  en: {
    below: 'Below target',
    at: 'At target',
    above: 'Above target',
    result: (speed: number, exact: boolean) => `${exact ? 'Run' : 'Estimate'} at ${speed}`,
    note: 'Estimates follow the fitted curve. Runs outside this interval can affect its slope.',
  },
  zh: {
    below: '低于目标',
    at: '等于目标',
    above: '高于目标',
    result: (speed: number, exact: boolean) => `${speed} 时的${exact ? '测试结果' : '估算值'}`,
    note: '估算值取自拟合曲线，区间外的实测点也可能影响曲线斜率。',
  },
};

interface Props {
  rows: Reading[];
  speed: number;
  units: string;
  /** In Full controls the estimated values are already visible above this table. */
  tableColor?: (row: Reading) => string;
  onPoint: (item: { point: InferenceData; row: Reading }) => void;
}

function offset(value: number) {
  if (value === 0) return '0';
  const n = Math.abs(value);
  return `${value > 0 ? '+' : '−'}${n < 0.005 ? n.toPrecision(1) : n.toFixed(2)}`;
}

/** Every marker represents one actual run. Use a shared horizontal scale for
 * the accelerators, and keep the signed distances in text even on a phone. */
export function TargetMeasurements({ rows, speed, units, tableColor, onPoint }: Props) {
  const locale = useLocale();
  const t = STRINGS[locale];
  const labels = LABELS[locale];
  const mismatch = rows.length === 2 ? differences(rows[0], rows[1], locale) : null;
  const samples = rows.map((row) => samplingAt(row, speed));
  const speeds = samples.flatMap(({ points }) => points.map((p) => p.x));
  const [start, end] = nice(Math.min(...speeds), Math.max(...speeds), 4);
  const position = (x: number) => (x - start) / (end - start);
  const interpolated = samples.some(({ exact }) => !exact);
  const ratio = interpolated ? position(speed) : 0.5;
  const target = `${ratio * 100}%`;
  return (
    <div className={styles.measurements}>
      <div className={styles.layout} data-full={Boolean(tableColor)} data-plot={interpolated}>
        <div className={styles.head}>
          <span className={styles.system}>{t.subject}</span>
          <span>
            tok/s/user
            <small className={styles.short}>
              {t.vs} {speed}
            </small>
          </span>
          <span className={styles.offset}>
            {t.vs} {speed}
          </span>
          {tableColor && interpolated && (
            <span className={styles.axis} aria-hidden>
              <span>{ratio > 0.22 && start}</span>
              <b style={{ left: target }}>{speed}</b>
              <span>{ratio < 0.78 && end}</span>
            </span>
          )}
          <span>{units}</span>
          <span>{t.chips}</span>
          <span>{t.tested}</span>
        </div>
        {samples.map(({ row, points, previews, preview, exact }, index) => (
          <section key={row.gpu} aria-label={row.name}>
            <div className={styles.summary}>
              <strong>
                {(tableColor || samples.length === 2) && (
                  <BenchmarkReadoutMark
                    color={tableColor ? tableColor(row) : ink(index, row.runIndex)}
                    baseline={index === 1}
                  />
                )}
                {row.name}
                {preview && ` · ${t.preview}`}
              </strong>
              <span>
                {row.label} · {precision(row)}
              </span>
              {!tableColor && (
                <span className={styles.estimate}>
                  <strong>
                    {formatValue(row.value)} {units}
                  </strong>
                  <span>{labels.result(speed, exact)}</span>
                </span>
              )}
            </div>
            {points.map((point) => {
              const relation =
                point.x < speed ? labels.below : point.x > speed ? labels.above : labels.at;
              const x = measuredSpeed(point.x);
              const y = formatValue(point.y, 5);
              const count = hidesDeployment(point) ? null : chipCount(point);
              const chips = count ?? '—';
              const pools = hidesParallelism(point, count ?? 0) ? null : mixedPoolLabel(point, t);
              const mix = pools && [pools, precision(point)].filter(Boolean).join(' · ');
              const date = displayDate(point.actualDate ?? point.date, locale);
              const pointPreview = previews.includes(point);
              const gap = offset(point.x - speed);
              const delta = point.x === speed ? labels.at : gap;
              return (
                <button
                  key={point.x}
                  type="button"
                  aria-label={[
                    row.name,
                    `${t.testSpeed} ${x} tok/s/user`,
                    `${t.runValue(units)} ${y} ${units}`,
                    `${t.chips} ${chips}`,
                    `${t.tested} ${date}`,
                    relation,
                    `${gap} tok/s/user`,
                    pointPreview && t.preview,
                    mix,
                  ]
                    .filter(Boolean)
                    .join(locale === 'zh' ? '，' : ', ')}
                  onClick={() => {
                    track('inference_benchmark_measurement_opened', {
                      gpu: row.gpu,
                      point_id: point.id,
                    });
                    onPoint({ point, row });
                  }}
                >
                  <span>
                    {x}
                    <small className={styles.short}>{delta}</small>
                  </span>
                  <span className={styles.offset}>{delta}</span>
                  {interpolated && tableColor && (
                    <svg className={styles.axis} aria-hidden color={tableColor(row)}>
                      <line
                        x1={target}
                        x2={target}
                        y2="100%"
                        stroke="var(--brand)"
                        strokeDasharray="3 3"
                      />
                      <line
                        x1={target}
                        x2={`${position(point.x) * 100}%`}
                        y1="50%"
                        y2="50%"
                        stroke="currentColor"
                        strokeWidth={2}
                      />
                      <circle
                        cx={`${position(point.x) * 100}%`}
                        cy="50%"
                        r={4}
                        fill="currentColor"
                      />
                    </svg>
                  )}
                  <span className={styles.metric}>{y}</span>
                  <span>{chips}</span>
                  <span className={styles.date}>
                    {date}
                    {pointPreview && <small>{t.preview}</small>}
                  </span>
                  <ChevronRight aria-hidden size={14} className={styles.arrow} />
                  {mix && <small className={styles.mix}>{mix}</small>}
                </button>
              );
            })}
          </section>
        ))}
      </div>
      {(interpolated || rows.length === 2) && (
        <p>
          {mismatch} {interpolated && labels.note} {rows.length === 2 && t.evidence}
        </p>
      )}
    </div>
  );
}
