import { getPointHardwareConfig } from '@/lib/benchmarks/inference-labels';
import {
  hiddenLayoutLabel,
  hidesDeployment,
  hidesParallelism,
  hidesServingImage,
} from '@/lib/catalog/serving-image';
import type { TokenBasis } from '@/lib/benchmarks/benchmark-transform';
import { speculativeDecodingName } from '@/lib/benchmarks/speculative-decoding';
import { comparisonEntryDate } from '@/components/inference/utils/comparisonEntry';
import { agenticDetailHref } from '@/lib/agentx/agentic-detail-link';
import { isPersistedBenchmarkId } from '@/lib/benchmarks/benchmark-id';
import { chipLabel, mixedPoolHardware, mixedPoolLabel } from '@/lib/catalog/pool-specs';
import { canReproduce } from '@/lib/reproduce/gpu-vendor';
import { isPreviewResult } from '@/components/ui/official-preview-notice';
import type { Locale } from '@/lib/i18n/i18n';
import {
  ALL_IN_MEASURED_AGENTIC_NOTE,
  POWER_BASIS_FIELDS,
  powerBasisLabel,
  POWER_QUANTITIES,
  isPositive,
  type PowerBasis,
  type PowerBasisLabelStyle,
} from '@/lib/power/power-basis';
import { UTILIZATION_QUALIFIER } from '@/components/inference/utils/utilization';
import { combinedCacheHit, engineCacheHit, isKvOffloadEnabled } from '@/lib/benchmarks/kv-offload';
import { cacheUnavailable, countersUnavailable } from '@/lib/benchmarks/server-evidence';
import { QUERY_WEIGHT_SOURCE_LABELS, type QueryEnergy } from '@/lib/power/query-energy';
import { chartStateHref } from '@/lib/routing/url-state';
import { axisLabelUnit } from '@/lib/d3-chart/tooltip-shell';
import {
  hoverSwatch,
  SCATTER_HOVER_HINT,
  scatterHoverCard,
} from '@/lib/d3-chart/scatter-hover-card';
import { formatNumber, getDisplayLabel } from '@/lib/shared/utils';
import type {
  SystemPowerEstimate,
  SystemPowerUnit,
  SystemPowerUnsupportedReason,
} from '@/lib/power/modeled-system-power';
import { SYSTEM_POWER_MODEL_SOURCE_URL } from '@/lib/power/system-power-categories';
import { isVeraRack } from '@/lib/power/rack-sockets';
import type { SystemPowerWorkload } from '@/lib/power/system-power-model';

import type { HardwareConfig, InferenceData, OverlayData } from '@/components/inference/types';
import { powerBasisPillHtml } from '@/components/inference/powerx/PowerBasisPill';
import { X_AXIS_EXPLANATIONS, type XAxisKind } from '@/components/inference/x-axis-explanations';
import { formatPowerXResult, POWERX_VOCAB } from '@/components/inference/powerx/powerx-strings';
import {
  ACTIVE_TOKEN_ENERGY_CONFIG_KEY,
  isAllInMeasuredConfigKey,
  isMeasuredEnergyConfigKey,
  isQueryPercentileConfigKey,
} from '@/components/inference/metric-registry';
import { getMeasuredMetricConfig } from '@/components/inference/measured-metric-config';
import { powerVariantLabel } from '@/components/inference/utils/power-compare';
import {
  POWER_TIMELINE_METRIC_KEY,
  traceKeyForPoint,
} from '@/components/inference/utils/powerTimeline';
import { reconstructedRoleEnergy } from '@/components/inference/utils/role-energy';
import {
  configSegmentLabel,
  meaningfulParallelismSize,
  pointParallelismLabel,
} from '@/components/inference/utils/parallelism-label';
import {
  cacheImplementationLabel,
  offloadTypeLabel,
  versionedComponentLabel,
} from '@/components/inference/utils/runtime-metadata-labels';
import { getDashboardRoute } from '@/lib/routing/dashboard-routes';

export interface TooltipConfig {
  data: InferenceData;
  xLabel: string;
  yLabel: string;
  selectedYAxisMetric: string;
  hardwareConfig: HardwareConfig;
  runUrl?: string;
  hasTrace?: boolean;
  hasLog?: boolean;
  showPowerTelemetry?: boolean;
  locale?: Locale;
  /** PowerX puts the selected boundary and its evidence first. */
  powerLabelStyle?: PowerBasisLabelStyle;
  tokenBasis?: TokenBasis;
  overlayData?: OverlayData;
  comparisonDate?: boolean;
  color?: string;
  /** Human-readable comparison date/run label, matching the history legend. */
  comparisonLabel?: string;
}

const asBool = (v: boolean | string | undefined): boolean | undefined =>
  typeof v === 'string' ? v === 'true' : v;

/** True when the point's layout is hidden; see `hidesParallelism`. */
export const hidesPointParallelism = (d: InferenceData): boolean =>
  hidesParallelism(d, d.physicalChips ?? d.tp);

export const getPointLabel = (d: InferenceData): string =>
  hidesPointParallelism(d)
    ? hiddenLayoutLabel(d, d.physicalChips ?? d.tp)
    : pointParallelismLabel(d);

const labelColon = (label: string) => (/[\u4E00-\u9FFF]/u.test(label) ? '：' : ':');

const tooltipLine = (label: string, value: string | number) =>
  `<div class="tooltip-line"><strong>${label}${labelColon(label)}</strong> ${value}</div>`;

const formatPct = (v: number | undefined): string | null =>
  v === undefined || v === null || !Number.isFinite(v) ? null : `${(v * 100).toFixed(1)}%`;

const formatTooltipDate = (value: string, locale: Locale): string => {
  if (locale !== 'zh') return value;
  const match = /^(?<year>\d{4})-(?<month>\d{2})-(?<day>\d{2})$/u.exec(value);
  if (!match?.groups) return value;
  return `${Number(match.groups.year)}年${Number(match.groups.month)}月${Number(match.groups.day)}日`;
};

export const fmt = (v: number): string => {
  if (!Number.isFinite(v)) return String(v);
  const rounded = parseFloat(Math.abs(v) < 1 ? v.toPrecision(3) : v.toFixed(3));
  if (Math.abs(rounded) >= 10000) return new Intl.NumberFormat('en-US').format(rounded);
  return String(rounded);
};

const SIG_FORMAT = new Intl.NumberFormat('en-US', { maximumSignificantDigits: 3 });
export const fmtSig = (v: number): string => {
  if (!Number.isFinite(v)) return String(v);
  return Math.abs(v) >= 1000 ? Math.round(v).toLocaleString('en-US') : SIG_FORMAT.format(v);
};

const TOOLTIP_STRINGS = {
  en: {
    unofficialRun: 'Unofficial run',
    dataFrom: (d: string) => `(data from ${d})`,
    date: 'Date',
    image: 'Image',
    inputTputPerChip: 'Input Token Throughput per Chip',
    outputTputPerChip: 'Output Token Throughput per Chip',
    power: 'Power',
    readings: 'GPU readings',
    minute: 'min',
    second: 's',
    coverage: (seen: number, expected: number) => `${seen}/${POWERX_VOCAB.en.gpus(expected)}`,
    facilityRule: (pue: number) =>
      `IT includes the server and network. Facility = IT × ${pue} (PUE).`,
    runDetails: 'Run configuration',
    benchmarkId: 'Benchmark ID',
    sameRun: (reading: string) => `The same run gives ${reading}.`,
    estimated: 'estimated',
    concurrent: (n: number) => `${n} concurrent request${n === 1 ? '' : 's'}`,
    powerDetails: 'Power details',
    powerCertified: 'Validated',
    powerCertifiedTitle: 'Validated under the current PowerX method',
    powerLegacy: 'Historical, not validated',
    powerLegacyTitle: 'Historical: not validated under the current PowerX method',
    powerWithheld: 'Measured power withheld',
    series: 'Series',
    roleEnergyShare: 'Share of request energy',
    run: 'GitHub Actions Run',
  },
  zh: {
    unofficialRun: '非官方运行',
    dataFrom: (d: string) => `（数据来自 ${d}）`,
    date: '日期',
    image: '镜像',
    inputTputPerChip: '每芯片输入 token 吞吐量',
    outputTputPerChip: '每芯片输出 token 吞吐量',
    power: '功耗',
    readings: 'GPU 采样',
    minute: '分',
    second: '秒',
    coverage: (seen: number, expected: number) => `${seen}/${expected} 张 GPU`,
    facilityRule: (pue: number) => `IT 包含服务器和网络。数据中心功耗 = IT 功耗 × ${pue}（PUE）。`,
    runDetails: '运行配置',
    benchmarkId: '测点 ID',
    sameRun: (reading: string) => `同一测点换算为 ${reading}。`,
    estimated: '估算',
    concurrent: (n: number) => `${n} 个并发请求`,
    powerDetails: '功耗详情',
    powerCertified: '已验证',
    powerCertifiedTitle: '已按当前 PowerX 方法验证',
    powerLegacy: '历史测量，未验证',
    powerLegacyTitle: '历史测量：尚未按当前 PowerX 方法验证',
    powerWithheld: '实测功耗未采信',
    series: '系列',
    roleEnergyShare: '在请求能耗中的占比',
    run: 'GitHub Actions 运行记录',
  },
} as const;

const overlayNotice = (
  d: InferenceData,
  overlayData: OverlayData,
  locale: Locale,
  powerX = false,
): string => {
  const run = overlayData.getRunForRow?.(d);
  const branch = run ? run.branch : overlayData.label;
  const runId = (run?.url ?? d.run_url ?? overlayData.runUrl)?.match(/\/runs\/(?<id>\d+)/u)?.groups
    ?.id;
  if (powerX)
    return [TOOLTIP_STRINGS[locale].unofficialRun, runId && `#${runId}`, branch]
      .filter(Boolean)
      .join(' · ');
  return `✕ ${branch || (runId ? `#${runId}` : TOOLTIP_STRINGS[locale].unofficialRun)}`;
};

interface PointDetailRow {
  label: string;
  value: string;
  /** Puts the value under its label, for values too long to share a line with it. */
  wide?: boolean;
}

const row = (label: string, value: string | number): PointDetailRow => ({
  label,
  value: String(value),
});

/** Lets a long identifier such as `Org/Model-Name` wrap after its slashes, not mid-word. */
const breakAfterSlashes = (html: string): string => html.replaceAll('/', '/<wbr>');

const rowsHTML = (rows: PointDetailRow[]): string =>
  rows
    .map((r) =>
      r.wide
        ? `<div class="tooltip-line pinned-line-wide"><strong>${escapeHtml(r.label)}${labelColon(r.label)}</strong> ${breakAfterSlashes(escapeHtml(r.value))}</div>`
        : tooltipLine(escapeHtml(r.label), escapeHtml(r.value)),
    )
    .join('');

const powerVariantRows = (
  d: InferenceData,
  selectedYAxisMetric: string,
  locale: Locale,
  labelStyle?: PowerBasisLabelStyle,
): PointDetailRow[] => {
  const variant = d.powerVariant;
  if (!variant) return [];
  const t = TOOLTIP_STRINGS[locale];
  const rows = [row(t.series, powerVariantLabel(variant, locale, labelStyle))];
  if (
    variant.kind === 'role' &&
    variant.id !== 'all' &&
    getMeasuredMetricConfig(selectedYAxisMetric)?.family === 'energy'
  ) {
    const energy = reconstructedRoleEnergy(d);
    if (energy) {
      const share = variant.id === 'prefill' ? energy.prefillShare : 100 - energy.prefillShare;
      rows.push(row(t.roleEnergyShare, `${share.toFixed(1)}%`));
    }
  }
  return rows;
};

