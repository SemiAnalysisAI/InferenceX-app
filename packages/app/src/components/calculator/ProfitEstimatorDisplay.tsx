'use client';

import { TcoBasisToggle, useShowsTcoBasisSelector } from '@/components/ui/tco-basis-toggle';

import { useCallback, useDeferredValue, useEffect, useId, useMemo, useRef, useState } from 'react';
import { useCalculatorLegend } from './calculator-legend';

import { DISPLAY_MODEL_TO_DB, HW_REGISTRY } from '@semianalysisai/inferencex-constants';
import { tickStep } from 'd3';
import { useTheme } from 'next-themes';
import { isDarkTheme } from '@/lib/themes/themes';
import { profitChartQualifier, profitChartTitle } from '@/lib/calculator/profit-chart-heading';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useRouter } from 'next/navigation';

import ProfitEstimatorChart from '@/components/calculator/ProfitEstimatorChart';
import {
  resolveCalculatorVisibility,
  type CalculatorVisibilityIntent,
} from '@/components/calculator/ThroughputCalculatorDisplay';
import { profitTargetUrlValue, type ProfitUrlSeed } from '@/components/calculator/url-seed';
import { CalculatorUrlSeedBoundary } from '@/components/calculator/url-seed-boundary';
import {
  GlobalFilterProvider,
  useGlobalFilterActions,
  useGlobalFilterAvailability,
  useGlobalFilterRun,
  useGlobalFilterSelection,
} from '@/providers/GlobalFilterContext';
import {
  cachedInputPricePerMillion,
  formatTokenPrice,
  formatTokenPriceLabel,
} from '@/components/inference/token-revenue';
import { COST_TIER_LABELS, type CostTier } from '@/components/inference/metric-registry';
import type { TokenRevenuePricing } from '@/components/inference/types';
import ComparisonChangelog from '@/components/inference/ui/ComparisonChangelog';
import {
  isRunComparisonEntry,
  makeRunComparisonEntry,
  numberDayRuns,
} from '@/components/inference/utils/comparisonEntry';
import { dataRunsForDate } from '@/components/inference/utils/runEnumeration';
import { Card } from '@/components/ui/card';
import { ChartButtons } from '@/components/ui/chart-buttons';
import ChartLegend from '@/components/ui/chart-legend';
import { PricesSourceLink, costCsvNotes } from '@/components/ui/chart-display-helpers';
import { ModelSelector, PrecisionSelector } from '@/components/ui/chart-selectors';
import { ControlPanel } from '@/components/ui/control-panel';
import { DisclosureToggle } from '@/components/ui/disclosure-toggle';
import { DashboardSectionHeader } from '@/components/ui/dashboard-section-header';
import { EmptyState } from '@/components/ui/empty-state';
import { DateRangePicker } from '@/components/ui/date-range-picker';
import { TcoPriceTable } from '@/components/ui/editable-tco-badges';
import { ExternalLinkIcon } from '@/components/ui/external-link-icon';
import { Heading, HeadingQualifier } from '@/components/ui/heading';
import { OfficialPreviewNotices } from '@/components/ui/official-preview-notice';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { LabelWithTooltip } from '@/components/ui/label-with-tooltip';
import { ModelLogo } from '@/components/ui/model-logo';
import { MultiSelect } from '@/components/ui/multi-select';
import { InfoHelp } from '@/components/ui/option-info';
import { ShareButton } from '@/components/ui/share-button';
import { lockedCostProviderOptions, useLockedTierDialog } from '@/components/ui/tco-model-dialog';
import { RangeField } from '@/components/ui/range-field';
import { ResultContext, sourceLinkClassName } from '@/components/ui/result-context';
import { SearchableSelect } from '@/components/ui/searchable-select';
import { SegmentedToggle } from '@/components/ui/segmented-toggle';
import { Skeleton } from '@/components/ui/skeleton';
import { TooltipProvider } from '@/components/ui/tooltip';
import { ALL_IN_MEASURED_NOTE, POWER_BASIS_LABELS } from '@/lib/power/power-basis';
import { AIR_COOLED_SYSTEM_PUE, LIQUID_COOLED_RACK_PUE } from '@/lib/power/facility-pue';
import { useComparisonChangelogs } from '@/hooks/api/use-comparison-changelogs';
import { useOpenRouterPricing } from '@/hooks/api/use-openrouter-pricing';
import { useHeldHeight } from '@/hooks/useHeldHeight';
import { useOpenDropdown } from '@/hooks/useOpenDropdown';
import { useThemeColors } from '@/hooks/useThemeColors';
import { useUrlState } from '@/hooks/useUrlState';
import { useDraftNumberInput } from '@/hooks/useDraftNumberInput';
import { track } from '@/lib/analytics/analytics';
import { selectionAnalyticsContext } from '@/lib/analytics/selection-context';
import { deploymentSpecsFor } from '@/components/calculator/fleet';
import {
  DEFAULT_TCO_BASIS,
  getGpuSpecs,
  getHardwareConfig,
  getModelSortIndex,
} from '@/lib/catalog/constants';
import { exportToCsv } from '@/lib/export/csv-export';
import {
  getModelLabel,
  getOpenRouterModelId,
  getScenarioLabel,
  Percentile,
  Scenario,
  Model,
} from '@/lib/catalog/data-mappings';
import { profitRouteForTab, type ProfitRouteTab } from '@/lib/routing/profit-estimator-routes';
import { profitVisibilitySeed, syncProfitVisibility } from './profit-visibility';
import { rememberChartStateInUrl } from '@/lib/routing/url-state';
import {
  recordProfitPick,
  seededHardwareVisibility,
  setProfitHardwareSeed,
} from '@/lib/routing/cross-tab-selection';
import { useFeatureGate } from '@/lib/runtime/use-feature-gate';
import { useLocale } from '@/lib/i18n/use-locale';
import { cn, getDisplayLabel } from '@/lib/shared/utils';

import {
  applyTheoreticalCacheHitRate,
  clampPercent,
  DEFAULT_UTILIZATION_PCT,
  formatProfitUsd,
  listPricingToTokenRevenuePricing,
  parseTokenPriceInput,
  profitAgenticModels,
  profitModelDefaults,
  type ProfitBasis,
  type ProfitEstimatorRow,
} from './profit-estimator';
import { powerBasisLabel, profitEstimatorChartStrings, rowLabel } from './ProfitEstimatorChart';
import { ProfitPartsKey } from './ProfitPartsKey';
import { ProfitAssumptions } from './ProfitAssumptions';
import { leadingProfitRow, ProfitSummary, ProfitSummarySkeleton } from './ProfitSummary';
import styles from './profit-estimator.module.css';
import { estimateProfitByPower, type ProfitPowerBasis } from './profit-power';
import {
  buildProfitHistoryResults,
  historyFadeShare,
  orderProfitRowsForHistory,
  PROFIT_HISTORY_MAX_GPUS,
  profitHistoryAvailableDates,
  profitHistoryChipOptions,
  profitHistoryCurrentRunIds,
  profitHistoryDateRanks,
  profitHistoryEntryLabel,
  profitHistoryLegendKeys,
  profitHistoryMissing,
  shadeHistoryColor,
} from './profit-history';
import type { CostProvider } from './types';
import { useProfitHistory } from './useProfitHistory';
import { useThroughputData, useWarmThroughputChange } from './useThroughputData';

type PriceSource = 'openrouter' | 'list' | 'custom';

const SellingPricePrompt = dynamic(() => import('./SellingPricePrompt'));
const PRICE_PROMPT_KEY = 'inferencex-profit-price-prompt-shown';

function defaultPriceSource(model: Model): PriceSource {
  return profitModelDefaults(model).listPricing ? 'list' : 'openrouter';
}

type ProfitCostProvider = CostProvider | 'custom';

const COST_PROVIDER_TIER: Record<ProfitCostProvider, CostTier> = {
  costh: 'hyperscaler',
  costr: 'rental',
  custom: 'custom',
};

const COST_PROVIDER_OPTIONS: {
  value: ProfitCostProvider;
  label: string;
  labelZh: string;
}[] = [
  ...(['costh', 'costr'] as const).map((value) => ({
    value,
    label: COST_TIER_LABELS[COST_PROVIDER_TIER[value]].option,
    labelZh: COST_TIER_LABELS[COST_PROVIDER_TIER[value]].optionZh,
  })),
  { value: 'custom', label: 'Custom $/GPU/hr', labelZh: '自定义 $/GPU/hr' },
];

function costProviderOptionLabel(provider: ProfitCostProvider, locale: 'en' | 'zh'): string {
  const option = COST_PROVIDER_OPTIONS.find((entry) => entry.value === provider);
  if (!option) return provider;
  return locale === 'zh' ? option.labelZh : option.label;
}

const CUSTOM_COST_SEED: CostProvider = 'costh';

const DEFAULT_COST_PROVIDER: Record<ProfitBasis, CostProvider> = {
  'chip-hour': 'costr',
  'gw-year': 'costh',
};

function baseGpuOf(hwKey: string): string {
  return hwKey.split('_')[0] ?? hwKey;
}

export function parseCustomCostInput(raw: string | undefined): number | undefined {
  if (raw === undefined || raw.trim() === '') return undefined;
  const value = Number(raw);
  return Number.isFinite(value) && value >= 0 ? value : undefined;
}

function priceSourceOptions(
  listVendor: string | null,
): { value: PriceSource; label: string; labelZh: string }[] {
  return [
    { value: 'openrouter', label: 'OpenRouter', labelZh: 'OpenRouter' },
    ...(listVendor
      ? [
          {
            value: 'list' as const,
            label: `${listVendor} list price`,
            labelZh: `${listVendor} 官方定价`,
          },
        ]
      : []),
    { value: 'custom', label: 'Custom $/M tok', labelZh: '自定义 $/M tok' },
  ];
}

