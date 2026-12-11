'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';

import { Heading, HeadingQualifier } from '@/components/ui/heading';
import { sourceLinkClassName } from '@/components/ui/result-context';
import { useIsMobileViewport } from '@/hooks/useMediaQuery';
import { localePath } from '@/lib/i18n/i18n';
import { useLocale } from '@/lib/i18n/use-locale';

import { UbenchxHub } from '../../UbenchxHub';
import { formatBytes } from '../../ubenchx-transform';
import { trainium3Chart, trainium3Number, trainium3Table, type Trainium3Row } from '../dataset';
import { trainium3SeriesColor } from '../palette';
import { Trn3Footer } from '../Trn3Footer';
import {
  Trn3LineChart,
  useTrainium3Theme,
  type Trn3Point,
  type Trn3ReferenceLine,
  type Trn3Series,
  type Trn3TooltipContent,
} from '../Trn3LineChart';
import { Trn3Select } from '../Trn3Select';
import { PSUM_SBUF_BANDWIDTH_RESULT } from './result';
import {
  PSUM_METRICS,
  psumCsvTable,
  psumReferences,
  psumSeries,
  type PsumChart,
  type PsumEngine,
  type PsumMetric,
} from './view-model';

const TEST = 'psum-sbuf-bandwidth';

const ALONE: PsumChart = 'each-engine-alone';
const BOTH: PsumChart = 'both-engines';
const COMBINED: PsumChart = 'both-engines-combined';

/**
 * An engine keeps one colour alone and with both engines running, and the two engines' sum is a
 * third entity. The slots are the blue, orange and purple of the upstream figures. The condition
 * is the line style: alone solid with filled markers, both engines at once dashed with open ones.
 */
const ENGINE_SLOT: Record<PsumEngine, number> = { vector: 0, scalar: 1, combined: 6 };
const BOTH_AT_ONCE_DASH = '6 4';

const KIB = 1024;
const MIB = 1024 ** 2;

const one = (value: number) =>
  value.toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const count = (value: number) => value.toLocaleString('en-US');
const percent = (value: number, digits = 1) => `${value.toFixed(digits)}%`;
/** A small change with its sign; a value that rounds to zero carries none. */
const signedPercent = (value: number, digits: number) => {
  const text = value.toFixed(digits);
  if (Number(text) === 0) return `${(0).toFixed(digits)}%`;
  return `${value > 0 ? '+' : ''}${text}%`;
};

/** One value of the shared result, looked up by chart, series and copy size. */
function cell(chart: PsumChart, series: string, bytes: number, column: string): number {
  const row = trainium3Chart(PSUM_SBUF_BANDWIDTH_RESULT, chart)
    .series.find((entry) => entry.key === series)
    ?.rows.find((candidate) => candidate.copy_bytes === bytes);
  const value = row ? trainium3Number(row, column) : null;
  if (value === null) throw new Error(`${TEST}: no ${column} for ${chart}/${series} at ${bytes}`);
  return value;
}

function fit(engine: string, column: string): number {
  const row = trainium3Table(PSUM_SBUF_BANDWIDTH_RESULT, 'per-copy-fit').rows.find(
    (candidate) => candidate.engine === engine,
  );
  const value = row ? trainium3Number(row, column) : null;
  if (value === null) throw new Error(`${TEST}: no ${column} in the ${engine} fit`);
  return value;
}