const powerHeadingHTML = (d: InferenceData, locale: Locale, powerX: boolean): string => {
  const t = TOOLTIP_STRINGS[locale];
  const certified = d.power_tier === 'certified';
  const status = d.power_tier
    ? `<span data-testid="tooltip-power-tier" class="pinned-power-status${certified ? '' : ' pinned-power-status-legacy'}" title="${escapeHtml(certified ? t.powerCertifiedTitle : t.powerLegacyTitle)}">${escapeHtml(certified ? t.powerCertified : t.powerLegacy)}</span>`
    : '';
  const audit = powerX && d.power_audit;
  const coverage: string[] = [];
  if (audit) {
    const { observed_gpu_count, expected_gpu_count, window_start_unix, window_end_unix } = audit;
    if (isRate(observed_gpu_count) && isPositive(expected_gpu_count)) {
      coverage.push(t.coverage(observed_gpu_count, expected_gpu_count));
    }
    if (
      isRate(window_start_unix) &&
      isRate(window_end_unix) &&
      window_end_unix > window_start_unix
    ) {
      const seconds = Math.round(window_end_unix - window_start_unix);
      const minutes = seconds >= 60 ? `${Math.floor(seconds / 60)} ${t.minute} ` : '';
      coverage.push(`${minutes}${seconds % 60} ${t.second}`);
    }
  }
  const heading = powerX ? coverage.join(' · ') || t.readings : t.power;
  if (powerX && !status && coverage.length === 0) return '';
  return `<div class="pinned-subheading pinned-power-heading"><span>${heading}</span> ${status}</div>`;
};

const escapeHtml = (s: string): string =>
  s
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');

const SYSTEM_POWER_STRINGS = {
  en: {
    heading: 'InferenceX Power Model (beta)',
    details: 'Model assumptions',
    deploymentIt: 'Modeled deployment IT power',
    facility: 'Modeled facility power',
    state: 'Operating state',
    workloads: {
      'fixed-seq-len': 'fixed sequence length',
      agentic: 'agentic',
      'agentic-cpu-offloading': 'agentic with KV cache offload',
      idle: 'idle before the first request',
    } satisfies Record<SystemPowerWorkload, string>,
    scaleOut: (on: boolean) => (on ? 'scale-out on' : 'scale-out off'),
    // Why it is assumed lives in the IT and facility per-clip (i) help.
    videoState: ' (assumed)',
    units: {
      chassis: {
        cpuSocket: 'Measured CPU package power (RAPL)',
        assumptions: {
          measured:
            'Measured: GPU boards and host CPU packages (RAPL, which excludes DRAM). DRAM and NIC power follow the operating state; fan power and PSU losses follow chassis load.',
          modeled:
            'Host CPU, DRAM, and NIC power follow the operating state; fan power and PSU losses follow chassis load.',
        },
        network:
          'IT power adds the chassis share of scale-out switches, at idle power when scale-out is off.',
        topology: (units: number, measured: number, modeled: number) =>
          measured === modeled
            ? `${units} full eight-GPU chassis · ${measured} GPUs`
            : `${units} eight-GPU chassis · ${measured} of ${modeled} GPUs measured, extrapolated to full chassis`,
        extrapolation:
          'Unmeasured chassis GPUs are assumed to run the same workload at the measured per-GPU power; deployment values are the measured GPUs’ share.',
        uniformHosts:
          'No per-host telemetry for this multinode deployment; every chassis is modeled at the deployment-mean GPU power.',
        normalization:
          'IT power is divided by all modeled chassis GPUs, including prefill and decode.',
        boundary: 'Includes GPU chassis CPUs; excludes separate CPU-only frontend/router hosts.',
      },
      'nvl72-tray': {
        cpuSocket: 'Measured Grace socket power',
        assumptions: {
          measured:
            'Measured: GPU boards and whole Grace sockets (CPU, SysIO, LPDDR5X). Modeled: each board’s fixed 39.3 W other module power, tray NICs, optics, drives, fans, and 48 V conversion; NVSwitch trays and power shelves.',
          modeled:
            'Measured: GPU boards. Modeled: Grace CPUs and LPDDR5X for the operating state (no validated Grace-socket telemetry for this run), each board’s fixed 39.3 W other module power, tray NICs, optics, drives, fans, and 48 V conversion; NVSwitch trays and power shelves.',
        },
        network:
          'IT power adds the rack share of scale-out switches, at idle power when scale-out is off.',
        topology: (units: number, measured: number, modeled: number) => {
          const noun = units === 1 ? 'tray' : 'trays';
          return measured === modeled
            ? `${units} full NVL72 compute ${noun} · ${measured} GPUs`
            : `${units} NVL72 compute ${noun} · ${measured} of ${modeled} GPUs measured, extrapolated to full ${noun}`;
        },
        extrapolation:
          'Unmeasured tray GPUs are assumed to run the same workload at the measured per-GPU power; deployment values are the measured GPUs’ share.',
        uniformHosts:
          'No per-host telemetry for this multinode deployment; every tray is modeled at the deployment-mean GPU power.',
        normalization:
          'The measured trays fold into an 18-tray rack at their mean GPU power (and measured Grace power, when available); each tray takes 1/18 of the rack, divided by its four GPUs.',
        boundary:
          'Includes the trays’ Grace CPUs; excludes separate CPU-only frontend/router hosts.',
      },
    } satisfies Record<SystemPowerUnit, unknown>,
    /** Replaces the Grace tray lines on a Vera Rubin rack, whose fanless trays have no other module line. */
    veraTray: {
      cpuSocket: 'Measured Vera socket power',
      assumptions: {
        measured:
          'Measured: GPU boards and whole Vera sockets (ACPI total input). Modeled: tray NICs, optics, drives, BlueField-4 DPU and 54 V conversion; NVSwitch trays and power shelves. Trays are fanless.',
        modeled:
          'Measured: GPU boards. Modeled: Vera sockets at 184 W idle or 194 W serving (idle plus the Grace serving delta) (no validated Vera-socket telemetry for this run), tray NICs, optics, drives, BlueField-4 DPU and 54 V conversion; NVSwitch trays and power shelves. Trays are fanless.',
      },
      normalization:
        'The measured trays fold into an 18-tray rack at their mean GPU power (and measured Vera power, when available); each tray takes 1/18 of the rack, divided by its four GPUs.',
      boundary: 'Includes the trays’ Vera CPUs; excludes separate CPU-only frontend/router hosts.',
    },
    model: 'Power model source',
    unavailable: 'System-power estimate unavailable',
    reasons: {
      workload: 'The power model has no workload state for this benchmark type.',
      hardware: 'No matching chassis model is available for this hardware.',
      telemetry: 'Validated measured GPU power is required.',
      'gpu-count': 'A valid deployment GPU count is required.',
      topology: 'The available topology does not establish chassis placement.',
      'role-power': 'Valid measured power and topology are required for every GPU worker role.',
      'model-domain': 'The measured input is outside the source model’s supported range.',
    } satisfies Record<SystemPowerUnsupportedReason, string>,
  },
  zh: {
    heading: 'InferenceX 功耗模型（Beta）',
    details: '部署与模型详情',
    deploymentIt: '整个部署的 IT 功耗估算',
    facility: '数据中心功耗估算',
    state: '运行状态',
    workloads: {
      'fixed-seq-len': '固定序列长度',
      agentic: '智能体',
      'agentic-cpu-offloading': '智能体（含 KV cache offload）',
      idle: '首个请求前空闲',
    } satisfies Record<SystemPowerWorkload, string>,
    scaleOut: (on: boolean) => (on ? 'scale-out 开启' : 'scale-out 关闭'),
    videoState: '（假定）',
    units: {
      chassis: {
        cpuSocket: 'CPU 封装实测功耗（RAPL）',
        assumptions: {
          measured:
            '实测：GPU 板卡和主机 CPU 封装功耗（RAPL，不含 DRAM）。DRAM 和 NIC 功耗取决于运行状态；风扇功耗和 PSU 损耗随机箱负载变化。',
          modeled: '主机 CPU、DRAM 和 NIC 功耗取决于运行状态；风扇功耗和 PSU 损耗随机箱负载变化。',
        },
        network: 'IT 功耗包含该机箱分摊的 scale-out 交换机功耗；scale-out 关闭时按空闲功耗计。',
        topology: (units: number, measured: number, modeled: number) =>
          measured === modeled
            ? `${units} 个完整八卡机箱 · ${measured} 张 GPU`
            : `${units} 个八卡机箱 · 实测 ${measured}/${modeled} 张 GPU，按满机箱外推`,
        extrapolation:
          '假设机箱内未实测的 GPU 运行相同负载、功耗与实测每卡功耗相同；部署数值为实测 GPU 所占份额。',
        uniformHosts: '该多节点部署没有逐主机功耗数据；每个机箱按部署平均每卡功耗建模。',
        normalization: 'IT 功耗按所有建模机箱的 GPU 总数分摊，包括 Prefill 与 Decode。',
        boundary: '计入 GPU 机箱内的 CPU；不计入独立的纯 CPU 前端或路由主机。',
      },
      'nvl72-tray': {
        cpuSocket: 'Grace socket 实测功耗',
        assumptions: {
          measured:
            '实测：GPU 板卡和整个 Grace socket（CPU、SysIO、LPDDR5X）。建模：每块板卡固定 39.3 W 的模组其余功耗，tray 内的网卡、光模块、硬盘、风扇和 48 V 转换损耗，以及 NVSwitch tray 和电源架。',
          modeled:
            '实测：GPU 板卡。建模：按运行状态估算的 Grace CPU 和 LPDDR5X（该运行没有通过验证的 Grace socket 遥测），每块板卡固定 39.3 W 的模组其余功耗，tray 内的网卡、光模块、硬盘、风扇和 48 V 转换损耗，以及 NVSwitch tray 和电源架。',
        },
        network: 'IT 功耗包含机架分摊的 scale-out 交换机功耗；scale-out 关闭时按空闲功耗计。',
        topology: (units: number, measured: number, modeled: number) =>
          measured === modeled
            ? `${units} 个完整 NVL72 计算 tray · ${measured} 张 GPU`
            : `${units} 个 NVL72 计算 tray · 实测 ${measured}/${modeled} 张 GPU，按满 tray 外推`,
        extrapolation:
          '假设 tray 内未实测的 GPU 运行相同负载、功耗与实测每卡功耗相同；部署数值为实测 GPU 所占份额。',
        uniformHosts: '该多节点部署没有逐主机功耗数据；每个 tray 按部署平均每卡功耗建模。',
        normalization:
          '实测 tray 按 GPU 平均功耗（以及可用时的 Grace 实测功耗）合并为一个 18 tray 的机架；每个 tray 分摊机架的 1/18，再除以 tray 内 4 张 GPU。',
        boundary: '计入 tray 内的 Grace CPU；不计入独立的纯 CPU 前端或路由主机。',
      },
    } satisfies Record<SystemPowerUnit, unknown>,
    veraTray: {
      cpuSocket: 'Vera socket 实测功耗',
      assumptions: {
        measured:
          '实测：GPU 板卡和整个 Vera socket（ACPI 总输入功耗）。建模：tray 内的网卡、光模块、硬盘、BlueField-4 DPU 和 54 V 转换损耗，以及 NVSwitch tray 和电源架。tray 无风扇。',
        modeled:
          '实测：GPU 板卡。建模：Vera socket 空闲时按 184 W 计，服务时按 194 W 计（空闲值加上 Grace 的服务增量）（该运行没有通过验证的 Vera socket 遥测），tray 内的网卡、光模块、硬盘、BlueField-4 DPU 和 54 V 转换损耗，以及 NVSwitch tray 和电源架。tray 无风扇。',
      },
      normalization:
        '实测 tray 按 GPU 平均功耗（以及可用时的 Vera 实测功耗）合并为一个 18 tray 的机架；每个 tray 分摊机架的 1/18，再除以 tray 内 4 张 GPU。',
      boundary: '计入 tray 内的 Vera CPU；不计入独立的纯 CPU 前端或路由主机。',
    },
    model: '功耗模型来源',
    unavailable: '无法估算系统功耗',
    reasons: {
      workload: '功耗模型没有适用于该基准测试类型的工作负载状态。',
      hardware: '该硬件没有匹配的机箱功耗模型。',
      telemetry: '需要通过验证的 GPU 实测功耗。',
      'gpu-count': '需要有效的部署 GPU 数量。',
      topology: '现有拓扑信息无法确认 GPU 所在的机箱。',
      'role-power': '每个 GPU worker 角色都需要有效的实测功耗和拓扑信息。',
      'model-domain': '实测输入超出功耗模型的支持范围。',
    } satisfies Record<SystemPowerUnsupportedReason, string>,
  },
} as const;

