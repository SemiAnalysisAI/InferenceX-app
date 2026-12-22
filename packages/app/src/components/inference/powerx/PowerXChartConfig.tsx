'use client';

import { ChevronDown, Lock } from 'lucide-react';
import { useId, useState, type ReactNode } from 'react';

import {
  useInferenceActions,
  useInferenceAnalyticsContext,
} from '@/components/inference/InferenceContext';
import {
  changeMeasuredMetricConfig,
  getMeasuredMetricConfig,
  queryStatisticOf,
} from '@/components/inference/measured-metric-config';
import type { PowerBreakdownView } from '@/components/inference/ui/PowerBreakdownPanel';
import { powerBreakdownAxis } from '@/components/inference/utils/power-breakdown';
import {
  usePowerXCompareAxis,
  usePowerXCompareBounds,
  usePowerXCompareTarget,
  useSetPowerXCompareTarget,
} from '@/components/inference/ui/powerx-surface';
import { powerVariantDash } from '@/components/inference/utils/power-compare';
import {
  UTILIZATION_DEFAULT,
  utilizationAppliesTo,
} from '@/components/inference/utils/utilization';
import { UTILIZATION_STRINGS, UtilizationRange } from '@/components/inference/ui/UtilizationRange';
import { PowerXTutorialCta } from '@/components/powerx/powerx-tutorial-cta';
import { Button } from '@/components/ui/button';
import { DisclosureToggle } from '@/components/ui/disclosure-toggle';
import { LabelWithTooltip } from '@/components/ui/label-with-tooltip';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { RangeField } from '@/components/ui/range-field';
import { SegmentedToggle } from '@/components/ui/segmented-toggle';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { HELP_CONTENT_CLASS_NAME } from '@/components/ui/tooltip';
import { useIsMobileViewport } from '@/hooks/useMediaQuery';
import { track } from '@/lib/analytics/analytics';
import type { TokenBasis } from '@/lib/benchmarks/benchmark-transform';
import { useLocale } from '@/lib/i18n/use-locale';
import { FACILITY_PUE_NOTE } from '@/lib/power/facility-pue';
import { QUERY_STATISTICS, type QueryStatistic } from '@/lib/power/query-energy';
import { cn } from '@/lib/shared/utils';

import {
  POWERX_COMPARE_AT_DEFAULT,
  powerXCompareAtBounds,
  POWERX_COMPARE_AT_PRESETS,
  powerXCompareAtStep,
  roundVideoCompareAt,
  videoCompareAtDefault,
} from './powerx-compare-at';
import { VIDEO_X_FIELDS } from '@/lib/power/video-powerx-axis';
import { PowerXFacilitySwitch } from './PowerXFacilitySwitch';
import { PowerXRoleNoData } from './PowerXRoleNoData';
import {
  POWERX_ROLES,
  powerXPinnedControls,
  powerXRoleEnergyPers,
  resolvePowerXRole,
  type PowerXPinnedControl,
  type PowerXRole,
} from './powerx-role';
import { POWERX_VOCAB } from './powerx-strings';
import {
  energyPerFor,
  energyPerHasBoundaries,
  POWERX_VIEW_ANALYTICS_ID,
  POWERX_VIEWS,
  powerXCountFor,
  powerXRatedAvailable,
  powerXRatedOn,
  powerXShowAsFor,
  powerXViewFor,
  selectPowerXCount,
  selectPowerXPer,
  selectPowerXQueryStatistic,
  selectPowerXRated,
  selectPowerXShowAs,
  selectPowerXView,
  type EnergyPer,
  type PowerXCount,
  type PowerXSelection,
  type PowerXShowAs,
  type PowerXView,
} from './powerx-views';

type Statistic = 'average' | 'p75' | 'p90';

// A space only after a Latin ending: 已按解码 GPU 固定, 已按预填充 vs 解码固定.
const zhSetBy = (by: string) => `已按${by}${/[A-Za-z0-9]$/u.test(by) ? ' ' : ''}固定`;