/** The measured values the notes and the methodology quote, read from the result. */
const QUOTED = {
  engineMax: one(cell(ALONE, 'scalar', 2 * MIB, 'bytes_per_cycle')),
  engineMaxMbu: percent(cell(ALONE, 'scalar', 2 * MIB, 'mbu_pct')),
  engineMaxSize: formatBytes(2 * MIB),
  combinedMax: one(cell(COMBINED, 'combined', MIB, 'bytes_per_cycle')),
  combinedMaxMbu: percent(cell(COMBINED, 'combined', MIB, 'mbu_pct')),
  combinedMaxSize: formatBytes(MIB),
  scalarSmall: one(cell(ALONE, 'scalar', 32 * KIB, 'bytes_per_cycle')),
  vectorSmall: one(cell(ALONE, 'vector', 32 * KIB, 'bytes_per_cycle')),
  smallSize: formatBytes(32 * KIB),
  scalarFixedCycles: one(fit('scalar', 'fixed_cycles')),
  vectorFixedCycles: one(fit('vector', 'fixed_cycles')),
  scalarFixedNs: one(fit('scalar', 'fixed_ns')),
  vectorFixedNs: one(fit('vector', 'fixed_ns')),
  scalarStreaming: one(fit('scalar', 'streaming_bytes_per_cycle')),
  vectorStreaming: one(fit('vector', 'streaming_bytes_per_cycle')),
  largestChange: signedPercent(cell(BOTH, 'scalar', 256 * KIB, 'change_from_alone_pct'), 2),
  largestChangeSize: formatBytes(256 * KIB),
  overlapSmall: percent(cell(COMBINED, 'combined', 32 * KIB, 'window_overlap_pct')),
  overlapLarge: percent(cell(COMBINED, 'combined', MIB, 'window_overlap_pct')),
  windowSmall: one(cell(COMBINED, 'combined', 32 * KIB, 'window_bytes_per_cycle')),
  windowLarge: one(cell(COMBINED, 'combined', MIB, 'window_bytes_per_cycle')),
} as const;

type Quoted = typeof QUOTED;

