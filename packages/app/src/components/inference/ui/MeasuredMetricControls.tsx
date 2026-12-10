import { useRef } from 'react';

import { LabelWithTooltip } from '@/components/ui/label-with-tooltip';
import { SearchableSelect } from '@/components/ui/searchable-select';
import { SegmentedToggle } from '@/components/ui/segmented-toggle';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { track } from '@/lib/analytics/analytics';
import { ALL_IN_MEASURED_NOTE, POWER_BASIS_LABELS, type PowerBasis } from '@/lib/power/power-basis';
import { useLocale } from '@/lib/i18n/use-locale';
import { cn } from '@/lib/shared/utils';
import {
  changeMeasuredMetricConfig,
  getMeasuredMetricConfig,
  measuredMetricBases,
  type MeasuredMetricConfigChange,
} from '../measured-metric-config';
import type { PowerCompare } from '../types';
import { POWER_COMPARE_MODES, powerCompareAvailable } from '../utils/power-compare';

const STRINGS = {
  en: {
    basis: 'Boundary',
    basisHelp:
      'Choose GPU-only or all-in power, including server overhead and PUE. Provisioned values use rated capacity; measured values start from GPU telemetry. Points without the selected value are omitted.',
    basisHelpPower:
      'Choose GPU-only or all-in power, including server overhead and PUE. Both start from GPU telemetry. Rated TDP and all-in provisioned power are fixed per hardware, so the Timeline display draws them as reference lines. Points without the selected value are omitted.',
    scope: 'Scope',
    scopeHelp:
      'All GPUs measures the whole deployment. Prefill and decode select only GPUs serving that role.',
    all: 'All GPUs',
    prefill: 'Prefill GPUs',
    decode: 'Decode GPUs',
    statistic: 'Power statistic',
    statisticHelp:
      'P75 and P90 are time-weighted percentiles of synchronized fleet power, divided by chip count. They are available for all GPUs only.',
    average: 'Average',
    display: 'Display',
    displayHelp:
      'Power per chip in watts, average power as a percentage of chip TDP, or the per-second telemetry timeline behind the average. Percent of TDP and Timeline are available for the all-GPU average only.',
    timeline: 'Timeline',
    denominator: 'Per',
    denominatorHelp:
      'Choose the energy denominator. All-GPU energy per input or output token includes the whole deployment; role energy is selected separately under Scope. Active tokens (uncached prompt plus output) are shown per AgentX point on PowerX only, because a trend value blends points whose cached share is Measured or Assumed.',
    input: 'Input token',
    output: 'Output token',
    total: 'All tokens (incl. prompt)',
    active: 'Active tokens (uncached prompt + output)',
    query: 'Successful query',
    unit: 'Unit',
    unitHelp:
      'Energy is shown in joules. Energy per successful query can also be shown in watt-hours.',
    compare: 'Compare',
    compareHelp:
      'Compare power boundaries or prefill and decode on the same benchmark points. Boundaries are available for average W/chip and for J per output token or all tokens. Prefill vs decode uses a common output-token denominator, so it is available for average W/chip and J per output token.',
    compareNone: 'Off',
    compareBoundaries: 'GPU only + Whole system',
    compareAll: 'All five boundaries (incl. rated)',
    compareRoles: 'Prefill vs decode',
  },
  zh: {
    basis: '功耗边界',
    basisHelp:
      '选择仅统计 GPU，或计入服务器其他组件及 PUE 的整体功耗。预配值按额定容量计算，实测值以 GPU 遥测为基础。缺少所选数值的数据点不绘制。',
    basisHelpPower:
      '选择仅统计 GPU，或计入服务器其他组件及 PUE 的整体功耗。两者均以 GPU 遥测为基础。额定 TDP 与整体预配功耗是每种硬件的固定值，因此在“时间线”显示方式中以参考线绘制。缺少所选数值的数据点不绘制。',
    scope: '统计范围',
    scopeHelp: '全部 GPU 对应整个部署；预填充和解码仅统计承担相应任务的 GPU。',
    all: '全部 GPU',
    prefill: '预填充 GPU',
    decode: '解码 GPU',
    statistic: '功耗统计量',
    statisticHelp:
      'P75 和 P90 是同步采样的集群总功率按时间加权得到的分位数，再除以芯片数。仅支持全部 GPU。',
    average: '平均值',
    display: '显示方式',
    displayHelp:
      '显示单芯片功率（瓦）、平均功率占芯片 TDP 的百分比，或平均值背后的逐秒遥测时间线。TDP 百分比和时间线仅支持全部 GPU 的平均功率。',
    timeline: '时间线',
    denominator: '能耗分母',
    denominatorHelp:
      '选择能耗的分母。按输入或输出 token 归一化的全部 GPU 能耗仍包含整个部署；预填充或解码能耗需在统计范围中单独选择。未缓存 token（未命中缓存的提示词加输出）仅在 PowerX 中按 AgentX 数据点显示，因为趋势值会混合缓存占比为实测或假设的数据点。',
    input: '输入 token',
    output: '输出 token',
    total: '全部 token（含提示词）',
    active: '未缓存 token（未命中缓存的提示词 + 输出）',
    query: '成功请求',
    unit: '单位',
    unitHelp: '能耗以焦耳显示；每个成功请求的能耗也可显示为瓦时。',
    compare: '对比',
    compareHelp:
      '在同一批基准测试数据点上对比不同功耗边界，或预填充与解码。功耗边界对比支持平均 W/芯片，以及每输出 token 或全部 token 的能耗。预填充与解码对比统一按输出 token 归一化，因此支持平均 W/芯片和每输出 token 能耗。',
    compareNone: '关闭',
    compareBoundaries: '仅 GPU + 整机',
    compareAll: '全部五个边界（含额定）',
    compareRoles: '预填充 vs 解码',
  },
} as const;

