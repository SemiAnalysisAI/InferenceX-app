'use client';

import { useMemo } from 'react';

import { useThemeColors } from '@/hooks/useThemeColors';
import { track } from '@/lib/analytics/analytics';
import { AIR_COOLED_SYSTEM_PUE, LIQUID_COOLED_RACK_PUE } from '@/lib/power/facility-pue';
import { OTHER_MODULE_POWER_W } from '@/lib/power/power_model/models/advanced/components/bianca/bianca';
import {
  buildLadder,
  exampleGpuWatts,
  LADDER_EXAMPLE_TDP_FRACTION,
  LADDER_HARDWARE,
  LADDER_TARGET_INTERACTIVITY,
  type LadderHardware,
  ladderLabel,
} from '@/lib/powerx/ladder';
import { LADDER_PRESET, pickPoint, viewsInferenceUrl } from '@/lib/powerx/views-api';
import { cn } from '@/lib/shared/utils';

import { hardwareStore } from './hardware-store';
import { PowerLadder } from './power-ladder';
import { Chips, WidgetFrame, type WidgetProps } from '@/components/tutorial/widget-chrome';

import { GrammarLegend, useHydrated, useView } from './widget-chrome';

const HGX_EN = 'HGX chassis of 8; board power from DCGM';
const NVL72_EN = 'NVL72 rack of 72; module power from DCGM per compute tray';
const OAM_EN = 'OAM chassis of 8; package power from the AMD exporter';
const HGX_ZH = '8 卡 HGX 机箱；DCGM 上报的板卡功耗';
const NVL72_ZH = '72 卡 NVL72 机柜；DCGM 按计算托盘上报的模组功耗';
const OAM_ZH = '8 卡 OAM 机箱；AMD exporter 上报的封装功耗';

const HGX_PARTS_EN =
  'two x86 CPUs, 32 DIMMs, eight ConnectX-7 NICs, four PCIe switches, ten NVMe drives, fans and PSU loss';
const HGX_PARTS_ZH =
  '2 颗 x86 CPU、32 条 DIMM、8 块 ConnectX-7 NIC、4 颗 PCIe 交换芯片、10 块 NVMe 盘、风扇和 PSU 损耗';
const AMD_EN =
  'On an AMD OAM chassis the exporter reports package power, a tighter boundary than NVIDIA board power, so the modeled share is a little larger.';
const AMD_ZH =
  'AMD OAM 机箱上 exporter 上报的是封装功耗，边界比 NVIDIA 的板卡功耗更窄，因此建模部分占比略高。';
const amdEn = (dimms: number, nics: string) =>
  `${AMD_EN} Two x86 CPUs, ${dimms} DIMMs, eight ${nics} NICs, four PCIe switches, ten NVMe drives, fans and PSU loss are modeled around it, and PUE ${AIR_COOLED_SYSTEM_PUE} covers air cooling.`;
const amdZh = (dimms: number, nics: string) =>
  `${AMD_ZH}周围的 2 颗 x86 CPU、${dimms} 条 DIMM、8 块 ${nics} NIC、4 颗 PCIe 交换芯片、10 块 NVMe 盘、风扇和 PSU 损耗都由模型估算，风冷按 PUE ${AIR_COOLED_SYSTEM_PUE} 计。`;

