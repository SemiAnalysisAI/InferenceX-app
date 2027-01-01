import type { RefObject } from 'react';
import { ZoomIn } from 'lucide-react';
import { useThemeColors } from '@/hooks/useThemeColors';
import { overlayRunColor } from '@/lib/charts/overlay-run-style';
import type { D3ChartHandle } from '@/lib/d3-chart/D3Chart/types';
import { useLocale } from '@/lib/i18n/use-locale';
import type { InferencePricing } from '../types';
import type { ComparisonReadout } from './comparison-readout';
import { STRINGS } from './benchmark-copy';
import { formatValue, pricingFor } from './benchmark-data';
import styles from './BenchmarkReadout.module.css';
import { focusComparison } from './comparison-zoom';

interface Props extends InferencePricing {
  readout: ComparisonReadout;
  chartRef?: RefObject<D3ChartHandle | null>;
  activeKeys?: string[];
  highContrastKeys?: string[];
}

/** Keep the summary's speed visible while chart controls change the eligible readings. */
export function BenchmarkReadout({
  readout,
  chartRef,
  metric,
  memoryBasis,
  activeKeys,
  highContrastKeys,
}: Props) {
  const t = STRINGS[useLocale()];
  const { resolveColor } = useThemeColors({
    workspacePalette: true,
    highContrast: Boolean(highContrastKeys),
    hcKeys: highContrastKeys,
    activeKeys,
  });
  const { target, pair, results, multipleSources, runIndex } = readout;
  const pricing = pricingFor(metric, memoryBasis);

  const speed = (
    <span className={styles.speed}>
      <span className="sr-only">{t.speed}</span>
      <span aria-hidden="true">P90</span> <strong>{target}</strong> tok/s/user
    </span>
  );
  return (
    <p
      className={styles.readout}
      data-testid="benchmark-readout"
      aria-live="polite"
      aria-atomic="true"
    >
      <span className={styles.context}>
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
            {speed}
            <span className={styles.action}>
              <ZoomIn className="size-3.5" aria-hidden />
              <span>{t.zoom}</span>
            </span>
          </button>
        ) : (
          speed
        )}
        <span>{pricing === 'chip' ? t.throughput : t.basis[pricing]}</span>
        {multipleSources && (
          <span>{runIndex === null ? t.official : `${t.unofficial} ${runIndex + 1}`}</span>
        )}
      </span>
      <span
        className={styles.results}
        data-stacked={Boolean(
          pair &&
          (pricing === 'chip' || results.some((item) => item.preview || item.name.includes(' '))),
        )}
      >
        {results.map((item) => (
          <span key={item.gpu} className={styles.system}>
            <span>
              {chartRef && activeKeys && (
                <span
                  aria-hidden
                  className={styles.key}
                  style={{
                    backgroundColor:
                      runIndex === null ? resolveColor(item.hwKey) : overlayRunColor(runIndex),
                  }}
                />
              )}
              {!pair && '#1 '}
              {item.name}
            </span>{' '}
            <span>
              <strong>{formatValue(item.value)}</strong>
              {item.preview && <span className={styles.preview}> {t.preview}</span>}
            </span>
          </span>
        ))}
        <span>{pricing === 'chip' ? t.perChip : t.perDollar}</span>
      </span>
    </p>
  );
}