const STRINGS = {
  en: {
    aria: 'Trainium3 PSUM to SBUF bandwidth chart: VectorE and ScalarE tensor_copy in cycle units',
    metric: 'Y-axis',
    metricTooltip:
      'PSUM bytes read per cycle of the 1.2 GHz engine clock; memory bandwidth utilization (MBU), that rate as a percentage of the model ceiling (512 bytes per cycle for one engine, 1,024 for both); or the cycles one copy takes. Time per copy belongs to one engine, so the two engines’ sum is not drawn on that axis.',
    metrics: {
      bytes_per_cycle: 'Bytes per cycle',
      mbu_pct: 'Memory bandwidth utilization (MBU)',
      copy_time_cycles: 'Cycles per copy',
    },
    titles: {
      bytes_per_cycle: 'PSUM to SBUF bandwidth by engine',
      mbu_pct: 'PSUM to SBUF memory bandwidth utilization (MBU) by engine',
      copy_time_cycles: 'PSUM to SBUF time per copy by engine',
    },
    subtitle:
      'trn3.48xlarge, Trainium3 silicon revision v2 · Neuron SDK 2.33, NKI 0.7 · fp32, 1 NeuronCore, LNC=1 · cycles of the 1.2 GHz engine clock · alone 2026-11-05, both engines at once 2026-11-06',
    xLabel: 'Copy message size (per engine)',
    yLabels: {
      bytes_per_cycle: 'PSUM bytes read per cycle',
      mbu_pct: 'Memory bandwidth utilization (MBU, %)',
      copy_time_cycles: 'Cycles per copy',
    },
    engines: { scalar: 'ScalarE', vector: 'VectorE', combined: 'ScalarE + VectorE' },
    conditions: {
      'each-engine-alone': 'alone',
      'both-engines': 'both at once',
      'both-engines-combined': 'both at once',
    },
    legend: (engine: string, condition: string) => `${engine} (${condition})`,
    references: {
      engine_ceiling: (ceiling: string) => `Model ceiling, one engine: ${ceiling} B/cycle`,
      both_engines_ceiling: (ceiling: string) => `Model ceiling, both engines: ${ceiling} B/cycle`,
    },
    mbuReference: '100% MBU: the model ceiling',
    perCopy: {
      'each-engine-alone': (size: string) => `${size} per copy`,
      'both-engines': (size: string) => `${size} per copy`,
      'both-engines-combined': (size: string) => `${size} per copy, per engine`,
    },
    rate: (value: string) => `${value} B/cycle`,
    cycles: (value: string) => `${value} cycles`,
    gbps: (value: string) => `${value} GB/s`,
    nanoseconds: (value: string) => `${value} ns`,
    rateLabel: 'PSUM bytes read per cycle',
    combinedRateLabel: 'Both engines, rates added',
    mbuOf: (ceiling: string) => `MBU (of ${ceiling} B/cycle)`,
    gbpsLabel: 'Equivalent at 1.2 GHz',
    copyTimeLabel: 'Per copy',
    overheadLabel: (ceiling: string) => `Above streaming at ${ceiling} B/cycle`,
    deviceTimeLabel: 'On-device time per copy',
    aloneLabel: 'Same engine alone',
    changeLabel: 'Change with both running',
    windowRateLabel: 'All bytes over the combined window',
    overlapLabel: 'Overlap of the two busy windows',
    summary: (fdim: string, partition: string, copies: string, traces: string, spread: string) =>
      `${fdim} fp32 per partition (${partition}) · burst of ${copies} copies · median of ${traces} profiled executions, spread ${spread}`,
    instructions: 'Scroll to zoom, drag to pan, click a point to pin its values',
    notes: {
      definition:
        'PSUM bytes read per engine clock cycle while VectorE or ScalarE copies fp32 tiles from PSUM to SBUF in one back-to-back burst. Cycles are on-device profiler time multiplied by the engines’ 1.2 GHz clock, a configured value from the profiler metadata and not a live clock measurement. ',
      hbmLink: 'HBM bandwidth',
      hbmAfter: ' is a different path, DMA between HBM and SBUF, and stays in GB/s.',
      series: (q: Quoted) =>
        `Solid lines with filled markers are one engine copying alone. Dashed lines with open markers are both engines copying at once: each engine’s own rate, and the two rates added (ScalarE + VectorE). With both engines running each engine keeps its single-engine rate, so the dashed per-engine lines lie on the solid ones; the largest change is ScalarE at ${q.largestChangeSize}: ${q.largestChange}. Click a legend entry to hide or show its series.`,
      reference: {
        bytes_per_cycle: (q: Quoted) =>
          `The dotted lines are model ceilings, not measurements: one fp32 (4 bytes) per partition per cycle on 128 partitions is 512 bytes per cycle for one engine, and 1,024 for both engines. No measured point reaches them: the highest are ${q.engineMax} bytes per cycle for one engine (ScalarE alone at ${q.engineMaxSize}) and ${q.combinedMax} for both (${q.combinedMaxSize} per engine).`,
        mbu_pct: (q: Quoted) =>
          `MBU is each series’ rate as a percentage of its own model ceiling, which is not a measurement: one fp32 (4 bytes) per partition per cycle on 128 partitions is 512 bytes per cycle for one engine, and 1,024 for the two engines’ sum. The dotted line marks 100%. No measured point reaches it: the highest are ${q.engineMaxMbu} for one engine (ScalarE alone at ${q.engineMaxSize}) and ${q.combinedMaxMbu} for both (${q.combinedMaxSize} per engine).`,
        copy_time_cycles: (q: Quoted) =>
          `A copy takes its bytes at 512 per cycle plus a fixed cost of about ${q.scalarFixedCycles} cycles on ScalarE and ${q.vectorFixedCycles} on VectorE. The fixed cost is the intercept of a fit; see Methodology. Time per copy belongs to one engine, so the two engines’ sum is not drawn on this axis.`,
      },
      combined:
        'ScalarE + VectorE is the sum of the two engines’ rates measured in the same run, each over its own busy window. It is computed on this page; upstream publishes no script for it. The both-engines sweep stops at 1 MiB per engine: the engines read different PSUM tiles, and two 2 MiB tiles do not fit in the 2 MiB of PSUM.',
    },
    methodology: (q: Quoted) => [
      'Each point is an NKI kernel that issues one burst of 1,024 back-to-back tensor_copy instructions per engine. Each copy moves one fp32 tile of 128 partitions from PSUM, the buffer TensorE writes its results to, into SBUF. The message size is the bytes of one copy: 128 partitions × 4 bytes × the fp32 elements per partition, from 32 KiB to 2 MiB, which is all of PSUM. PSUM holds constants written by memset, not matmul output, and the kernels run no matmul.',
      'The rate is the PSUM bytes read divided by the time from the first copy’s start to the last copy’s end, read from the Neuron profiler’s per-instruction trace on the device. No host timing is involved. The profiler reports nanoseconds: dividing bytes per nanosecond by the 1.2 GHz clock of VectorE and ScalarE gives bytes per cycle, and multiplying nanoseconds per copy by it gives cycles per copy. The upstream plot scripts use the same constant.',
      `Each engine alone (5 November 2026) is the median of 6 profiled executions: 2 sweep repeats, each profiling executions 4, 8 and 12 of 12. Both engines at once (6 November 2026) is one kernel that alternates VectorE and ScalarE copies in program order, 1,024 each, reading different PSUM tiles and writing separate SBUF rings. Each engine’s rate is its own bytes over its own busy window, and each point is the median of 3 profiled executions. Executions of one point agree within 0.003%. With both engines running, each engine keeps its single-engine rate; the largest change is ScalarE at ${q.largestChangeSize}: ${q.largestChange}.`,
      `The ceiling is one fp32 per partition per cycle: 128 partitions × 4 bytes = 512 bytes per cycle per engine, or 614.4 GB/s at 1.2 GHz. Memory bandwidth utilization (MBU) is a rate as a percentage of that ceiling, or of 1,024 bytes per cycle for the two engines’ sum. At ${q.smallSize}, ScalarE reads ${q.scalarSmall} bytes per cycle and VectorE ${q.vectorSmall}. A straight-line fit of time per copy against copy size, over the seven single-engine sizes, gives a streaming rate of ${q.scalarStreaming} bytes per cycle on ScalarE and ${q.vectorStreaming} on VectorE, plus a fixed cost per copy of ${q.scalarFixedCycles} cycles (${q.scalarFixedNs} ns) on ScalarE and ${q.vectorFixedCycles} cycles (${q.vectorFixedNs} ns) on VectorE. That fixed cost is why small copies fall short of the ceiling. It is the intercept of a fit, not a directly timed quantity. The upstream README rounds it to about 8 and 15 cycles; the SemiAnalysis Trainium3 article quotes about 8 and 16.`,
      `The combined series adds the two engines’ rates from the same executions. ScalarE finishes its 1,024 copies before VectorE, so the two busy windows overlap by ${q.overlapSmall} at ${q.smallSize} and ${q.overlapLarge} at ${q.combinedMaxSize}. All bytes of both engines over the combined window therefore come to less: ${q.windowSmall} and ${q.windowLarge} bytes per cycle at those two sizes. The upstream README quotes that second definition, and each point’s tooltip shows it.`,
      'Measured on NeuronCore 0 of one trn3.48xlarge with revision-v2 silicon at LNC=1, fp32 to fp32 only. GpSimd cannot access PSUM. The copied data is not checked against a reference; every trace used holds every copy of its burst. Power, temperature and throttle state, and the exact driver, compiler, runtime and profiler builds, were not recorded.',
    ],
    csvNote:
      'Trainium3 PSUM to SBUF bandwidth: each engine alone, both engines at once, and their sum',
  },
  zh: {
    aria: 'Trainium3 PSUM 到 SBUF 带宽图表：VectorE 与 ScalarE 的 tensor_copy，以时钟周期为单位',
    metric: 'Y 轴',
    // zh pending: the English text in this block is a placeholder until the final translation pass.
    metricTooltip:
      'PSUM bytes read per cycle of the 1.2 GHz engine clock; memory bandwidth utilization (MBU), that rate as a percentage of the model ceiling (512 bytes per cycle for one engine, 1,024 for both); or the cycles one copy takes. Time per copy belongs to one engine, so the two engines’ sum is not drawn on that axis.',
    metrics: {
      bytes_per_cycle: '每周期字节数',
      mbu_pct: 'Memory bandwidth utilization (MBU)',
      copy_time_cycles: '每次拷贝的周期数',
    },
    titles: {
      bytes_per_cycle: 'PSUM to SBUF bandwidth by engine',
      mbu_pct: 'PSUM to SBUF memory bandwidth utilization (MBU) by engine',
      copy_time_cycles: 'PSUM to SBUF time per copy by engine',
    },
    subtitle:
      'trn3.48xlarge, Trainium3 silicon revision v2 · Neuron SDK 2.33, NKI 0.7 · fp32, 1 NeuronCore, LNC=1 · cycles of the 1.2 GHz engine clock · alone 2026-11-05, both engines at once 2026-11-06',
    xLabel: 'Copy message size (per engine)',
    yLabels: {
      bytes_per_cycle: '每周期读取的 PSUM 字节数',
      mbu_pct: 'Memory bandwidth utilization (MBU, %)',
      copy_time_cycles: '每次拷贝的周期数',
    },
    engines: { scalar: 'ScalarE', vector: 'VectorE', combined: 'ScalarE + VectorE' },
    conditions: {
      'each-engine-alone': 'alone',
      'both-engines': 'both at once',
      'both-engines-combined': 'both at once',
    },
    legend: (engine: string, condition: string) => `${engine} (${condition})`,
    references: {
      engine_ceiling: (ceiling: string) => `Model ceiling, one engine: ${ceiling} B/cycle`,
      both_engines_ceiling: (ceiling: string) => `Model ceiling, both engines: ${ceiling} B/cycle`,
    },
    mbuReference: '100% MBU: the model ceiling',
    perCopy: {
      'each-engine-alone': (size: string) => `每次拷贝 ${size}`,
      'both-engines': (size: string) => `每次拷贝 ${size}`,
      'both-engines-combined': (size: string) => `每个引擎每次拷贝 ${size}`,
    },
    rate: (value: string) => `${value} B/cycle`,
    cycles: (value: string) => `${value} 个周期`,
    gbps: (value: string) => `${value} GB/s`,
    nanoseconds: (value: string) => `${value} ns`,
    rateLabel: '每周期读取的 PSUM 字节数',
    combinedRateLabel: '两个引擎的速率之和',
    mbuOf: (ceiling: string) => `MBU (of ${ceiling} B/cycle)`,
    gbpsLabel: '按 1.2 GHz 折算',
    copyTimeLabel: '每次拷贝',
    overheadLabel: (ceiling: string) => `超出按 ${ceiling} B/cycle 传输所需的部分`,
    deviceTimeLabel: '设备端单次拷贝耗时',
    aloneLabel: '同一引擎单独运行',
    changeLabel: '两个引擎同时运行时的变化',
    windowRateLabel: '全部字节除以合并窗口时长',
    overlapLabel: '两个工作窗口的重叠比例',
    summary: (fdim: string, partition: string, copies: string, traces: string, spread: string) =>
      `每个 partition ${fdim} 个 fp32（${partition}）· 一次突发传输 ${copies} 次拷贝 · ${traces} 次被采样执行的中位数，波动 ${spread}`,
    instructions: '滚动缩放，拖动平移，点击数据点可固定其数值',
    notes: {
      definition:
        'VectorE 或 ScalarE 在一次连续的突发传输中把 fp32 tile 从 PSUM 拷贝到 SBUF 时，每个引擎时钟周期读取的 PSUM 字节数。周期数由设备端 profiler 记录的时间乘以引擎的 1.2 GHz 时钟得到；该频率是 profiler 元数据中的配置值，并非实测的时钟频率。',
      hbmLink: 'HBM 带宽',
      hbmAfter: '视图测量的是另一条路径，即 HBM 与 SBUF 之间的 DMA，仍以 GB/s 表示。',
      series: (q: Quoted) =>
        `Solid lines with filled markers are one engine copying alone. Dashed lines with open markers are both engines copying at once: each engine’s own rate, and the two rates added (ScalarE + VectorE). With both engines running each engine keeps its single-engine rate, so the dashed per-engine lines lie on the solid ones; the largest change is ScalarE at ${q.largestChangeSize}: ${q.largestChange}. Click a legend entry to hide or show its series.`,
      reference: {
        bytes_per_cycle: (q: Quoted) =>
          `The dotted lines are model ceilings, not measurements: one fp32 (4 bytes) per partition per cycle on 128 partitions is 512 bytes per cycle for one engine, and 1,024 for both engines. No measured point reaches them: the highest are ${q.engineMax} bytes per cycle for one engine (ScalarE alone at ${q.engineMaxSize}) and ${q.combinedMax} for both (${q.combinedMaxSize} per engine).`,
        mbu_pct: (q: Quoted) =>
          `MBU is each series’ rate as a percentage of its own model ceiling, which is not a measurement: one fp32 (4 bytes) per partition per cycle on 128 partitions is 512 bytes per cycle for one engine, and 1,024 for the two engines’ sum. The dotted line marks 100%. No measured point reaches it: the highest are ${q.engineMaxMbu} for one engine (ScalarE alone at ${q.engineMaxSize}) and ${q.combinedMaxMbu} for both (${q.combinedMaxSize} per engine).`,
        copy_time_cycles: (q: Quoted) =>
          `A copy takes its bytes at 512 per cycle plus a fixed cost of about ${q.scalarFixedCycles} cycles on ScalarE and ${q.vectorFixedCycles} on VectorE. The fixed cost is the intercept of a fit; see Methodology. Time per copy belongs to one engine, so the two engines’ sum is not drawn on this axis.`,
      },
      combined:
        '合计曲线是同一次运行中两个引擎的速率之和，每个引擎按各自的工作窗口计算。该数值由本页面计算得出，上游没有发布对应的脚本。两个引擎同时运行的扫描止于每个引擎 1 MiB：两个引擎读取不同的 PSUM tile，而 PSUM 总共只有 2 MiB，放不下两个 2 MiB 的 tile。',
    },
    methodology: (q: Quoted) => [
      '每个数据点对应一个 NKI kernel，它让每个引擎连续发出 1,024 条 tensor_copy 指令，构成一次突发传输。每条指令把一个含 128 个 partition 的 fp32 tile 从 PSUM（TensorE 写入结果的缓冲区）拷贝到 SBUF。消息大小指单次拷贝的字节数：128 个 partition × 4 字节 × 每个 partition 的 fp32 元素数，范围为 32 KiB 至 2 MiB，后者即整个 PSUM。PSUM 中是 memset 写入的常量，而不是 matmul 的输出，这些 kernel 也不执行 matmul。',
      '速率等于读取的 PSUM 字节数，除以第一次拷贝开始到最后一次拷贝结束之间的时间，时间取自 Neuron profiler 在设备上记录的逐指令 trace，全程不使用主机侧计时。profiler 以纳秒计时：每纳秒字节数除以 VectorE 和 ScalarE 的 1.2 GHz 时钟得到每周期字节数，每次拷贝的纳秒数乘以该时钟得到每次拷贝的周期数。上游绘图脚本使用同一常量。',
      `各引擎单独运行（2026 年 11 月 5 日）取 6 次被采样执行的中位数：扫描重复 2 遍，每遍采样 12 次执行中的第 4、8、12 次。两个引擎同时运行（2026 年 11 月 6 日）由一个 kernel 完成：它按程序顺序交替发出 VectorE 和 ScalarE 的拷贝，各 1,024 次，两者读取不同的 PSUM tile，并各自写入一组循环使用的 SBUF tile。每个引擎的速率等于它自己的字节数除以它自己的工作窗口，每个数据点取 3 次被采样执行的中位数。同一数据点的各次执行相差不超过 0.003%。两个引擎同时运行时，每个引擎都保持单独运行时的速率；变化最大的是 ${q.largestChangeSize} 下的 ScalarE：${q.largestChange}。`,
      `上限按每个 partition 每周期传输一个 fp32 计算：128 个 partition × 4 字节 = 每个引擎每周期 512 字节，按 1.2 GHz 折算为 614.4 GB/s。在 ${q.smallSize} 下，ScalarE 每周期读取 ${q.scalarSmall} 字节，VectorE 为 ${q.vectorSmall} 字节。对单引擎的七个消息大小，用直线拟合单次拷贝耗时与拷贝大小的关系，得到的持续传输速率为 ScalarE 每周期 ${q.scalarStreaming} 字节、VectorE 每周期 ${q.vectorStreaming} 字节，每次拷贝另有固定开销：ScalarE 为 ${q.scalarFixedCycles} 个周期（${q.scalarFixedNs} ns），VectorE 为 ${q.vectorFixedCycles} 个周期（${q.vectorFixedNs} ns）。小消息达不到上限，原因就在这项固定开销。它是拟合直线的截距，并非直接计时得到。上游 README 将其取整为约 8 和 15 个周期，SemiAnalysis 的 Trainium3 文章给出的数字约为 8 和 16 个周期。`,
      `合计曲线把同一批执行中两个引擎的速率相加。ScalarE 先于 VectorE 完成它的 1,024 次拷贝，因此两个工作窗口在 ${q.smallSize} 下重叠 ${q.overlapSmall}，在 ${q.combinedMaxSize} 下重叠 ${q.overlapLarge}。两个引擎的全部字节除以合并窗口，得到的数值因此更低：这两个大小下分别为每周期 ${q.windowSmall} 和 ${q.windowLarge} 字节。上游 README 引用的是后一种算法，每个数据点的提示框中也列出了该值。`,
      '测量在一台 trn3.48xlarge（硅片修订版 v2）的 NeuronCore 0 上完成，LNC=1，仅覆盖 fp32 到 fp32。GpSimd 无法访问 PSUM。拷贝后的数据没有与参考值比对；所用的每条 trace 都完整记录了突发传输中的全部拷贝。功耗、温度和降频状态，以及驱动、编译器、运行时和 profiler 的确切版本均未记录。',
    ],
    csvNote:
      'Trainium3 PSUM to SBUF bandwidth: each engine alone, both engines at once, and their sum',
  },
} as const;