const STRINGS = {
  en: {
    title: {
      'gw-year': (
        <>
          Profit estimator<span className="max-sm:sr-only"> per gigawatt</span>
        </>
      ),
      'chip-hour': 'Profit estimator',
    },
    betaQualifier: 'Beta',
    shareDescription:
      'The link keeps the model and target speed. Utilization, license fees and custom prices reset to defaults. Export CSV to share your estimate.',
    description:
      'Estimated revenue, compute cost, model license fee and operator profit for each chip at a target interactivity, per GPU-hour or per gigawatt-year',
    chartGroup: 'Chart Config',
    basisLabel: 'Estimate basis',
    basisTooltip:
      'Per GPU-hour shows what one chip earns and costs in an hour. Per gigawatt counts how many of each chip one gigawatt of all-in utility power runs for a year, so chips with different power draw share one budget.',
    basisOptions: {
      'chip-hour': 'Per GPU-hour',
      'gw-year': 'Per GW-year',
    } satisfies Record<ProfitBasis, string>,
    benchmarkGroup: 'Benchmark Config',
    noCurrent: 'No estimate for this run at the selected target.',
    noPrices: 'Enter a nonnegative price for each token type.',
    invalidRate: 'Enter a rate above $0 to include a chip in the estimate.',
    loading: 'Loading profit estimates…',
    powerLabel: 'Power Estimation',
    powerTooltip:
      'All in Measured uses the best power-valid curve at the selected target. Compare both uses that same curve for both bars when available. Pricing, utilization and unit costs stay the same.',
    powerOptions: {
      provisioned: POWER_BASIS_LABELS['utility-provisioned'].en,
      modeled: POWER_BASIS_LABELS['utility-modeled'].en,
      compare: 'Compare both',
    },
    powerBarLabels: {
      provisioned: POWER_BASIS_LABELS['utility-provisioned'].en,
      modeled: POWER_BASIS_LABELS['utility-modeled'].en,
      extrapolated: 'Full-chassis extrapolation',
    },
    powerPreview: `${ALL_IN_MEASURED_NOTE.en} Host power follows the AgentX workload state, including whether KV cache offload is on.`,
    powerDetails: `GPU power uses the same run or interpolation points as throughput. Includes PUE ${AIR_COOLED_SYSTEM_PUE} (air-cooled chassis) or ${LIQUID_COOLED_RACK_PUE} (liquid-cooled NVL72) and 10% headroom. Aggregate multinode hosts use the measured deployment mean. NVL72 trays share one modeled rack equally and use measured Grace-socket power when the run has validated socket telemetry (otherwise modeled Grace power); the two are not interpolated together. A whole x86 chassis uses measured RAPL CPU package power when the run has validated CPU telemetry (otherwise modeled CPU power); between a measured and a modeled x86 point, both use modeled CPU power. Full-chassis extrapolation fills an eight-GPU server with replicas of the measured 1/2/4-GPU workload at the same per-GPU power and throughput; it does not measure a partly idle server.`,
    csvPowerHeaders: ['Power basis', 'Power model revision'],
    pricingGroup: 'Pricing Config',
    costProviderLabel: 'Compute cost',
    costProviderTooltip:
      'The TCO tier used for the compute-expense segment: owning at large hyperscaler purchasing volume (e.g. AWS/GCP) or renting on a 3-year commit, in $/GPU/hr from the SemiAnalysis AI Cloud TCO Model. Custom lets you type your own $/GPU/hr per chip. Locked rental terms (on demand through 2 year commit) are published in the TCO model.',
    customCostLabel: (gpu: string) => `${gpu} $/GPU/hr`,
    costProviderPlaceholder: 'Cost provider',
    priceSourceLabel: 'Token selling price',
    priceSourceTooltip:
      "Where the sale price per million tokens comes from. OpenRouter reads the public catalog price for this model; the lab's list price is its published API rate, offered where third-party hosts undercut it; Custom lets you type your own input and output prices.",
    priceSourcePlaceholder: 'Token price',
    inputPriceLabel: 'Input $/M tok',
    outputPriceLabel: 'Output $/M tok',
    cachedPriceLabel: 'Cached input $/M tok',
    tokenRates: (input: string, cached: string, output: string) =>
      `Input $${input} · Cached input $${cached} · Output $${output} per million tokens`,
    targetAgenticLabel: (percentile: string) => `Target ${percentile} interactivity (tok/s/user)`,
    targetShort: (percentile: string) => `${percentile} target`,
    targetAgenticTooltip: (percentile: string) =>
      `Uses the highest throughput from a measured run that meets or exceeds the ${percentile} target. Clear Measured runs only to interpolate between runs instead.`,
    measuredOnly: 'Measured runs only',
    interpolated: 'Interpolated throughput',
    cacheHitNote: 'Cache Hit Rates: Theoretical Roofline',
    utilizationLabel: 'Utilization (%)',
    utilizationTooltip:
      'Utilization % factors in the swings & dips of token traffic throughout day & night in addition to efficiency losses of scaling out large scale deployments.',
    labCutLabel: 'Model License Fee (%)',
    labCutTooltip:
      'Share of revenue paid to the model lab as a license fee on every token sold. It is owed even when compute alone exceeds revenue, so the operator can show a loss.',
    errorLoading: 'Error loading data. Please try a different selection.',
    labCutShort: 'License fee (%)',
    highContrast: 'High Contrast',
    pricingLoading: 'Loading OpenRouter pricing…',
    pricingUnavailable: (modelId: string | null) =>
      modelId
        ? `OpenRouter has no price for ${modelId}. Choose a custom token selling price.`
        : 'This model has no OpenRouter listing. Choose a custom token selling price.',
    sellingPriceLabel: 'Selling Price per Million Tokens',
    sellingPrices: (input: string, cached: string, output: string, source: string) =>
      `Input: $${input} · Cached Input: $${cached} · Output: $${output} (${source})`,
    sourceLabel: 'Source:',
    formulaTitle: {
      'gw-year': 'Revenue per gigawatt Formula',
      'chip-hour': 'Revenue per Chip-Hour Formula',
    },
    captionFormula: {
      'gw-year': (util: number, labCut: number) =>
        `Revenue = $/GPU/hr × GPU-hours per GW-year × ${util}% utilization. GPU-hours = (1,000,000 kW ÷ all-in kW per GPU) × 8,760 h. Model license fee = ${labCut}% of revenue. Profit = revenue − TCO − license fee. Margin above each bar is profit ÷ revenue.`,
      'chip-hour': (util: number, labCut: number) =>
        `Revenue = $/GPU/hr × ${util}% utilization, where $/GPU/hr = measured or interpolated tok/s per chip × the selling price per token. Compute expense = TCO $/chip/hr for the chosen cost tier. Model license fee = ${labCut}% of revenue. Profit = revenue − TCO − license fee. Margin above each bar is profit ÷ revenue.`,
    },
    csvHeaders: {
      'gw-year': [
        'SKU',
        'Precision',
        'Revenue ($/GW/yr)',
        'Compute expense TCO ($/GW/yr)',
        'Gross margin ($/GW/yr)',
        'Model license fee ($/GW/yr)',
        'Profit ($/GW/yr)',
        'Margin',
        'Revenue ($/GPU/hr, 100% util)',
        'GPU-hours per GW-year',
      ],
      'chip-hour': [
        'SKU',
        'Precision',
        'Revenue ($/chip/hr)',
        'Compute expense TCO ($/chip/hr)',
        'Gross margin ($/chip/hr)',
        'Model license fee ($/chip/hr)',
        'Profit ($/chip/hr)',
        'Margin',
        'Revenue ($/GPU/hr, 100% util)',
      ],
    },
    compareHistory: 'Compare history',
    gpuConfig: 'Compare history',
    gpuConfigTooltip: `Select up to ${PROFIT_HISTORY_MAX_GPUS} chip configurations to compare how their estimated revenue and profit have moved over time. Each config is priced again on every compared date (the ends of the date range, plus any date or run added from the Config Changelog below) using the run measured then, so software updates show up as a change in the bar.`,
    gpuConfigPlaceholder: 'Select Chip Config',
    comparisonDateRange: 'Comparison Date Range',
    comparisonDateRangeTooltip:
      'Select the start and end dates for the historical comparison. The chart adds a bar for each selected chip config at both dates, next to its bar for the run date shown above. Dates in between can be added one at a time from the Config Changelog.',
    dateRangePlaceholder: 'Select date range',
    historyNote: (dates: string) =>
      `Compare history: lighter bars are the same chip configs priced on ${dates}, using the same target, prices, and TCO tier`,
    historyNoData: (entries: string) => `No estimate at the target on ${entries}`,
    csvDateHeader: 'Run date',
  },
  zh: {
    title: {
      'gw-year': '每吉瓦利润估算器',
      'chip-hour': '利润估算器',
    },
    betaQualifier: 'Beta',
    shareDescription:
      '分享链接会保留模型和目标速度。打开链接时，利用率、模型许可费和自定义价格会恢复为默认值。如需分享当前估算结果，请导出 CSV。',
    description:
      '按目标交互性估算各芯片每 GPU 小时或每吉瓦年的收入、算力支出、模型许可费与运营方利润',
    chartGroup: '图表配置',
    basisLabel: '估算口径',
    basisTooltip:
      '每 GPU 小时口径展示单颗芯片一小时的收入与成本。每吉瓦口径按一吉瓦全电源配置功率一年可运行的芯片数量折算，让功耗不同的芯片在同一功率预算下比较。',
    basisOptions: {
      'chip-hour': '每 GPU 小时',
      'gw-year': '每吉瓦年',
    } satisfies Record<ProfitBasis, string>,
    benchmarkGroup: '基准测试配置',
    noCurrent: '当前运行在该目标交互性下没有可用估算。',
    noPrices: '请为每类 token 输入非负的售价。',
    invalidRate: '芯片费率需高于 $0 才能计入估算。',
    loading: '正在加载利润估算…',
    powerLabel: '功耗估算方式',
    powerTooltip:
      '整体实测功耗在选定目标下采用功耗有效的最优曲线。对比两种估算方式时，若实测估算可用，两根柱子采用同一条曲线。价格、利用率和单位成本保持不变。',
    powerOptions: {
      provisioned: POWER_BASIS_LABELS['utility-provisioned'].zh,
      modeled: POWER_BASIS_LABELS['utility-modeled'].zh,
      compare: '对比两种估算方式',
    },
    powerBarLabels: {
      provisioned: POWER_BASIS_LABELS['utility-provisioned'].zh,
      modeled: POWER_BASIS_LABELS['utility-modeled'].zh,
      extrapolated: '整机外推',
    },
    powerPreview: `${ALL_IN_MEASURED_NOTE.zh} 主机功耗按 AgentX 工作负载状态建模，并区分是否启用 KV cache offload。`,
    powerDetails: `GPU 功耗和吞吐量使用同一次实测或相同的插值点，计入 PUE（风冷机箱为 ${AIR_COOLED_SYSTEM_PUE}，液冷 NVL72 为 ${LIQUID_COOLED_RACK_PUE}）和 10% 功耗余量。聚合多节点按部署平均功耗估算各台服务器。NVL72 tray 平均分摊同一个建模机架的功耗；运行带有已验证的 Grace socket 遥测时使用实测功耗，否则使用 Grace 功耗估算值，两者不会相互插值。完整分配的 x86 机箱：若该次运行带有已验证的 CPU 遥测，使用 RAPL 实测的 CPU 封装功耗，否则使用 CPU 功耗估算值；在实测与估算的 x86 数据点之间插值时，两端均使用 CPU 功耗估算值。整机外推假设八卡服务器部署多个相同的实测单卡、双卡或四卡实例，每卡功耗和吞吐量保持不变；它不代表部分 GPU 闲置时的整机实测功耗。`,
    csvPowerHeaders: ['功耗口径', '功耗模型版本'],
    pricingGroup: '定价配置',
    costProviderLabel: '计价方式',
    costProviderTooltip:
      '算力支出分段采用的 TCO 层级：按超大规模云厂商的大批量采购价格自购（如 AWS/GCP）或 3 年承诺租赁，单位为 $/GPU/hr，来自 SemiAnalysis AI Cloud TCO 模型。选择自定义可为每种芯片输入自己的 $/GPU/hr。带锁的租赁期限（按需至 2 年承诺）收录于 TCO 模型。',
    customCostLabel: (gpu: string) => `${gpu} $/GPU/hr`,
    costProviderPlaceholder: '计价方式',
    priceSourceLabel: 'Token 售价',
    priceSourceTooltip:
      '每百万 token 售价的来源。OpenRouter 读取该模型的公开目录价格；官方定价为模型厂商公布的 API 价格，在第三方托管方报价低于官方时提供；自定义则可自行输入输入/输出价格。',
    priceSourcePlaceholder: 'Token 售价',
    inputPriceLabel: '输入 $/M tok',
    outputPriceLabel: '输出 $/M tok',
    cachedPriceLabel: '缓存输入 $/M tok',
    tokenRates: (input: string, cached: string, output: string) =>
      `每百万 token 售价：输入 $${input} · 缓存输入 $${cached} · 输出 $${output}`,
    targetAgenticLabel: (percentile: string) => `目标 ${percentile} 交互性 (tok/s/user)`,
    targetShort: (percentile: string) => `${percentile} 目标`,
    targetAgenticTooltip: (percentile: string) =>
      `默认取 ${percentile} 交互性达到或超过目标值的最高实测吞吐量。取消勾选“仅用实测数据”后，改为在实测点之间插值。`,
    measuredOnly: '仅用实测数据',
    interpolated: '吞吐量插值',
    cacheHitNote: 'Cache 命中率：理论上限',
    utilizationLabel: '利用率 (%)',
    utilizationTooltip:
      '利用率 % 考虑了 token 流量在昼夜间的起伏波动，以及大规模部署横向扩展时的效率损失。',
    labCutLabel: '模型许可费（%）',
    labCutTooltip:
      '每售出一个 token 以许可费形式支付给模型实验室的收入比例。即使算力支出已超过收入也需支付，因此运营方可能亏损。',
    errorLoading: '加载数据出错，请尝试其他选择。',
    labCutShort: '许可费（%）',
    highContrast: '高对比度',
    pricingLoading: '正在加载 OpenRouter 价格…',
    pricingUnavailable: (modelId: string | null) =>
      modelId
        ? `OpenRouter 没有 ${modelId} 的价格。请将 Token 售价切换为自定义并输入价格。`
        : '该模型没有 OpenRouter 条目。请将 Token 售价切换为自定义并输入价格。',
    sellingPriceLabel: '每百万 token 售价',
    sellingPrices: (input: string, cached: string, output: string, source: string) =>
      `输入：$${input} · 缓存输入：$${cached} · 输出：$${output}（${source}）`,
    sourceLabel: '来源：',
    formulaTitle: {
      'gw-year': '每吉瓦收入公式',
      'chip-hour': '每芯片小时收入公式',
    },
    captionFormula: {
      'gw-year': (util: number, labCut: number) =>
        `收入 = $/GPU/hr × 每吉瓦年 GPU 小时数 × ${util}% 利用率。GPU 小时数 = (1,000,000 kW ÷ 每 GPU 全电源配置 kW) × 8,760 h。模型许可费 = 收入的 ${labCut}%。利润 = 收入 − TCO − 许可费。柱形上方的利润率 = 利润 ÷ 收入。`,
      'chip-hour': (util: number, labCut: number) =>
        `收入 = $/GPU/hr × ${util}% 利用率，其中 $/GPU/hr = 每芯片实测或插值得到的 tok/s × 每 token 售价。算力支出 = 所选成本层级的 TCO $/chip/hr。模型许可费 = 收入的 ${labCut}%。利润 = 收入 − TCO − 许可费。柱形上方的利润率 = 利润 ÷ 收入。`,
    },
    csvHeaders: {
      'gw-year': [
        'SKU',
        '精度',
        '收入（$/GW/yr）',
        '算力支出 TCO（$/GW/yr）',
        '毛利（$/GW/yr）',
        '模型许可费（$/GW/yr）',
        '利润（$/GW/yr）',
        '利润率',
        '收入（$/GPU/hr，100% 利用率）',
        '每吉瓦年 GPU 小时数',
      ],
      'chip-hour': [
        'SKU',
        '精度',
        '收入（$/chip/hr）',
        '算力支出 TCO（$/chip/hr）',
        '毛利（$/chip/hr）',
        '模型许可费（$/chip/hr）',
        '利润（$/chip/hr）',
        '利润率',
        '收入（$/GPU/hr，100% 利用率）',
      ],
    },
    compareHistory: '对比历史趋势',
    gpuConfig: '对比历史趋势',
    gpuConfigTooltip: `最多选择 ${PROFIT_HISTORY_MAX_GPUS} 个芯片配置，对比其收入与利润估算随时间的变化。每个配置都会用当日实测的运行结果，在每个对比日期（日期范围的起止两端，以及从下方配置变更日志中添加的日期或运行）重新估价，软件更新带来的差异会直接体现在柱形上。`,
    gpuConfigPlaceholder: '选择芯片配置',
    comparisonDateRange: '对比日期范围',
    comparisonDateRangeTooltip:
      '选择历史对比的起止日期。图表会在上方所示运行日期的柱形旁，为所选芯片配置在这两个日期各增加一根柱形。范围内的其他日期可在配置变更日志中逐个添加。',
    dateRangePlaceholder: '选择日期范围',
    historyNote: (dates: string) =>
      `对比历史趋势：较浅的柱形为同一芯片配置在 ${dates} 的估价，目标、价格与 TCO 层级保持一致`,
    historyNoData: (entries: string) => `${entries} 在目标交互性下无法估算`,
    csvDateHeader: '运行日期',
  },
} as const;