const STRINGS = {
  en: {
    views: 'PowerX views',
    tabs: POWERX_VOCAB.en.tabs,
    tabsShort: { energy: 'Energy', power: 'Power', breakdown: 'Breakdown', time: 'Over Time' },
    tabHints: {
      energy: 'Joules per token or Wh per query vs interactivity',
      power: 'Watts per GPU vs interactivity',
      breakdown: 'GPU, server and facility at Compare At',
      time: 'Power trace through a run',
    } satisfies Record<PowerXView, string>,
    videoTabs: { energy: 'Energy per Clip' },
    videoTabHints: {
      energy: 'Kilojoules per clip vs the X-axis metric',
      power: 'Watts per GPU vs the X-axis metric',
      breakdown: 'GPU, server and facility at Compare At',
      time: 'One deployment’s power trace, GPU by GPU',
    } satisfies Record<PowerXView, string>,
    advanced: 'Advanced',
    filters: 'Filters',
    runs: 'Runs',
    uncached: 'Uncached',
    uncachedInput: 'Uncached input',
    role: POWERX_VOCAB.en.role,
    roleHelp:
      'Which GPUs of a disaggregated deployment the charts read: all of them, only the prefill pool, only the decode pool, or both pools side by side. Aggregated runs cannot split: every GPU does both.',
    roles: POWERX_VOCAB.en.roles,
    roleHints: {
      all: 'Every GPU in the deployment',
      prefill: 'GPUs that process prompts',
      decode: 'GPUs that generate tokens',
      split: 'Both pools, side by side',
    } satisfies Record<PowerXRole, string>,
    boundary: POWERX_VOCAB.en.boundary,
    boundaryHelp:
      'GPU counts measured board power. IT adds CPU, server and network power, using CPU measurements where available and estimates for unmeasured components. Facility multiplies IT by PUE to include data center overhead. All shows the three boundaries together.',
    boundaries: POWERX_VOCAB.en.boundaries,
    boundaryHints: {
      gpu: 'Measured GPU board power',
      it: 'Modeled IT power includes GPU, CPU, server and network power',
      system: 'Modeled facility power (IT × PUE)',
      both: 'GPU (solid), IT (dashed) and Facility (dash-dot) per GPU on one chart',
    } satisfies Record<PowerXCount, string>,
    systemTokensOnly: 'IT and Facility are available for All tokens, Output and Query only',
    energyPer: POWERX_VOCAB.en.energyPer,
    energyPerHelp:
      'What one unit of energy is charged to: every token including the prompt (the default), an active token (AgentX only: uncached prompt plus output, with the cached share measured by the engine or assumed from the trace), an output token, an input token, or one successful query in watt-hours.',
    pers: POWERX_VOCAB.en.pers,
    showAs: 'Show As',
    showAsHelp:
      'Watts per GPU, or the average as a percentage of the rated GPU TDP. Percent of TDP is a GPU-only reading.',
    showAsOptions: { watts: POWERX_VOCAB.en.wPerGpu, tdp: '% of TDP' } satisfies Record<
      PowerXShowAs,
      string
    >,
    tdpGpuOnly: 'TDP bounds GPU power only',
    statistic: 'Statistic',
    statisticHelp:
      'The average draw over the serving window, or its time-weighted P75 or P90 across the fleet.',
    statistics: { average: 'Avg', p75: 'P75', p90: 'P90' } satisfies Record<Statistic, string>,
    queryStatistic: 'Per-Query Statistic',
    queryStatisticHelp:
      'Mean is window energy ÷ completed queries. Median and P90 (Inference) split that measured GPU energy across queries by active tokens (uncached prompt + output) and leave out points without a split. Split by: per-request cache (Measured) uses each request’s cached tokens; point cache share (Assumed) gives every request the point’s cached share; all tokens (Assumed) ignores the cache.',
    queryStatistics: { average: 'Mean', median: 'Median', p90: 'P90' } satisfies Record<
      QueryStatistic,
      string
    >,
    queryOmitted: (count: number) =>
      `${count} point${count === 1 ? '' : 's'} without a per-query split ${count === 1 ? 'is' : 'are'} left out; Mean shows ${count === 1 ? 'it' : 'them'}.`,
    provisioned: POWERX_VOCAB.en.provisioned,
    provisionedHelp:
      'Draws two lines per GPU: measured GPU power (solid) and the all-in provisioned bound (dashed), nothing else.',
    provisionedOff: 'Off',
    provisionedOn: 'All-in provisioned',
    ratedPower: 'Rated Power',
    ratedPowerHelp:
      'Adds two flat reference lines per GPU, labeled at the right: rated TDP and all-in provisioned W per GPU (the GPU’s share of provisioned rack power, PUE included).',
    ratedPowerOn: 'TDP & all-in',
    compareAt: POWERX_VOCAB.en.compareAt,
    compareAtHelp:
      'The interactivity Breakdown reads at: each GPU’s bar uses its point nearest this value.',
    compareAtVideoHelp:
      'Where Breakdown compares the GPUs on the X-Axis Metric: each GPU’s bar is its deployment nearest this value.',
    presets: 'Presets',
    facility: POWERX_VOCAB.en.boundaries.system,
    chartStyle: 'Chart Style',
    chartStyleHelp: 'How the drill-down under the compared GPU draws its parts across load.',
    chartStyles: { bars: 'Stacked bars', area: 'Stacked area' } satisfies Record<
      PowerBreakdownView,
      string
    >,
    roleBy: { ...POWERX_VOCAB.en.pools, split: POWERX_VOCAB.en.roles.split },
    reasons: {
      count:
        'Boundary is GPU: IT and facility are modeled for the whole deployment, not per GPU pool.',
      per: 'Energy Per is Output: it is the one denominator prefill and decode share.',
      perPrefill:
        'Prefill GPUs: Output is reconstructed so it adds up with decode; Input is role-local.',
      rated: 'Provisioned Bound is off: the all-in provisioned bound is per deployment.',
      ratedPower: 'Rated Power is off: a GPU role draws one line per GPU pool.',
      statistic:
        'Statistic is Avg: P75 and P90 are time-weighted percentiles of the whole fleet, so they need All GPUs.',
      headroom:
        '% of TDP per pool is the pool’s average draw over its rated TDP. Headroom shading is off: it needs a P90 per GPU pool, which runs do not publish yet.',
    } satisfies Record<PowerXPinnedControl | 'perPrefill' | 'ratedPower', string>,
    pinnedWhat: {
      count: `${POWERX_VOCAB.en.boundary} ${POWERX_VOCAB.en.boundaries.gpu}`,
      per: `${POWERX_VOCAB.en.energyPer} ${POWERX_VOCAB.en.pers.output}`,
      perPrefill: `${POWERX_VOCAB.en.energyPer} ${POWERX_VOCAB.en.pers.output} or ${POWERX_VOCAB.en.pers.input}`,
      statistic: 'Statistic Avg',
    },
    why: 'Why?',
    whyTitle: 'Why is this pinned?',
    setBy: (by: string) => `Set by ${by}`,
    pinned: (by: string, what: string) => `Set by ${by}: ${what}.`,
    picksReturn: 'Your picks return on All GPUs.',
  },
  zh: {
    views: 'PowerX 视图',
    tabs: POWERX_VOCAB.zh.tabs,
    tabsShort: { energy: '能耗', power: '功耗', breakdown: '功耗构成', time: '随时间变化' },
    tabHints: {
      energy: '每 Token 焦耳数或每次查询 Wh vs 交互性',
      power: '每 GPU 瓦数 vs 交互性',
      breakdown: '对比点处的 GPU、服务器与数据中心功耗',
      time: '运行期间的功耗曲线',
    } satisfies Record<PowerXView, string>,
    videoTabs: { energy: '每条视频能耗' },
    videoTabHints: {
      energy: '每条视频千焦数 vs 横轴指标',
      power: '每 GPU 瓦数 vs 横轴指标',
      breakdown: '对比点处的 GPU、服务器与数据中心功耗',
      time: '单个部署逐块 GPU 的功耗曲线',
    } satisfies Record<PowerXView, string>,
    advanced: '高级',
    filters: '筛选',
    runs: '运行记录',
    uncached: '未缓存（估算）',
    uncachedInput: '未缓存输入',
    role: POWERX_VOCAB.zh.role,
    roleHelp:
      '图表读取分离式部署中的哪些 GPU：全部 GPU、仅预填充池、仅解码池，或并排对比两个池。聚合式部署无法拆分：每块 GPU 同时承担两者。',
    roles: POWERX_VOCAB.zh.roles,
    roleHints: {
      all: '部署中的全部 GPU',
      prefill: '处理提示词的 GPU',
      decode: '生成 token 的 GPU',
      split: '两个池并排对比',
    } satisfies Record<PowerXRole, string>,
    boundary: POWERX_VOCAB.zh.boundary,
    boundaryHelp:
      'GPU 按板卡实测功耗计算。IT 在此基础上计入 CPU、服务器其他部件和网络的功耗。CPU 有实测数据时采用实测值，未测量的部分由模型估算。数据中心功耗按 IT 功耗乘以 PUE 计算。选择“全部”可在同一张图中对比三种口径。',
    boundaries: POWERX_VOCAB.zh.boundaries,
    boundaryHints: {
      gpu: '实测 GPU 板卡功耗',
      it: 'IT 功耗估算值，含 GPU、CPU、服务器其他部件和网络',
      system: '数据中心功耗估算值（IT × PUE）',
      both: '在同一图中按 GPU 对比 GPU（实线）、IT（虚线）与数据中心（点划线）',
    } satisfies Record<PowerXCount, string>,
    systemTokensOnly: 'IT 与数据中心能耗仅支持“全部 Token”“输出”和“每次查询”',
    energyPer: POWERX_VOCAB.zh.energyPer,
    energyPerHelp:
      '能耗的计量单位：含提示词的全部 Token（默认）、每未缓存 Token（仅 AgentX：未命中缓存的提示词加输出，缓存占比取引擎实测值或 trace 假设值）、每输出 Token、每输入 Token，或每次成功查询（以 Wh 计）。',
    pers: POWERX_VOCAB.zh.pers,
    showAs: '显示为',
    showAsHelp: '每 GPU 瓦数，或平均功耗占 GPU 额定 TDP 的百分比；TDP 占比仅针对 GPU。',
    showAsOptions: { watts: POWERX_VOCAB.zh.wPerGpu, tdp: 'TDP 占比' } satisfies Record<
      PowerXShowAs,
      string
    >,
    tdpGpuOnly: 'TDP 仅限定 GPU 功耗',
    statistic: '统计量',
    statisticHelp: '服务窗口内的平均功耗，或整个集群按时间加权的 P75 / P90。',
    statistics: { average: '平均', p75: 'P75', p90: 'P90' } satisfies Record<Statistic, string>,
    queryStatistic: '单次请求能耗统计',
    queryStatisticHelp:
      '均值 = 窗口能耗 ÷ 完成的查询数。中位数与 P90（推算）按活跃 token（未缓存提示词 + 输出）分摊 GPU 实测能耗，无分摊的点不显示。分摊依据：逐请求缓存（实测）取各请求的缓存 token；数据点缓存占比（假设）各请求均取该点占比；全部 token（假设）不计缓存。',
    queryStatistics: { average: '均值', median: '中位数', p90: 'P90' } satisfies Record<
      QueryStatistic,
      string
    >,
    queryOmitted: (count: number) =>
      `${count} 个数据点没有逐查询分摊结果，未显示；选择均值可查看。`,
    provisioned: POWERX_VOCAB.zh.provisioned,
    provisionedHelp: '每块 GPU 仅绘制两条线：GPU 实测功耗（实线）与整体预配上限（虚线）。',
    provisionedOff: '关闭',
    provisionedOn: '整体预配',
    ratedPower: '额定功耗',
    ratedPowerHelp:
      '为每块 GPU 叠加两条水平参考线，数值标在右侧：额定 TDP，以及每 GPU 整体预配功耗（该 GPU 分摊的机架预配功耗，含 PUE）。',
    ratedPowerOn: 'TDP 与整体预配',
    compareAt: POWERX_VOCAB.zh.compareAt,
    compareAtHelp: '功耗构成读取的交互性：每块 GPU 的条形取最接近该值的数据点。',
    compareAtVideoHelp:
      '功耗构成在 X 轴指标的这个取值处对比各 GPU：每块 GPU 的条形取该 GPU 最接近此值的部署。',
    presets: '预设',
    facility: POWERX_VOCAB.zh.boundaries.system,
    chartStyle: '图表样式',
    chartStyleHelp: '所对比 GPU 下方的下钻图如何绘制各部件随负载的变化。',
    chartStyles: { bars: '堆叠柱状图', area: '堆叠面积图' } satisfies Record<
      PowerBreakdownView,
      string
    >,
    roleBy: { ...POWERX_VOCAB.zh.pools, split: POWERX_VOCAB.zh.roles.split },
    reasons: {
      count: '功耗边界为 GPU：IT 与数据中心功耗按整个部署建模，无法按 GPU 池拆分。',
      per: '能耗计量为输出：这是预填充与解码共用的唯一分母。',
      perPrefill: '预填充 GPU：输出按重构值计算，可与解码相加；输入仅统计本角色。',
      rated: '预配上限已关闭：整体预配上限按整个部署计算。',
      ratedPower: '额定功耗已关闭：GPU 角色按 GPU 池分别绘制曲线。',
      statistic: '统计量为平均：P75 与 P90 是整个集群按时间加权的百分位，需选择“全部 GPU”。',
      headroom:
        '按池计算的 TDP 占比为该池平均功耗相对额定 TDP 的比例。不显示余量阴影：它需要按 GPU 池统计的 P90，目前运行结果尚未提供。',
    } satisfies Record<PowerXPinnedControl | 'perPrefill' | 'ratedPower', string>,
    pinnedWhat: {
      count: `${POWERX_VOCAB.zh.boundary}为 ${POWERX_VOCAB.zh.boundaries.gpu}`,
      per: `${POWERX_VOCAB.zh.energyPer}为${POWERX_VOCAB.zh.pers.output}`,
      perPrefill: `${POWERX_VOCAB.zh.energyPer}为${POWERX_VOCAB.zh.pers.output}或${POWERX_VOCAB.zh.pers.input}`,
      statistic: '统计量为平均',
    },
    why: '原因',
    whyTitle: '为什么被固定？',
    setBy: zhSetBy,
    pinned: (by: string, what: string) => `${zhSetBy(by)}：${what}。`,
    picksReturn: '切回“全部 GPU”后恢复你的选择。',
  },
} as const;