export function PsumSbufBandwidthContent() {
  const locale = useLocale();
  const t = STRINGS[locale];
  const theme = useTrainium3Theme();
  const [metric, setMetric] = useState<PsumMetric>('bytes_per_cycle');

  const model = useMemo(() => psumSeries(PSUM_SBUF_BANDWIDTH_RESULT, metric), [metric]);
  const modelByKey = useMemo(() => new Map(model.map((entry) => [entry.key, entry])), [model]);

  const series = useMemo<Trn3Series[]>(
    () =>
      model.map((entry) => ({
        key: entry.key,
        label: t.legend(t.engines[entry.engine], t.conditions[entry.chart]),
        color: trainium3SeriesColor(ENGINE_SLOT[entry.engine], theme),
        dash: entry.chart === ALONE ? undefined : BOTH_AT_ONCE_DASH,
        marker: entry.chart === ALONE ? undefined : 'open',
        points: entry.points,
      })),
    [model, theme, t],
  );

  const references = useMemo<Trn3ReferenceLine[]>(
    () =>
      psumReferences(PSUM_SBUF_BANDWIDTH_RESULT, metric).map((reference) => ({
        key: reference.key,
        value: reference.value,
        label:
          reference.key === 'engine_ceiling' || reference.key === 'both_engines_ceiling'
            ? t.references[reference.key](count(reference.value))
            : t.mbuReference,
        // The series reach their ceilings at the right, so the labels sit at the left.
        labelAnchor: 'start',
        series: reference.series,
      })),
    [metric, t],
  );

  // One x tick per measured size. On a phone the labels of neighbouring sizes run into each
  // other, so every second size is labelled, counted from the largest so the sweep's end keeps its
  // label.
  const phone = useIsMobileViewport();
  const sizeTicks = useMemo(() => {
    const sizes = [...new Set(model.flatMap((entry) => entry.points.map((point) => point.x)))];
    sizes.sort((a, b) => a - b);
    return phone ? sizes.filter((_, index) => (sizes.length - 1 - index) % 2 === 0) : sizes;
  }, [model, phone]);

  const summary = (row: Trainium3Row) =>
    t.summary(
      count(trainium3Number(row, 'fdim')!),
      formatBytes(trainium3Number(row, 'partition_bytes')!),
      count(trainium3Number(row, 'copies')!),
      count(trainium3Number(row, 'traces')!),
      percent(trainium3Number(row, 'trace_spread_pct')!, 3),
    );

  const tooltip = (point: Trn3Point, entry: Trn3Series): Trn3TooltipContent => {
    const { row } = point;
    const number = (column: string) => trainium3Number(row, column)!;
    const { chart, engine } = modelByKey.get(entry.key)!;
    // The ceiling the series is measured against: one engine's, or both engines' for their sum.
    const ceiling = count(
      trainium3Chart(PSUM_SBUF_BANDWIDTH_RESULT, chart).references.find(
        (reference) => reference.metric === 'bytes_per_cycle',
      )!.value,
    );
    const head = {
      title: t.perCopy[chart](formatBytes(point.x)),
      subtitle: `${t.engines[engine]} · ${t.conditions[chart]}`,
      summary: summary(row),
    };
    const rate = {
      label: chart === COMBINED ? t.combinedRateLabel : t.rateLabel,
      value: t.rate(one(number('bytes_per_cycle'))),
    };
    const mbu = { label: t.mbuOf(ceiling), value: percent(number('mbu_pct')) };
    // The plotted quantity leads.
    const lead = metric === 'mbu_pct' ? [mbu, rate] : [rate, mbu];
    const equivalent = { label: t.gbpsLabel, value: t.gbps(one(number('bandwidth_gbps'))) };
    if (chart === COMBINED)
      return {
        ...head,
        metrics: [
          ...lead,
          { label: t.engines.scalar, value: t.rate(one(number('scalar_bytes_per_cycle'))) },
          { label: t.engines.vector, value: t.rate(one(number('vector_bytes_per_cycle'))) },
          equivalent,
          { label: t.windowRateLabel, value: t.rate(one(number('window_bytes_per_cycle'))) },
          { label: t.overlapLabel, value: percent(number('window_overlap_pct')) },
        ],
      };
    const time = [
      { label: t.copyTimeLabel, value: t.cycles(one(number('copy_time_cycles'))) },
      { label: t.overheadLabel(ceiling), value: t.cycles(one(number('overhead_cycles'))) },
      { label: t.deviceTimeLabel, value: t.nanoseconds(one(number('copy_time_ns'))) },
    ];
    const against =
      chart === BOTH
        ? [
            { label: t.aloneLabel, value: t.rate(one(number('alone_bytes_per_cycle'))) },
            { label: t.changeLabel, value: signedPercent(number('change_from_alone_pct'), 3) },
          ]
        : [];
    return {
      ...head,
      metrics:
        metric === 'copy_time_cycles'
          ? [...time, ...lead, equivalent, ...against]
          : [...lead, equivalent, ...against, ...time],
    };
  };

  return (
    <div className="flex flex-col gap-4" role="group" aria-label={t.aria}>
      <UbenchxHub
        hardware="trainium3"
        current={TEST}
        chartControls={
          <Trn3Select
            id="trainium3-psum-metric"
            label={t.metric}
            tooltip={t.metricTooltip}
            value={metric}
            options={PSUM_METRICS.map((value) => ({ value, label: t.metrics[value] }))}
            onChange={setMetric}
            test={TEST}
            control="metric"
          />
        }
      />

      <Trn3LineChart
        key={metric}
        chartId="trainium3-psum-sbuf-bandwidth"
        test={TEST}
        series={series}
        x={{ label: t.xLabel, scale: 'log', tickValues: sizeTicks, tickFormat: formatBytes }}
        y={
          metric === 'copy_time_cycles'
            ? { label: t.yLabels[metric], scale: 'log', tickFormat: count }
            : { label: t.yLabels[metric], scale: 'linear', tickFormat: count }
        }
        references={references}
        tooltip={tooltip}
        instructions={t.instructions}
        csv={() => ({
          ...psumCsvTable(PSUM_SBUF_BANDWIDTH_RESULT),
          notes: [
            t.csvNote,
            ...PSUM_SBUF_BANDWIDTH_RESULT.metadata.sources.map((source) => source.url),
          ],
        })}
        caption={
          <div className="md:pr-24">
            <Heading as="h2" level="card">
              {t.titles[metric]}
              <HeadingQualifier>{t.subtitle}</HeadingQualifier>
            </Heading>
          </div>
        }
        footer={
          <Trn3Footer
            result={PSUM_SBUF_BANDWIDTH_RESULT}
            notes={[
              <>
                {t.notes.definition}
                <Link
                  href={localePath('/ubx/trainium3/hbm-bandwidth', locale)}
                  className={sourceLinkClassName}
                >
                  {t.notes.hbmLink}
                </Link>
                {t.notes.hbmAfter}
              </>,
              t.notes.series(QUOTED),
              t.notes.reference[metric](QUOTED),
              // The sum of the two engines is not drawn as time per copy.
              ...(metric === 'copy_time_cycles' ? [] : [t.notes.combined]),
            ]}
            methodology={t.methodology(QUOTED)}
          />
        }
      />
    </div>
  );
}
