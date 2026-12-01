'use client';

import { useRef } from 'react';
import { HW_REGISTRY } from '@semianalysisai/inferencex-constants';
import { PricesSourceLink } from '@/components/ui/chart-display-helpers';
import { TcoPriceTable } from '@/components/ui/editable-tco-badges';
import { InfoHelp } from '@/components/ui/option-info';
import { CaptionField, ResultContext } from '@/components/ui/result-context';
import { SearchableSelect } from '@/components/ui/searchable-select';
import { useLocale } from '@/lib/i18n/use-locale';
import { costPerGpuHour, hardwareLabel } from './hardware';
import { COST_TIERS, TIER_LABELS } from './metrics';
import type { ResultsState } from './results';
import { useScrollFade } from './use-scroll-fade';
import styles from './results.module.css';

const TCO_TABLE = 'results-tco-table';

const STRINGS = {
  en: {
    tier: 'Cost Tier',
    tierHelp:
      'The $/GPU/hr pricing basis behind every cost and per-dollar value on this page, from the SemiAnalysis AI Cloud TCO Model.',
    basis: 'GPU basis',
    basisHelp:
      'Participating counts the GPUs that generated the clips. Allocated counts every GPU the job reserved, idle ones included.',
    participating: 'Participating GPUs',
    official: 'SemiAnalysis InferenceX™',
    overlay: 'SemiAnalysis InferenceX™ + unofficial overlays',
    unpublished: 'n/a',
  },
  zh: {
    tier: '成本层级',
    tierHelp:
      '本页所有成本和每美元指标所依据的 $/GPU/小时价格口径，数据来自 SemiAnalysis AI Cloud TCO 模型。',
    basis: 'GPU 口径',
    basisHelp: '“参与计算”只计入生成视频的 GPU；“分配”计入作业预留的全部 GPU，包括闲置的 GPU。',
    participating: '参与计算的 GPU',
    official: 'SemiAnalysis InferenceX™',
    overlay: 'SemiAnalysis InferenceX™ + 非官方 overlays',
    unpublished: '暂无',
  },
} as const;

/**
 * The chart footer: when the chart ranks cost, the cost tier, GPU basis and the $/GPU/hr rates
 * behind it, as on /infx/inference; always the run date and source.
 */
export default function VideoCostContext({
  state,
  onUpdate,
  hardwareKeys,
  date,
  prices,
}: {
  state: ResultsState;
  onUpdate: (patch: Partial<ResultsState>) => void;
  /** Hardware plotted on the chart; only their rates are listed. */
  hardwareKeys: readonly string[];
  date: string | null;
  /** Show the price table and its tier; only the cost metric uses them. */
  prices: boolean;
}) {
  const locale = useLocale();
  const s = STRINGS[locale];
  const tierLabel = TIER_LABELS[state.costTier][locale];
  // Hardware without a published rate for this tier stays in the table as n/a.
  const rates = hardwareKeys.map((key) => ({
    base: key,
    label: HW_REGISTRY[key]?.badgeLabel ?? hardwareLabel(key),
    value: costPerGpuHour(key, state.costTier)?.toFixed(2) ?? s.unpublished,
  }));
  // The shared price table scrolls sideways once its GPU columns outgrow a phone.
  const context = useRef<HTMLDivElement>(null);
  useScrollFade(context, `[data-testid="${TCO_TABLE}"]`, prices ? rates.length : 0);
  const source = state.unofficialRun ? s.overlay : s.official;
  if (!prices)
    return (
      <div ref={context} data-testid="results-cost-context">
        <ResultContext locale={locale} layout="footer" date={date ?? undefined} source={source} />
      </div>
    );
  return (
    <div ref={context} data-testid="results-cost-context">
      <ResultContext
        locale={locale}
        layout="footer"
        costTier={tierLabel}
        costTierControl={
          <span className="inline-flex items-center gap-0.5">
            <SearchableSelect
              triggerId="results-cost-tier"
              triggerTestId="results-cost-tier"
              triggerAriaLabel={s.tier}
              value={state.costTier}
              onValueChange={(value) => onUpdate({ costTier: value as ResultsState['costTier'] })}
              initialLabel={tierLabel}
              placeholder={s.tier}
              searchable={false}
              size="sm"
              className="w-auto max-w-full text-xs"
              contentClassName="w-80"
              groups={[
                {
                  label: '',
                  options: COST_TIERS.map((tier) => ({
                    value: tier,
                    label: TIER_LABELS[tier][locale],
                  })),
                },
              ]}
            />
            <InfoHelp
              label={s.tier}
              value="video-cost-tier"
              align="start"
              // Clear of the select beside it.
              triggerClassName="[--hit-x:8px]"
            >
              {s.tierHelp}
            </InfoHelp>
          </span>
        }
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
        source={source}
        metaEnd={<PricesSourceLink />}
      />
    </div>
  );
}