/** The controls this component can render; `fields` picks a subset (PowerX shows Scope and Power statistic). */
export type MeasuredMetricField =
  | 'basis'
  | 'denominator'
  | 'scope'
  | 'statistic'
  | 'display'
  | 'unit'
  | 'compare';

export function MeasuredMetricControls({
  metric,
  onChange,
  compare = 'none',
  onCompareChange,
  fields,
  className,
}: {
  metric: string;
  onChange: (metric: string) => void;
  compare?: PowerCompare;
  onCompareChange?: (mode: PowerCompare) => void;
  /** Controls to render; all of them when omitted. */
  fields?: readonly MeasuredMetricField[];
  className?: string;
}) {
  const locale = useLocale();
  const t = STRINGS[locale];
  // Picks commit in transitions, one at a time, so each builds on the last one requested. Only a
  // metric outside the picks still in flight is an outside change that starts over.
  const latest = useRef({ committed: metric, pending: [] as string[], requested: metric });
  if (latest.current.committed !== metric) {
    const caughtUp = latest.current.pending.indexOf(metric);
    latest.current =
      caughtUp === -1
        ? { committed: metric, pending: [], requested: metric }
        : {
            ...latest.current,
            committed: metric,
            pending: latest.current.pending.slice(caughtUp + 1),
          };
  }
  const config = getMeasuredMetricConfig(metric);
  if (!config) return null;
  const show = (field: MeasuredMetricField) => fields === undefined || fields.includes(field);
  const compareLabels: Record<(typeof POWER_COMPARE_MODES)[number], string> = {
    none: t.compareNone,
    boundaries: t.compareBoundaries,
    all: t.compareAll,
    roles: t.compareRoles,
  };
  const change = (next: MeasuredMetricConfigChange) => {
    latest.current.requested = changeMeasuredMetricConfig(latest.current.requested, next);
    latest.current.pending.push(latest.current.requested);
    onChange(latest.current.requested);
  };
  const basisId = `measured-${config.family}-basis`;
  const scopeId = `measured-${config.family}-scope`;
  const roleScope =
    config.family === 'energy'
      ? config.denominator === 'input'
        ? 'prefill'
        : config.denominator === 'output'
          ? 'decode'
          : undefined
      : undefined;

  return (
    <div
      className={cn(
        'col-span-full grid min-w-0 grid-cols-[repeat(auto-fit,minmax(min(100%,12rem),1fr))] gap-3',
        className,
      )}
      data-testid="measured-metric-controls"
    >
      {show('basis') && (
        <div className="flex min-w-0 flex-col gap-1.5">
          <LabelWithTooltip
            htmlFor={basisId}
            label={t.basis}
            tooltip={config.family === 'power' ? t.basisHelpPower : t.basisHelp}
          />
          <SearchableSelect
            value={config.basis}
            triggerId={basisId}
            triggerTestId={basisId}
            placeholder={t.basis}
            searchable={false}
            onValueChange={(value) => {
              const basis = value as PowerBasis;
              track('inference_power_basis_changed', { basis, family: config.family });
              change({ basis });
            }}
            groups={[
              {
                label: '',
                options: measuredMetricBases(config.family).map((basis) => ({
                  value: basis,
                  label: POWER_BASIS_LABELS[basis][locale],
                  help:
                    basis === 'utility-modeled' ? <p>{ALL_IN_MEASURED_NOTE[locale]}</p> : undefined,
                })),
              },
            ]}
          />
        </div>
      )}
      {config.family === 'energy' && show('denominator') && (
        <div className="flex min-w-0 flex-col gap-1.5">
          <LabelWithTooltip
            htmlFor="measured-energy-denominator"
            label={t.denominator}
            tooltip={t.denominatorHelp}
          />
          <Select
            value={config.denominator}
            onValueChange={(denominator) =>
              change({ denominator: denominator as typeof config.denominator })
            }
          >
            <SelectTrigger
              id="measured-energy-denominator"
              data-testid="measured-energy-denominator"
              className="w-full"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent portalled={false}>
              {/* Active tokens are per point on PowerX only; the option appears here just to name a
                  selection carried over from PowerX. */}
              {(['input', 'output', 'total', 'active', 'query'] as const)
                .filter((value) => value !== 'active' || config.denominator === 'active')
                .map((value) => (
                  <SelectItem
                    key={value}
                    value={value}
                    data-value={value}
                    disabled={value === 'active'}
                  >
                    {t[value]}
                  </SelectItem>
                ))}
            </SelectContent>
          </Select>
        </div>
      )}
      {show('scope') && (
        <div className="flex min-w-0 flex-col gap-1.5">
          <LabelWithTooltip htmlFor={scopeId} label={t.scope} tooltip={t.scopeHelp} />
          <Select
            value={config.scope}
            disabled={config.family === 'energy' && !roleScope}
            onValueChange={(scope) => change({ scope: scope as typeof config.scope })}
          >
            <SelectTrigger id={scopeId} data-testid={scopeId} className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent portalled={false}>
              <SelectItem value="all" data-value="all">
                {t.all}
              </SelectItem>
              {(config.family === 'power' || roleScope === 'prefill') && (
                <SelectItem value="prefill" data-value="prefill">
                  {t.prefill}
                </SelectItem>
              )}
              {(config.family === 'power' || roleScope === 'decode') && (
                <SelectItem value="decode" data-value="decode">
                  {t.decode}
                </SelectItem>
              )}
            </SelectContent>
          </Select>
        </div>
      )}
      {config.family === 'power' ? (
        <>
          {show('statistic') && (
            <div className="flex min-w-0 flex-col gap-1.5">
              <LabelWithTooltip label={t.statistic} tooltip={t.statisticHelp} />
              <SegmentedToggle
                role="group"
                size="default"
                className="self-start"
                buttonClassName="whitespace-nowrap"
                ariaLabel={t.statistic}
                value={config.statistic}
                onValueChange={(statistic) => change({ statistic })}
                options={(
                  [
                    { value: 'average', label: t.average },
                    { value: 'p75', label: 'P75' },
                    { value: 'p90', label: 'P90' },
                  ] as const
                ).map((option) => ({
                  ...option,
                  testId: `measured-power-statistic-${option.value}`,
                  disabled: config.scope !== 'all' && option.value !== 'average',
                }))}
              />
            </div>
          )}
          {show('display') && (
            <div className="flex min-w-0 flex-col gap-1.5">
              <LabelWithTooltip
                htmlFor="measured-power-display"
                label={t.display}
                tooltip={t.displayHelp}
              />
              <Select
                value={config.display}
                onValueChange={(display) => change({ display: display as typeof config.display })}
              >
                <SelectTrigger
                  id="measured-power-display"
                  data-testid="measured-power-display"
                  className="w-full"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent portalled={false}>
                  <SelectItem value="watts" data-value="watts">
                    W/chip
                  </SelectItem>
                  <SelectItem
                    value="tdp"
                    data-value="tdp"
                    disabled={config.scope !== 'all' || config.statistic !== 'average'}
                  >
                    % TDP
                  </SelectItem>
                  <SelectItem
                    value="timeline"
                    data-value="timeline"
                    disabled={config.scope !== 'all' || config.statistic !== 'average'}
                  >
                    {t.timeline}
                  </SelectItem>
                </SelectContent>
              </Select>
            </div>
          )}
        </>
      ) : config.denominator === 'query' && show('unit') ? (
        // Only per-request energy has a unit choice; a locked single-option control is noise.
        <div className="flex min-w-0 flex-col gap-1.5">
          <LabelWithTooltip htmlFor="measured-energy-unit" label={t.unit} tooltip={t.unitHelp} />
          <Select
            value={config.unit}
            onValueChange={(unit) => change({ unit: unit as typeof config.unit })}
          >
            <SelectTrigger
              id="measured-energy-unit"
              data-testid="measured-energy-unit"
              className="w-full"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent portalled={false}>
              <SelectItem value="joules" data-value="joules">
                J
              </SelectItem>
              <SelectItem value="wattHours" data-value="wattHours">
                Wh
              </SelectItem>
            </SelectContent>
          </Select>
        </div>
      ) : null}
      {onCompareChange && show('compare') && (
        <div className="flex min-w-0 flex-col gap-1.5">
          <LabelWithTooltip
            htmlFor="measured-power-compare"
            label={t.compare}
            tooltip={t.compareHelp}
          />
          <Select
            value={compare}
            onValueChange={(value) => {
              const mode = value as PowerCompare;
              track('inference_power_compare_changed', { mode, family: config.family });
              onCompareChange(mode);
            }}
          >
            <SelectTrigger
              id="measured-power-compare"
              data-testid="measured-power-compare"
              className="w-full"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent portalled={false}>
              {POWER_COMPARE_MODES.map((mode) => (
                <SelectItem
                  key={mode}
                  value={mode}
                  data-value={mode}
                  disabled={!powerCompareAvailable(metric, mode)}
                >
                  {compareLabels[mode]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      )}
    </div>
  );
}