/** Power readings: whole watts with grouping — sub-watt digits are model noise. */
const fmtWatts = (value: number): string => Math.round(value).toLocaleString('en-US');

/** Y-axis metrics whose values are watts, shown rounded to whole watts. */
const WATT_METRICS = new Set([
  'y_measuredAvgPower',
  'y_measuredPrefillAvgPower',
  'y_measuredDecodeAvgPower',
  'y_itModeledWatts',
  'y_utilityModeledWatts',
]);

const fmtY = (value: number, metric: string): string =>
  WATT_METRICS.has(metric) && Number.isFinite(value) ? fmtWatts(value) : fmt(value);

/** A point's y value as the tooltip prints it for the metric (watts get their own format). */
export const formatMetricValue = fmtY;

type PowerReadingBasis = 'gpu' | 'it' | 'facility';

const modeledSystemPowerHTML = (estimate: SystemPowerEstimate, locale: Locale): string => {
  const t = SYSTEM_POWER_STRINGS[locale];
  if (estimate.status === 'unsupported') {
    return estimate.reason === 'workload'
      ? ''
      : tooltipLine(t.unavailable, t.reasons[estimate.reason]);
  }
  const u =
    estimate.unit === 'nvl72-tray' && isVeraRack(estimate.hardware)
      ? { ...t.units['nvl72-tray'], ...t.veraTray }
      : t.units[estimate.unit];
  const cpuSocket =
    estimate.measuredCpuSocketWatts === null
      ? ''
      : tooltipLine(u.cpuSocket, `${fmtWatts(estimate.measuredCpuSocketWatts)} W/socket`);
  return `<div data-testid="tooltip-modeled-system-power" class="pinned-subsection">
    <div class="pinned-subheading">${t.heading}</div>
    ${cpuSocket}
    ${tooltipLine(t.state, `${t.workloads[estimate.operatingState.workload]} · ${t.scaleOut(estimate.operatingState.scaleOut)}${estimate.telemetryBasis === 'video-history' ? t.videoState : ''}`)}
    ${tooltipLine(t.deploymentIt, `${fmtWatts(estimate.deploymentItWatts)} W`)}
    ${tooltipLine(`${t.facility} (PUE ${fmt(estimate.pue)})`, `${fmtWatts(estimate.deploymentFacilityWatts)} W`)}
    <div class="pinned-note">${u.topology(estimate.chassisCount, estimate.gpuCount, estimate.modeledGpuCount)}${estimate.chassisBasis === 'extrapolated' ? `<br/>${u.extrapolation}` : ''}${estimate.topologyBasis === 'uniform-hosts' ? `<br/>${u.uniformHosts}` : ''}</div>
    <details data-testid="tooltip-power-model-details" class="pinned-power-details">
    <summary>${t.details}</summary>
    <div class="pinned-note">${u.assumptions[estimate.cpuBasis]}<br/>${u.network}<br/>${u.normalization}<br/>${u.boundary}</div>
    </details>
    ${tooltipLine(t.model, `<a href="${escapeHtml(SYSTEM_POWER_MODEL_SOURCE_URL)}" title="${escapeHtml(estimate.modelRevision)}" target="_blank" rel="noopener noreferrer" style="text-decoration: underline;">${escapeHtml(estimate.hardware)} · ${escapeHtml(estimate.modelRevision.slice(0, 7))}</a>`)}
  </div>`;
};

const IDLE_POWER_STRINGS = {
  en: {
    caption: 'Serving and idle power per GPU',
    servingCaption: 'Serving power per GPU',
    serving: 'Serving',
    idle: 'Idle',
    basis: { gpu: 'measured', it: 'modeled, no PUE', facility: 'modeled' },
    note: 'Idle: before the first request',
    utilization: (pct: number) => ['Energy', `at ${pct}%`],
  },
  zh: {
    caption: '每 GPU 负载与空闲功耗',
    servingCaption: '每 GPU 负载功耗',
    serving: '负载',
    idle: '空闲',
    basis: { gpu: '实测', it: '估算，不含 PUE', facility: '估算' },
    note: '空闲：首个请求之前',
    utilization: (pct: number) => [`${pct}% 时能耗`],
  },
} as const;

interface PerGpuPowerRow {
  basis: PowerReadingBasis;
  serving: number | undefined;
  idle: number | null;
}

const perGpuPowerRows = (
  d: InferenceData,
  estimate: Extract<SystemPowerEstimate, { status: 'supported' }> | null,
): PerGpuPowerRow[] => {
  const idle = isRate(d.idle_avg_power_w) ? d.idle_avg_power_w : null;
  const gpu: PerGpuPowerRow = {
    basis: 'gpu',
    serving: estimate?.measuredGpuWattsPerGpu ?? d.avg_power_w,
    idle,
  };
  if (!estimate) return [gpu];
  return [
    gpu,
    {
      basis: 'it',
      serving: estimate.itWattsPerGpu,
      idle: idle === null ? null : (estimate.idle?.itWattsPerGpu ?? null),
    },
    {
      basis: 'facility',
      serving: estimate.deploymentFacilityWatts / estimate.gpuCount,
      idle: idle === null ? null : (estimate.idle?.facilityWattsPerGpu ?? null),
    },
  ];
};

const wattsCell = (watts: number | null | undefined): string =>
  `<td>${isRate(watts) ? fmtWatts(watts) : '—'}</td>`;

const ROW_BASIS: Record<PowerReadingBasis, PowerBasis> = {
  gpu: 'gpu-measured',
  it: 'it-modeled',
  facility: 'utility-modeled',
};

const energyColumn = (d: InferenceData, metric: string, locale: Locale, perToken: boolean) => {
  const config = getMeasuredMetricConfig(metric);
  if (!config || (!perToken && !d.utilization)) return;
  const selected = metric.slice(2);
  const quantity = POWER_QUANTITIES.find((q) => POWER_BASIS_FIELDS[config.basis][q] === selected);
  return {
    headers: d.utilization
      ? IDLE_POWER_STRINGS[locale].utilization(d.utilization.pct)
      : ['J/token'],
    cell: (basis: PowerReadingBasis) => {
      const field = quantity && POWER_BASIS_FIELDS[ROW_BASIS[basis]][quantity];
      const value = field
        ? d[field]?.y
        : ROW_BASIS[basis] === config.basis
          ? (d[selected as keyof InferenceData] as { y: number } | undefined)?.y
          : undefined;
      if (!isRate(value)) return '—';
      return perToken ? formatPowerXResult(value) : formatHoverValue(value, metric);
    },
  };
};

const perGpuPowerTableHTML = (
  rows: PerGpuPowerRow[],
  locale: Locale,
  energy: ReturnType<typeof energyColumn>,
  selectedBasis?: PowerBasis,
): string => {
  const t = IDLE_POWER_STRINGS[locale];
  const withIdle = rows[0]?.idle !== null;
  const testId = withIdle ? 'tooltip-idle-power' : 'tooltip-power-per-gpu';
  const caption = withIdle ? t.caption : t.servingCaption;
  const energyHeader = energy
    ? `<th class="pinned-idle-energy">${energy.headers
        .map((part) => `<span>${part}</span>`)
        .join(' ')}</th>`
    : '';
  const powerHeaders = withIdle
    ? `<th>W/GPU</th><th>${t.serving}</th><th>${t.idle}</th>`
    : selectedBasis
      ? `<th>${POWERX_VOCAB[locale].boundary}</th><th>W/GPU</th>`
      : '<th>W/GPU</th><th></th>';
  return `<table data-testid="${testId}" class="pinned-topology pinned-latency pinned-power-table pinned-idle" aria-label="${caption}">
      <thead><tr>${powerHeaders}${energyHeader}</tr></thead>
      <tbody>${rows
        .map(
          ({ basis, serving, idle }) =>
            `<tr${ROW_BASIS[basis] === selectedBasis ? ' aria-current="true"' : ''}><td>${powerBasisPillHtml(basis, locale)} <span class="pinned-latency-unit">${selectedBasis && basis !== 'gpu' ? TOOLTIP_STRINGS[locale].estimated : t.basis[basis]}</span></td>${wattsCell(serving)}${withIdle ? wattsCell(idle) : ''}${energy ? `<td>${energy.cell(basis)}</td>` : ''}</tr>`,
        )
        .join('')}</tbody>
    </table>${withIdle ? `\n    <div class="pinned-note">${t.note}</div>` : ''}`;
};

const WORKER_POWER_STRINGS = {
  en: {
    heading: 'Measured worker power',
    worker: 'Worker',
    chips: 'Chips',
    watts: 'W/GPU',
    temp: '°C avg/peak',
    util: 'Util',
    memory: 'GiB',
    host: 'Host',
    hosts: (n: number) => `${n} hosts`,
    perHost: 'Per host',
  },
  zh: {
    heading: '各 Worker 实测功耗',
    worker: 'Worker',
    chips: '芯片',
    watts: 'W/GPU',
    temp: '°C 平均/峰值',
    util: '利用率',
    memory: 'GiB',
    host: '主机',
    hosts: (n: number) => `${n} 台主机`,
    perHost: '按主机',
  },
} as const;

type Worker = NonNullable<InferenceData['workers']>[number];

interface WorkerGroup {
  role: string;
  workerIdx: number;
  entries: Worker[];
  numGpus: number;
}

const groupWorkers = (workers: Worker[]): WorkerGroup[] => {
  const groups = new Map<string, WorkerGroup>();
  for (const w of workers) {
    const key = `${w.role}\u0000${w.worker_idx}`;
    const group = groups.get(key) ?? {
      role: w.role,
      workerIdx: w.worker_idx,
      entries: [],
      numGpus: 0,
    };
    group.entries.push(w);
    group.numGpus += w.num_gpus;
    groups.set(key, group);
  }
  return [...groups.values()];
};

const gpuWeighted = (entries: Worker[], value: (w: Worker) => number | undefined) => {
  let sum = 0;
  let gpus = 0;
  for (const w of entries) {
    const v = value(w);
    if (typeof v !== 'number' || !Number.isFinite(v) || w.num_gpus <= 0) continue;
    sum += v * w.num_gpus;
    gpus += w.num_gpus;
  }
  return gpus > 0 ? sum / gpus : undefined;
};

const groupPeak = (entries: Worker[]) => {
  const peaks = entries.map((w) => w.peak_temp_c).filter((v) => typeof v === 'number');
  return peaks.length > 0 ? Math.max(...peaks) : undefined;
};

