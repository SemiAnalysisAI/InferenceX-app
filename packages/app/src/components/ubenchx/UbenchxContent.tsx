'use client';

import * as d3 from 'd3';
import { type ReactNode, useMemo, useState, useSyncExternalStore } from 'react';
import { useTheme } from 'next-themes';
import { isDarkTheme } from '@/lib/themes/themes';
import { generateVendorColors, getVendor } from '@/lib/charts/dynamic-colors';

import ChartLegend, { type LegendSwitchConfig } from '@/components/ui/chart-legend';
import { ChartSection } from '@/components/ui/chart-section';
import { TABLE_HEAD_CELL_STYLE, TABLE_HEAD_ROW_STYLE } from '@/components/ui/control-styles';
import { Heading, HeadingQualifier } from '@/components/ui/heading';
import { LabelWithTooltip } from '@/components/ui/label-with-tooltip';
import { ResultContext, sourceLinkClassName } from '@/components/ui/result-context';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { track } from '@/lib/analytics/analytics';
import { D3Chart } from '@/lib/d3-chart/D3Chart';
import { exportToCsv } from '@/lib/export/csv-export';
import { chartHoverCard } from '@/lib/d3-chart/tooltip-shell';
import { useLocale } from '@/lib/i18n/use-locale';
import type { Locale } from '@/lib/i18n/i18n';
import { useChartChoice } from '@/hooks/useChartChoice';
import { useIsMobileViewport } from '@/hooks/useMediaQuery';
import { useScrollFade } from '@/hooks/useScrollFade';

import { UbenchxHub } from './UbenchxHub';
import { UbenchxDataTable, useUbenchxChartView } from './chart-view';
import { useHighContrastColors } from './use-high-contrast-colors';
import { deviceSpecs } from './device-specs';
import trainium3 from './data/trainium3-bandwidth.json';
import { UBENCHX_GPU_KEYS, UBENCHX_RUNS, type UbenchxRunMetadata } from './ubenchx-data';
import {
  transformUbenchxRun,
  formatBytes,
  sizeAxisTicks,
  type UbenchxDerivedRow,
} from './ubenchx-transform';
import { MethodologyFold } from './MethodologyFold';
import { useSeriesLegend } from './use-series-legend';

const subscribeNoop = () => () => {};

const GPU_COLORS: Record<string, string> = {
  'B300 SXM': 'oklch(0.62 0.15 128)',
  'GB200 NVL72': 'oklch(0.58 0.15 138)',
  'B200 SXM': 'oklch(0.54 0.15 148)',
  'H200 SXM': 'oklch(0.50 0.15 158)',
  'H100 SXM': 'oklch(0.46 0.15 168)',
  MI355X: 'oklch(0.62 0.20 18)',
  MI325X: 'oklch(0.55 0.20 28)',
  MI300X: 'oklch(0.48 0.20 38)',
};

// A display name such as `B300 SXM` starts with its hardware key.
const hardwareKeyOf = (name: string) => name.split(' ')[0];

function ubenchxColors(theme: 'light' | 'dark'): Record<string, string> {
  return {
    ...GPU_COLORS,
    ...generateVendorColors(
      UBENCHX_GPU_KEYS.filter((key) => ['huawei', 'aws'].includes(getVendor(key))),
      theme,
    ),
  };
}

/**
 * Series sampled more finely than a few points per octave draw small markers without an outline,
 * underneath the other series, so several hundred of them do not cover their neighbours.
 */
const DENSE_SERIES_ROWS = 64;

const wholeGbps = (value: number) => Math.round(value).toLocaleString('en-US');

/** The two Trainium3 chip speed bins reported in Methodology. */
const TRAINIUM3_BINS = (() => {
  const { survey, slowBinPlateauGbps } = trainium3.chipVariation;
  const chip = trainium3.series.find((series) => series.unit === 'chip')!;
  const mbu = (value: number) => Math.round((value / chip.peakBandwidthGbps) * 100);
  return {
    chips: survey.chips,
    fastChips: survey.fastBinChips,
    gap: Math.round((1 - slowBinPlateauGbps.chip / chip.plateauGbps) * 100),
    fastGbps: wholeGbps(chip.plateauGbps),
    fastMbu: mbu(chip.plateauGbps),
    slowGbps: wholeGbps(slowBinPlateauGbps.chip),
    slowMbu: mbu(slowBinPlateauGbps.chip),
  };
})();