/** What a GPU role pins on a tab: who set it, what it set, and why. */
export interface PowerXPin {
  /** Who set it, e.g. "Decode GPUs". */
  by: string;
  /** What it set, e.g. "Boundary GPU, Energy per Output". */
  what: string;
  /** The reasons "Why?" reveals. */
  reasons: readonly string[];
}

/** The pin for a tab under a GPU role: who set what, and why (behind "Why?"). */
export function powerXPinFor(
  selection: PowerXSelection,
  role: PowerXRole,
  locale: 'en' | 'zh',
): PowerXPin | null {
  if (role === 'all') return null;
  const t = STRINGS[locale];
  const view = powerXViewFor(selection.metric, selection.compare);
  const pinned = powerXPinnedControls(view, role);
  if (pinned.length === 0) return null;
  const what: string[] = [];
  const reasons: string[] = [];
  if (pinned.includes('count')) {
    what.push(t.pinnedWhat.count);
    reasons.push(t.reasons.count);
  }
  if (view === 'energy') {
    if (pinned.includes('per')) {
      what.push(t.pinnedWhat.per);
      reasons.push(t.reasons.per);
    } else {
      what.push(t.pinnedWhat.perPrefill);
      reasons.push(t.reasons.perPrefill);
    }
  }
  if (pinned.includes('statistic')) {
    what.push(t.pinnedWhat.statistic);
    reasons.push(t.reasons.statistic);
  }
  if (pinned.includes('rated'))
    reasons.push(view === 'power' ? t.reasons.ratedPower : t.reasons.rated);
  if (pinned.includes('headroom') && powerXShowAsFor(selection.metric) === 'tdp')
    reasons.push(t.reasons.headroom);
  return { by: t.roleBy[role], what: what.join(locale === 'zh' ? '，' : ', '), reasons };
}