const WORKER_TELEMETRY_COLUMNS = [
  {
    key: 'temp',
    has: (w: Worker) => typeof w.avg_temp_c === 'number',
    cell: (g: WorkerGroup) => {
      const avg = gpuWeighted(g.entries, (w) => w.avg_temp_c);
      if (avg === undefined) return '—';
      const peak = groupPeak(g.entries);
      return peak === undefined ? fmt(avg) : `${fmt(avg)}/${fmt(peak)}`;
    },
  },
  {
    key: 'util',
    has: (w: Worker) => typeof w.avg_util_pct === 'number',
    cell: (g: WorkerGroup) => {
      const util = gpuWeighted(g.entries, (w) => w.avg_util_pct);
      return util === undefined ? '—' : `${fmt(util)}%`;
    },
  },
  {
    key: 'memory',
    has: (w: Worker) => typeof w.avg_mem_used_mb === 'number',
    cell: (g: WorkerGroup) => {
      const mb = gpuWeighted(g.entries, (w) => w.avg_mem_used_mb);
      return mb === undefined ? '—' : fmt(mb / 1024);
    },
  },
] as const;

const hostNames = (w: Worker) => (Array.isArray(w.hosts) ? w.hosts.join(', ') : '');

const workerHostCell = (g: WorkerGroup, locale: Locale): string =>
  g.entries.length === 1
    ? escapeHtml(hostNames(g.entries[0])) || '—'
    : WORKER_POWER_STRINGS[locale].hosts(g.entries.length);

const perHostHTML = (groups: WorkerGroup[], locale: Locale): string => {
  if (!groups.some((g) => g.entries.length > 1)) return '';
  const t = WORKER_POWER_STRINGS[locale];
  const rows = groups.flatMap((g) =>
    g.entries.map(
      (w) =>
        `<tr><td>${escapeHtml(g.role)} ${g.workerIdx}</td><td>${w.num_gpus}</td><td>${w.num_gpus > 0 ? fmtWatts(w.avg_power_w) : '—'}</td><td class="pinned-worker-host">${escapeHtml(hostNames(w)) || '—'}</td></tr>`,
    ),
  );
  return `<details data-testid="tooltip-worker-hosts" class="pinned-worker-hosts">
      <summary>${t.perHost}</summary>
      <div class="pinned-table-scroll"><table class="pinned-topology pinned-worker-table" aria-label="${t.perHost}">
      <thead><tr><th>${t.worker}</th><th>${t.chips}</th><th>${t.watts}</th><th>${t.host}</th></tr></thead>
      <tbody>${rows.join('')}</tbody>
      </table></div>
    </details>`;
};

const workerPowerHTML = (d: InferenceData, locale: Locale): string => {
  if (!Array.isArray(d.workers) || d.workers.length === 0) return '';
  const t = WORKER_POWER_STRINGS[locale];
  const workers = d.workers;
  const groups = groupWorkers(workers);
  const extra = WORKER_TELEMETRY_COLUMNS.filter((col) => workers.some(col.has));
  const head = [t.worker, t.chips, t.watts, ...extra.map((col) => t[col.key]), t.host];
  const rows = groups.map((g) => {
    const watts = gpuWeighted(g.entries, (w) => w.avg_power_w);
    return `<tr><td>${escapeHtml(g.role)} ${g.workerIdx}</td><td>${g.numGpus}</td><td>${watts === undefined ? '—' : fmtWatts(watts)}</td>${extra.map((col) => `<td>${col.cell(g)}</td>`).join('')}<td class="pinned-worker-host">${workerHostCell(g, locale)}</td></tr>`;
  });
  return `<div data-testid="tooltip-worker-power" class="pinned-subsection">
      <div class="pinned-subheading">${t.heading}</div>
      <div class="pinned-table-scroll"><table class="pinned-topology pinned-worker-table" aria-label="${t.heading}">
      <thead><tr>${head.map((h) => `<th>${h}</th>`).join('')}</tr></thead>
      <tbody>${rows.join('')}</tbody>
      </table></div>
      ${perHostHTML(groups, locale)}
    </div>`;
};

const MEASURED_POWER_STRINGS = {
  en: {
    power: 'Measured chip power',
    energy: 'Measured energy',
    telemetry: 'Chip telemetry',
    totalToken: 'J/total token',
    queries: (n: number) => `${n.toLocaleString('en-US')} queries`,
    splitBy: 'split by',
    avgTemp: (v: string) => `${v} °C avg`,
    peakTemp: (v: string) => `${v} °C peak`,
    util: (v: string) => `${v}% util`,
    memory: (v: string) => `${v} GiB memory`,
  },
  zh: {
    power: '芯片实测功耗',
    energy: '实测能耗',
    telemetry: '芯片遥测',
    totalToken: 'J/总 token',
    queries: (n: number) => `${n.toLocaleString('en-US')} 次请求`,
    splitBy: '分摊依据',
    avgTemp: (v: string) => `平均 ${v} °C`,
    peakTemp: (v: string) => `峰值 ${v} °C`,
    util: (v: string) => `利用率 ${v}%`,
    memory: (v: string) => `显存 ${v} GiB`,
  },
} as const;

/**
 * J per active token drops the prompt share the prefix cache served. Cards show that share
 * with its Measured or Assumed label; the definitions live in the Energy Per (i) help.
 */
const ACTIVE_TOKEN_STRINGS = {
  en: {
    unit: 'J/active token',
    source: { measured: 'measured', assumed: 'assumed' },
    /** On its own line in the hover card and under J per active token in the pinned card. */
    cached: (share: string, source: string) => `${share} of prompt cached (${source})`,
    upperBound: 'upper bound',
    whyUpperBound: 'Why an upper bound',
    upperBoundBody:
      'No engine cache hit rate fits this point, so it assumes the most of the prompt this trace can reuse. The real share is at most that, so the real J per active token is at most this value.',
  },
  zh: {
    unit: 'J/未缓存 token',
    source: { measured: '实测', assumed: '假设' },
    cached: (share: string, source: string) => `提示词缓存占比 ${share}（${source}）`,
    upperBound: '上限',
    whyUpperBound: '为什么是上限',
    upperBoundBody:
      '这个点没有可用的引擎缓存命中率，所以按这条 trace 最多能复用的提示词比例计算。实际比例不会更高，所以实际的每未缓存 token 能耗不会超过这个值。',
  },
} as const;

const isActiveUpperBound = (d: InferenceData): boolean =>
  d.active_token_energy?.cachedShareSource === 'assumed';

const cachedShareLabel = (
  d: InferenceData,
  locale: Locale,
  nameBound = true,
): string | undefined => {
  const energy = cacheUnavailable(d) ? undefined : d.active_token_energy;
  const t = ACTIVE_TOKEN_STRINGS[locale];
  if (!energy) return undefined;
  const label = t.cached(formatPct(energy.cachedShare)!, t.source[energy.cachedShareSource]);
  return nameBound && isActiveUpperBound(d) ? `${label} · ${t.upperBound}` : label;
};

const factsLineHTML = (label: string, facts: (string | false | undefined)[]): string => {
  const shown = facts.filter(Boolean);
  if (shown.length === 0) return '';
  return `<div class="pinned-facts">${label ? `<span class="pinned-facts-label">${escapeHtml(label)}</span> ` : ''}${shown.join(' · ')}</div>`;
};

const MEASURED_TABLE_STRINGS = {
  en: {
    measured: 'Measured power',
    avg: 'Avg',
    prefill: 'Prefill',
    decode: 'Decode',
    chipPower: 'Chip power',
    perOutput: 'Per output token',
    perTotal: 'Per total token',
    perActive: 'Per active token',
    perInput: 'Per input token',
    perQuery: 'Per query',
    perQueryMedian: 'Per query, median (Inference)',
    perQueryP90: 'Per query, P90 (Inference)',
    prefillPerInput: 'Prefill, per input token',
    decodePerOutput: 'Decode, per output token',
    byRole: 'By role',
    chips: 'Chips',
    energyShare: 'Energy',
  },
  zh: {
    measured: '实测功耗',
    avg: '平均',
    prefill: '预填充',
    decode: '解码',
    chipPower: '芯片功耗',
    perOutput: '每输出 token',
    perTotal: '每总 token',
    perActive: '每未缓存 token',
    perInput: '每输入 token',
    perQuery: '每请求',
    perQueryMedian: '每请求，中位数（推算）',
    perQueryP90: '每请求，P90（推算）',
    prefillPerInput: '预填充，每输入 token',
    decodePerOutput: '解码，每输出 token',
    byRole: '按角色',
    chips: '芯片',
    energyShare: '能耗占比',
  },
} as const;

const statCell = (v: number | undefined, format: (n: number) => string): string =>
  `<td>${isRate(v) ? format(v) : '—'}</td>`;

const tableLabel = (label: string, unit: string, note?: string, extraHtml = '') =>
  `<td>${escapeHtml(label)} <span class="pinned-latency-unit">${unit}</span>${note ? `<div class="pinned-note">${escapeHtml(note)}</div>` : ''}${extraHtml}</td>`;

const chipPowerTableHTML = (d: InferenceData, locale: Locale): string => {
  const t = MEASURED_POWER_STRINGS[locale];
  const m = MEASURED_TABLE_STRINGS[locale];
  const values = [d.avg_power_w, d.p75_power_w, d.p90_power_w];
  const chip = values.some(isRate)
    ? `<table data-testid="tooltip-chip-power" class="pinned-topology pinned-latency pinned-power-table" aria-label="${t.power}">
      <thead><tr><th>${m.measured}</th><th>${m.avg}</th><th>P75</th><th>P90</th></tr></thead>
      <tbody><tr>${tableLabel(m.chipPower, 'W/GPU')}${values.map((v) => statCell(v, fmtWatts)).join('')}</tr></tbody>
    </table>`
    : '';
  return chip + rolePowerTableHTML(d, locale);
};

/** `Prefill · B200` when the pools run on different chips; the pool name alone otherwise. */
const poolNameWithChip = (d: InferenceData, name: string, pool: 'prefill' | 'decode'): string => {
  const mixed = mixedPoolHardware(d);
  if (!mixed) return name;
  return `${name} · ${chipLabel(pool === 'prefill' ? mixed.prefillHw : mixed.decodeHw)}`;
};

const rolePowerTableHTML = (d: InferenceData, locale: Locale): string => {
  const m = MEASURED_TABLE_STRINGS[locale];
  const energy = reconstructedRoleEnergy(d);
  const roles = (
    [
      [
        poolNameWithChip(d, m.prefill, 'prefill'),
        d.num_prefill_gpu,
        d.prefill_avg_power_w,
        energy?.prefillShare,
      ],
      [
        poolNameWithChip(d, m.decode, 'decode'),
        d.num_decode_gpu,
        d.decode_avg_power_w,
        energy && 100 - energy.prefillShare,
      ],
    ] as const
  ).filter((entry) => isRate(entry[2]));
  if (roles.length === 0) return '';
  return `<table data-testid="tooltip-role-power" class="pinned-topology pinned-latency pinned-power-table" aria-label="${m.byRole}">
      <thead><tr><th>${m.byRole}</th><th>${m.chips}</th><th>W/GPU</th><th>${m.energyShare}</th></tr></thead>
      <tbody>${roles
        .map(
          ([label, chips, watts, share]) =>
            `<tr><td>${escapeHtml(label)}</td><td>${isRate(chips) && chips > 0 ? chips : '—'}</td>${statCell(watts, fmtWatts)}<td>${isRate(share) ? `${share.toFixed(1)}%` : '—'}</td></tr>`,
        )
        .join('')}</tbody>
    </table>`;
};

