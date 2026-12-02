'use client';

import { useRef } from 'react';
import { HW_REGISTRY } from '@semianalysisai/inferencex-constants';
import { PricesSourceLink } from '@/components/ui/chart-display-helpers';
import { TcoPriceTable } from '@/components/ui/editable-tco-badges';
import { InfoHelp } from '@/components/ui/option-info';
import { CaptionField, ResultContext } from '@/components/ui/result-context';
import { useLocale } from '@/lib/i18n/use-locale';
import { costPerGpuHour, hardwareLabel } from './hardware';
import type { ResultsState } from './results';
import { costTierName } from './results-chart';
import { useScrollFade } from './use-scroll-fade';
import styles from './results.module.css';

const TCO_TABLE = 'results-tco-table';

const STRINGS = {
  en: {
    basis: 'GPU basis',
    basisHelp:
      'Participating counts the GPUs that generated the clips. Allocated counts every GPU the job reserved, idle ones included.',
    participating: 'Participating GPUs',
    official: 'SemiAnalysis InferenceX™',
    overlay: 'SemiAnalysis InferenceX™ + unofficial overlays',
    unpublished: 'n/a',
  },
  zh: {
    basis: 'GPU 口径',
    basisHelp: '“参与计算”只计入生成视频的 GPU；“分配”计入作业预留的全部 GPU，包括闲置的 GPU。',
    participating: '参与计算的 GPU',
    official: 'SemiAnalysis InferenceX™',
    overlay: 'SemiAnalysis InferenceX™ + 非官方 overlays',
    unpublished: '暂无',
  },
} as const;

/** The chart footer: the $/GPU/hr rates of the tier picked in Chart Config, and the GPU basis. */
export default function VideoCostContext({
  state,
  hardwareKeys,
  date,
}: {
  state: ResultsState;
  /** Hardware plotted on the chart; only their rates are listed. */
  hardwareKeys: readonly string[];
  date: string | null;
}) {
  const locale = useLocale();
  const s = STRINGS[locale];
  // Hardware without a published rate for this tier stays in the table as n/a.
  const rates = hardwareKeys.map((key) => ({
    base: key,
    label: HW_REGISTRY[key]?.badgeLabel ?? hardwareLabel(key),
    value: costPerGpuHour(key, state.costTier)?.toFixed(2) ?? s.unpublished,
  }));
  // The shared price table scrolls sideways once its GPU columns outgrow a phone.
  const context = useRef<HTMLDivElement>(null);
  useScrollFade(context, `[data-testid="${TCO_TABLE}"]`, rates.length);
  return (
    <div ref={context} data-testid="results-cost-context">
      <ResultContext
        locale={locale}
        layout="footer"
        costTier={costTierName(state.costTier, locale)}
        tcoBasis={
          <CaptionField
            label={s.basis}
            value={s.participating}
            testId="results-cost-basis-caption"
            hideLabel
            control={
              <span className="inline-flex items-center gap-0.5">
                <span>{s.participating}</span>
                <InfoHelp
                  label={s.basis}
                  value="video-gpu-basis"
                  align="start"
                  // Between the legend and the price table, closer than a finger.
                  triggerClassName={styles.roomy}
                >
                  {s.basisHelp}
                </InfoHelp>
              </span>
            }
          />
        }
        priceTable={
          rates.length > 0 ? (
            <TcoPriceTable
              items={rates}
              testId={TCO_TABLE}
              cellTestId="results-tco-rate"
              inputIdPrefix="results-tco"
            />
          ) : undefined
        }
        date={date ?? undefined}
        source={state.unofficialRun ? s.overlay : s.official}
        metaEnd={<PricesSourceLink />}
      />
    </div>
  );
}