/**
 * The four views as the underlined tab row under the section header. Under md each tab
 * takes a quarter of the row and shows its short name, so all four fit 390 px without a
 * sideways scroll.
 */
function PowerXViewTabs({
  panelId,
  selection,
  onSelectionChange,
  video = false,
}: {
  panelId: string;
  selection: PowerXSelection;
  onSelectionChange: (next: PowerXSelection) => void;
  /** The video scenario: energy is per clip and each view reads against the video X axis. */
  video?: boolean;
}) {
  const t = STRINGS[useLocale()];
  const analyticsContext = useInferenceAnalyticsContext();
  const view = powerXViewFor(selection.metric, selection.compare);
  return (
    <Tabs
      value={view ?? ''}
      // Manual: arrow keys move focus, Enter or Space switches, so each key press does not redraw.
      activationMode="manual"
      onValueChange={(next) => {
        const value = next as PowerXView;
        if (value === view) return;
        track('inference_powerx_tab_selected', {
          ...analyticsContext,
          tab: POWERX_VIEW_ANALYTICS_ID[value],
        });
        onSelectionChange(selectPowerXView(value, selection));
      }}
      className="min-w-0 max-w-full gap-0"
    >
      <TabsList
        aria-label={t.views}
        data-testid="powerx-tabs"
        className="flex min-w-0 max-w-full flex-nowrap items-stretch overflow-x-auto border-b border-border/25 max-md:gap-0"
      >
        {POWERX_VIEWS.map((value) => (
          <TabsTrigger
            key={value}
            value={value}
            id={`${panelId}-tab-${value}`}
            aria-controls={panelId}
            title={(video ? t.videoTabHints : t.tabHints)[value]}
            data-testid={`powerx-tab-${value}`}
            className="min-h-11 shrink-0 cursor-pointer px-3 py-0 focus-visible:outline-2 focus-visible:-outline-offset-2 md:min-h-9 max-md:flex-1 max-md:px-1 data-[state=active]:font-semibold"
          >
            <span className="md:hidden">{t.tabsShort[value]}</span>
            <span className="max-md:hidden">
              {value === 'energy' && video ? t.videoTabs.energy : t.tabs[value]}
            </span>
          </TabsTrigger>
        ))}
      </TabsList>
    </Tabs>
  );
}

/**
 * One Chart Config cell: the same wrapper, label and (i) help as the X-Axis Metric
 * select, so the PowerX controls sit in Chart Config as its peers.
 */
function Field({
  label,
  tooltip,
  aside,
  children,
  className,
  testId,
}: {
  label: string;
  tooltip: string;
  /** Beside the label; it never widens the cell, so it can come and go. */
  aside?: ReactNode;
  children: ReactNode;
  className?: string;
  testId?: string;
}) {
  return (
    <div
      className={cn('flex min-w-0 flex-col space-y-1.5 sm:max-w-full', className)}
      data-testid={testId}
    >
      <div className="flex h-5 min-w-0 items-center gap-2 sm:w-0 sm:min-w-full">
        <LabelWithTooltip label={label} tooltip={tooltip} />
        {aside}
      </div>
      {children}
    </div>
  );
}

/** A segmented toggle at its natural width inside a Chart Config cell. */
const CELL_TOGGLE_CLASS = 'self-start max-md:w-full';
const CELL_SEGMENT_CLASS = 'whitespace-nowrap';

/** A line-style swatch for each GPU role, matching the chart: solid, dashed, dotted, both. */
function swatchLine(dash: string, y: number) {
  return (
    <line
      x1="1"
      x2="17"
      y1={y}
      y2={y}
      stroke="currentColor"
      strokeWidth="1.75"
      strokeDasharray={dash || undefined}
    />
  );
}

function RoleSwatch({ role }: { role: PowerXRole }) {
  return (
    <svg width="18" height="10" viewBox="0 0 18 10" aria-hidden="true" className="shrink-0">
      {role === 'all' && swatchLine('', 5)}
      {role === 'prefill' && swatchLine(powerVariantDash({ kind: 'role', id: 'prefill' }), 5)}
      {role === 'decode' && swatchLine(powerVariantDash({ kind: 'role', id: 'decode' }), 5)}
      {role === 'split' && (
        <>
          {swatchLine(powerVariantDash({ kind: 'role', id: 'prefill' }), 2.5)}
          {swatchLine(powerVariantDash({ kind: 'role', id: 'decode' }), 7.5)}
        </>
      )}
    </svg>
  );
}

/** "Set by Decode GPUs · Why?" beside the GPU role label; Why? lists the reasons. */
function PowerXPinLine({ pin }: { pin: PowerXPin }) {
  const t = STRINGS[useLocale()];
  return (
    <span
      className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground"
      data-testid="powerx-pin-line"
      title={t.pinned(pin.by, pin.what)}
    >
      <Lock aria-hidden className="size-3.5 shrink-0" />
      <span className="min-w-0 truncate">{t.setBy(pin.by)}</span>
      <Popover>
        <PopoverTrigger asChild>
          <Button
            type="button"
            variant="link"
            size="2xs"
            className="h-auto px-0 text-foreground underline decoration-border underline-offset-2 hover:decoration-current"
            data-testid="powerx-pin-why"
            onClick={() => track('powerx_pin_why_opened', { by: pin.by })}
          >
            {t.why}
          </Button>
        </PopoverTrigger>
        <PopoverContent
          align="start"
          className={cn(HELP_CONTENT_CLASS_NAME, 'w-80 space-y-2')}
          data-testid="powerx-pin-reasons"
        >
          <p className="font-medium text-foreground">{t.whyTitle}</p>
          <p>{t.pinned(pin.by, pin.what)}</p>
          <ul className="list-disc space-y-1.5 pl-4 text-muted-foreground">
            {pin.reasons.map((reason) => (
              <li key={reason}>{reason}</li>
            ))}
          </ul>
          <p className="text-muted-foreground">{t.picksReturn}</p>
        </PopoverContent>
      </Popover>
    </span>
  );
}