const STRINGS = {
  en: {
    protocolNote:
      'Huawei uses amortized rotating-buffer graph timing; Trainium3 uses on-device profiler time for an NKI DMA copy; NVIDIA/AMD use Triton copy timing from the host. Small-message latency is not directly comparable.',
    trainiumBins: (b: typeof TRAINIUM3_BINS) =>
      `Trainium3 chips fall into two speed bins about ${b.gap}% apart. Both Trainium3 series come from one chip of the faster bin (${b.fastChips} of ${b.chips} surveyed chips): its full-chip plateau is ${b.fastGbps} GB/s (${b.fastMbu}% MBU), against ${b.slowGbps} GB/s (${b.slowMbu}%) on a slower-bin chip.`,
    latencyTitle: 'Latency vs Message Size',
    latencyY: 'Latency (ms)',
    mbuTitle: 'Memory Bandwidth Utilization (MBU) vs Message Size',
    mbuY: 'MBU (%)',
    bwTitle: 'Bandwidth vs Message Size',
    bwY: 'Bandwidth (TB/s)',
    xAxis: 'Message Size',
    yMetric: 'Y-axis',
    yMetricTooltip:
      'The measurement plotted on the Y-axis, either memory bandwidth utilization, copy bandwidth or latency.',
    peakNote: 'MBU uses each device’s peak bandwidth',
    methodology: 'Methodology',
    methodologyText:
      'NVIDIA/AMD: times b.copy_(a) on float32 tensors using triton.testing.do_bench; bandwidth = 2 * bytes / time (read + write). Power-of-two sizes from 8 B to 16 GiB.',
    huaweiMethodology:
      'Huawei: FP16 rotating source/destination pools of at least 512 MiB each, timed as full rotating-buffer NPU graph replays. Three processes, 360 observations per size; full copied-bit checks before/after each block. Graph time is amortized per copy, not isolated-copy latency. Protocols differ from the GPU curves. No physical HBM-traffic counters were collected. The 8 B–2 KiB points were added on 30 October with CANN 9.2.1 and 4 KiB slot spacing; touched payload may fit in cache. Points from 4 KiB upward retain the original CANN 9.1.0 run.',
    huaweiReference:
      'Huawei MBU uses the 1,638.4 GB/s peak (8 HBM stacks × 256 bits × 6.4 Gbps), which Huawei rounds to 1.6 TB/s.',
    trainiumMethodology:
      'Trainium3: an NKI dma_copy from HBM to HBM with static descriptors on float32 data, at 16 sizes per octave. Time is the on-device execution time of the whole compiled kernel from the neuron-explorer profiler, the median of 14 profiled executions per size for 1 chip and of 6 or 18 for 1 NeuronCore, not host wall-clock time; bandwidth = 2 * bytes / time. 1 chip: four LNC=2 logical cores, one per HBM stack and together all eight NeuronCores, each copy a quarter of the bytes at the same time; the time is the slowest core’s, and sizes whose four runs did not overlap are dropped. 1 NeuronCore: one physical NeuronCore at LNC=1, copying within the HBM stack it shares with one other NeuronCore. Each size is a separate kernel load, and below about 16 MiB the 1 NeuronCore points scatter by up to about 15% around the trend; they are plotted as measured. The profile’s DMA byte counts account for every byte of every copy; copied values are not compared with a reference.',
    trainiumReference:
      'Trainium3 MBU uses Amazon’s figure of 4.9 TB/s per chip for 1 chip and a quarter of it, 1,225 GB/s, for 1 NeuronCore: the peak of the one HBM stack, of four, that the core copies within.',
    amortized: 'Amortized graph copy time',
    deviceTime: 'On-device time',
    sources: 'Sources: ',
    specs: 'Device specifications',
    moreColumns: 'More columns',
    highContrast: 'High Contrast',
    device: 'Device',
    hardware: 'Hardware',
    driver: 'Driver',
    runtime: 'Runtime',
    tooltipSize: 'Size',
    tooltipLatency: 'Latency',
    tooltipBandwidth: 'Bandwidth',
    tooltipMbu: 'MBU',
    tooltipPeak: 'Bandwidth reference',
    withUnit: (label: string, unit: string) => `${label} (${unit})`,
    aria: 'uBenchX device-memory copy bandwidth charts',
  },
  zh: {
    protocolNote:
      'Huawei 使用轮转缓冲区的图执行摊销计时；Trainium3 使用 profiler 记录的 NKI DMA 拷贝设备端执行时间；NVIDIA/AMD 使用主机侧的 Triton 拷贝计时。小消息延迟不能直接比较。',
    trainiumBins: (b: typeof TRAINIUM3_BINS) =>
      `Trainium3 芯片分为快慢两档，带宽相差约 ${b.gap}%。两条 Trainium3 曲线均来自同一颗较快档芯片（抽测的 ${b.chips} 颗中有 ${b.fastChips} 颗属于这一档）：其整颗芯片的带宽平台值为 ${b.fastGbps} GB/s（MBU ${b.fastMbu}%），较慢档芯片为 ${b.slowGbps} GB/s（${b.slowMbu}%）。`,
    latencyTitle: '延迟 vs 消息大小',
    latencyY: '延迟（ms）',
    mbuTitle: '显存带宽利用率（MBU）vs 消息大小',
    mbuY: 'MBU（%）',
    bwTitle: '带宽 vs 消息大小',
    bwY: '带宽（TB/s）',
    xAxis: '消息大小',
    yMetric: 'Y 轴',
    yMetricTooltip: '图表 Y 轴显示的测量值，可选显存带宽利用率、拷贝带宽或延迟。',
    peakNote: 'MBU 按各设备的峰值带宽计算',
    methodology: '测试方法',
    methodologyText:
      'NVIDIA/AMD：使用 triton.testing.do_bench 计时 b.copy_(a)（float32 张量）；带宽 = 2 * bytes / time（读 + 写）。消息大小为 2 的幂次，从 8 B 到 16 GiB。',
    huaweiMethodology:
      'Huawei：源和目标分别使用至少 512 MiB 的 FP16 轮转缓冲池，每次计时覆盖完整缓冲池轮转的一次 NPU 图重放。每个大小在三个进程中共测量 360 次，每个测量块前后逐位校验全部拷贝结果。图执行时间按拷贝次数摊销，不代表单次独立拷贝延迟；与 GPU 曲线的测试协议不同，且未采集物理 HBM 流量计数器。8 B–2 KiB 的数据点于 10 月 30 日使用 CANN 9.2.1 补测，缓冲槽间距为 4 KiB，实际访问的数据可能驻留在缓存中。4 KiB 及以上的数据点仍沿用原 CANN 9.1.0 的测量结果。',
    huaweiReference:
      'Huawei 的 MBU 按峰值带宽 1,638.4 GB/s 计算（8 个 HBM stack × 256 位 × 6.4 Gbps），Huawei 将其取整为 1.6 TB/s。',
    trainiumMethodology:
      'Trainium3：使用 NKI dma_copy 在 HBM 之间拷贝 float32 数据，采用静态描述符，消息大小每翻一倍取 16 个测点。时间取 neuron-explorer profiler 记录的整个编译后 kernel 的设备端执行时间，而非主机侧墙钟时间：整颗芯片每个大小取 14 次 profile 执行的中位数，单个 NeuronCore 取 6 次或 18 次的中位数；带宽 = 2 * bytes / time。整颗芯片：四个 LNC=2 逻辑核心（每个 HBM stack 一个，合计全部八个 NeuronCore）同时各拷贝四分之一的数据，时间取最慢核心的执行时间，四个核心的运行时段没有重叠的大小不计入。单个 NeuronCore：LNC=1 下的一个物理 NeuronCore，在其所在的 HBM stack 内拷贝，该 stack 由它与另一个 NeuronCore 共用。每个大小单独加载一次 kernel，约 16 MiB 以下的单 NeuronCore 数据点围绕整体趋势有最高约 15% 的波动，图中按实测值绘制。profile 中的 DMA 字节数与每次拷贝的数据量完全一致；未将拷贝结果与参考值逐一比对。',
    trainiumReference:
      'Trainium3 的 MBU：整颗芯片按 Amazon 公布的每芯片 4.9 TB/s 计算；单个 NeuronCore 按其四分之一（1,225 GB/s）计算，即该核心所在 HBM stack 的峰值带宽（每颗芯片有四个 HBM stack）。',
    amortized: '摊销后的图拷贝时间',
    deviceTime: '设备端执行时间',
    sources: '数据来源：',
    specs: '设备规格',
    moreColumns: '查看更多列',
    highContrast: '高对比度',
    device: '设备',
    hardware: '硬件',
    driver: '驱动',
    runtime: '运行时',
    tooltipSize: '大小',
    tooltipLatency: '延迟',
    tooltipBandwidth: '带宽',
    tooltipMbu: 'MBU',
    tooltipPeak: '带宽参考值',
    withUnit: (label: string, unit: string) => `${label}（${unit}）`,
    aria: 'uBenchX 显存拷贝带宽图表',
  },
} as const;