/** How a point's window energy was split across its queries, and over how many. */
const querySplitNote = (energy: QueryEnergy, locale: Locale): string =>
  [
    `${MEASURED_POWER_STRINGS[locale].splitBy} ${QUERY_WEIGHT_SOURCE_LABELS[energy.weightSource][locale]}`,
    MEASURED_POWER_STRINGS[locale].queries(energy.requestCount),
  ].join(' · ');

const energyTableHTML = (d: InferenceData, locale: Locale): string => {
  const t = MEASURED_POWER_STRINGS[locale];
  const m = MEASURED_TABLE_STRINGS[locale];
  const gpuFactor = d.utilization?.multipliers.gpu ?? 1;
  const active = cacheUnavailable(d) ? undefined : d.active_token_energy;
  const rows: [string, number | undefined, string?][] = [
    [m.perOutput, d.joules_per_output_token],
    [m.perTotal, active ? active.joulesPerTotalToken / gpuFactor : d.joules_per_total_token],
    [m.perActive, active && active.joulesPerToken / gpuFactor, cachedShareLabel(d, locale, false)],
    [m.perInput, d.joules_per_input_token],
    [m.perQuery, d.joules_per_successful_query],
    [m.perQueryMedian, d.query_energy?.medianJ],
    [m.perQueryP90, d.query_energy?.p90J, d.query_energy && querySplitNote(d.query_energy, locale)],
    [m.prefillPerInput, d.prefill_joules_per_input_token],
    [m.decodePerOutput, d.decode_joules_per_output_token],
  ];
  const shown = rows.filter(([, v]) => isRate(v));
  if (shown.length === 0) return '';
  const a = ACTIVE_TOKEN_STRINGS[locale];
  const upperBound = isActiveUpperBound(d);
  const cell = (label: string, v: number | undefined) =>
    label === m.perActive && upperBound && isRate(v)
      ? `<td data-upper-bound>≤ ${fmtSig(v)}</td>`
      : statCell(v, fmtSig);
  const why = `<details class="pinned-note-details"><summary>${a.whyUpperBound}</summary>${escapeHtml(a.upperBoundBody)}</details>`;
  return `<table data-testid="tooltip-energy" class="pinned-topology pinned-latency pinned-power-table" aria-label="${t.energy}">
      <thead><tr><th>${t.energy}</th><th>J</th></tr></thead>
      <tbody>${shown
        .map(([label, v, note]) => {
          const extra = label === m.perActive && upperBound ? why : '';
          return `<tr>${tableLabel(label, '', note, extra)}${cell(label, v)}</tr>`;
        })
        .join('')}</tbody>
    </table>`;
};

const measuredEnergyHTML = (d: InferenceData, locale: Locale): string => {
  const t = MEASURED_POWER_STRINGS[locale];
  return (
    energyTableHTML(d, locale) +
    factsLineHTML(t.telemetry, [
      isRate(d.avg_temp_c) && t.avgTemp(fmt(d.avg_temp_c)),
      isRate(d.peak_temp_c) && t.peakTemp(fmt(d.peak_temp_c)),
      isRate(d.avg_util_pct) && t.util(fmt(d.avg_util_pct)),
      isRate(d.avg_mem_used_mb) && t.memory(fmt(d.avg_mem_used_mb / 1024)),
    ])
  );
};

const CACHE_STRINGS = {
  en: {
    offloadType: 'Offload Type',
    offloadBackend: 'KV Offload Engine',
    transferEngine: 'KV Transfer Engine',
    router: 'Router',
    gpuHitRate: 'Chip Cache Hit Rate',
    cpuHitRate: 'CPU Cache Hit Rate',
    combinedHitRate: 'Combined Chip + CPU Cache Hit Rate',
    theoreticalHitRate: 'Theoretical Cache Hit Rate',
    externalHitRate: 'External Cache Hit Rate',
    legacyEnabled: 'Enabled (legacy data)',
    legacyDisabled: 'Disabled (legacy data)',
    hit: 'KV cache hit',
    unavailable: 'Unavailable',
    external: (v: string) => `External ${v}`,
    chip: (v: string) => `Chip ${v}`,
    chipCpu: (v: string) => `Chip + CPU ${v}`,
    cpu: (v: string) => `CPU ${v}`,
    theoretical: (v: string) => `theoretical ${v}`,
  },
  zh: {
    offloadType: 'offload 类型',
    offloadBackend: 'KV offload 引擎',
    transferEngine: 'KV 传输引擎',
    router: '路由器',
    gpuHitRate: '芯片 Cache 命中率',
    cpuHitRate: 'CPU Cache 命中率',
    combinedHitRate: '芯片 + CPU 综合 Cache 命中率',
    theoreticalHitRate: '理论 Cache 命中率',
    externalHitRate: '外部 Cache 命中率',
    legacyEnabled: '已启用（旧版数据）',
    legacyDisabled: '已禁用（旧版数据）',
    hit: 'KV cache 命中率',
    unavailable: '不可用',
    external: (v: string) => `外部 ${v}`,
    chip: (v: string) => `芯片 ${v}`,
    chipCpu: (v: string) => `芯片 + CPU ${v}`,
    cpu: (v: string) => `CPU ${v}`,
    theoretical: (v: string) => `理论 ${v}`,
  },
} as const;

const cacheHTML = (d: InferenceData, locale: Locale, color: string): string => {
  const t = CACHE_STRINGS[locale];
  const rows: PointDetailRow[] = [];
  const offloadType = d.kv_offloading?.trim();
  if (offloadType && offloadType.toLowerCase() !== 'none') {
    rows.push(row(t.offloadType, offloadTypeLabel(offloadType)));
  } else if (!offloadType && d.benchmark_type === 'agentic_traces' && d.offload_mode) {
    const enabled = d.offload_mode.toLowerCase() === 'on';
    rows.push(row(t.offloadType, enabled ? t.legacyEnabled : t.legacyDisabled));
  }
  if (d.kv_offload_backend) {
    rows.push(
      row(
        t.offloadBackend,
        versionedComponentLabel(d.kv_offload_backend, d.kv_offload_backend_version)!,
      ),
    );
  }
  if (d.kv_p2p_transfer) {
    rows.push(row(t.transferEngine, cacheImplementationLabel(d.kv_p2p_transfer)));
  }
  if (d.router_name) {
    rows.push(row(t.router, versionedComponentLabel(d.router_name, d.router_version)!));
  }
  if (cacheUnavailable(d)) return rowsHTML([...rows, row(t.hit, t.unavailable)]);
  const externalHit = formatPct(d.server_external_cache_hit_rate);
  if (externalHit) rows.push(row(t.externalHitRate, externalHit));

  const cache = pointCacheHit(d, locale);
  if (cache) {
    return `<div data-pinned-cache class="pinned-bar"><div class="pinned-bar-row"><span>${escapeHtml(cache.label)}</span>${cacheBarHTML(cache, color, 4)}<strong>${cache.total}</strong></div>
      <div class="pinned-bar-legend">${cacheLegendHTML(cache, color)}</div></div>${rowsHTML(rows)}`;
  }
  const gpuHit = formatPct(d.server_gpu_cache_hit_rate);
  const cpuHit = formatPct(d.server_cpu_cache_hit_rate);
  const theoreticalHit = formatPct(d.theoretical_cache_hit_rate);
  const offloadEnabled = isKvOffloadEnabled(d);
  const combinedHit = combinedCacheHit(d);
  if (gpuHit) rows.push(row(combinedHit ? t.combinedHitRate : t.gpuHitRate, gpuHit));
  if (cpuHit && offloadEnabled && !combinedHit) rows.push(row(t.cpuHitRate, cpuHit));
  if (theoreticalHit) rows.push(row(t.theoreticalHitRate, theoreticalHit));
  return rowsHTML(rows);
};

const isRate = (v: number | null | undefined): v is number =>
  v !== undefined && v !== null && Number.isFinite(v);

const sharePct = (v: number) => Math.max(0, Math.min(100, v * 100));

const pointCacheHit = (d: InferenceData, locale: Locale): PointCacheHit | undefined => {
  if (cacheUnavailable(d)) return undefined;
  const hit = engineCacheHit(d);
  if (!hit) return undefined;
  const { chip, cpu, combined } = hit;
  const external =
    d.server_counter_status === 'verified' ? d.server_external_cache_hit_rate : undefined;
  const secondary = external ?? cpu;
  const t = CACHE_STRINGS[locale];
  const offloadEnabled = isKvOffloadEnabled(d);
  const offloadType = d.kv_offloading?.trim();
  const offload = offloadEnabled
    ? [
        d.kv_offload_backend ? cacheImplementationLabel(d.kv_offload_backend) : null,
        offloadType && offloadType.toLowerCase() !== 'none' ? offloadTypeLabel(offloadType) : null,
      ]
        .filter(Boolean)
        .join(' → ')
    : '';
  const theoretical = d.theoretical_cache_hit_rate;
  return {
    label: offload ? `${t.hit} · ${offload}` : t.hit,
    total: formatPct(chip + (secondary ?? 0))!,
    segments: [
      {
        label: (combined ? t.chipCpu : t.chip)(formatPct(chip)!),
        share: sharePct(chip),
        opacity: 1,
      },
      ...(secondary === null
        ? []
        : [
            {
              label: (secondary === cpu ? t.cpu : t.external)(formatPct(secondary)!),
              share: Math.min(sharePct(secondary), 100 - sharePct(chip)),
              opacity: 0.45,
            },
          ]),
    ],
    theoretical: isRate(theoretical)
      ? { label: t.theoretical(formatPct(theoretical)!), share: sharePct(theoretical) }
      : undefined,
  };
};

const AGENTIC_STRINGS = {
  en: {
    speculativeDecoding: 'Speculative Decoding',
    acceptanceLength: 'Golden AL',
    draftModel: 'Draft Model',
    nativeDraft: 'native',
    off: 'Off',
    requests: 'Requests',
    promptTokens: 'Prompt Tokens',
    generatedTokens: 'Generated Tokens',
    tokens: 'Tokens',
  },
  zh: {
    speculativeDecoding: '投机解码',
    acceptanceLength: '黄金 AL',
    draftModel: '草稿模型',
    nativeDraft: '原生',
    off: '关闭',
    requests: '请求',
    promptTokens: '提示 token',
    generatedTokens: '生成 token',
    tokens: 'Token 数',
  },
} as const;

const speculativeRows = (d: InferenceData, locale: Locale): PointDetailRow[] => {
  const t = AGENTIC_STRINGS[locale];
  const name = speculativeDecodingName(
    { method: d.spec_decoding, algorithm: d.spec_algorithm },
    d.model,
  );
  if (!name && d.benchmark_type !== 'agentic_traces') return [];
  const rows = [row(t.speculativeDecoding, name ?? t.off)];
  if (!name) return rows;
  const al = d.spec_acceptance_length;
  if (typeof al === 'number' && Number.isFinite(al) && al > 0)
    rows.push(row(t.acceptanceLength, al.toFixed(3)));
  if (d.spec_algorithm && d.spec_draft_model)
    rows.push({
      label: t.draftModel,
      value: d.spec_draft_model === 'native' ? t.nativeDraft : d.spec_draft_model,
      wide: true,
    });
  return rows;
};

