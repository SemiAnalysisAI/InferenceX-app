'use client';

import { useRef } from 'react';
import { HW_REGISTRY } from '@semianalysisai/inferencex-constants';
import { PricesSourceLink } from '@/components/ui/chart-display-helpers';
import { TcoPriceTable } from '@/components/ui/editable-tco-badges';
import { InfoHelp } from '@/components/ui/option-info';
import { CaptionField, ResultContext } from '@/components/ui/result-context';
import { track } from '@/lib/analytics/analytics';
import { useLocale } from '@/lib/i18n/use-locale';
import { kwhText } from './format';
import { costPerGpuHour, hardwareLabel, type CostTier } from './hardware';
import { positive } from './metrics';
import { DEFAULT_RESULTS_STATE, type ResultsState } from './results';
import { costTierName } from './results-chart';
import { useScrollFade } from './use-scroll-fade';
import styles from './results.module.css';

const STRINGS = {
  en: {
    tier: { h: 'Owned GPU TCO', r: '3-year rental', u: 'Custom rates', e: 'Electricity only' },
    basis: 'GPU basis',
    basisHelp:
      'The chart prices only the GPUs that generated the clips. Allocated cost includes every GPU reserved for the job, even idle ones.',
    participating: 'Participating GPUs',
    custom: 'Unedited rates use the ownership estimate where available.',
    official: 'SemiAnalysis InferenceX™',
    overlay: 'SemiAnalysis InferenceX™ + unofficial overlays',
    unpublished: 'n/a',
    allGpus: 'All GPUs',
    rate: 'Rate',
    kwhInput: 'Electricity price, $/kWh',
    electricityNote:
      'Measured GPU-board energy × your $/kWh. No host, cooling, idle GPUs or purchase cost.',
  },
  zh: {
    tier: { h: '自有 GPU', r: '3 年租约', u: '自定义价格', e: '仅电费' },
    basis: 'GPU 口径',
    basisHelp:
      '图表按参与计算的 GPU 估算成本，只计入生成视频的 GPU。“分配”计入作业预留的全部 GPU，包括闲置的 GPU。',
    participating: '参与计算的 GPU',
    custom: '如有自购 GPU 的成本估算，未修改的单价会沿用该估算值。',
    official: 'SemiAnalysis InferenceX™',
    overlay: 'SemiAnalysis InferenceX™ + 非官方 overlays',
    unpublished: '暂无',
    allGpus: '所有 GPU',
    rate: '单价',
    kwhInput: '电价（$/kWh）',
    electricityNote: '实测 GPU 板卡能耗 × 自填电价（$/kWh）。不含主机、散热、闲置 GPU 和购置成本。',
  },
} as const;

export const shortTierName = (tier: CostTier, locale: 'en' | 'zh') => STRINGS[locale].tier[tier];

/**
 * The chart footer: the prices behind the tier picked in Chart Config, and the GPU basis. The
 * reader's own tiers are typed in place: $/GPU/hr per GPU, or one $/kWh for electricity.
 */
export default function VideoCostContext({
  state,
  editor = false,
  hardwareKeys,
  date,
  onPrices,
}: {
  state: ResultsState;
  editor?: boolean;
  /** Hardware plotted on the chart; only their rates are listed. */
  hardwareKeys: readonly string[];
  date: string | null;
  onPrices: (prices: Partial<Pick<ResultsState, 'userRates' | 'kwhPrice'>>) => void;
}) {
  const locale = useLocale();
  const s = STRINGS[locale];
  const electricity = state.costTier === 'e',
    custom = state.costTier === 'u';
  const rates = electricity
    ? [{ base: 'kwh', label: s.allGpus, value: kwhText(state.kwhPrice) }]
    : hardwareKeys.map((key) => ({
        base: key,
        label: HW_REGISTRY[key]?.badgeLabel ?? hardwareLabel(key),
        // Hardware without a published rate for this tier stays in the table as n/a.
        value:
          costPerGpuHour(key, state.costTier, state.userRates)?.toFixed(2) ??
          (custom ? '' : s.unpublished),
        overridden: custom && Object.hasOwn(state.userRates, key),
      }));
  /** A price that is not a positive number falls back to its default, so no entry empties the chart. */
  const setPrice = (base: string, raw: string) => {
    const price = Number(raw);
    const valid = positive(price);
    if (electricity) return onPrices({ kwhPrice: valid ? price : DEFAULT_RESULTS_STATE.kwhPrice });
    const { [base]: _replaced, ...userRates } = state.userRates;
    onPrices({ userRates: valid ? { ...userRates, [base]: price } : userRates });
  };
  const edited = electricity
    ? state.kwhPrice !== DEFAULT_RESULTS_STATE.kwhPrice
    : custom && Object.keys(state.userRates).length > 0;
  // The shared price table scrolls sideways once its GPU columns outgrow a phone.
  const context = useRef<HTMLDivElement>(null);
  const prefix = editor ? 'results-dialog-tco' : 'results-tco';
  const tableId = `${prefix}-table`;
  useScrollFade(context, `[data-testid="${tableId}"]`, rates.length);
  const priceTable =
    rates.length > 0 ? (
      <TcoPriceTable
        header={electricity ? '$/kWh' : undefined}
        rowLabel={electricity ? s.rate : undefined}
        items={rates}
        editable={electricity || custom}
        twoDecimals={!electricity}
        onChange={setPrice}
        onCommit={(base, raw) =>
          track('video_results_price_set', { tier: state.costTier, price: base, value: raw })
        }
        inputLabel={electricity ? () => s.kwhInput : undefined}
        onReset={
          edited
            ? () => {
                track('video_results_price_reset', { tier: state.costTier });
                onPrices(
                  electricity ? { kwhPrice: DEFAULT_RESULTS_STATE.kwhPrice } : { userRates: {} },
                );
              }
            : undefined
        }
        resetTestId={`${prefix}-reset`}
        testId={tableId}
        cellTestId={`${prefix}-rate`}
        inputIdPrefix={prefix}
      />
    ) : undefined;
  if (editor)
    return (
      <div
        ref={context}
        className={`${styles.page} min-w-0 space-y-3 text-sm text-muted-foreground`}
      >
        {priceTable}
        {custom && <p>{s.custom}</p>}
        <p>{electricity ? s.electricityNote : s.basisHelp}</p>
        {!electricity && <PricesSourceLink />}
      </div>
    );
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
                  {electricity ? s.electricityNote : s.basisHelp}
                </InfoHelp>
              </span>
            }
          />
        }
        priceTable={priceTable}
        date={date ?? undefined}
        source={state.unofficialRun ? s.overlay : s.official}
        metaEnd={
          electricity ? (
            <span data-testid="results-electricity-note">{s.electricityNote}</span>
          ) : (
            <PricesSourceLink />
          )
        }
      />
    </div>
  );
}