const STRINGS = {
  en: {
    hardware: 'Hardware',
    chipTitles: {
      h100: HGX_EN,
      h200: HGX_EN,
      b200: HGX_EN,
      b300: HGX_EN,
      gb200: NVL72_EN,
      gb300: NVL72_EN,
      mi300x: OAM_EN,
      mi325x: OAM_EN,
      mi355x: OAM_EN,
    } satisfies Record<LadderHardware, string>,
    measured: (x: number, concurrency: number, date: string) =>
      `Measured average · ${x.toFixed(0)} tok/s/user · concurrency ${concurrency} · ${date}`,
    measuredTitle: `The validated ${LADDER_PRESET.model} AgentX point nearest ${LADDER_TARGET_INTERACTIVITY} tok/s/user, from the views API`,
    example: `Example input · ${Math.round(LADDER_EXAMPLE_TDP_FRACTION * 100)} % of TDP`,
    exampleTitle:
      'No validated power point is published for this chip yet, so the ladder runs on a stated input',
    loading: 'Loading the measured point…',
    context: {
      h100: `On a Hopper HGX chassis the exporter reports GPU board power. The model adds ${HGX_PARTS_EN} around it, and PUE ${AIR_COOLED_SYSTEM_PUE} covers air cooling.`,
      h200: `H200 sits in the same Hopper HGX chassis as H100, so the model around its measured board is the same: ${HGX_PARTS_EN}, with PUE ${AIR_COOLED_SYSTEM_PUE} for air cooling.`,
      b200: `On a B200 HGX chassis the exporter reports GPU board power. The model adds ${HGX_PARTS_EN} around it, and PUE ${AIR_COOLED_SYSTEM_PUE} covers air cooling.`,
      b300: `On a B300 HGX chassis the exporter reports GPU board power. Its ConnectX-8 NICs sit on the GPU baseboard and there are no chassis PCIe switches; two x86 CPUs, 32 DIMMs, ten NVMe drives, the baseboard NICs, fans and PSU loss are modeled, and PUE ${AIR_COOLED_SYSTEM_PUE} covers air cooling.`,
      gb200: `On NVL72 the GPU module is measured per compute tray. Each Bianca board pairs two GPUs with one Grace CPU and its LPDDR5X; the Grace socket is measured when the window passes the Grace check and modeled otherwise. Each board also carries a fixed ${OTHER_MODULE_POWER_W} W of other module power, the module draw outside the GPU and Grace meters. NVSwitch trays, fans and power shelves are modeled, and PUE ${LIQUID_COOLED_RACK_PUE} covers liquid cooling.`,
      gb300: `GB300 NVL72 is read like GB200: the GPU module measured per compute tray, two GPUs per Grace CPU on each Bianca board, the Grace socket measured when its window passes the Grace check, a fixed ${OTHER_MODULE_POWER_W} W of other module power per board, and NVSwitch trays, fans and power shelves modeled, with PUE ${LIQUID_COOLED_RACK_PUE} for liquid cooling.`,
      mi300x: amdEn(16, 'Broadcom Thor 2'),
      mi325x: amdEn(24, 'Broadcom Thor 2'),
      mi355x: amdEn(24, 'AMD Pollara'),
    } satisfies Record<LadderHardware, string>,
  },
  zh: {
    hardware: '硬件',
    chipTitles: {
      h100: HGX_ZH,
      h200: HGX_ZH,
      b200: HGX_ZH,
      b300: HGX_ZH,
      gb200: NVL72_ZH,
      gb300: NVL72_ZH,
      mi300x: OAM_ZH,
      mi325x: OAM_ZH,
      mi355x: OAM_ZH,
    } satisfies Record<LadderHardware, string>,
    measured: (x: number, concurrency: number, date: string) =>
      `实测平均值 · ${x.toFixed(0)} tok/s/user · 并发 ${concurrency} · ${date}`,
    measuredTitle: `views API 中最接近 ${LADDER_TARGET_INTERACTIVITY} tok/s/user 的 ${LADDER_PRESET.model} AgentX 校验点`,
    example: `示例输入 · TDP 的 ${Math.round(LADDER_EXAMPLE_TDP_FRACTION * 100)} %`,
    exampleTitle: '这颗芯片尚未发布通过校验的功耗数据点，阶梯按给定输入计算',
    loading: '正在加载实测数据点…',
    context: {
      h100: `Hopper HGX 机箱上 exporter 上报的是 GPU 板卡功耗。周围的${HGX_PARTS_ZH}都由模型估算，风冷按 PUE ${AIR_COOLED_SYSTEM_PUE} 计。`,
      h200: `H200 与 H100 使用同一款 Hopper HGX 机箱，实测板卡周围的模型相同：${HGX_PARTS_ZH}，风冷按 PUE ${AIR_COOLED_SYSTEM_PUE} 计。`,
      b200: `B200 HGX 机箱上 exporter 上报的是 GPU 板卡功耗。周围的${HGX_PARTS_ZH}都由模型估算，风冷按 PUE ${AIR_COOLED_SYSTEM_PUE} 计。`,
      b300: `B300 HGX 机箱上 exporter 上报的是 GPU 板卡功耗。ConnectX-8 NIC 位于 GPU 基板上，机箱没有 PCIe 交换芯片；2 颗 x86 CPU、32 条 DIMM、10 块 NVMe 盘、基板 NIC、风扇和 PSU 损耗都由模型估算，风冷按 PUE ${AIR_COOLED_SYSTEM_PUE} 计。`,
      gb200: `NVL72 上按计算托盘实测 GPU 模组功耗。每块 Bianca 板卡搭载 2 颗 GPU、1 颗 Grace CPU 及其 LPDDR5X；窗口通过 Grace 校验时 Grace socket 也是实测值，否则由模型估算。每块板卡另计固定 ${OTHER_MODULE_POWER_W} W 的模组其余功耗，即模组功耗中 GPU 和 Grace 读数都未覆盖的部分。NVSwitch 托盘、风扇和电源架由模型估算，液冷按 PUE ${LIQUID_COOLED_RACK_PUE} 计。`,
      gb300: `GB300 NVL72 的读法与 GB200 相同：按计算托盘实测 GPU 模组功耗，每块 Bianca 板卡上 2 颗 GPU 搭配 1 颗 Grace CPU，窗口通过 Grace 校验时 Grace socket 为实测值，每块板卡另计固定 ${OTHER_MODULE_POWER_W} W 的模组其余功耗；NVSwitch 托盘、风扇和电源架由模型估算，液冷按 PUE ${LIQUID_COOLED_RACK_PUE} 计。`,
      mi300x: amdZh(16, 'Broadcom Thor 2'),
      mi325x: amdZh(24, 'Broadcom Thor 2'),
      mi355x: amdZh(24, 'AMD Pollara'),
    } satisfies Record<LadderHardware, string>,
  },
} as const;