type ChartType = 'latency' | 'mbu' | 'bandwidth';

const Y_METRICS: readonly {
  key: ChartType;
  title: 'latencyTitle' | 'mbuTitle' | 'bwTitle';
  label: 'latencyY' | 'mbuY' | 'bwY';
  scale: 'log' | 'linear';
}[] = [
  { key: 'mbu', title: 'mbuTitle', label: 'mbuY', scale: 'linear' },
  { key: 'bandwidth', title: 'bwTitle', label: 'bwY', scale: 'linear' },
  { key: 'latency', title: 'latencyTitle', label: 'latencyY', scale: 'log' },
];

interface ChartPoint extends UbenchxDerivedRow {
  x: number;
  y: number;
  gpuKey: string;
  peakBandwidthGbps: number;
}

function makePoints(
  rows: readonly UbenchxDerivedRow[],
  chart: ChartType,
  gpuKey: string,
  peakBandwidthGbps: number,
): ChartPoint[] {
  return rows.map((row) => ({
    ...row,
    x: row.bytes,
    y:
      chart === 'latency'
        ? row.timeMs
        : chart === 'mbu'
          ? row.mbuPercent
          : row.bandwidthGbps / 1000,
    gpuKey,
    peakBandwidthGbps,
  }));
}

function memBwCsvTable(points: readonly ChartPoint[]) {
  return {
    headers: [
      'device',
      'bytes',
      'size',
      'time_ms',
      'bandwidth_gbps',
      'mbu_pct',
      'peak_bandwidth_gbps',
    ],
    rows: points.map((point) => [
      point.gpuKey,
      point.bytes,
      point.sizeLabel,
      point.timeMs,
      point.bandwidthGbps,
      point.mbuPercent,
      point.peakBandwidthGbps,
    ]),
  };
}