const tokenBreakdownHTML = (d: InferenceData, locale: Locale): string => {
  const prompt = d.total_prompt_tokens;
  const generated = d.total_generation_tokens;
  if (
    prompt === undefined ||
    generated === undefined ||
    !Number.isFinite(prompt) ||
    !Number.isFinite(generated) ||
    prompt < 0 ||
    generated < 0 ||
    !Number.isFinite(prompt + generated)
  )
    return '';
  const t = AGENTIC_STRINGS[locale];
  const total = prompt + generated;
  const promptWidth = total === 0 ? 0 : (prompt / total) * 100;
  const generatedWidth = total === 0 ? 0 : 100 - promptWidth;
  return `<div data-pinned-tokens class="pinned-bar">
    <div class="pinned-bar-row"><span>${t.tokens}</span><div class="pinned-token-track" role="img" aria-label="${t.promptTokens}: ${formatNumber(prompt)}; ${t.generatedTokens}: ${formatNumber(generated)}">
      <span data-token-prompt style="width: ${promptWidth}%;"></span>
      <span data-token-generated style="width: ${generatedWidth}%;"></span>
    </div><strong>${formatHoverValue(total)}</strong></div>
    <div class="pinned-bar-legend">
      <span class="pinned-token-label"><i class="token-prompt-dot"></i>${t.promptTokens} <span class="pinned-token-count">${formatNumber(prompt)}</span></span>
      <span class="pinned-token-label"><i class="token-generated-dot"></i>${t.generatedTokens} <span class="pinned-token-count">${formatNumber(generated)}</span></span>
    </div>
  </div>`;
};

const runtimeHTML = (d: InferenceData, locale: Locale): string => {
  const rows = speculativeRows(d, locale);
  const t = AGENTIC_STRINGS[locale];
  const total = d.num_requests_total;
  const successful = d.num_requests_successful;
  if (total !== undefined || successful !== undefined) {
    const successPct =
      total && successful !== undefined ? ` (${((successful / total) * 100).toFixed(0)}%)` : '';
    rows.push(row(t.requests, `${successful ?? '?'} / ${total ?? '?'}${successPct}`));
  }

  if (countersUnavailable(d))
    return rowsHTML([...rows, row(t.tokens, CACHE_STRINGS[locale].unavailable)]);
  const tokens = tokenBreakdownHTML(d, locale);
  if (!tokens && d.total_prompt_tokens !== undefined) {
    rows.push(row(t.promptTokens, formatNumber(d.total_prompt_tokens)));
  }
  if (!tokens && d.total_generation_tokens !== undefined) {
    rows.push(row(t.generatedTokens, formatNumber(d.total_generation_tokens)));
  }

  return rowsHTML(rows) + tokens;
};

const ACTION_STRINGS = {
  en: {
    charts: 'View charts',
    logs: 'View logs',
    powerTelemetry: 'View PowerX',
    powerTrace: 'View power trace',
    reproduce: 'Reproduce',
  },
  zh: {
    charts: '查看图表',
    logs: '查看日志',
    powerTelemetry: '查看 PowerX',
    powerTrace: '查看功耗曲线',
    reproduce: '复现',
  },
} as const;

export type PointDetailAction =
  | 'run'
  | 'view-charts'
  | 'view-logs'
  | 'view-power-telemetry'
  | 'view-power-trace'
  | 'reproduce';

export interface PointDetailLink {
  action: PointDetailAction;
  label: string;
  href?: string;
}

export const showsPowerTraceAction = (
  point: Pick<InferenceData, 'power_audit' | 'run_url'>,
  selectedYAxisMetric: string,
): boolean =>
  selectedYAxisMetric !== POWER_TIMELINE_METRIC_KEY &&
  getMeasuredMetricConfig(selectedYAxisMetric) !== undefined &&
  traceKeyForPoint(point) !== null;

/**
 * The View power trace link: Over time focused on the point's trace. It keeps the current
 * chart state (the GPU role among it) and drops a stale trace concurrency.
 */
const powerTraceHref = (point: Pick<InferenceData, 'power_audit' | 'run_url'>): string =>
  typeof window === 'undefined'
    ? '#'
    : chartStateHref({
        i_metric: POWER_TIMELINE_METRIC_KEY,
        i_ptfocus: traceKeyForPoint(point) ?? '',
        i_ptconc: '',
      });

interface PointLinksInput {
  point: InferenceData;
  runUrl?: string;
  hasTraceData: boolean;
  hasLogData: boolean;
  powerTraceMetric: string;
  showPowerTelemetry?: boolean;
  locale: Locale;
}

/** Server-log page for a stored point. Agentic points open their detail page on the logs view. */
export function pointLogHref(
  pointId: number,
  benchmarkType: string | undefined,
  model: string | undefined,
  locale: Locale,
): string {
  if (benchmarkType === 'agentic_traces') {
    const agenticHref = agenticDetailHref(pointId, model, locale);
    return `${agenticHref}${agenticHref.includes('?') ? '&' : '?'}view=logs`;
  }
  return `${locale === 'zh' ? '/zh' : ''}${getDashboardRoute('inference').path}/logs/${pointId}`;
}

const pointLinks = ({
  point,
  runUrl,
  hasTraceData,
  hasLogData,
  powerTraceMetric,
  showPowerTelemetry,
  locale,
}: PointLinksInput): PointDetailLink[] => {
  const t = ACTION_STRINGS[locale];
  const links: PointDetailLink[] = [];
  if (runUrl && !String(point.hwKey).startsWith('tpu')) {
    links.push({ action: 'run', label: TOOLTIP_STRINGS[locale].run, href: runUrl });
  }
  const pointId = point.id;
  const isAgentic = point.benchmark_type === 'agentic_traces';
  const showCharts = isAgentic && hasTraceData;
  if (isPersistedBenchmarkId(pointId) && (showCharts || hasLogData)) {
    if (showCharts) {
      links.push({
        action: 'view-charts',
        label: t.charts,
        href: agenticDetailHref(pointId, point.model, locale),
      });
    }
    if (hasLogData) {
      links.push({
        action: 'view-logs',
        label: t.logs,
        href: pointLogHref(pointId, point.benchmark_type, point.model, locale),
      });
    }
  }
  if (showPowerTelemetry && isPersistedBenchmarkId(pointId)) {
    links.push({ action: 'view-power-telemetry', label: t.powerTelemetry });
  }
  if (showsPowerTraceAction(point, powerTraceMetric)) {
    links.push({
      action: 'view-power-trace',
      label: t.powerTrace,
      href: powerTraceHref(point),
    });
  }
  if (canReproduce(point)) links.push({ action: 'reproduce', label: t.reproduce });
  return links;
};

const PARALLELISM_STRINGS = {
  en: {
    singleNode: 'Single-node aggregate',
    multiNode: 'Multi-node aggregate',
    disaggregated: 'Disaggregated',
    singleNodeDisagg: 'Single-node disaggregated',
    multiNodeDisagg: 'Multi-node disaggregated',
    heterogeneous: (deployment: string) =>
      `Heterogeneous ${deployment.charAt(0).toLowerCase()}${deployment.slice(1)}`,
    prefill: 'Prefill',
    decode: 'Decode',
    gpusUnit: 'Chips',
    tensorParallelism: 'Tensor Parallelism',
    dataParallelism: 'Data Parallelism',
    expertParallelism: 'Expert Parallelism',
    pipelineParallelism: 'Pipeline Parallelism',
    dpAttention: 'DP Attention',
    yes: 'True',
    no: 'False',
    on: 'on',
    off: 'off',
    workers: 'Workers',
    configuration: 'Configuration',
  },
  zh: {
    singleNode: '单节点聚合',
    multiNode: '多节点聚合',
    disaggregated: '分离式',
    singleNodeDisagg: '单节点分离式',
    multiNodeDisagg: '多节点分离式',
    heterogeneous: (deployment: string) => `异构${deployment}`,
    prefill: '预填充',
    decode: '解码',
    gpusUnit: '个芯片',
    tensorParallelism: '张量并行 (TP)',
    dataParallelism: '数据并行 (DP)',
    expertParallelism: '专家并行 (EP)',
    pipelineParallelism: '流水线并行 (PP)',
    dpAttention: '数据并行注意力 (DPA)',
    yes: '是',
    no: '否',
    on: '开启',
    off: '关闭',
    workers: 'worker 数',
    configuration: '配置',
  },
} as const;

const width = (label: string, v: number | null | undefined) =>
  v !== null && v !== undefined && `${label} ${v}`;

// Size 1 is the default for every axis except TP, so it adds no information.
const extraWidth = (label: string, v: number | null | undefined) => v !== 1 && width(label, v);

const configLinesHTML = (d: InferenceData, locale: Locale): string => {
  const t = PARALLELISM_STRINGS[locale];
  const dpa = (v: boolean | string | undefined) => v !== undefined && asBool(v) && `DPA ${t.on}`;
  if (!d.disagg) {
    const dwdp = d.prefill_dwdp_size ?? 1;
    return factsLineHTML('', [
      width('TP', d.decode_tp),
      extraWidth('EP', d.ep),
      extraWidth('DP', d.dp),
      dpa(d.dp_attention),
      extraWidth('PP', d.pp),
      extraWidth(
        'DCP',
        meaningfulParallelismSize(d.prefill_dcp_size, d.decode_dcp_size) ??
          d.decode_dcp_size ??
          d.prefill_dcp_size,
      ),
      extraWidth(
        'PCP',
        meaningfulParallelismSize(d.prefill_pcp_size, d.decode_pcp_size) ??
          d.prefill_pcp_size ??
          d.decode_pcp_size,
      ),
      extraWidth('DWDP', dwdp),
      dwdp > 1 && width(t.workers, d.prefill_num_workers),
    ]);
  }
  return [true, false]
    .map((prefill) =>
      factsLineHTML(prefill ? t.prefill : t.decode, [
        width('TP', prefill ? d.prefill_tp : d.decode_tp),
        extraWidth('EP', (prefill ? d.prefill_ep : d.decode_ep) ?? d.ep),
        dpa((prefill ? d.prefill_dp_attention : d.decode_dp_attention) ?? d.dp_attention),
        extraWidth('PP', (prefill ? d.prefill_pp : d.decode_pp) ?? d.pp),
        extraWidth('DCP', prefill ? d.prefill_dcp_size : d.decode_dcp_size),
        extraWidth('PCP', prefill ? d.prefill_pcp_size : d.decode_pcp_size),
        prefill && extraWidth('DWDP', d.prefill_dwdp_size),
      ]),
    )
    .join('');
};

const pinnedFactsHTML = (d: InferenceData, locale: Locale, deployment: string, config = '') => {
  const t = HOVER_STRINGS[locale];
  const facts = [
    deployment,
    hidesDeployment(d) ? '' : t.chips(d.physicalChips ?? d.tp),
    config,
    t.conc(d.conc.toLocaleString('en-US')),
  ];
  return `<div data-pinned-config class="pinned-facts">${facts.filter(Boolean).join(' · ')}</div>`;
};