function InfoFold({
  title,
  children,
  testId,
}: {
  title: string;
  children: React.ReactNode;
  testId: string;
}) {
  const [open, setOpen] = useState(false);
  const bodyId = useId();
  return (
    <div className="py-1 text-xs" data-testid={testId}>
      <DisclosureToggle
        open={open}
        aria-controls={bodyId}
        onClick={() => {
          setOpen((prev) => !prev);
          track('profit_formula_toggled', { enabled: !open });
        }}
      >
        {title}
      </DisclosureToggle>
      {open && (
        <div id={bodyId} className="mt-2 text-muted-foreground">
          {children}
        </div>
      )}
    </div>
  );
}

function blurOnWheel(event: React.WheelEvent<HTMLInputElement>): void {
  event.currentTarget.blur();
}

// Subdivide the compact RangeField's major intervals. Start at the first
// multiple inside the range, since minimum speed is rarely zero.
function ProfitSpeedScale({ min, max }: { min: number; max: number }) {
  if (!(max > min) || !Number.isFinite(max - min)) return null;
  const unit = Math.max(1, tickStep(min, max, 3) / 20);
  const first = Math.ceil(min / unit);
  const count = Math.floor(max / unit) - first + 1;
  const marks = Array.from({ length: count }, (_, index) => {
    const tick = first + index;
    const x = ((tick * unit - min) / (max - min)) * 100;
    return `M${x} 24V${tick % 5 === 0 ? 6 : 14}`;
  });
  return (
    <svg
      aria-hidden="true"
      className={styles.scale}
      viewBox="0 0 100 24"
      preserveAspectRatio="none"
    >
      <path d={marks.join('')} stroke="currentColor" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

function parsePositiveTarget(raw: string): number | null {
  const parsed = Number.parseFloat(raw);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

export const PROFIT_BASIS_TAB: Record<ProfitBasis, ProfitRouteTab> = {
  'chip-hour': 'profit-estimator',
  'gw-year': 'profit-estimator-per-gigawatt',
};

export default function ProfitEstimatorDisplay({
  routeModel,
  basis,
}: {
  routeModel: Model;
  basis: ProfitBasis;
}) {
  return (
    <CalculatorUrlSeedBoundary routeModel={routeModel}>
      {(urlSeed) => (
        <GlobalFilterProvider
          initialModel={urlSeed.model}
          initialScenario={Scenario.AgenticTraces}
          initialPrecisions={urlSeed.precisions}
          initialRunDate={urlSeed.runDate}
          initialRunId={urlSeed.runId}
        >
          <ProfitEstimatorInner
            initialTarget={urlSeed.profitTarget}
            profitSeed={urlSeed.profit}
            basis={basis}
          />
        </GlobalFilterProvider>
      )}
    </CalculatorUrlSeedBoundary>
  );
}

function usePercentField(defaultValue: number, eventName: string) {
  const [raw, setRaw] = useState(String(defaultValue));
  const [value, setValue] = useState(defaultValue);
  const reset = useCallback((next: number) => {
    setRaw(String(next));
    setValue(next);
  }, []);
  const onChange = useCallback(
    (next: string) => {
      setRaw(next);
      const parsed = Number.parseFloat(next);
      if (Number.isFinite(parsed)) setValue(clampPercent(parsed, defaultValue));
    },
    [defaultValue],
  );
  const onBlur = useCallback(() => {
    const parsed = Number.parseFloat(raw);
    const clamped = Number.isFinite(parsed) ? clampPercent(parsed, defaultValue) : defaultValue;
    setValue(clamped);
    setRaw(String(clamped));
    track(eventName, { value: clamped });
  }, [raw, defaultValue, eventName]);
  return { raw, value, onChange, onBlur, reset };
}

function ProfitEstimatorInner({
  initialTarget,
  profitSeed,
  basis,
}: {
  initialTarget?: number;
  profitSeed?: ProfitUrlSeed;
  basis: ProfitBasis;
}) {
  const locale = useLocale();
  const t = STRINGS[locale];
  const chartStrings = profitEstimatorChartStrings(locale);
  const { setUrlParam } = useUrlState();
  const router = useRouter();
  const { openDropdown, handleDropdownOpenChange } = useOpenDropdown();
  const { resolvedTheme } = useTheme();
  const { interceptLocked: interceptLockedTier, dialog: tcoModelDialog } =
    useLockedTierDialog('profit_cost_provider');

  const {
    tcoBasis,
    selectedModel,
    effectiveScenario,
    scenarioResolved,
    effectivePrecisions: selectedPrecisions,
    selectedDrafter,
  } = useGlobalFilterSelection();
  const showsTcoBasis = useShowsTcoBasisSelector();
  const { setSelectedModel, setSelectedModelDrafter, setSelectedScenario, setSelectedPrecisions } =
    useGlobalFilterActions();
  const { selectedRunDate } = useGlobalFilterRun();
  const { availableModels, availablePrecisions, availability, availabilitySettled } =
    useGlobalFilterAvailability();
  const selectedScenario = Scenario.AgenticTraces;
  const agenticModels = useMemo(
    () => profitAgenticModels(PROFIT_BASIS_TAB[basis], availableModels, availability?.lines),
    [availableModels, availability, basis],
  );
  const modelAllowed = agenticModels.includes(selectedModel);
  useEffect(() => {
    if (!modelAllowed && agenticModels[0]) {
      setSelectedModel(agenticModels[0], { userSelection: false });
    }
  }, [modelAllowed, agenticModels, setSelectedModel]);
  useEffect(() => {
    if (scenarioResolved && effectiveScenario !== Scenario.AgenticTraces) {
      setSelectedScenario(Scenario.AgenticTraces);
    }
  }, [scenarioResolved, effectiveScenario, setSelectedScenario]);
  const mode = 'interactivity_to_throughput' as const;

  const [costProvider, setCostProvider] = useState<ProfitCostProvider>(
    DEFAULT_COST_PROVIDER[basis],
  );
  const [priceSource, setPriceSource] = useState<PriceSource>(() =>
    defaultPriceSource(selectedModel),
  );
  const [customInputPrice, setCustomInputPrice] = useState('1');
  const [customCachedPrice, setCustomCachedPrice] = useState('0.1');
  const [customOutputPrice, setCustomOutputPrice] = useState('1');
  const [promptSlider, setPromptSlider] = useState<HTMLInputElement | null>(null);
  const promptShown = useRef(false);
  const watchFirstMove = useCallback((slider: HTMLInputElement | null) => {
    if (!slider || promptShown.current) return;
    // Native change waits for a touch drag to finish and also covers keyboard changes.
    const showPrompt = () => {
      promptShown.current = true;
      try {
        if (localStorage.getItem(PRICE_PROMPT_KEY) === '1') return;
      } catch {
        // With storage blocked, still prompt only once on this page.
      }
      setPromptSlider(slider);
    };
    slider.addEventListener('change', showPrompt, { once: true });
    return () => slider.removeEventListener('change', showPrompt);
  }, []);
  const [targetValue, setTargetValue] = useState<number>(
    () => initialTarget ?? profitModelDefaults(selectedModel).interactivity,
  );
  useEffect(() => {
    setUrlParam('c_ivtarget', profitTargetUrlValue(selectedModel, targetValue));
  }, [selectedModel, targetValue, setUrlParam]);
  const featureGateUnlocked = useFeatureGate();
  const powerControlsEnabled = basis === 'gw-year' && featureGateUnlocked;
  const [requestedPowerBasis, setPowerBasis] = useState<ProfitPowerBasis>(
    profitSeed?.powerBasis ?? 'provisioned',
  );
  const powerBasis = powerControlsEnabled ? requestedPowerBasis : 'provisioned';
  const utilization = usePercentField(DEFAULT_UTILIZATION_PCT, 'profit_utilization_set');
  const labCut = usePercentField(
    profitModelDefaults(selectedModel).labCutPct,
    'profit_lab_cut_set',
  );
  const defaultsAppliedFor = useRef<Model>(selectedModel);
  const resetLabCut = labCut.reset;
  useEffect(() => {
    if (defaultsAppliedFor.current === selectedModel) return;
    defaultsAppliedFor.current = selectedModel;
    const defaults = profitModelDefaults(selectedModel);
    setTargetValue(defaults.interactivity);
    setPriceSource(defaultPriceSource(selectedModel));
    resetLabCut(defaults.labCutPct);
  }, [selectedModel, resetLabCut]);
  const listPricing = profitModelDefaults(selectedModel).listPricing;
  const effectivePriceSource: PriceSource =
    priceSource === 'list' && !listPricing ? 'openrouter' : priceSource;
  const selectedPercentile = Percentile.P90;
  const [visibilityIntent, setVisibilityIntent] = useState<CalculatorVisibilityIntent | null>(null);
  const includePower = basis === 'gw-year' && powerBasis !== 'provisioned';
  const warmThroughputChange = useWarmThroughputChange({
    sequence: selectedScenario,
    includePower,
  });

  const {
    hardwareConfig,
    ranges,
    getResults,
    loading: throughputLoading,
    error,
    hasData,
    availableHwKeys,
  } = useThroughputData(
    selectedModel,
    selectedScenario,
    selectedPrecisions,
    selectedRunDate,
    undefined,
    selectedPercentile,
    undefined,
    true,
    'total',
    tcoBasis,
    includePower,
    undefined,
    selectedDrafter,
  );

  // Seeded from the route so a shared link renders its history controls on the server.
  const [selectedGPUs, setSelectedGPUs] = useState<string[]>(
    () => profitSeed?.historyGpus.slice(0, PROFIT_HISTORY_MAX_GPUS) ?? [],
  );
  const [selectedDateRange, setSelectedDateRange] = useState(
    () => profitSeed?.historyDateRange ?? { startDate: '', endDate: '' },
  );
  const [selectedDates, setSelectedDates] = useState<string[]>(
    () => profitSeed?.historyDates ?? [],
  );
  useEffect(() => {
    setUrlParam('i_dates', selectedDates.join(','));
  }, [selectedDates, setUrlParam]);

  const dbModelKeys = useMemo<string[]>(
    () => DISPLAY_MODEL_TO_DB[selectedModel] ?? [selectedModel],
    [selectedModel],
  );
  const historyChipOptions = useMemo(
    () =>
      profitHistoryChipOptions(
        availability,
        dbModelKeys,
        selectedPrecisions,
        selectedModel,
        selectedDrafter,
      ),
    [availability, dbModelKeys, selectedPrecisions, selectedModel, selectedDrafter],
  );
  useEffect(() => {
    if (!availability || selectedGPUs.length === 0 || historyChipOptions.length === 0) return;
    const offered = new Set(historyChipOptions.map((o) => o.value));
    const kept = selectedGPUs.filter((hw) => offered.has(hw));
    if (kept.length === selectedGPUs.length) return;
    setSelectedGPUs(kept);
    setUrlParam('i_gpus', kept.join(','));
    if (kept.length === 0) {
      setSelectedDateRange({ startDate: '', endDate: '' });
      setSelectedDates([]);
      setUrlParam('i_dstart', '');
      setUrlParam('i_dend', '');
    }
  }, [availability, historyChipOptions, selectedGPUs, setUrlParam]);
  const historyAvailableDates = useMemo(
    () =>
      profitHistoryAvailableDates(
        availability,
        dbModelKeys,
        selectedPrecisions,
        selectedGPUs,
        selectedDrafter,
      ),
    [availability, dbModelKeys, selectedPrecisions, selectedGPUs, selectedDrafter],
  );
  useEffect(() => {
    if (!availability || selectedGPUs.length === 0) return;
    const { startDate, endDate } = selectedDateRange;
    if (!startDate || !endDate) return;
    const available = new Set(historyAvailableDates);
    if (available.has(startDate) && available.has(endDate)) return;
    setSelectedDateRange({ startDate: '', endDate: '' });
    setSelectedDates([]);
    setUrlParam('i_dstart', '');
    setUrlParam('i_dend', '');
  }, [availability, selectedGPUs.length, selectedDateRange, historyAvailableDates, setUrlParam]);

  const handleHistoryGpuChange = useCallback(
    (next: string[]) => {
      setSelectedGPUs(next);
      setUrlParam('i_gpus', next.join(','));
      if (next.length === 0) {
        setSelectedDateRange({ startDate: '', endDate: '' });
        setSelectedDates([]);
        setUrlParam('i_dstart', '');
        setUrlParam('i_dend', '');
      }
      track('profit_history_gpu_selected', { gpus: next, count: next.length });
    },
    [setUrlParam],
  );
  const handleHistoryAddDate = useCallback((entry: string) => {
    setSelectedDates((prev) => (prev.includes(entry) ? prev : [...prev, entry]));
  }, []);
  const handleHistoryRemoveDate = useCallback((entry: string) => {
    setSelectedDates((prev) => prev.filter((d) => d !== entry));
  }, []);
  const handleHistoryAddAllDates = useCallback((entries: string[]) => {
    setSelectedDates((prev) => [...new Set([...prev, ...entries])]);
  }, []);
  const handleHistoryDateRangeChange = useCallback(
    (range: { startDate: string; endDate: string }) => {
      setSelectedDateRange(range);
      setUrlParam('i_dstart', range.startDate);
      setUrlParam('i_dend', range.endDate);
      track('profit_history_date_range_changed', {
        start_date: range.startDate,
        end_date: range.endDate,
      });
    },
    [setUrlParam],
  );

  const historyChangelogs = useComparisonChangelogs(
    selectedGPUs,
    selectedDateRange,
    historyAvailableDates,
    'agentic_traces',
  );
  const historyRunScope = useMemo(
    () => ({
      modelDbKeys: dbModelKeys,
      selectedGPUs,
      selectedPrecisions,
      benchmarkType: 'agentic_traces' as const,
    }),
    [dbModelKeys, selectedGPUs, selectedPrecisions],
  );
  const historyCurrentRunIds = useMemo(
    () =>
      profitHistoryCurrentRunIds(historyChangelogs.changelogs, selectedRunDate, historyRunScope),
    [historyChangelogs.changelogs, selectedRunDate, historyRunScope],
  );

  const history = useProfitHistory({
    model: selectedModel,
    sequence: selectedScenario,
    selectedGPUs,
    selectedDates,
    dateRange: selectedDateRange,
    currentRunDate: selectedRunDate,
    currentRunIds: historyCurrentRunIds,
    enabled: hasData,
    includePower,
    drafter: selectedDrafter,
  });
  const historyActive = history.comparisonDates.length > 0;
  const historyRunNumbering = useMemo(() => {
    const numbering = new Map<string, number>();
    for (const { date, runConfigs } of historyChangelogs.changelogs) {
      numberDayRuns(date, dataRunsForDate(runConfigs, historyRunScope), numbering);
    }
    return numbering;
  }, [historyChangelogs.changelogs, historyRunScope]);
  useEffect(() => {
    const runConfigsByDate = new Map(
      historyChangelogs.changelogs.map((c) => [c.date, c.runConfigs] as const),
    );
    setSelectedDates((prev) => {
      let changed = false;
      const out: string[] = [];
      for (const entry of prev) {
        if (isRunComparisonEntry(entry)) {
          out.push(entry);
          continue;
        }
        const rc = runConfigsByDate.get(entry);
        const runs = rc ? dataRunsForDate(rc, historyRunScope) : [];
        if (runs.length > 1) {
          changed = true;
          for (const run of runs) out.push(makeRunComparisonEntry(entry, run.runId));
        } else {
          out.push(entry);
        }
      }
      return changed ? [...new Set(out)] : prev;
    });
  }, [historyChangelogs.changelogs, historyRunScope]);
  const historyEntryLabel = useCallback(
    (entry: string) => profitHistoryEntryLabel(entry, historyRunNumbering),
    [historyRunNumbering],
  );
  const loading = throughputLoading || history.loading;
  const rootRef = useHeldHeight<HTMLDivElement>(loading);
  const controlsRef = useHeldHeight<HTMLElement>(loading);
  const summaryRef = useRef<HTMLDivElement>(null);

  const [customCosts, setCustomCosts] = useState<Record<string, string>>({});
  const customCostBases = useMemo(
    () =>
      [...new Set(availableHwKeys.map(baseGpuOf))]
        .filter((base) => base in HW_REGISTRY)
        .toSorted((a, b) => getModelSortIndex(a) - getModelSortIndex(b) || a.localeCompare(b)),
    [availableHwKeys],
  );
  useEffect(() => {
    setCustomCosts((prev) => {
      let changed = false;
      const next = { ...prev };
      for (const base of customCostBases) {
        if (next[base] === undefined) {
          next[base] = String(getGpuSpecs(base, tcoBasis)[CUSTOM_COST_SEED]);
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [customCostBases, tcoBasis]);
  const costPerGpuHourFor = useCallback(
    (hwKey: string): number => {
      const base = baseGpuOf(hwKey);
      if (costProvider === 'custom') return parseCustomCostInput(customCosts[base]) ?? 0;
      return getGpuSpecs(base, tcoBasis)[costProvider];
    },
    [costProvider, customCosts, tcoBasis],
  );
  const interpolationCostProvider: CostProvider =
    costProvider === 'custom' ? CUSTOM_COST_SEED : costProvider;

  const enterCustomCosts = useCallback(() => {
    if (costProvider === 'custom') return;
    const seedFrom = costProvider;
    setCustomCosts((prev) => {
      const next = { ...prev };
      for (const base of customCostBases) {
        next[base] = String(getGpuSpecs(base, tcoBasis)[seedFrom]);
      }
      return next;
    });
    setCostProvider('custom');
  }, [costProvider, customCostBases, tcoBasis]);
  const handleCostProviderChange = useCallback(
    (next: string) => {
      if (interceptLockedTier(next)) return false;
      if (next === 'custom') enterCustomCosts();
      else setCostProvider(next as ProfitCostProvider);
      track('profit_cost_provider_changed', { provider: next });
    },
    [interceptLockedTier, enterCustomCosts],
  );
  const handleCustomCostChange = useCallback(
    (base: string, raw: string) => {
      if (costProvider !== 'custom') {
        enterCustomCosts();
        track('profit_cost_provider_changed', {
          provider: 'custom',
          via: 'tco_badge',
        });
      }
      setCustomCosts((prev) => ({ ...prev, [base]: raw }));
    },
    [costProvider, enterCustomCosts],
  );
  const handleCustomCostReset = useCallback(() => {
    setCustomCosts((prev) => {
      const next = { ...prev };
      for (const base of customCostBases) {
        next[base] = String(getGpuSpecs(base, tcoBasis)[CUSTOM_COST_SEED]);
      }
      return next;
    });
    setCostProvider(CUSTOM_COST_SEED);
    track('profit_cost_provider_changed', {
      provider: CUSTOM_COST_SEED,
      via: 'tco_reset',
    });
  }, [customCostBases, tcoBasis]);
  const handleCustomCostCommit = useCallback((base: string, raw: string) => {
    track('profit_custom_cost_set', { gpu: base, value: raw });
  }, []);

  const percentileLabel = selectedPercentile.toUpperCase();

  const openRouterModelId = getOpenRouterModelId(selectedModel);
  const openRouterQuery = useOpenRouterPricing(
    openRouterModelId,
    effectivePriceSource === 'openrouter',
  );

  const pricing = useMemo<TokenRevenuePricing | null>(() => {
    if (effectivePriceSource === 'list' && listPricing) {
      return listPricingToTokenRevenuePricing(listPricing);
    }
    if (effectivePriceSource === 'custom') {
      const input = parseTokenPriceInput(customInputPrice);
      const cached = parseTokenPriceInput(customCachedPrice);
      const output = parseTokenPriceInput(customOutputPrice);
      if (input === null || cached === null || output === null) return null;
      return {
        source: 'normalized',
        inputPerMillion: input,
        cachedInputPerMillion: cached,
        outputPerMillion: output,
      };
    }
    return openRouterQuery.data ?? null;
  }, [
    effectivePriceSource,
    listPricing,
    customInputPrice,
    customCachedPrice,
    customOutputPrice,
    openRouterQuery.data,
  ]);

  const assumptions = useMemo(
    () => ({
      utilizationPct: utilization.value,
      labCutPct: labCut.value,
      basis,
      powerBasis,
    }),
    [utilization.value, labCut.value, basis, powerBasis],
  );
  // The slider and input repaint at once; the estimate and chart follow in the background.
  const chartTarget = useDeferredValue(targetValue);
  const [measuredOnly, setMeasuredOnly] = useState(profitSeed?.measuredOnly ?? true);
  const throughputMode = measuredOnly ? 'measured' : 'interpolated';

  const fullEstimate = useMemo(() => {
    if (!hasData || !pricing) return { rows: [], skipped: [] };
    const curvePowerBasis = basis === 'gw-year' ? powerBasis : 'provisioned';
    const current = getResults(
      chartTarget,
      mode,
      interpolationCostProvider,
      undefined,
      false,
      curvePowerBasis,
      throughputMode,
    );
    const results = historyActive
      ? [
          ...current.filter((r) => selectedGPUs.includes(r.hwKey)),
          ...buildProfitHistoryResults(history.rowsByDate, {
            selectedGPUs,
            precisions: selectedPrecisions,
            percentile: selectedPercentile,
            targetValue: chartTarget,
            mode,
            costProvider: interpolationCostProvider,
            powerBasis: curvePowerBasis,
            throughputMode,
            currentRunIds: historyCurrentRunIds,
          }),
        ]
      : current;
    const pricedResults = applyTheoreticalCacheHitRate(results);
    const estimated = estimateProfitByPower(
      pricedResults,
      (hwKey, result) => {
        // A typed-in cost is the user's rate for the whole deployment.
        const specs = deploymentSpecsFor(result, getGpuSpecs(hwKey, tcoBasis));
        return {
          powerKwPerGpu: specs.power,
          costPerGpuHour:
            costProvider === 'custom' ? costPerGpuHourFor(hwKey) : specs[costProvider],
        };
      },
      pricing,
      assumptions,
      powerBasis,
      chartTarget,
      t.powerBarLabels,
    );
    if (!historyActive) return estimated;
    return {
      ...estimated,
      rows: orderProfitRowsForHistory(estimated.rows).map((row) =>
        row.date ? { ...row, dateLabel: historyEntryLabel(row.date) } : row,
      ),
    };
  }, [
    hasData,
    pricing,
    getResults,
    basis,
    throughputMode,
    powerBasis,
    t.powerBarLabels,
    chartTarget,
    mode,
    interpolationCostProvider,
    costProvider,
    tcoBasis,
    costPerGpuHourFor,
    assumptions,
    historyActive,
    history.rowsByDate,
    historyCurrentRunIds,
    selectedGPUs,
    selectedPrecisions,
    selectedPercentile,
    historyEntryLabel,
  ]);

  const legendHwKeys = useMemo(
    () => profitHistoryLegendKeys(availableHwKeys, fullEstimate.rows, historyActive),
    [fullEstimate.rows, availableHwKeys, historyActive],
  );

  const selectionKey = `${selectedModel}|${selectedScenario}|${[...selectedPrecisions]
    .toSorted()
    .join(',')}|${selectedRunDate}|${[...legendHwKeys].toSorted().join(',')}`;

  const [hardwareSeed, setHardwareSeed] = useState(() => profitVisibilitySeed(selectedModel));
  const visibleHwKeys = useMemo(
    () =>
      (visibilityIntent === null &&
        seededHardwareVisibility(hardwareSeed, selectedModel, legendHwKeys)) ||
      resolveCalculatorVisibility(visibilityIntent, selectionKey, legendHwKeys),
    [visibilityIntent, hardwareSeed, selectedModel, selectionKey, legendHwKeys],
  );
  useEffect(() => {
    if (!loading) syncProfitVisibility(legendHwKeys, visibleHwKeys);
  }, [legendHwKeys, visibleHwKeys, loading]);
  const pickHardware = useCallback(
    (visible: Set<string>) => {
      const all = legendHwKeys.every((key) => visible.has(key));
      const keys = all ? [] : legendHwKeys.filter((key) => visible.has(key));
      recordProfitPick('i_active', keys.join(','));
      setProfitHardwareSeed({ model: selectedModel, keys });
    },
    [legendHwKeys, selectedModel],
  );
  const visibleKeysArray = useMemo(() => [...visibleHwKeys], [visibleHwKeys]);
  const [highContrast, setHighContrast] = useState(false);
  const [isLegendExpanded, setIsLegendExpanded] = useState(true);
  const { resolveColor } = useThemeColors({
    highContrast,
    activeKeys: visibleKeysArray,
  });

  const historyRanks = useMemo(
    () => profitHistoryDateRanks(fullEstimate.rows),
    [fullEstimate.rows],
  );
  const colorForRow = useCallback(
    (row: ProfitEstimatorRow) => {
      const base = resolveColor(row.hwKey);
      if (!row.date) return base;
      const theme = isDarkTheme(resolvedTheme) ? 'dark' : 'light';
      return shadeHistoryColor(
        base,
        historyFadeShare(historyRanks.rank(row.date), historyRanks.count),
        theme,
      );
    },
    [resolveColor, resolvedTheme, historyRanks],
  );

  const estimate = useMemo(
    () => ({
      rows: fullEstimate.rows.filter((row) => visibleHwKeys.has(row.hwKey)),
      skipped: fullEstimate.skipped,
    }),
    [fullEstimate, visibleHwKeys],
  );

  const targetInput = useDraftNumberInput(targetValue, parsePositiveTarget, (next, source) => {
    setTargetValue(next);
    if (source === 'blur') track('profit_target_set', { mode, value: next });
  });

  const handleModelChange = useCallback(
    (value: string) => {
      setVisibilityIntent(null);
      setHardwareSeed(null);
      setProfitHardwareSeed(null);
      recordProfitPick('g_model', value);
      setSelectedModel(value as Model);
      track('profit_model_selected', { model: value });
    },
    [setSelectedModel],
  );
  const handleModelDrafterChange = useCallback(
    (value: Model, drafter: string | null) => {
      setSelectedModelDrafter(value, drafter);
      // Switching only the engine keeps the calculator's GPU and seed state.
      if (value !== selectedModel) handleModelChange(value);
    },
    [setSelectedModelDrafter, handleModelChange, selectedModel],
  );

  const handlePrecisionChange = useCallback(
    (value: string[]) => {
      setVisibilityIntent(null);
      setHardwareSeed(null);
      setProfitHardwareSeed(null);
      recordProfitPick('i_prec', value.join(','));
      setSelectedPrecisions(value);
      track('profit_precision_selected', { precision: value.join(',') });
    },
    [setSelectedPrecisions],
  );

  const handleBasisChange = useCallback(
    (next: ProfitBasis) => {
      if (next === basis) return;
      rememberChartStateInUrl();
      const pathname = profitRouteForTab(window.location.pathname, PROFIT_BASIS_TAB[next]);
      if (pathname === null) return;
      track('profit_basis_changed', { basis: next });
      router.push(`${pathname}${window.location.search}${window.location.hash}`, { scroll: false });
    },
    [basis, router],
  );

  const figureRef = useRef<HTMLElement>(null);
  const { toggleGpuVisibility, removeGpu, handleResetGpus, onItemHover, onItemHoverEnd } =
    useCalculatorLegend(
      'profit',
      figureRef,
      selectionKey,
      legendHwKeys,
      visibleHwKeys,
      setVisibilityIntent,
      pickHardware,
    );

  const legendItems = useMemo(
    () =>
      Object.entries(hardwareConfig)
        .filter(([key]) => legendHwKeys.includes(key))
        .toSorted(([a], [b]) => getModelSortIndex(a) - getModelSortIndex(b) || a.localeCompare(b))
        .map(([key, config]) => ({
          name: config.name,
          label: getDisplayLabel(config),
          color: resolveColor(key),
          title: config.gpu,
          hw: key,
          isActive: visibleHwKeys.has(key),
          onClick: () => toggleGpuVisibility(key),
        })),
    [hardwareConfig, legendHwKeys, visibleHwKeys, resolveColor, toggleGpuVisibility],
  );

  const pricingNotice = useMemo(() => {
    if (effectivePriceSource !== 'openrouter') return null;
    if (openRouterModelId === null) return t.pricingUnavailable(null);
    if (openRouterQuery.isLoading) return t.pricingLoading;
    if (!openRouterQuery.data) return t.pricingUnavailable(openRouterModelId);
    return null;
  }, [effectivePriceSource, openRouterQuery.isLoading, openRouterQuery.data, openRouterModelId, t]);

  const costTier = costProviderOptionLabel(costProvider, locale);
  const priceSourceLabel =
    effectivePriceSource === 'openrouter'
      ? 'OpenRouter'
      : effectivePriceSource === 'list' && listPricing
        ? locale === 'zh'
          ? `${listPricing.vendor} 官方定价`
          : `${listPricing.vendor} list price`
        : locale === 'zh'
          ? '自定义'
          : 'custom';

  const tcoBadges = useMemo(() => {
    const bases = new Set<string>();
    for (const key of legendHwKeys) {
      if (!visibleHwKeys.has(key)) continue;
      const base = key.split('_')[0];
      if (base in HW_REGISTRY) bases.add(base);
    }
    if (costProvider === 'custom') {
      for (const key of availableHwKeys) {
        const base = baseGpuOf(key);
        if (base in HW_REGISTRY && !parseCustomCostInput(customCosts[base])) {
          bases.add(base);
        }
      }
    }
    return [...bases]
      .toSorted((a, b) => getModelSortIndex(a) - getModelSortIndex(b) || a.localeCompare(b))
      .map((base) => ({
        base,
        label: HW_REGISTRY[base]?.badgeLabel ?? base.toUpperCase(),
        value:
          costProvider === 'custom' ? (customCosts[base] ?? '') : String(costPerGpuHourFor(base)),
        overridden:
          costProvider === 'custom' &&
          parseCustomCostInput(customCosts[base]) !== getGpuSpecs(base, tcoBasis)[CUSTOM_COST_SEED],
      }));
  }, [
    legendHwKeys,
    visibleHwKeys,
    availableHwKeys,
    costPerGpuHourFor,
    costProvider,
    customCosts,
    tcoBasis,
  ]);

  const costProviderControl = (
    <div className="flex min-w-0 flex-col gap-1.5" data-testid="profit-cost-selector">
      <LabelWithTooltip
        htmlFor="profit-cost"
        label={t.costProviderLabel}
        tooltip={t.costProviderTooltip}
      />
      <SearchableSelect
        triggerId="profit-cost"
        triggerAriaLabel={t.costProviderLabel}
        value={costProvider}
        onValueChange={handleCostProviderChange}
        placeholder={t.costProviderPlaceholder}
        initialLabel={costTier}
        searchable={false}
        trackPrefix="profit_cost_provider"
        className="h-auto min-h-11 py-1 md:h-auto md:min-h-9 [&_.truncate]:whitespace-normal"
        contentClassName="w-[min(22rem,calc(100vw-2rem))]"
        groups={[
          {
            label: '',
            options: [
              ...COST_PROVIDER_OPTIONS.map((provider) => ({
                value: provider.value,
                label: locale === 'zh' ? provider.labelZh : provider.label,
                testId: `cost-provider-${provider.value}`,
              })),
              ...lockedCostProviderOptions(locale),
            ],
          },
        ]}
      />
    </div>
  );

  const percentageControls = (
    <div className="grid min-w-0 grid-cols-2 gap-3 md:gap-4">
      <div className="flex min-w-0 flex-col gap-1.5" data-testid="profit-utilization-control">
        <LabelWithTooltip
          htmlFor="profit-utilization"
          label={t.utilizationLabel}
          tooltip={t.utilizationTooltip}
        />
        <Input
          id="profit-utilization"
          data-testid="profit-utilization-input"
          type="number"
          inputMode="decimal"
          min={0}
          max={100}
          step={1}
          value={utilization.raw}
          onWheel={blurOnWheel}
          onChange={(event) => utilization.onChange(event.target.value)}
          onBlur={utilization.onBlur}
        />
      </div>
      <div className="flex min-w-0 flex-col gap-1.5" data-testid="profit-lab-cut-control">
        <LabelWithTooltip
          htmlFor="profit-lab-cut"
          label={t.labCutShort}
          tooltip={t.labCutTooltip}
        />
        <Input
          id="profit-lab-cut"
          data-testid="profit-lab-cut-input"
          aria-label={t.labCutLabel}
          type="number"
          inputMode="decimal"
          min={0}
          max={100}
          step={1}
          value={labCut.raw}
          onWheel={blurOnWheel}
          onChange={(event) => labCut.onChange(event.target.value)}
          onBlur={labCut.onBlur}
        />
      </div>
    </div>
  );

  const historyMissing = useMemo(() => {
    if (!historyActive) return [];
    return profitHistoryMissing(
      fullEstimate.rows,
      history.comparisonDates,
      selectedGPUs,
      (hwKey) => {
        const config = hardwareConfig[hwKey] || getHardwareConfig(hwKey);
        return config ? getDisplayLabel(config) : hwKey;
      },
      historyEntryLabel,
      selectedRunDate,
      historyCurrentRunIds,
    );
  }, [
    historyActive,
    fullEstimate.rows,
    history.comparisonDates,
    selectedGPUs,
    hardwareConfig,
    historyEntryLabel,
    selectedRunDate,
    historyCurrentRunIds,
  ]);

  const chartTitle = profitChartTitle(
    locale,
    basis,
    getModelLabel(selectedModel),
    getScenarioLabel(Scenario.AgenticTraces, locale),
  );
  const chartQualifier = `${profitChartQualifier(locale, percentileLabel, chartTarget)} · ${
    measuredOnly ? t.measuredOnly : t.interpolated
  }`;
  const caption = useMemo(() => {
    if (!pricing) return null;
    return (
      <div className="mb-2 md:pr-12" data-testid="profit-caption">
        <Heading as="h2" level="card" logo={<ModelLogo model={selectedModel} className="size-6" />}>
          {chartTitle}
          <HeadingQualifier>{chartQualifier}</HeadingQualifier>
        </Heading>
        {powerControlsEnabled && (
          <p className="mb-2 text-xs text-muted-foreground" data-testid="profit-power-note">
            {t.powerLabel}: {t.powerOptions[powerBasis]}
          </p>
        )}
        {historyActive && (
          <p className="mb-2 text-xs text-muted-foreground" data-testid="profit-history-note">
            {t.historyNote(
              history.comparisonDates.map(historyEntryLabel).join(locale === 'zh' ? '、' : ', '),
            )}
            {historyMissing.length > 0 && <> · {t.historyNoData(historyMissing.join(', '))}</>}
          </p>
        )}
        <div className="mt-3 space-y-1 empty:hidden">
          <OfficialPreviewNotices
            series={estimate.rows}
            model={selectedModel}
            scenario={selectedScenario}
            precisions={selectedPrecisions}
            locale={locale}
            variant="inline"
          />
        </div>
      </div>
    );
  }, [
    pricing,
    powerBasis,
    powerControlsEnabled,
    estimate.rows,
    selectedModel,
    selectedScenario,
    selectedPrecisions,
    locale,
    chartTitle,
    chartQualifier,
    t,
    historyActive,
    history.comparisonDates,
    historyEntryLabel,
    historyMissing,
  ]);

  const sellingPrices =
    pricing &&
    t.sellingPrices(
      formatTokenPriceLabel(pricing.inputPerMillion),
      formatTokenPriceLabel(cachedInputPricePerMillion(pricing)),
      formatTokenPriceLabel(pricing.outputPerMillion),
      priceSourceLabel,
    );
  // Keep the editor mounted independently of the chart. A missing final price can
  // temporarily leave no rows, and the user must still be able to finish typing.
  const chipRates = tcoBadges.length > 0 && (
    <TcoPriceTable
      className={styles.rates}
      items={tcoBadges}
      editable
      onChange={handleCustomCostChange}
      onCommit={handleCustomCostCommit}
      inputLabel={t.customCostLabel}
      onReset={tcoBadges.some((item) => item.overridden) ? handleCustomCostReset : undefined}
      resetTestId="profit-tco-reset"
      testId="profit-tco-badges"
      cellTestId="profit-tco-badge"
      inputIdPrefix="profit-custom-cost"
    />
  );
  const footer = pricing ? (
    <div className="mt-3" data-testid="profit-footer">
      <ResultContext
        locale={locale}
        layout="footer"
        costTier={costTier}
        utilization={`${assumptions.utilizationPct}%`}
        licenseFee={`${assumptions.labCutPct}%`}
        date={selectedRunDate}
        source="SemiAnalysis InferenceX™"
        metaEnd={costProvider === 'custom' ? undefined : <PricesSourceLink />}
      />
      {tcoBadges.length > 0 && (
        <TcoPriceTable
          className="export-only hidden"
          items={tcoBadges}
          rowLabel={costTier}
          testId="profit-export-rates"
          cellTestId="profit-export-rate"
          inputIdPrefix="profit-export-cost"
        />
      )}
      <p className="mb-2 text-xs text-muted-foreground" data-testid="profit-selling-prices">
        <span className="font-medium text-foreground">{t.sellingPriceLabel}:</span> {sellingPrices}
        {effectivePriceSource === 'list' && listPricing && (
          <>
            {' '}
            <Link
              target="_blank"
              className={sourceLinkClassName}
              href={listPricing.sourceUrl}
              data-testid="profit-list-price-source"
            >
              {t.sourceLabel} {listPricing.vendor}
              <ExternalLinkIcon />
            </Link>
          </>
        )}
      </p>
      {selectedModel === Model.Muse_Spark_Open && (
        <p className="mb-2 text-xs text-muted-foreground" data-testid="profit-muse-provenance">
          {locale === 'zh'
            ? '实测数据来自 Open checkpoint；默认售价采用 Muse Spark 1.3 API 定价。这不是 Meta 生产环境成本或利润的实测结果。100 tok/s/user 目标和 30% 模型许可费均为可修改的假设，并非 Meta 服务的 P90 实测值或实际许可条款。'
            : "Measurements use Open checkpoints; default selling prices use the Muse Spark 1.3 API. These are not measurements of Meta's production costs or profits. The 100 tok/s/user target and 30% model license fee are editable assumptions, not Meta endpoint P90 measurements or actual license terms."}
        </p>
      )}
    </div>
  ) : null;

  const exportFileName =
    basis === 'gw-year'
      ? `InferenceX_profit_estimator_per_gigawatt_${selectedModel}`
      : `InferenceX_profit_estimator_${selectedModel}`;

  const handleExportCsv = useCallback(() => {
    const usd = (value: number) => (basis === 'gw-year' ? Math.round(value) : value.toFixed(4));
    const includeBasis = powerControlsEnabled && powerBasis !== 'provisioned';
    const basisColumns = (row: ProfitEstimatorRow) => {
      const source = row.powerSource;
      if (!source) return [t.powerBarLabels.provisioned, ''];
      return [powerBasisLabel(source, locale, row.hwKey), source.modelRevision];
    };
    const rows = estimate.rows.map((row) => [
      rowLabel({ ...row, date: undefined }, hardwareConfig),
      // A row names its precision only while several are compared.
      (row.precision ?? selectedPrecisions[0]).toUpperCase(),
      row.dateLabel ?? row.date ?? selectedRunDate ?? '',
      usd(row.revenue),
      usd(row.tco),
      usd(row.grossMargin),
      usd(row.labCut),
      usd(row.profit),
      row.revenue > 0 ? (row.profit / row.revenue).toFixed(4) : '',
      row.revenuePerGpuHour.toFixed(4),
      ...(basis === 'gw-year' ? [Math.round(row.gpuHours)] : []),
      ...(includeBasis ? basisColumns(row) : []),
    ]);
    const [sku, precision, ...rest] = t.csvHeaders[basis];
    const headers = [
      sku,
      precision,
      t.csvDateHeader,
      ...rest,
      ...(includeBasis ? t.csvPowerHeaders : []),
    ];
    exportToCsv(exportFileName, headers, rows, [
      `${chartTitle} ${chartQualifier}`,
      `${t.sellingPriceLabel}: ${sellingPrices}`,
      ...costCsvNotes(
        costProvider === 'custom' ? 'y_costUser' : `y_${costProvider}`,
        tcoBasis,
        Object.fromEntries(
          Object.entries(customCosts).map(([base, raw]) => [base, parseCustomCostInput(raw)]),
        ),
        estimate.rows.map((row) => row.hwKey),
        locale,
      ),
      t.captionFormula[basis](assumptions.utilizationPct, assumptions.labCutPct),
      t.cacheHitNote,
      ...(powerControlsEnabled
        ? [
            `${t.powerLabel}: ${t.powerOptions[powerBasis]}`,
            ...(powerBasis === 'provisioned' ? [] : [t.powerPreview, t.powerDetails]),
          ]
        : []),
    ]);
  }, [
    estimate.rows,
    hardwareConfig,
    exportFileName,
    t,
    locale,
    assumptions,
    basis,
    selectedRunDate,
    selectedPrecisions,
    powerBasis,
    powerControlsEnabled,
    chartTitle,
    chartQualifier,
    sellingPrices,
    costProvider,
    customCosts,
    tcoBasis,
  ]);

  if (!loading && error) {
    console.error(error);
    return (
      <div className="flex flex-col gap-4">
        <Card>
          <DashboardSectionHeader headingAs="h1" title={t.title[basis]} />
        </Card>
        <EmptyState className="h-64">{t.errorLoading}</EmptyState>
      </div>
    );
  }

  const secondaryCount =
    (powerBasis === 'provisioned' ? 0 : 1) +
    (costProvider === DEFAULT_COST_PROVIDER[basis] ? 0 : 1) +
    (showsTcoBasis && tcoBasis !== DEFAULT_TCO_BASIS ? 1 : 0) +
    (utilization.value === DEFAULT_UTILIZATION_PCT ? 0 : 1) +
    (labCut.value === profitModelDefaults(selectedModel).labCutPct ? 0 : 1) +
    (priceSource === defaultPriceSource(selectedModel) ? 0 : 1) +
    (selectedGPUs.length > 0 ? 1 : 0) +
    (selectedDateRange.startDate && selectedDateRange.endDate ? 1 : 0);

  const lead = leadingProfitRow(estimate.rows);
  const summary = (
    <div className={styles.instrument}>
      <div
        ref={summaryRef}
        tabIndex={-1}
        className="min-w-0"
        aria-live="polite"
        aria-atomic="true"
        aria-busy={loading || chartTarget !== targetValue}
      >
        {loading ? (
          <>
            <span className="sr-only">{t.loading}</span>
            <ProfitSummarySkeleton />
          </>
        ) : pricingNotice ? (
          <p className="text-sm text-muted-foreground" data-testid="profit-pricing-notice">
            {pricingNotice}
          </p>
        ) : lead ? (
          <ProfitSummary
            row={lead}
            basis={basis}
            hardwareConfig={hardwareConfig}
            precision={selectedPrecisions.length === 1 ? selectedPrecisions[0] : undefined}
            model={selectedModel}
            percentile={percentileLabel}
            target={chartTarget}
            utilization={utilization.value}
            runDate={historyActive ? selectedRunDate : undefined}
            locale={locale}
          />
        ) : (
          <p className="text-sm text-muted-foreground">
            {pricing ? (hasData ? t.noCurrent : chartStrings.noData) : t.noPrices}
          </p>
        )}
      </div>
      <div className="flex items-center gap-2">
        <SegmentedToggle<ProfitBasis>
          role="group"
          value={basis}
          options={(['chip-hour', 'gw-year'] as const).map((value) => ({
            value,
            label: t.basisOptions[value],
            testId: `profit-basis-${value}`,
          }))}
          onValueChange={handleBasisChange}
          ariaLabel={t.basisLabel}
          testId="profit-basis-toggle"
          className={cn('flex-1 md:max-w-fit', styles.basis)}
          buttonClassName="min-w-fit flex-1 md:min-h-8 md:px-3"
          activeButtonClassName="bg-primary text-primary-foreground"
        />
        <InfoHelp
          label={t.basisLabel}
          value="profit-basis"
          triggerClassName="max-md:size-11"
          analyticsEvent="selector_help_opened"
        >
          {t.basisTooltip}
        </InfoHelp>
      </div>
    </div>
  );

  const powerControl = powerControlsEnabled && (
    <div className="flex min-w-0 flex-col space-y-1.5">
      <LabelWithTooltip
        htmlFor="profit-power"
        label={t.powerLabel}
        tooltip={`${t.powerTooltip} ${t.powerPreview} ${t.powerDetails}`}
      />
      <div data-testid="profit-power-selector">
        <MultiSelect
          triggerId="profit-power"
          className="text-left [&_.truncate]:whitespace-normal"
          options={Object.entries(t.powerOptions).map(([value, label]) => ({
            value,
            label,
          }))}
          value={[powerBasis]}
          onChange={(values) => {
            const next = values[0];
            if (next !== 'provisioned' && next !== 'modeled' && next !== 'compare') return;
            setPowerBasis(next);
            setUrlParam('c_power', next === 'provisioned' ? '' : next);
            track('profit_power_basis_changed', { basis: next });
          }}
          open={openDropdown === 'power'}
          onOpenChange={handleDropdownOpenChange('power')}
          minSelections={1}
          maxSelections={1}
          showClearAll={false}
          searchable={false}
          plainSelectedText
          showSelectionSummary={false}
        />
      </div>
    </div>
  );

  return (
    <div ref={rootRef} className="flex min-w-0 flex-col gap-5">
      <section ref={controlsRef} data-testid="profit-controls">
        <Card className="relative z-30 rounded-none border-0 p-0 md:p-0">
          <div className="flex flex-col gap-3 max-[360px]:gap-2 sm:gap-4">
            <DashboardSectionHeader
              headingAs="h1"
              title={
                <>
                  {t.title[basis]}
                  <span className="ml-2 align-middle text-xs font-medium text-muted-foreground">
                    {t.betaQualifier}
                  </span>
                </>
              }
              className="[&_[data-slot=button]]:border-transparent [&_[data-slot=button]]:text-brand [&_[data-slot=button]]:shadow-none"
              description={t.description}
              descriptionClassName="sr-only"
              actions={<ShareButton description={t.shareDescription} />}
            />

            <TooltipProvider>
              {summary}
              <div className="grid min-w-0 items-start gap-x-8 gap-y-4 max-[360px]:gap-y-2 lg:grid-cols-[minmax(0,1fr)_clamp(17rem,25vw,23rem)]">
                <ControlPanel
                  legend={t.benchmarkGroup}
                  data-testid="profit-benchmark-panel"
                  className="grid-cols-1 items-start gap-x-5 rounded-none border-0 bg-transparent p-0 max-[360px]:gap-y-2 md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)_auto] [&>legend]:sr-only"
                >
                  <div className={cn('min-w-0 [&_.truncate]:whitespace-normal', styles.model)}>
                    <ModelSelector
                      drafter={selectedDrafter?.id ?? null}
                      onDrafterChange={handleModelDrafterChange}
                      id="profit-model"
                      data-testid="profit-model-selector"
                      value={selectedModel}
                      onChange={handleModelChange}
                      open={openDropdown === 'model'}
                      onOpenChange={handleDropdownOpenChange('model')}
                      onOptionIntent={(model) => warmThroughputChange({ model })}
                      availableModels={agenticModels}
                    />
                  </div>
                  <div className={styles.target}>
                    <LabelWithTooltip
                      htmlFor="profit-target"
                      label={t.targetAgenticLabel(percentileLabel)}
                      shortLabel={t.targetShort(percentileLabel)}
                      tooltip={t.targetAgenticTooltip(percentileLabel)}
                    />
                    <ProfitSpeedScale
                      min={ranges.interactivity.min}
                      max={ranges.interactivity.max}
                    />
                    <RangeField
                      className={styles.range}
                      sliderRef={watchFirstMove}
                      sliderTestId="profit-target-slider"
                      label={t.targetAgenticLabel(percentileLabel)}
                      min={ranges.interactivity.min}
                      max={ranges.interactivity.max}
                      value={targetInput.sliderValue}
                      onSliderChange={(next) => {
                        targetInput.discardDraft();
                        setTargetValue(next);
                      }}
                      onSliderCommit={() =>
                        track('profit_target_set', { mode, value: targetValue })
                      }
                      compact
                      input={{
                        id: 'profit-target',
                        'data-testid': 'profit-target-input',
                        onWheel: blurOnWheel,
                        inputMode: 'decimal',
                        min: 1,
                        ...targetInput.input,
                      }}
                    />
                    <span aria-hidden="true" className="text-sm text-muted-foreground sm:hidden">
                      tok/s/user
                    </span>
                  </div>
                  <label className="-mt-2 flex min-h-9 cursor-pointer items-center gap-2 text-sm max-md:min-h-11 md:mt-6.5">
                    <input
                      type="checkbox"
                      data-testid="profit-measured-only"
                      className="size-4 accent-primary"
                      checked={measuredOnly}
                      onChange={(event) => {
                        const checked = event.currentTarget.checked;
                        setMeasuredOnly(checked);
                        setUrlParam('c_tpmode', checked ? '' : 'interpolated');
                        track('profit_throughput_mode_changed', {
                          mode: checked ? 'measured' : 'interpolated',
                        });
                      }}
                    />
                    {t.measuredOnly}
                  </label>
                </ControlPanel>
                <ProfitAssumptions
                  locale={locale}
                  costTier={costTier}
                  priceSource={priceSourceLabel}
                  changed={secondaryCount}
                  estimate={
                    lead && !loading && !pricingNotice
                      ? `${formatProfitUsd(lead.profit, basis)} · ${t.basisOptions[basis]}`
                      : undefined
                  }
                  summaryRef={summaryRef}
                >
                  <ControlPanel
                    legend={t.pricingGroup}
                    data-testid="profit-pricing-panel"
                    className={cn(
                      'grid-cols-1 items-start gap-x-5 rounded-none border-0 bg-transparent p-0 sm:grid-cols-2 [&>legend]:sr-only',
                      showsTcoBasis
                        ? 'lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(17rem,1fr)_auto]'
                        : 'lg:grid-cols-3',
                    )}
                  >
                    {costProviderControl}
                    <div className="flex min-w-0 flex-col space-y-1.5">
                      <LabelWithTooltip
                        htmlFor="profit-price-source"
                        label={t.priceSourceLabel}
                        tooltip={t.priceSourceTooltip}
                      />
                      <div data-testid="profit-price-source-selector">
                        <MultiSelect
                          triggerId="profit-price-source"
                          className="text-left [&_.truncate]:whitespace-normal"
                          options={priceSourceOptions(listPricing?.vendor ?? null).map(
                            (option) => ({
                              value: option.value,
                              label: locale === 'zh' ? option.labelZh : option.label,
                            }),
                          )}
                          value={[effectivePriceSource]}
                          onChange={(values) => {
                            const next = values[0];
                            if (!next) return;
                            if (next === 'custom' && pricing) {
                              setCustomInputPrice(formatTokenPrice(pricing.inputPerMillion));
                              setCustomCachedPrice(
                                formatTokenPrice(cachedInputPricePerMillion(pricing)),
                              );
                              setCustomOutputPrice(formatTokenPrice(pricing.outputPerMillion));
                            }
                            setPriceSource(next as PriceSource);
                            track('profit_price_source_changed', {
                              source: next,
                            });
                          }}
                          open={openDropdown === 'priceSource'}
                          onOpenChange={handleDropdownOpenChange('priceSource')}
                          placeholder={t.priceSourcePlaceholder}
                          minSelections={1}
                          maxSelections={1}
                          showClearAll={false}
                          searchable={false}
                          plainSelectedText
                          showSelectionSummary={false}
                        />
                      </div>
                    </div>
                    {effectivePriceSource === 'custom' && (
                      <div
                        data-testid="profit-custom-prices"
                        className="col-span-full grid min-w-0 items-end gap-4 sm:grid-cols-3 lg:row-start-2"
                      >
                        <div className="flex min-w-0 flex-col space-y-1.5">
                          <Label htmlFor="profit-input-price">{t.inputPriceLabel}</Label>
                          <Input
                            id="profit-input-price"
                            data-testid="profit-input-price"
                            type="number"
                            onWheel={blurOnWheel}
                            inputMode="decimal"
                            min={0}
                            step={0.01}
                            value={customInputPrice}
                            onChange={(e) => setCustomInputPrice(e.target.value)}
                            onBlur={() =>
                              track('profit_custom_price_set', {
                                stream: 'input',
                                value: customInputPrice,
                              })
                            }
                          />
                        </div>
                        <div className="flex min-w-0 flex-col space-y-1.5">
                          <Label htmlFor="profit-cached-price">{t.cachedPriceLabel}</Label>
                          <Input
                            id="profit-cached-price"
                            data-testid="profit-cached-price"
                            type="number"
                            onWheel={blurOnWheel}
                            inputMode="decimal"
                            min={0}
                            step={0.001}
                            value={customCachedPrice}
                            onChange={(e) => setCustomCachedPrice(e.target.value)}
                            onBlur={() =>
                              track('profit_custom_price_set', {
                                stream: 'cached',
                                value: customCachedPrice,
                              })
                            }
                          />
                        </div>
                        <div className="flex min-w-0 flex-col space-y-1.5">
                          <Label htmlFor="profit-output-price">{t.outputPriceLabel}</Label>
                          <Input
                            id="profit-output-price"
                            data-testid="profit-output-price"
                            type="number"
                            onWheel={blurOnWheel}
                            inputMode="decimal"
                            min={0}
                            step={0.01}
                            value={customOutputPrice}
                            onChange={(e) => setCustomOutputPrice(e.target.value)}
                            onBlur={() =>
                              track('profit_custom_price_set', {
                                stream: 'output',
                                value: customOutputPrice,
                              })
                            }
                          />
                        </div>
                      </div>
                    )}

                    {effectivePriceSource !== 'custom' && pricing && (
                      <p className="col-span-full text-xs text-muted-foreground tabular-nums lg:row-start-2">
                        {t.tokenRates(
                          formatTokenPriceLabel(pricing.inputPerMillion),
                          formatTokenPriceLabel(cachedInputPricePerMillion(pricing)),
                          formatTokenPriceLabel(pricing.outputPerMillion),
                        )}
                      </p>
                    )}

                    {percentageControls}
                    {showsTcoBasis && (
                      <div className="flex min-w-0 max-w-48 flex-col space-y-1.5">
                        <LabelWithTooltip
                          label={locale === 'zh' ? 'TCO 口径' : 'TCO basis'}
                          tooltip={
                            locale === 'zh'
                              ? '选择外部客户价格或内部持有成本。目前仅影响 TPUv7 和 Trainium3。'
                              : 'Choose the external customer price or the internal cost of ownership. This currently affects only TPUv7 and Trainium3.'
                          }
                        />
                        <TcoBasisToggle source="profit" className="md:h-9" />
                      </div>
                    )}
                  </ControlPanel>
                  <div
                    className={cn(
                      'grid min-w-0 items-start gap-x-5 gap-y-4',
                      powerControlsEnabled
                        ? 'md:grid-cols-[minmax(0,1fr)_minmax(9rem,0.65fr)_minmax(0,1.5fr)]'
                        : 'md:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]',
                    )}
                  >
                    {powerControl}
                    <ControlPanel
                      legend={t.chartGroup}
                      data-testid="profit-chart-panel"
                      className="grid-cols-1 rounded-none border-0 bg-transparent p-0 [&>legend]:sr-only"
                    >
                      <PrecisionSelector
                        id="profit-precision"
                        data-testid="profit-precision-selector"
                        value={selectedPrecisions}
                        onChange={handlePrecisionChange}
                        open={openDropdown === 'precision'}
                        onOpenChange={handleDropdownOpenChange('precision')}
                        onOptionIntent={(precisions) => warmThroughputChange({ precisions })}
                        availablePrecisions={availablePrecisions}
                      />
                    </ControlPanel>
                    <ControlPanel
                      legend={t.compareHistory}
                      data-testid="profit-history-panel"
                      className={cn(
                        'grid-cols-1 rounded-none border-0 bg-transparent p-0 [&>legend]:sr-only',
                        selectedGPUs.length > 0 &&
                          powerControlsEnabled &&
                          'md:col-span-full lg:col-span-1',
                      )}
                    >
                      <div
                        className={cn(
                          'grid min-w-0 gap-3',
                          selectedGPUs.length > 0 && 'md:grid-cols-2',
                        )}
                      >
                        <div className="flex min-w-0 flex-col space-y-1.5">
                          <LabelWithTooltip
                            htmlFor="profit-history-gpu"
                            label={t.gpuConfig}
                            tooltip={t.gpuConfigTooltip}
                          />
                          <div data-testid="profit-history-gpu-multiselect" className="min-w-0">
                            <MultiSelect
                              triggerId="profit-history-gpu"
                              options={historyChipOptions}
                              value={selectedGPUs}
                              onChange={handleHistoryGpuChange}
                              open={openDropdown === 'history-gpu'}
                              onOpenChange={handleDropdownOpenChange('history-gpu')}
                              placeholder={t.gpuConfigPlaceholder}
                              maxSelections={PROFIT_HISTORY_MAX_GPUS}
                              closeOnSelect={false}
                              searchPlaceholder={locale === 'zh' ? '搜索…' : undefined}
                              noResultsLabel={locale === 'zh' ? '无结果' : undefined}
                              clearSearchLabel={locale === 'zh' ? '清除搜索' : undefined}
                              selectedSuffix={locale === 'zh' ? ' 已选' : undefined}
                            />
                          </div>
                        </div>

                        {selectedGPUs.length > 0 && (
                          <div
                            className="flex min-w-0 flex-col space-y-1.5"
                            data-testid="profit-history-date-range"
                          >
                            <LabelWithTooltip
                              htmlFor="profit-history-dates"
                              label={t.comparisonDateRange}
                              tooltip={t.comparisonDateRangeTooltip}
                            />
                            <DateRangePicker
                              dateRange={selectedDateRange}
                              onChange={handleHistoryDateRangeChange}
                              placeholder={t.dateRangePlaceholder}
                              availableDates={historyAvailableDates}
                            />
                          </div>
                        )}
                      </div>
                    </ControlPanel>
                  </div>
                  {chipRates && (
                    <div className="min-w-0">
                      {chipRates}
                      {costProvider === 'custom' &&
                        tcoBadges.some((chip) => !parseCustomCostInput(chip.value)) && (
                          <p role="status" className="text-sm text-destructive">
                            {t.invalidRate}
                          </p>
                        )}
                    </div>
                  )}
                </ProfitAssumptions>
              </div>
            </TooltipProvider>

            {selectedGPUs.length > 0 && (
              <div data-testid="profit-history-changelog">
                <ComparisonChangelog
                  changelogs={historyChangelogs.changelogs}
                  selectedGPUs={selectedGPUs}
                  selectedPrecisions={selectedPrecisions}
                  modelDbKeys={dbModelKeys}
                  selectedScenario={selectedScenario}
                  // Reserve the loading height until availability says which dates to query, so
                  // the list doesn't grow under the chart after hydration.
                  loading={historyChangelogs.loading || !availabilitySettled}
                  retry={historyChangelogs.retry}
                  totalDatesQueried={historyChangelogs.totalDatesQueried}
                  selectedDates={selectedDates}
                  selectedDateRange={selectedDateRange}
                  onAddDate={handleHistoryAddDate}
                  onRemoveDate={handleHistoryRemoveDate}
                  onAddAllDates={handleHistoryAddAllDates}
                  firstAvailableDate={historyAvailableDates[0]}
                  analyticsSection="profit"
                />
              </div>
            )}
          </div>
        </Card>
      </section>

      {loading && (
        <Card>
          <Skeleton className="h-200 w-full" />
        </Card>
      )}

      {!loading && hasData && (
        <Card className="rounded-none border-0 border-t p-0 pt-5 empty:hidden md:p-0 md:pt-5">
          {pricing && (
            <figure
              ref={figureRef}
              data-testid="profit-figure"
              className={cn('relative min-w-0', styles.chart)}
            >
              {estimate.rows.length > 0 && (
                <ChartButtons
                  chartId="profit-estimator-chart"
                  analyticsPrefix="profit_estimator"
                  analyticsContext={selectionAnalyticsContext({
                    model: selectedModel,
                    sequence: selectedScenario,
                    precisions: selectedPrecisions,
                    gpuCount: selectedGPUs.length,
                  })}
                  className="md:absolute md:top-0 md:right-0 md:z-10 md:mb-0"
                  hideZoomReset
                  setIsLegendExpanded={setIsLegendExpanded}
                  onExportCsv={handleExportCsv}
                  exportFileName={exportFileName}
                />
              )}
              <ProfitEstimatorChart
                rows={estimate.rows}
                hardwareConfig={hardwareConfig}
                colorResolver={colorForRow}
                assumptions={assumptions}
                caption={caption}
                footer={footer}
                legendElement={
                  legendItems.length > 0 ? (
                    <div data-testid="profit-legend" className="contents">
                      <ChartLegend
                        variant="sidebar"
                        legendItems={legendItems}
                        onItemRemove={removeGpu}
                        onItemHover={onItemHover}
                        onItemHoverEnd={onItemHoverEnd}
                        isLegendExpanded={isLegendExpanded}
                        onExpandedChange={(expanded) => {
                          setIsLegendExpanded(expanded);
                          track('profit_legend_expanded', {
                            enabled: expanded,
                          });
                        }}
                        switches={[
                          {
                            id: 'profit-high-contrast',
                            label: t.highContrast,
                            checked: highContrast,
                            onCheckedChange: (checked: boolean) => {
                              setHighContrast(checked);
                              track('profit_high_contrast_toggled', {
                                enabled: checked,
                              });
                            },
                          },
                        ]}
                        keyIndicators={<ProfitPartsKey rows={estimate.rows} />}
                        reset={{
                          id: 'profit-reset-filter',
                          disabled: visibleHwKeys.size >= legendHwKeys.length,
                          onClick: handleResetGpus,
                        }}
                        enableTooltips={true}
                      />
                    </div>
                  ) : undefined
                }
              />
              <div className="mt-1">
                <InfoFold title={t.formulaTitle[basis]} testId="profit-formula-notes">
                  {t.captionFormula[basis](assumptions.utilizationPct, assumptions.labCutPct)}
                </InfoFold>
              </div>
            </figure>
          )}
        </Card>
      )}
      {tcoModelDialog}
      {promptSlider && (
        <SellingPricePrompt
          slider={promptSlider}
          storageKey={PRICE_PROMPT_KEY}
          pricing={pricing}
          onClose={() => setPromptSlider(null)}
          onApply={({ input, cached, output }) => {
            setCustomInputPrice(input);
            setCustomCachedPrice(cached);
            setCustomOutputPrice(output);
            setPriceSource('custom');
            track('profit_price_source_changed', { source: 'custom', via: 'interactivity' });
          }}
        />
      )}
    </div>
  );
}