/**
 * Presets and a slider for Compare at. The slider and field span the covered range, which
 * the value never widens, so a drag cannot move the bounds or leave every GPU without a bar.
 */
export function PowerXCompareAtPicker() {
  const locale = useLocale();
  const t = STRINGS[locale];
  const analyticsContext = useInferenceAnalyticsContext();
  const compareAt = usePowerXCompareAt();
  const { value, axis, video } = compareAt;
  const setValue = useSetPowerXCompareTarget();
  const [lo, hi] = compareAt.bounds;
  const [draft, setDraft] = useState<string | null>(null);
  const trackChange = (at: number, how: 'preset' | 'slider' | 'input') =>
    track('powerx_compare_at_changed', { ...analyticsContext, at, how, source: 'config' });
  const change = (next: number, how: 'preset' | 'input') => {
    setValue?.(next);
    trackChange(next, how);
  };
  const commitDraft = () => {
    if (draft === null) return;
    setDraft(null);
    const parsed = video ? roundVideoCompareAt(Number(draft), video) : Math.round(Number(draft));
    if (draft.trim() === '' || parsed === null || !Number.isFinite(parsed)) return;
    const next = Math.min(hi, Math.max(lo, parsed));
    if (next !== value) change(next, 'input');
  };
  const preset = POWERX_COMPARE_AT_PRESETS.find((option) => option === value);
  return (
    <div className="flex flex-col gap-3" data-testid="powerx-compare-at-picker">
      {/* The presets are interactivities; a video axis has only its covered span. */}
      {!video && (
        <SegmentedToggle<string>
          value={preset === undefined ? '' : String(preset)}
          ariaLabel={t.presets}
          role="group"
          size="default"
          testId="powerx-compare-at-presets"
          className="self-start"
          buttonClassName="tabular-nums"
          onValueChange={(next) => change(Number(next), 'preset')}
          options={POWERX_COMPARE_AT_PRESETS.map((option) => ({
            value: String(option),
            label: String(option),
            testId: `powerx-compare-at-preset-${option}`,
          }))}
        />
      )}
      <RangeField
        label={`${t.compareAt} (${axis.unit.trim()})`}
        min={lo}
        max={hi}
        step={powerXCompareAtStep(video ?? 'tokens')}
        value={value}
        onSliderChange={(next) => {
          // The slider is a new choice: a typed draft must not land on top of it.
          setDraft(null);
          setValue?.(next);
        }}
        // One event per drag, as the other RangeField callers do.
        onSliderCommit={() => trackChange(value, 'slider')}
        sliderTestId="powerx-compare-at-slider"
        compact
        input={{
          value: draft ?? String(value),
          min: lo,
          max: hi,
          // The number field steps as the slider does: tenths of a video per GPU-hour.
          step: powerXCompareAtStep(video ?? 'tokens'),
          onChange: (event) => setDraft(event.target.value),
          onBlur: commitDraft,
          onKeyDown: (event) => {
            if (event.key === 'Enter') commitDraft();
          },
          className: 'tabular-nums',
          'data-testid': 'powerx-compare-at-input',
        }}
      />
      <p className="text-xs text-muted-foreground">
        {video ? t.compareAtVideoHelp : t.compareAtHelp}
      </p>
    </div>
  );
}

/**
 * Compare at as the picker and its cell read it: the value (a video axis without a pick sits
 * at its default), the span, and the axis that names its unit.
 */
function usePowerXCompareAt() {
  const locale = useLocale();
  const compareAxis = usePowerXCompareAxis();
  const video = compareAxis === 'tokens' ? null : compareAxis;
  const axis = powerBreakdownAxis(video ? VIDEO_X_FIELDS[video] : undefined, locale);
  const known = usePowerXCompareBounds();
  const bounds = known ?? powerXCompareAtBounds(null);
  const target = usePowerXCompareTarget();
  const value =
    target ?? (video ? videoCompareAtDefault(bounds, video) : POWERX_COMPARE_AT_DEFAULT);
  return { value, bounds, axis, video };
}

export interface PowerXChartConfigSlots {
  benchmark: ReactNode;
  phoneWorkload?: ReactNode;
  xAxisSelector: ReactNode;
  xAxisScale: ReactNode;
  runs: ReactNode;
}

interface PowerXChartConfigProps {
  panelId?: string;
  actions?: ReactNode;
  selection: PowerXSelection;
  onSelectionChange: (next: PowerXSelection) => void;
  /** The picked role; the panel shows All GPUs while `roleSplit` is false. */
  role: PowerXRole;
  /** Whether the selection has prefill/decode data; without it the role options are off. */
  roleSplit: boolean;
  onRoleChange: (role: PowerXRole) => void;
  /** Only AgentX has an input cache basis and an active-token metric. */
  agenticTokenBasis?: TokenBasis;
  /** Points a median or P90 per-query chart leaves out for lack of a request split. */
  queryEnergyOmitted?: number;
  utilization?: { value: number; onChange: (next: number) => void; idleWindow: boolean };
  slots?: PowerXChartConfigSlots;
  /** Breakdown's own cells: the drill-down style and the PUEs its facility switch names. */
  breakdown?: {
    view: PowerBreakdownView;
    onViewChange: (next: PowerBreakdownView) => void;
    pues: readonly number[];
  };
  /** The video scenario: energy per clip, no GPU roles and no power percentiles. */
  video?: boolean;
}