const topologyHTML = (d: InferenceData, locale: Locale): string => {
  const t = PARALLELISM_STRINGS[locale];
  if (hidesPointParallelism(d))
    return `<div data-pinned-parallelism>${pinnedFactsHTML(d, locale, '', hidesDeployment(d) ? '' : hiddenLayoutLabel(d, d.physicalChips ?? d.tp))}</div>`;
  if (
    !d.disagg &&
    (d.ep === null || d.ep === undefined) &&
    (d.prefill_ep === null || d.prefill_ep === undefined) &&
    !(d.prefill_dwdp_size && d.prefill_dwdp_size > 1)
  ) {
    return `<div data-pinned-parallelism>${pinnedFactsHTML(d, locale, d.is_multinode ? t.multiNode : t.singleNode)}<div data-pinned-widths>${configLinesHTML(d, locale)}</div></div>`;
  }
  const bool = (v: boolean | string | undefined) =>
    v === undefined ? '?' : asBool(v) ? t.yes : t.no;
  type Cell = string | number | undefined;
  // A heterogeneous deployment names the chip each pool runs on.
  const mixed = mixedPoolHardware(d);
  const role = (prefill: boolean): Record<string, Cell> => ({
    role: prefill
      ? poolNameWithChip(d, t.prefill, 'prefill')
      : poolNameWithChip(d, t.decode, 'decode'),
    chips: prefill ? d.num_prefill_gpu : d.num_decode_gpu,
    TP: (prefill ? d.prefill_tp : d.decode_tp) ?? d.tp,
    PP: (prefill ? d.prefill_pp : d.decode_pp) ?? d.pp,
    EP: (prefill ? d.prefill_ep : d.decode_ep) ?? d.ep,
    DPA: bool((prefill ? d.prefill_dp_attention : d.decode_dp_attention) ?? d.dp_attention),
    workers: prefill ? d.prefill_num_workers : d.decode_num_workers,
    DCP: prefill ? d.prefill_dcp_size : d.decode_dcp_size,
    PCP: prefill ? d.prefill_pcp_size : d.decode_pcp_size,
    DWDP: prefill ? d.prefill_dwdp_size : undefined,
  });
  const rows: Record<string, Cell>[] = d.disagg
    ? [role(true), role(false)]
    : [
        {
          TP: d.decode_tp ?? d.tp,
          DP: d.dp,
          PP: d.pp,
          EP: d.ep,
          DPA: bool(d.dp_attention),
          DCP: meaningfulParallelismSize(d.prefill_dcp_size, d.decode_dcp_size),
          PCP: meaningfulParallelismSize(d.prefill_pcp_size, d.decode_pcp_size),
          DWDP: d.prefill_dwdp_size,
          workers:
            d.prefill_dwdp_size && d.prefill_dwdp_size > 1 ? d.prefill_num_workers : undefined,
        },
      ];
  const topology = d.disagg
    ? d.is_multinode === undefined
      ? t.disaggregated
      : d.is_multinode
        ? t.multiNodeDisagg
        : t.singleNodeDisagg
    : d.is_multinode
      ? t.multiNode
      : t.singleNode;
  // Prefill and decode pools on different chip types.
  const deployment = mixed ? t.heterogeneous(topology) : topology;
  const compact = (r: Record<string, Cell>) => {
    if (r.DPA === '?') return `TP${r.TP}${typeof r.EP === 'number' ? ` / EP${r.EP}` : ''}`;
    return configSegmentLabel(
      Number(r.TP),
      r.EP as number | undefined,
      r.DPA === t.yes,
      r.PP as number | undefined,
      r.DCP as number | undefined,
      r.PCP as number | undefined,
      r.DP as number | undefined,
      r.DWDP as number | undefined,
    );
  };

  return `<div data-pinned-parallelism>
    ${
      d.disagg
        ? `${pinnedFactsHTML(d, locale, deployment)}<div class="pinned-table-scroll"><table class="pinned-topology pinned-compact-topology" aria-label="${t.configuration}">
      <thead><tr><th></th><th>${t.gpusUnit}</th><th>${t.configuration}</th><th>${t.workers}</th></tr></thead>
      <tbody>${rows.map((r) => `<tr><td>${escapeHtml(String(r.role))}</td><td>${r.chips ?? '?'}</td><td><strong>${compact(r)}</strong></td><td>${r.workers ?? '?'}</td></tr>`).join(' ')}</tbody>
    </table></div>`
        : pinnedFactsHTML(d, locale, deployment, `<strong>${compact(rows[0])}</strong>`)
    }
    <div data-pinned-widths>${configLinesHTML(d, locale)}</div>
  </div>`;
};

const POWER_REASON_CODE_RE = /^[a-z][a-z0-9_]*$/u;

const powerWithheldRows = (d: InferenceData, locale: Locale): PointDetailRow[] => {
  if (!Array.isArray(d.power_invalid_reasons) || d.power_invalid_reasons.length === 0) return [];
  const codes = d.power_invalid_reasons
    .filter(
      (code) => typeof code === 'string' && code.length <= 64 && POWER_REASON_CODE_RE.test(code),
    )
    .map((code) => code.replaceAll('_', ' '));
  if (codes.length === 0) return [];
  return [row(TOOLTIP_STRINGS[locale].powerWithheld, codes.join(', '))];
};

export interface PointCacheHit {
  label: string;
  total: string;
  segments: { label: string; share: number; opacity: number }[];
  theoretical?: { label: string; share: number };
}

export interface PointDetails {
  title: string;
  subtitle: string;
  unofficial?: string;
  date: string;
  html: string;
  links: PointDetailLink[];
}

const pinnedMetricHTML = (label: string, value: number, metricKey?: string, powerX = false) => {
  const headline = powerX ? formatPowerXResult(value) : formatHoverValue(value, metricKey);
  return `<div>
  <div class="pinned-metric-label">${escapeHtml(label)}</div>
  <div class="pinned-metric-value">${headline}</div>
  ${powerX ? '' : `<div class="pinned-exact">${metricKey ? fmtY(value, metricKey) : fmt(value)}</div>`}
</div>`;
};

const pinnedSectionHTML = (html: string) =>
  html ? `<div class="pinned-section pinned-lines">${html}</div>` : '';

const LATENCY_STRINGS = {
  en: {
    caption: 'Latency',
    median: 'Med',
    ttft: 'TTFT',
    e2eLatency: 'E2EL',
    interactivity: 'Interactivity',
    e2eNormalizedInteractivity: 'Norm. interactivity',
  },
  zh: {
    caption: '延迟',
    median: '中位',
    ttft: 'TTFT',
    e2eLatency: '端到端延迟',
    interactivity: '交互性',
    e2eNormalizedInteractivity: '归一化交互性',
  },
} as const satisfies Record<Locale, Record<XAxisKind | 'caption' | 'median', string>>;

const latencyValue = (v: number | undefined): string => {
  if (v === undefined || !Number.isFinite(v) || v <= 0) return '—';
  if (v >= 999.5) return `${(v / 1000).toPrecision(3)}K`;
  return v.toPrecision(v < 1 ? 2 : 3);
};

const latencyHTML = (d: InferenceData, locale: Locale): string => {
  const t = LATENCY_STRINGS[locale];
  const rows = (
    [
      ['ttft', [d.median_ttft, d.p90_ttft]],
      ['e2eLatency', [d.median_e2el, d.p90_e2el]],
      ['interactivity', [d.median_intvty, d.p90_intvty]],
      ['e2eNormalizedInteractivity', [undefined, d.p90_e2e_norm_intvty]],
    ] satisfies [XAxisKind, (number | undefined)[]][]
  )
    .map(([kind, values]) => [kind, values.map(latencyValue)] as const)
    .filter(([, cells]) => cells.some((cell) => cell !== '—'));
  if (rows.length === 0) return '';
  return `<table data-pinned-latency class="pinned-topology pinned-latency" aria-label="${t.caption}">
      <thead><tr><th></th><th>${t.median}</th><th>P90</th></tr></thead>
      <tbody>${rows
        .map(([kind, cells]) => {
          const axis = X_AXIS_EXPLANATIONS[kind].name;
          return `<tr><td title="${escapeHtml(axis[locale](null))}">${t[kind]} <span class="pinned-latency-unit">${escapeHtml(axisLabelUnit(axis.en(null)))}</span></td>${cells.map((cell) => `<td>${cell}</td>`).join('')}</tr>`;
        })
        .join('')}</tbody>
    </table>`;
};

/** A boundary line can carry a different reading from the chart's base series. */
function tokenReading(config: TooltipConfig, locale: Locale) {
  const { data: d, selectedYAxisMetric } = config;
  const metric = getMeasuredMetricConfig(selectedYAxisMetric);
  if (
    metric?.family !== 'energy' ||
    metric.scope !== 'all' ||
    (metric.denominator !== 'total' && metric.denominator !== 'output') ||
    d.powerVariant?.kind === 'role'
  )
    return;
  const basis = d.powerVariant?.id ?? metric.basis;
  const provisioned = basis === 'gpu-provisioned' || basis === 'utility-provisioned';
  const boundary = basis === 'gpu-measured' ? 'gpu' : basis === 'it-modeled' ? 'it' : 'system';
  const t = POWERX_VOCAB[locale];
  const uncached = config.tokenBasis === 'uncached' && d.benchmark_type === 'agentic_traces';
  const per = metric.denominator === 'total' && uncached ? 'uncached' : metric.denominator;
  const other = per === 'output' ? 'total' : 'output';
  const field =
    POWER_BASIS_FIELDS[basis][other === 'total' ? 'joulesPerTotalToken' : 'joulesPerOutputToken'];
  const alternate = field && d[field]?.y;
  const sameRun = isPositive(alternate)
    ? TOOLTIP_STRINGS[locale].sameRun(`${formatPowerXResult(alternate)} ${t.energyUnit[other]}`)
    : '';
  const source = provisioned ? powerBasisLabel(basis, locale, 'count') : t.source[boundary];
  return {
    basis,
    provisioned,
    label: `${source} (${t.energyUnit[per]})`,
    note: `${t.tokenCount[per]} ${sameRun}`,
  };
}

const powerSectionHTML = (
  d: InferenceData,
  selectedYAxisMetric: string,
  locale: Locale,
  labelStyle?: PowerBasisLabelStyle,
  token?: ReturnType<typeof tokenReading>,
): string => {
  const t = TOOLTIP_STRINGS[locale];
  const powerX = labelStyle === 'count';
  const showPower =
    isMeasuredEnergyConfigKey(selectedYAxisMetric) || isAllInMeasuredConfigKey(selectedYAxisMetric);
  const model = showPower ? d.modeledSystemPower : undefined;
  const estimate = model?.status === 'supported' ? model : null;
  const chipPower = chipPowerTableHTML(d, locale);
  const perGpu =
    estimate || (showPower && isRate(d.idle_avg_power_w))
      ? perGpuPowerTableHTML(
          perGpuPowerRows(d, estimate),
          locale,
          energyColumn(d, selectedYAxisMetric, locale, Boolean(token)),
          token?.basis,
        )
      : '';
  const assumptions =
    powerX && estimate
      ? `<p class="pinned-note">${escapeHtml(t.facilityRule(estimate.pue))}</p>`
      : '';
  const summary =
    rowsHTML(powerVariantRows(d, selectedYAxisMetric, locale, labelStyle)) +
    (perGpu || chipPower) +
    rowsHTML(powerWithheldRows(d, locale));
  const details = [
    token && `<p class="pinned-note">${escapeHtml(token.note)}</p>`,
    assumptions,
    perGpu ? chipPower : '',
    measuredEnergyHTML(d, locale),
    model && modeledSystemPowerHTML(model, locale),
    powerX && estimate && d.benchmark_type === 'agentic_traces'
      ? `<p class="pinned-note">${ALL_IN_MEASURED_AGENTIC_NOTE[locale]}</p>`
      : '',
    workerPowerHTML(d, locale),
  ].join('');
  if (!d.power_tier && !summary.trim() && !details.trim()) return '';
  const disclosure = details.trim()
    ? `<details data-testid="tooltip-power-details" class="pinned-power-details">
    <summary>${t.powerDetails}</summary>
    ${details}
    </details>`
    : '';
  const heading = powerHeadingHTML(d, locale, powerX);
  return powerX ? `${summary}${heading}${disclosure}` : `${heading}${summary}${disclosure}`;
};