function paddedDomain(values: number[]): [number, number] {
  if (values.length === 0) return [1, 10];
  const min = d3.min(values) ?? 1;
  const max = d3.max(values) ?? 1;
  return min === max ? [min / 2, max * 2] : [min / 1.2, max * 1.2];
}

/** How the time of one row was taken, which differs by protocol. */
function timeLabel(protocol: UbenchxRunMetadata['protocol'], t: (typeof STRINGS)[Locale]): string {
  if (protocol === 'rotating-pool-npu-graph') return t.amortized;
  if (protocol === 'nki-dma-copy-static-device-time') return t.deviceTime;
  return t.tooltipLatency;
}

function formatTooltip(
  point: ChartPoint,
  isPinned: boolean,
  t: (typeof STRINGS)[Locale],
  colors: Record<string, string>,
): string {
  return chartHoverCard(
    {
      title: point.gpuKey,
      subtitle: point.sizeLabel,
      color: colors[point.gpuKey] ?? '#888',
      metrics: [
        {
          value: point.timeMs.toFixed(4),
          label: t.withUnit(timeLabel(UBENCHX_RUNS[point.gpuKey].metadata.protocol, t), 'ms'),
        },
        {
          value: (point.bandwidthGbps / 1000).toFixed(3),
          label: t.withUnit(t.tooltipBandwidth, 'TB/s'),
        },
        { value: `${point.mbuPercent.toFixed(1)}%`, label: t.tooltipMbu },
      ],
      summary: `${t.tooltipPeak} ${Number((point.peakBandwidthGbps / 1000).toPrecision(3))} TB/s`,
    },
    { pinned: isPinned },
  );
}