export function PowerXChartConfig({
  panelId,
  actions,
  selection,
  onSelectionChange,
  role: pickedRole,
  roleSplit,
  onRoleChange,
  agenticTokenBasis,
  queryEnergyOmitted = 0,
  utilization,
  slots,
  breakdown,
  video = false,
}: PowerXChartConfigProps) {
  const locale = useLocale();
  const { setTokenBasis } = useInferenceActions();
  const t = STRINGS[locale];
  const analyticsContext = useInferenceAnalyticsContext();
  const role: PowerXRole = roleSplit ? pickedRole : 'all';
  const ratedShown =
    role === 'all' && powerXRatedOn(selection.compare) && powerXRatedAvailable(selection.metric);
  // A link that arrives with a role, a per-query median or P90, or a utilization below 100%
  // opens Advanced on it.
  const [advancedOpen, setAdvancedOpen] = useState(
    pickedRole !== 'all' ||
      queryStatisticOf(selection.metric) !== 'average' ||
      (video && ratedShown) ||
      (utilization !== undefined && utilization.value < UTILIZATION_DEFAULT),
  );
  const advancedId = useId();
  const runsId = useId();
  const [runsOpen, setRunsOpen] = useState(false);
  // Phones get one full-width native select per group, as on other pages; each option
  // carries the segment's hint, which touch never shows.
  const variant: 'select' | 'segments' = useIsMobileViewport() ? 'select' : 'segments';
  const view = powerXViewFor(selection.metric, selection.compare);
  const pin = powerXPinFor(selection, role, locale);
  const toggle = {
    role: 'group' as const,
    size: 'default' as const,
    variant,
    className: CELL_TOGGLE_CLASS,
    buttonClassName: CELL_SEGMENT_CLASS,
  };

  const roleCell = (
    <Field
      key="role"
      label={t.role}
      tooltip={t.roleHelp}
      aside={pin && <PowerXPinLine pin={pin} />}
      testId="powerx-role"
    >
      <SegmentedToggle<PowerXRole>
        {...toggle}
        value={role}
        ariaLabel={t.role}
        testId="powerx-role-toggle"
        onValueChange={(next) => {
          // Without a split only All GPUs can be picked; it drops a role that was waiting.
          if (next === pickedRole) return;
          track('powerx_role_changed', {
            ...analyticsContext,
            role: next,
            previous_role: pickedRole,
          });
          onRoleChange(next);
        }}
        options={POWERX_ROLES.map((value) => ({
          value,
          label: t.roles[value],
          title: t.roleHints[value],
          icon: <RoleSwatch role={value} />,
          disabled: !roleSplit && value !== 'all',
          testId: `powerx-role-${value}`,
        }))}
      />
      {!roleSplit && <PowerXRoleNoData role={pickedRole} />}
    </Field>
  );

  const utilizationShown =
    utilization !== undefined &&
    !video &&
    (utilization.idleWindow || utilization.value < UTILIZATION_DEFAULT) &&
    role === 'all' &&
    (view === 'energy' || view === 'power') &&
    utilizationAppliesTo(resolvePowerXRole(selection, role).metric);
  const utilizationCell = utilizationShown && (
    <Field
      key="utilization"
      label={UTILIZATION_STRINGS[locale].label}
      tooltip={UTILIZATION_STRINGS[locale].help}
      testId="powerx-utilization"
    >
      <UtilizationRange
        utilization={utilization.value}
        onUtilizationChange={utilization.onChange}
      />
    </Field>
  );

  const cells: ReactNode[] = [];
  const advancedCells: ReactNode[] = video ? [] : [roleCell];
  if (utilizationCell) advancedCells.push(utilizationCell);
  if (view === 'energy' || view === 'power') {
    if (slots?.xAxisScale) {
      advancedCells.unshift(
        <div key="x-scale" className="min-w-0 md:w-40">
          {slots.xAxisScale}
        </div>,
      );
    }
    if (slots?.xAxisSelector) {
      advancedCells.unshift(
        <div key="x" className={cn('min-w-0', video || agenticTokenBasis ? 'md:w-56' : 'md:w-80')}>
          {slots.xAxisSelector}
        </div>,
      );
    }
    const pinned = powerXPinnedControls(view, role);
    const effective = resolvePowerXRole(selection, role);
    const countLocked = pinned.includes('count');
    const count: PowerXCount = countLocked
      ? 'gpu'
      : powerXCountFor(selection.metric, selection.compare);
    const energyPer = energyPerFor(effective.metric);
    const modeledDisabled = view === 'energy' && !energyPerHasBoundaries(energyPer);
    cells.push(
      <Field key="boundary" label={t.boundary} tooltip={t.boundaryHelp}>
        <SegmentedToggle<PowerXCount>
          {...toggle}
          value={count}
          ariaLabel={t.boundary}
          testId="powerx-boundary"
          onValueChange={(next) => {
            // Under a role GPU is the one boundary; re-picking it keeps the stored choice.
            if (countLocked) return;
            track('inference_powerx_boundary_selected', { ...analyticsContext, boundary: next });
            onSelectionChange(selectPowerXCount(next, selection));
          }}
          options={(['gpu', 'it', 'system', 'both'] as const).map((value) => {
            const off = value !== 'gpu' && (countLocked || modeledDisabled);
            return {
              value,
              label: t.boundaries[value],
              title: off
                ? countLocked
                  ? t.reasons.count
                  : t.systemTokensOnly
                : variant === 'select'
                  ? undefined
                  : t.boundaryHints[value],
              disabled: off,
              testId: `powerx-boundary-${value}`,
            };
          })}
        />
      </Field>,
    );
    // The rated toggle: the provisioned bound on Energy, rated TDP and all-in provisioned
    // reference lines on Power draw. One shared control, so both views read the same way.
    const pushRatedCell = () => {
      const ratedPinned = pinned.includes('rated');
      if (!ratedPinned && !powerXRatedAvailable(selection.metric)) return;
      const ratedOn = !ratedPinned && powerXRatedOn(selection.compare);
      const power = view === 'power';
      const label = power ? t.ratedPower : t.provisioned;
      const help = power ? t.ratedPowerHelp : t.provisionedHelp;
      advancedCells.push(
        <Field key="provisioned" label={label} tooltip={help}>
          <SegmentedToggle<'none' | 'provisioned'>
            {...toggle}
            value={ratedOn ? 'provisioned' : 'none'}
            ariaLabel={label}
            testId="powerx-compare-boundaries"
            onValueChange={(mode) => {
              if (mode === (ratedOn ? 'provisioned' : 'none')) return;
              track('inference_power_compare_changed', { mode, family: 'powerx' });
              onSelectionChange(selectPowerXRated(mode === 'provisioned', selection));
            }}
            options={[
              { value: 'none', label: t.provisionedOff, testId: 'powerx-compare-boundaries-off' },
              {
                value: 'provisioned',
                label: power ? t.ratedPowerOn : t.provisionedOn,
                title: ratedPinned ? (power ? t.reasons.ratedPower : t.reasons.rated) : help,
                disabled: ratedPinned,
                testId: 'powerx-compare-boundaries-provisioned',
              },
            ]}
          />
        </Field>,
      );
    };
    if (view === 'energy') {
      // A video clip is the only unit, which the tab and axis already name: no one-option toggle.
      if (!video) {
        const rolePers = powerXRoleEnergyPers(role);
        const perLocked = pinned.includes('per');
        const units: (EnergyPer | 'uncached')[] = agenticTokenBasis
          ? ['total', 'active', 'output', 'input', 'query']
          : ['total', 'output', 'input', 'query'];
        // Keep a restored cache assumption distinct from All tokens and from measured cache hits.
        const uncached =
          agenticTokenBasis === 'uncached' && (energyPer === 'total' || energyPer === 'input');
        if (uncached) units.unshift('uncached');
        cells.push(
          <Field key="per" label={t.energyPer} tooltip={t.energyPerHelp}>
            <SegmentedToggle<EnergyPer | 'uncached'>
              {...toggle}
              value={uncached ? 'uncached' : energyPer}
              ariaLabel={t.energyPer}
              testId="powerx-energy-per"
              onValueChange={(next) => {
                if (next === 'uncached') return;
                // Under a role the drawn unit may differ from the stored one; re-picking it
                // must not overwrite the choice All GPUs brings back.
                if (role !== 'all' && next === energyPer && !uncached) return;
                if (next === 'total' || next === 'input') setTokenBasis('total');
                track('inference_powerx_energy_per_selected', { ...analyticsContext, per: next });
                onSelectionChange(selectPowerXPer(next, selection));
              }}
              options={units.map((value) => {
                if (value === 'uncached')
                  return { value, label: energyPer === 'input' ? t.uncachedInput : t.uncached };
                const off = role !== 'all' && !rolePers.includes(value as 'output' | 'input');
                return {
                  value,
                  label: t.pers[value],
                  title: off ? (perLocked ? t.reasons.per : t.reasons.perPrefill) : undefined,
                  disabled: off,
                  testId: `powerx-energy-per-${value}`,
                };
              })}
            />
          </Field>,
        );
      }
      if (!video && energyPer === 'query') {
        const queryStatistic = queryStatisticOf(effective.metric);
        advancedCells.unshift(
          <Field key="query-statistic" label={t.queryStatistic} tooltip={t.queryStatisticHelp}>
            <SegmentedToggle<QueryStatistic>
              {...toggle}
              value={queryStatistic}
              ariaLabel={t.queryStatistic}
              testId="powerx-query-statistic"
              onValueChange={(next) => {
                if (next === queryStatistic) return;
                const nextSelection = selectPowerXQueryStatistic(next, selection);
                track('inference_powerx_measured_metric_selected', {
                  ...analyticsContext,
                  metric: nextSelection.metric,
                  previous_metric: selection.metric,
                });
                onSelectionChange(nextSelection);
              }}
              options={QUERY_STATISTICS.map((value) => ({
                value,
                label: t.queryStatistics[value],
                testId: `powerx-query-statistic-${value}`,
              }))}
            />
            {queryEnergyOmitted > 0 && (
              <p className="text-muted-foreground text-xs" data-testid="powerx-query-omitted">
                {t.queryOmitted(queryEnergyOmitted)}
              </p>
            )}
          </Field>,
        );
      }
      pushRatedCell();
    } else {
      const showAs = powerXShowAsFor(effective.metric);
      cells.push(
        <Field key="show-as" label={t.showAs} tooltip={t.showAsHelp}>
          <SegmentedToggle<PowerXShowAs>
            {...toggle}
            value={showAs}
            ariaLabel={t.showAs}
            testId="powerx-unit"
            onValueChange={(next) => {
              if (next === showAs) return;
              const metric = selectPowerXShowAs(next);
              track('inference_powerx_measured_metric_selected', {
                ...analyticsContext,
                metric,
                previous_metric: selection.metric,
              });
              onSelectionChange({ metric, compare: 'none' });
            }}
            options={(['watts', 'tdp'] as const).map((value) => ({
              value,
              label: t.showAsOptions[value],
              // % TDP is a GPU-only reading; TDP does not bound IT or facility power.
              title: value === 'tdp' && count !== 'gpu' ? t.tdpGpuOnly : undefined,
              disabled: value === 'tdp' && count !== 'gpu',
              testId: `powerx-unit-${value}`,
            }))}
          />
        </Field>,
      );
      const config = getMeasuredMetricConfig(effective.metric);
      const statisticLocked = pinned.includes('statistic');
      const statistic: Statistic =
        statisticLocked || config?.family !== 'power' ? 'average' : config.statistic;
      // Percentiles exist for the single GPU-only power series; video publishes none.
      if (
        !video &&
        (statisticLocked ||
          (selection.compare === 'none' &&
            getMeasuredMetricConfig(selection.metric)?.basis === 'gpu-measured'))
      ) {
        advancedCells.push(
          <Field key="statistic" label={t.statistic} tooltip={t.statisticHelp}>
            <SegmentedToggle<Statistic>
              {...toggle}
              value={statistic}
              ariaLabel={t.statistic}
              testId="powerx-statistic"
              onValueChange={(next) => {
                if (statisticLocked || next === statistic) return;
                const metric = changeMeasuredMetricConfig(selection.metric, { statistic: next });
                track('inference_powerx_measured_metric_selected', {
                  ...analyticsContext,
                  metric,
                  previous_metric: selection.metric,
                });
                onSelectionChange({ metric, compare: selection.compare });
              }}
              options={(['average', 'p75', 'p90'] as const).map((value) => ({
                value,
                label: t.statistics[value],
                title: statisticLocked && value !== 'average' ? t.reasons.statistic : undefined,
                disabled: statisticLocked && value !== 'average',
                testId: `measured-power-statistic-${value}`,
              }))}
            />
          </Field>,
        );
      }
      // % of TDP has no rated pair: TDP is the axis itself.
      if (showAs === 'watts') pushRatedCell();
    }
  }
  if (view === 'breakdown' && breakdown) {
    cells.push(
      <PowerXCompareAtCell key="compare-at" />,
      <Field
        key="facility"
        label={t.facility}
        tooltip={FACILITY_PUE_NOTE[locale]}
        testId="powerx-where-controls"
        className="max-md:[&_label]:whitespace-normal"
      >
        <PowerXFacilitySwitch pues={breakdown.pues} />
      </Field>,
    );
    advancedCells.push(
      <Field key="chart-style" label={t.chartStyle} tooltip={t.chartStyleHelp}>
        <SegmentedToggle<PowerBreakdownView>
          {...toggle}
          value={breakdown.view}
          ariaLabel={t.chartStyle}
          testId="power-breakdown-view"
          onValueChange={(next) => {
            if (next === breakdown.view) return;
            breakdown.onViewChange(next);
            track('inference_power_breakdown_view_changed', { view: next });
          }}
          options={(['bars', 'area'] as const).map((value) => ({
            value,
            label: t.chartStyles[value],
            testId: `power-breakdown-view-${value}`,
          }))}
        />
      </Field>,
    );
  }

  const phoneFilters = variant === 'select' && (view === 'energy' || view === 'power');
  const showAdvanced = advancedCells.length > 0 || phoneFilters || Boolean(slots?.phoneWorkload);
  const fields = cells.length > 0 && (
    <div
      className={cn(
        'grid min-w-0 items-start gap-2 md:flex md:flex-wrap md:gap-3',
        cells.length === 2 && 'grid-cols-2',
      )}
    >
      {cells}
    </div>
  );
  const disclosureStyle =
    'text-sm max-[360px]:text-xs max-md:min-h-11 max-md:min-w-11 max-md:justify-center max-md:font-medium max-md:after:hidden max-md:[&>svg:first-child]:hidden max-md:aria-expanded:text-brand-fill';

  return (
    <div
      className="grid min-w-0 grid-cols-1 gap-x-4 gap-y-2 lg:grid-cols-[minmax(0,1fr)_auto]"
      data-testid="powerx-chart-config"
    >
      {panelId && (
        <PowerXViewTabs
          panelId={panelId}
          selection={selection}
          onSelectionChange={onSelectionChange}
          video={video}
        />
      )}
      <div className="col-span-full grid min-w-0 grid-cols-1 gap-2 md:flex md:flex-wrap md:gap-3">
        {slots?.benchmark}
        {!phoneFilters && fields}
      </div>
      <div className="flex min-w-0 items-center max-md:-mr-2 min-[360px]:gap-2 md:gap-3 lg:col-start-2 lg:row-start-1">
        {showAdvanced && (
          <DisclosureToggle
            open={advancedOpen}
            aria-controls={advancedId}
            data-testid="powerx-advanced-toggle"
            className={disclosureStyle}
            onClick={() => {
              track('powerx_advanced_toggled', { ...analyticsContext, enabled: !advancedOpen });
              setAdvancedOpen(!advancedOpen);
            }}
          >
            {variant === 'select' ? t.filters : t.advanced}
          </DisclosureToggle>
        )}
        {slots?.runs && (
          <DisclosureToggle
            open={runsOpen}
            aria-controls={runsId}
            data-testid="powerx-runs-toggle"
            className={disclosureStyle}
            onClick={() => {
              track('powerx_runs_toggled', { ...analyticsContext, enabled: !runsOpen });
              setRunsOpen(!runsOpen);
            }}
          >
            {t.runs}
          </DisclosureToggle>
        )}
        {actions && (
          <div className="ml-auto flex min-w-0 items-center md:gap-2">
            {panelId && <PowerXTutorialCta locale={locale} />}
            {actions}
          </div>
        )}
      </div>
      <div className="col-span-full flex flex-wrap items-center gap-3 empty:hidden">
        {!advancedOpen && utilizationShown && utilization.value < UTILIZATION_DEFAULT && (
          <span
            className="text-xs text-muted-foreground tabular-nums"
            data-testid="powerx-advanced-utilization"
          >
            {UTILIZATION_STRINGS[locale].current(utilization.value)}
          </span>
        )}
        {!advancedOpen &&
          role !== 'all' &&
          (pin ? (
            <PowerXPinLine pin={pin} />
          ) : (
            <span
              className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground"
              data-testid="powerx-advanced-role"
            >
              <RoleSwatch role={role} />
              {t.roleBy[role]}
            </span>
          ))}
        {!advancedOpen && ratedShown && (
          <span
            className="min-w-0 text-xs text-muted-foreground"
            data-testid="powerx-advanced-provisioned"
          >
            {view === 'power' ? t.ratedPower : t.provisioned}
            {locale === 'zh' ? '：' : ': '}
            {view === 'power' ? t.ratedPowerOn : t.provisionedOn}
          </span>
        )}
      </div>
      {showAdvanced && (
        <div
          hidden={!advancedOpen}
          id={advancedId}
          data-testid="powerx-advanced"
          className="col-span-full min-w-0 border-t border-border/50 pt-3"
        >
          {advancedOpen && (
            <div className="grid grid-cols-1 items-start gap-3 md:flex md:flex-wrap">
              {slots?.phoneWorkload}
              {phoneFilters && fields}
              {advancedCells}
            </div>
          )}
        </div>
      )}
      {slots?.runs && (
        <div hidden={!runsOpen} id={runsId} className="col-span-full min-w-0">
          {runsOpen && slots.runs}
        </div>
      )}
    </div>
  );
}

/** Compare at as a Chart Config cell: a select-styled trigger that opens the picker. */
function PowerXCompareAtCell() {
  const t = STRINGS[useLocale()];
  const { value, axis, video } = usePowerXCompareAt();
  return (
    <Field label={t.compareAt} tooltip={video ? t.compareAtVideoHelp : t.compareAtHelp}>
      <Popover>
        <PopoverTrigger asChild>
          <Button
            type="button"
            variant="outline"
            className="justify-between px-3 font-normal tabular-nums sm:w-44 has-[>svg]:px-3"
            data-testid="powerx-compare-at"
          >
            <span className="flex min-w-0 items-center gap-2">
              <span aria-hidden className="h-3.5 w-0.5 shrink-0 rounded-full bg-powerx-at" />
              <span className="truncate">
                {video ? axis.format(value) : value}
                {axis.unit}
              </span>
            </span>
            <ChevronDown aria-hidden className="size-4 opacity-50" />
          </Button>
        </PopoverTrigger>
        <PopoverContent align="start" className="w-[22rem] max-w-[calc(100vw-2rem)]">
          <PowerXCompareAtPicker />
        </PopoverContent>
      </Popover>
    </Field>
  );
}
