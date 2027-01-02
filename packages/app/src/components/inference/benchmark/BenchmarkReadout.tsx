import type { RefObject } from 'react';
import { ZoomIn } from 'lucide-react';
import { useReadoutColor, type ComparisonColors } from './useReadoutColor';
import type { D3ChartHandle } from '@/lib/d3-chart/D3Chart/types';
import { useLocale } from '@/lib/i18n/use-locale';
import type { InferencePricing } from '../types';
import type { ComparisonReadout } from './comparison-readout';
import { sampleLabels, STRINGS } from './benchmark-copy';
import { formatValue, percent, pricingFor, samplingAt } from './benchmark-data';
import { TargetSpeed } from './TargetSpeed';
import { BenchmarkReadoutMark } from './BenchmarkReadoutMark';
import styles from './BenchmarkReadout.module.css';
import { focusComparison } from './comparison-zoom';

interface Props extends InferencePricing, ComparisonColors {
  readout: ComparisonReadout;
  committed?: number;
  onSpeed?: (target: number, commit: boolean) => void;
  chartRef?: RefObject<D3ChartHandle | null>;
}

/** Keep the summary's speed visible while chart controls change the eligible readings. */
export function BenchmarkReadout({
  readout,
  committed = readout.target,
  onSpeed,
  chartRef,
  metric,
  memoryBasis,
  activeKeys,
  highContrastKeys,
}: Props) {
  const t = STRINGS[useLocale()];
  const color = useReadoutColor({ activeKeys, highContrastKeys });
  const { target, pair, results, multipleSources, runIndex, change, ranges } = readout;
  const pricing = pricingFor(metric, memoryBasis);
  const samples = results.map((row) => samplingAt(row, target));
  const units = pricing === 'chip' ? t.measuredChip : t.measuredDollar;
  const { mixed, unitLabel } = sampleLabels(samples, units, t);
  const zoomLabel = (
    <span className={styles.action}>
      <ZoomIn size={16} aria-hidden />
      <span>{t.zoom}</span>
    </span>
  );

  return (
    <div className={styles.wrap} data-testid="benchmark-readout">
      <div className={styles.readout}>
        {onSpeed ? (
          <TargetSpeed
            ranges={ranges}
            paired={Boolean(pair)}
            committed={committed}
            target={target}
            onSpeed={onSpeed}
          />
        ) : (
          <span className={styles.speed}>
            P90 <strong>{target}</strong> tok/s/user
          </span>
        )}
        {chartRef ? (
          <button
            type="button"
            className={styles.zoom}
            aria-label={t.zoomToSpeed(target)}
            title={t.zoomToSpeed(target)}
            onClick={() =>
              focusComparison(
                chartRef.current,
                target,
                results.map((item) => item.value),
              )
            }
          >
            {zoomLabel}
          </button>
        ) : (
          <span className={styles.zoom} aria-hidden>
            {zoomLabel}
          </span>
        )}
        <span className={styles.context}>
          <span className={styles.units} aria-hidden>
            {unitLabel}
          </span>
          <span>{pricing === 'chip' ? t.throughput : t.basis[pricing]}</span>
          {multipleSources && (
            <span>{runIndex === null ? t.official : `${t.unofficial} ${runIndex + 1}`}</span>
          )}
        </span>
        <span
          className={styles.systems}
          aria-live={target === committed ? 'polite' : 'off'}
          aria-atomic="true"
        >
          <span className="sr-only">{unitLabel} </span>
          {samples.map(({ row: item, preview, exact }, index) => (
            <span key={item.gpu} className={styles.system}>
              <span>
                {activeKeys && <BenchmarkReadoutMark color={color(item)} baseline={index === 1} />}
                {!pair && '#1 '}
                {item.name}
              </span>{' '}
              <span>
                <strong>{formatValue(item.value)}</strong>
                {mixed && (
                  <span className={styles.preview}> {exact ? t.atTarget : t.estimate}</span>
                )}
                {preview && <span className={styles.preview}> {t.preview}</span>}
              </span>
            </span>
          ))}
          {change !== null && (
            <span className={styles.difference}>
              <span>
                {results[0].name} {t.vs} {results[1].name}
              </span>{' '}
              <b>{percent(change)}</b>
            </span>
          )}
        </span>
      </div>
    </div>
  );
}