function UbenchxChart({
  chartId,
  allPoints,
  gpuKeys,
  legend,
  yLabel,
  yScaleType,
  locale,
  percent,
  colors,
  theme,
  caption,
  footer,
  legendSwitches,
}: {
  chartId: string;
  allPoints: ChartPoint[];
  gpuKeys: readonly string[];
  legend: ReturnType<typeof useSeriesLegend>;
  yLabel: string;
  yScaleType: 'log' | 'linear';
  locale: Locale;
  percent: boolean;
  colors: Record<string, string>;
  theme: 'light' | 'dark';
  caption: ReactNode;
  footer: ReactNode;
  legendSwitches: LegendSwitchConfig[];
}) {
  const t = STRINGS[locale];
  const [legendExpanded, setLegendExpanded] = useState(true);
  const { view, toggle } = useUbenchxChartView(chartId, 'mem-bw');
  const { hidden } = legend;
  const visiblePoints = useMemo(
    () => allPoints.filter((p) => !hidden.has(p.gpuKey)),
    [allPoints, hidden],
  );

  const lines = useMemo(() => {
    const result: Record<string, { x: number; y: number }[]> = {};
    for (const key of gpuKeys) {
      const pts = visiblePoints
        .filter((p) => p.gpuKey === key)
        .sort((a, b) => a.x - b.x)
        .map((p) => ({ x: p.x, y: p.y }));
      if (pts.length > 0) result[key] = pts;
    }
    return result;
  }, [visiblePoints, gpuKeys]);

  const xDomain = useMemo<[number, number]>(() => {
    const xs = allPoints.map((p) => p.x);
    return [d3.min(xs) ?? 1, d3.max(xs) ?? 1];
  }, [allPoints]);

  const yDomain = useMemo<[number, number]>(() => {
    const ys = visiblePoints.map((p) => p.y);
    return percent ? [0, Math.max(100, d3.max(ys) ?? 0)] : paddedDomain(ys);
  }, [visiblePoints, percent]);

  const yTickValues = useMemo(() => {
    if (yScaleType !== 'log') return undefined;
    const [lo, hi] = yDomain;
    const ticks: number[] = [];
    for (let e = Math.ceil(Math.log10(lo)); e <= Math.floor(Math.log10(hi)); e++)
      ticks.push(10 ** e);
    return ticks;
  }, [yScaleType, yDomain]);

  const denseKeys = useMemo(() => {
    const rows = new Map<string, number>();
    for (const point of allPoints) rows.set(point.gpuKey, (rows.get(point.gpuKey) ?? 0) + 1);
    return new Set([...rows].filter(([, count]) => count > DENSE_SERIES_ROWS).map(([key]) => key));
  }, [allPoints]);
  const drawnPoints = useMemo(
    () => [
      ...visiblePoints.filter((point) => denseKeys.has(point.gpuKey)),
      ...visiblePoints.filter((point) => !denseKeys.has(point.gpuKey)),
    ],
    [visiblePoints, denseKeys],
  );

  const isMobile = useIsMobileViewport();
  const xTickValues = useMemo(
    () => sizeAxisTicks(...xDomain, isMobile ? 4 : 7),
    [xDomain, isMobile],
  );

  return (
    <ChartSection
      chartId={chartId}
      analyticsPrefix="ubenchx"
      zoomResetEvent={`ubenchx_zoom_reset_${chartId}`}
      setIsLegendExpanded={setLegendExpanded}
      exportFileName={`InferenceX_${chartId}`}
      hideImageExport={view === 'table'}
      leadingControls={toggle}
      onExportCsv={() => {
        const { headers, rows } = memBwCsvTable(visiblePoints);
        exportToCsv(`InferenceX_${chartId}`, headers, rows);
        track('ubenchx_csv_exported', { test: 'mem-bw' });
      }}
    >
      {view === 'table' ? (
        <>
          <figcaption>{caption}</figcaption>
          <div className="mt-3">
            <UbenchxDataTable table={memBwCsvTable(visiblePoints)} testId={`${chartId}-table`} />
          </div>
          <div data-slot="chart-footer">{footer}</div>
        </>
      ) : (
        <D3Chart<ChartPoint>
          chartId={chartId}
          caption={caption}
          footer={footer}
          displayIdentity={theme}
          data={visiblePoints}
          height={440}
          margin={{ top: 24, right: 20, bottom: 62, left: 78 }}
          watermark="logo"
          grabCursor
          xScale={{ type: 'log', domain: xDomain, nice: false }}
          yScale={{
            type: yScaleType,
            domain: yDomain,
            nice: yScaleType === 'linear' && !percent,
          }}
          xAxis={{
            label: t.xAxis,
            tickCount: 8,
            tickValues: xTickValues,
            tickFormat: (value) => formatBytes(Number(value)),
          }}
          yAxis={{
            label: yLabel,
            tickCount: 6,
            tickValues: yTickValues,
            tickFormat: (value) => {
              const v = Number(value);
              if (v === 0) return '0';
              if (v >= 1000) return `${Number((v / 1000).toFixed(v >= 10000 ? 0 : 1))}k`;
              if (v >= 1) return String(Number(v.toFixed(v >= 100 ? 0 : v >= 10 ? 1 : 2)));
              return String(Number(v.toPrecision(2)));
            },
          }}
          layers={[
            {
              type: 'line',
              key: `ubenchx-line-${chartId}`,
              lines,
              config: {
                getColor: (key) => colors[key] ?? '#888',
                strokeWidth: 2.25,
                curve: d3.curveMonotoneX,
              },
            },
            {
              type: 'point',
              key: `ubenchx-points-${chartId}`,
              data: drawnPoints,
              config: {
                getCx: () => 0,
                getCy: () => 0,
                getX: (point) => point.x,
                getY: (point) => point.y,
                getColor: (point) => colors[point.gpuKey] ?? '#888',
                getRadius: (point) => (denseKeys.has(point.gpuKey) ? 1.75 : 3.5),
                stroke: 'var(--background)',
                getStrokeWidth: (point) => (denseKeys.has(point.gpuKey) ? 0 : 1),
                keyFn: (point) => `${point.gpuKey}-${point.bytes}`,
                maxPoints: Infinity,
              },
            },
          ]}
          zoom={{
            enabled: true,
            resetEventName: `ubenchx_zoom_reset_${chartId}`,
          }}
          tooltip={{
            rulerType: 'crosshair',
            getRulerX: (point, scale) => (scale as d3.ScaleLogarithmic<number, number>)(point.x),
            getRulerY: (point, scale) => scale(point.y),
            attachToLayer: 1,
            content: (point, isPinned) => formatTooltip(point, isPinned, STRINGS[locale], colors),
          }}
          legendElement={
            <ChartLegend
              variant="sidebar"
              isLegendExpanded={legendExpanded}
              onExpandedChange={setLegendExpanded}
              legendItems={gpuKeys.map((key) => ({
                name: key,
                label: key,
                color: colors[key] ?? '#888',
                lineDasharray: 'none',
                isActive: !hidden.has(key),
                onClick: legend.select,
              }))}
              onItemRemove={legend.remove}
              onItemHover={legend.onItemHover}
              onItemHoverEnd={legend.onItemHoverEnd}
              switches={legendSwitches}
              reset={{
                id: 'ubenchx-reset-filter',
                disabled: hidden.size === 0,
                onClick: legend.reset,
              }}
            />
          }
        />
      )}
    </ChartSection>
  );
}