export const buildPointDetails = (config: TooltipConfig): PointDetails => {
  const { data: d, xLabel, yLabel, selectedYAxisMetric, overlayData } = config;
  const locale = config.locale ?? 'en';
  const t = TOOLTIP_STRINGS[locale];
  const hwEntry = (overlayData?.hardwareConfig ?? config.hardwareConfig)[d.hwKey];
  const hw = hwEntry ? getPointHardwareConfig(d, hwEntry) : null;
  const engines = hw?.suffix?.replace(/^\((?<inner>.*)\)$/u, '$<inner>').replaceAll(', ', ' · ');
  const ownDate = formatTooltipDate(d.actualDate ?? d.date, locale);
  const tputRows =
    selectedYAxisMetric === 'y_tpPerGpu'
      ? [
          ...(d['inputTputPerGpu'] ? [row(t.inputTputPerChip, fmt(d['inputTputPerGpu'].y))] : []),
          ...(d['outputTputPerGpu']
            ? [row(t.outputTputPerChip, fmt(d['outputTputPerGpu'].y))]
            : []),
        ]
      : [];
  const powerX = config.powerLabelStyle === 'count';
  const token = powerX ? tokenReading(config, locale) : undefined;
  const power = pinnedSectionHTML(
    powerSectionHTML(d, selectedYAxisMetric, locale, config.powerLabelStyle, token),
  );
  const footer =
    d.image && !hidesServingImage(d.framework) && !hidesDeployment(d)
      ? `<div class="pinned-image"><span>${t.image}</span><p>${escapeHtml(d.image.trim())}</p></div>`
      : '';
  const entryDate = comparisonEntryDate(d.date);
  const comparisonDate = config.comparisonLabel ?? formatTooltipDate(entryDate, locale);
  const label =
    token?.label ??
    (powerX && d.powerVariant
      ? `${powerVariantLabel(d.powerVariant, locale, 'count')} (${axisLabelUnit(yLabel)})`
      : yLabel);
  const y =
    d.utilization && !token?.provisioned
      ? label + UTILIZATION_QUALIFIER[locale](d.utilization.pct)
      : label;
  const metrics = `<div class="pinned-metrics">${pinnedMetricHTML(y, d.y, selectedYAxisMetric, powerX)}${pinnedMetricHTML(xLabel, d.x, undefined, powerX)}</div>`;
  const setup = [
    topologyHTML(d, locale),
    rowsHTML(tputRows),
    pinnedSectionHTML(latencyHTML(d, locale)),
    pinnedSectionHTML(
      cacheHTML(d, locale, config.color ?? 'var(--foreground)') + runtimeHTML(d, locale),
    ),
  ].join(' ');
  const image = pinnedSectionHTML(footer);
  const note =
    selectedYAxisMetric === ACTIVE_TOKEN_ENERGY_CONFIG_KEY
      ? cachedShareLabel(d, locale)
      : isQueryPercentileConfigKey(selectedYAxisMetric) && d.query_energy
        ? querySplitNote(d.query_energy, locale)
        : '';
  return {
    title: hw?.label ?? String(d.hwKey),
    subtitle: [
      engines,
      d.precision.toUpperCase(),
      powerX && !overlayData && isPreviewResult(d) && POWERX_VOCAB[locale].preview,
    ]
      .filter(Boolean)
      .join(' · '),
    unofficial: overlayData ? overlayNotice(d, overlayData, locale, powerX) : undefined,
    date: config.comparisonDate
      ? `${comparisonDate}${d.actualDate && d.actualDate !== entryDate ? ` ${t.dataFrom(ownDate)}` : ''}`
      : (config.comparisonLabel ?? ownDate),
    html: powerX
      ? `<div class="pinned-facts">${hidesDeployment(d) ? '' : `${escapeHtml(mixedPoolLabel(d, HOVER_STRINGS[locale].pools) ?? POWERX_VOCAB[locale].gpus(d.physicalChips ?? d.tp))} · `}${escapeHtml(t.concurrent(d.conc))}</div>
        ${metrics}${note ? `<p class="pinned-note">${escapeHtml(note)}</p>` : ''}
        ${power}
        <details data-run-config class="pinned-power-details">
          <summary>${t.runDetails}</summary>
          ${isPersistedBenchmarkId(d.id) ? tooltipLine(t.benchmarkId, d.id) : ''}
          ${rowsHTML([row(y, d.y), row(xLabel, d.x)])}
          ${pinnedSectionHTML(setup)}${image}
        </details>`
      : `${metrics} ${setup} ${power} ${image}`,
    links: pointLinks({
      point: d,
      runUrl: config.runUrl,
      hasTraceData: Boolean(config.hasTrace),
      hasLogData: Boolean(config.hasLog),
      powerTraceMetric: selectedYAxisMetric,
      showPowerTelemetry: config.showPowerTelemetry,
      locale,
    }),
  };
};

const HOVER_STRINGS = {
  en: {
    conc: (n: number | string) => `conc ${n}`,
    chips: (n: number) => `${n} ${n === 1 ? 'chip' : 'chips'}`,
    pools: { prefill: 'prefill', decode: 'decode' },
  },
  zh: {
    conc: (n: number | string) => `并发 ${n}`,
    chips: (n: number) => `${n} 芯片`,
    pools: { prefill: '预填充', decode: '解码' },
  },
} as const;

export const formatHoverValue = (value: number, metric?: string): string => {
  if (!Number.isFinite(value)) return String(value);
  if (metric && WATT_METRICS.has(metric)) return fmtWatts(value);
  const abs = Math.abs(value);
  if (abs >= 1e9) return `${(value / 1e9).toFixed(2)}B`;
  if (abs >= 1e6) return `${(value / 1e6).toFixed(2)}M`;
  if (abs >= 1e4) return `${(value / 1e3).toFixed(1)}K`;
  if (abs >= 100) return value.toFixed(0);
  if (abs >= 10) return value.toFixed(1);
  // Below 1 two significant figures: two decimals read $0.0047 and 0.005 J/tok as 0.
  return String(parseFloat(abs < 1 ? value.toPrecision(2) : value.toFixed(2)));
};

const cacheBarHTML = (cache: PointCacheHit, color: string, height: number): string => `
      <div data-hover-cache-bar style="position: relative; display: flex; height: ${height}px; border-radius: ${height / 2}px; overflow: hidden; background: var(--border);">
        ${cache.segments.map((s) => `<div style="width: ${s.share}%; background: ${color}; opacity: ${s.opacity};"></div>`).join('')}
        ${cache.theoretical ? `<div style="position: absolute; top: 0; bottom: 0; left: calc(${cache.theoretical.share}% - 1px); width: 2px; background: var(--foreground); opacity: 0.6;"></div>` : ''}
      </div>`;

const cacheLegendHTML = (cache: PointCacheHit, color: string): string => `
        ${cache.segments.map((s) => `<span style="display: inline-flex; align-items: center;">${hoverSwatch(color, 6, s.opacity)}${escapeHtml(s.label)}</span>`).join('')}
        ${cache.theoretical ? `<span style="opacity: 0.8;">${escapeHtml(cache.theoretical.label)}</span>` : ''}`;

const hoverCacheHTML = (cache: PointCacheHit, color: string): string => `
      <div style="display: flex; justify-content: space-between; gap: 12px; margin-top: 10px; margin-bottom: 4px; font-size: 11px;">
        <span style="color: var(--muted-foreground);">${escapeHtml(cache.label)}</span>
        <span style="color: var(--foreground); font-weight: 600;">${cache.total}</span>
      </div>${cacheBarHTML(cache, color, 6)}
      <div style="display: flex; flex-wrap: wrap; align-items: center; gap: 4px 12px; margin-top: 5px; font-size: 11px; color: var(--muted-foreground);">${cacheLegendHTML(cache, color)}
      </div>`;

export interface HoverTooltipConfig extends Pick<
  TooltipConfig,
  | 'data'
  | 'xLabel'
  | 'yLabel'
  | 'selectedYAxisMetric'
  | 'hardwareConfig'
  | 'locale'
  | 'overlayData'
  | 'comparisonLabel'
> {
  color: string;
}

export const generateHoverTooltipContent = (config: HoverTooltipConfig): string => {
  const { data: d, xLabel, yLabel, selectedYAxisMetric, overlayData, color } = config;
  const locale = config.locale ?? 'en';
  const t = HOVER_STRINGS[locale];
  const detailStrings = TOOLTIP_STRINGS[locale];
  const hwEntry = (overlayData?.hardwareConfig ?? config.hardwareConfig)[d.hwKey];
  const system = hwEntry ? getDisplayLabel(getPointHardwareConfig(d, hwEntry)) : String(d.hwKey);
  const setup = [
    ...(hidesDeployment(d)
      ? []
      : [
          mixedPoolLabel(d, t.pools) ?? t.chips(d.physicalChips ?? d.tp),
          getPointLabel(d) || `TP${d.tp}`,
        ]),
    speculativeDecodingName({ method: d.spec_decoding, algorithm: d.spec_algorithm }, d.model),
  ].filter(Boolean);
  const cache = pointCacheHit(d, locale);
  const activeEnergy =
    selectedYAxisMetric === ACTIVE_TOKEN_ENERGY_CONFIG_KEY && !cacheUnavailable(d)
      ? d.active_token_energy
      : undefined;
  // J per active token sits beside the J per total token it came from, then the cached share.
  const cachedNote = activeEnergy && cachedShareLabel(d, locale);
  // A median or P90 per query names how the window energy was split, Measured or Assumed.
  const queryEnergy = isQueryPercentileConfigKey(selectedYAxisMetric) ? d.query_energy : undefined;
  const queryNote = queryEnergy && querySplitNote(queryEnergy, locale);
  const notice = overlayData ? overlayNotice(d, overlayData, locale) : '';
  const sourceDate =
    d.actualDate && d.actualDate !== comparisonEntryDate(d.date)
      ? ` ${detailStrings.dataFrom(formatTooltipDate(d.actualDate, locale))}`
      : '';
  const context = config.comparisonLabel
    ? `${detailStrings.date}${labelColon(detailStrings.date)} ${config.comparisonLabel}${sourceDate}`
    : '';
  return scatterHoverCard({
    notice,
    title: system,
    color,
    aside: `${d.precision.toUpperCase()} · ${t.conc(d.conc)}`,
    context,
    values: [
      {
        value: formatHoverValue(d.y, selectedYAxisMetric),
        label: activeEnergy ? ACTIVE_TOKEN_STRINGS[locale].unit : axisLabelUnit(yLabel),
      },
      ...(activeEnergy
        ? [
            {
              value: formatHoverValue(activeEnergy.joulesPerTotalToken, selectedYAxisMetric),
              label: MEASURED_POWER_STRINGS[locale].totalToken,
            },
          ]
        : []),
      { value: formatHoverValue(d.x), label: axisLabelUnit(xLabel) },
    ],
    setup: setup.join(' · '),
    body:
      (cachedNote
        ? `<div data-hover-active-tokens style="margin-top: 2px; color: var(--muted-foreground); font-size: 11px;">${escapeHtml(cachedNote)}</div>`
        : '') +
      (queryNote
        ? `<div data-hover-query-split style="margin-top: 2px; color: var(--muted-foreground); font-size: 11px;">${escapeHtml(queryNote)}</div>`
        : '') +
      (cache
        ? hoverCacheHTML(cache, color)
        : cacheUnavailable(d)
          ? `<div>${CACHE_STRINGS[locale].hit}: ${CACHE_STRINGS[locale].unavailable}</div>`
          : ''),
    hint: SCATTER_HOVER_HINT[locale],
  });
};