export function LadderWidget({ locale, alt }: WidgetProps) {
  const t = STRINGS[locale];
  const [hardware, setHardware] = hardwareStore.use();
  const view = useView(viewsInferenceUrl('y_measuredAvgPower', LADDER_HARDWARE, LADDER_PRESET));
  const { resolveColor } = useThemeColors({
    highContrast: false,
    activeKeys: [...LADDER_HARDWARE],
  });

  const point =
    view.status === 'ok'
      ? pickPoint(view.data.series, hardware, LADDER_TARGET_INTERACTIVITY)
      : null;
  const gpuWatts = point?.y ?? exampleGpuWatts(hardware);
  const ladder = useMemo(() => buildLadder(hardware, gpuWatts), [hardware, gpuWatts]);
  const hydrated = useHydrated();
  const color = hydrated ? resolveColor(hardware) : 'var(--foreground)';
  const loading = view.status === 'loading';

  return (
    <WidgetFrame scope="powerx" name="ladder" alt={alt}>
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
        <Chips<LadderHardware>
          label={t.hardware}
          size="lg"
          value={hardware}
          onChange={(next) => {
            setHardware(next);
            track('powerx_tutorial_ladder_hardware', { value: next });
          }}
          options={LADDER_HARDWARE.map((key) => ({
            value: key,
            label: ladderLabel(key),
            title: t.chipTitles[key],
          }))}
        />
        {/* The hidden widest readout holds the box, so the measured text lands without a shift. */}
        <p className="grid font-mono text-xs text-muted-foreground">
          <span aria-hidden className="invisible [grid-area:1/1]">
            {t.measured(888, 888, '0000-00-00')}
          </span>
          <span
            className="[grid-area:1/1]"
            title={point ? t.measuredTitle : t.exampleTitle}
            data-testid="powerx-ladder-source"
          >
            {loading
              ? t.loading
              : point
                ? t.measured(point.x, point.concurrency, point.date)
                : t.example}
          </span>
        </p>
      </div>
      {/* While the point loads, the example ladder holds the measured ladder's space unseen. */}
      {ladder && (
        <PowerLadder
          key={loading ? 'placeholder' : 'measured'}
          ladder={ladder}
          color={color}
          locale={locale}
          build={!loading}
          className={cn('mt-5', loading && 'invisible')}
        />
      )}
      <div className="mt-5 flex flex-wrap items-start justify-between gap-x-8 gap-y-3">
        <p
          className="max-w-[64ch] text-sm leading-6 text-muted-foreground"
          data-testid="powerx-ladder-context"
        >
          {t.context[hardware]}
        </p>
        <GrammarLegend locale={locale} color={color} className="shrink-0" />
      </div>
    </WidgetFrame>
  );
}