const DEVICE_CELL =
  'max-md:sticky max-md:left-0 max-md:z-10 max-md:w-24 max-md:min-w-24 max-md:max-w-24 max-md:bg-card max-md:pr-2 max-md:whitespace-normal max-md:wrap-anywhere max-md:shadow-[inset_-1px_0_var(--border)]';

function DeviceSpecs({ children }: { children: ReactNode }) {
  const t = STRINGS[useLocale()];
  const { ref, fade, onScroll } = useScrollFade<HTMLDivElement>();
  return (
    <div className="relative mt-3">
      <div className="mb-1 flex items-center justify-between gap-2 text-xs md:hidden">
        <span className="font-medium">{t.specs}</span>
        {fade && (
          <span aria-hidden="true" className="text-muted-foreground">
            {t.moreColumns} →
          </span>
        )}
      </div>
      <div
        ref={ref}
        onScroll={onScroll}
        role="region"
        aria-label={t.specs}
        tabIndex={0}
        className="overflow-x-auto focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        data-testid="ubenchx-device-specs"
      >
        {children}
      </div>
      {fade && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute right-0 top-5 bottom-0 w-4 bg-linear-to-l from-card to-transparent md:hidden"
        />
      )}
    </div>
  );
}

export function UbenchxContent() {
  const { resolvedTheme } = useTheme();
  const hydrated = useSyncExternalStore(
    subscribeNoop,
    () => true,
    () => false,
  );
  const theme = hydrated && isDarkTheme(resolvedTheme) ? 'dark' : 'light';
  const [highContrast, setHighContrast] = useChartChoice('u_hc', ['0', '1']);
  const locale = useLocale();
  const t = STRINGS[locale];

  const viewResults = useMemo(
    () =>
      UBENCHX_GPU_KEYS.filter((key) => key in UBENCHX_RUNS).map((key) =>
        transformUbenchxRun(key, UBENCHX_RUNS[key]),
      ),
    [],
  );

  const [metricKey, setMetricKey] = useChartChoice(
    'u_metric',
    Y_METRICS.map((m) => m.key),
  );
  const metric = Y_METRICS.find((m) => m.key === metricKey) ?? Y_METRICS[0];
  const gpuKeys = useMemo(() => viewResults.map((r) => r.gpu), [viewResults]);
  const vendorColors = useMemo(() => ubenchxColors(theme), [theme]);
  const colors =
    useHighContrastColors(highContrast === '1', gpuKeys, theme, hardwareKeyOf) ?? vendorColors;
  const chartId = `ubenchx-${metric.key}`;
  const legend = useSeriesLegend(gpuKeys, chartId);

  const points = useMemo(
    () => viewResults.flatMap((r) => makePoints(r.rows, metric.key, r.gpu, r.peakBandwidthGbps)),
    [viewResults, metric.key],
  );

  const hub = (
    <UbenchxHub
      current="mem-bw"
      chartControls={
        <div className="flex min-w-0 flex-col space-y-1.5">
          <LabelWithTooltip
            htmlFor="ubenchx-metric-select"
            label={t.yMetric}
            tooltip={t.yMetricTooltip}
          />
          <Select
            value={metric.key}
            onValueChange={(value) => {
              setMetricKey(value as ChartType);
              track('ubenchx_metric_changed', { metric: value });
            }}
          >
            <SelectTrigger
              id="ubenchx-metric-select"
              className="w-full"
              data-testid="ubenchx-metric-select"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {Y_METRICS.map((m) => (
                <SelectItem key={m.key} value={m.key}>
                  {t[m.label]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      }
    />
  );

  if (viewResults.length === 0) {
    return (
      <div className="flex flex-col gap-4">
        {hub}
        <p className="text-sm text-muted-foreground">No data available</p>
      </div>
    );
  }

  const sourceUrls = [...new Set(viewResults.map((r) => r.metadata.sourceUrl))];
  const specHeaders = [t.device, t.hardware, t.driver, t.runtime];
  const specRows = deviceSpecs(viewResults);

  return (
    <div className="flex flex-col gap-4" role="group" aria-label={t.aria}>
      {hub}

      <UbenchxChart
        key={metric.key}
        chartId={chartId}
        allPoints={points}
        gpuKeys={gpuKeys}
        legend={legend}
        yLabel={t[metric.label]}
        yScaleType={metric.scale}
        locale={locale}
        percent={metric.key === 'mbu'}
        colors={colors}
        theme={theme}
        legendSwitches={[
          {
            id: 'ubenchx-high-contrast',
            label: t.highContrast,
            checked: highContrast === '1',
            onCheckedChange: (checked) => {
              setHighContrast(checked ? '1' : '0');
              track('ubenchx_high_contrast_toggled', { test: 'mem-bw', enabled: checked });
            },
          },
        ]}
        caption={
          <div className="md:pr-64">
            <Heading as="h2" level="card">
              {t[metric.title]}
              {metric.key === 'mbu' && <HeadingQualifier>{t.peakNote}</HeadingQualifier>}
            </Heading>
          </div>
        }
        footer={
          <div className="mt-3">
            <ResultContext locale={locale} layout="footer" source="SemiAnalysis InferenceX™" />
            <div className="mt-3 max-w-[80ch] space-y-1.5 text-xs leading-5 text-muted-foreground">
              <MethodologyFold title={t.methodology} testId="ubenchx">
                <p>{t.protocolNote}</p>
                <p data-testid="ubenchx-trainium3-bins">{t.trainiumBins(TRAINIUM3_BINS)}</p>
                <p>{t.methodologyText}</p>
                <p>{t.huaweiMethodology}</p>
                <p>{t.huaweiReference}</p>
                <p>{t.trainiumMethodology}</p>
                <p>{t.trainiumReference}</p>
              </MethodologyFold>
            </div>
            <DeviceSpecs>
              <table className="text-left text-xs text-muted-foreground tabular-nums max-md:[&_td]:pl-3">
                <thead>
                  <tr className={TABLE_HEAD_ROW_STYLE}>
                    {specHeaders.map((header, index) => (
                      <th
                        key={header}
                        scope="col"
                        className={`${TABLE_HEAD_CELL_STYLE} py-1.5 pr-6 last:pr-0 ${index === 0 ? DEVICE_CELL : 'max-md:pl-3'}`}
                      >
                        {header}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {specRows.map((row) => (
                    <tr key={row.device} className="border-b border-border/30 last:border-b-0">
                      <th
                        scope="row"
                        className={`py-1.5 pr-6 font-medium whitespace-nowrap text-foreground ${DEVICE_CELL}`}
                      >
                        {row.device}
                      </th>
                      <td className="py-1.5 pr-6 max-md:w-44 max-md:min-w-44 max-md:wrap-anywhere md:whitespace-nowrap">
                        {row.hardware}
                      </td>
                      <td className="py-1.5 pr-6 max-md:w-28 max-md:min-w-28 max-md:wrap-anywhere md:whitespace-nowrap">
                        {row.driver}
                      </td>
                      <td className="py-1.5 max-md:w-36 max-md:min-w-36 max-md:wrap-anywhere md:whitespace-nowrap">
                        {row.runtime}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </DeviceSpecs>
            <p className="mt-3 text-xs text-muted-foreground">
              {t.sources}
              {sourceUrls.map((url, index) => {
                const name = url.slice(url.lastIndexOf('/') + 1);
                return (
                  <span key={url}>
                    {index > 0 && ' · '}
                    <a
                      href={url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className={sourceLinkClassName}
                    >
                      {url.includes('/pull/') ? `PR #${name}` : name}
                    </a>
                  </span>
                );
              })}
            </p>
          </div>
        }
      />
    </div>
  );
}
