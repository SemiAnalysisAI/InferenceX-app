'use client';

import { ChevronRight } from 'lucide-react';
import { InfoHelp } from '@/components/ui/option-info';
import { useIsCoarsePointer } from '@/hooks/useMediaQuery';
import { track } from '@/lib/analytics/analytics';
import { getPrecisionLabel, type Precision } from '@/lib/catalog/data-mappings';
import { useLocale } from '@/lib/i18n/use-locale';
import { cn } from '@/lib/shared/utils';
import { speedVs, type StageOption } from './clip-stage';
import {
  cellPopulation,
  comparePoints,
  type ComparisonLimit,
  type ComparisonPopulation,
  type PointComparison,
} from './comparison';
import { layoutLabel } from './deployment';
import { engineLabel } from './engines';
import { compareLower, cost as dollars, reading, type Comparison } from './format';
import type { VideoPoint } from './metrics';
import { lossyLabel, optimizationsOf } from './optimizations';
import { precisionTag, type ResultCell } from './results';
import type { ResultsClip, ResultsClipSide } from './results-clips';
import { settingsDiff, type SettingId, type SettingValue } from './settings';
import { SideDot, type StageClip } from './VideoClipStage';

/** Why reference PSNR alone cannot judge a clip; the quality explainer says it too. */
export const PIXELS_DIFFER = {
  en: 'Different engines and parallel layouts produce different pixels from the same prompt and seed',
  zh: '不同引擎或并行配置即使使用相同的 prompt 和 seed，生成的像素也会不同',
} as const;

/** "29% cheaper than H100", "2.09× the energy of H100": a cost or an energy against the pair's. */
const versusEn = (c: Comparison, name: string, noun: string, less: string, more: string) =>
  c.direction === 'same'
    ? `Same ${noun} as ${name}`
    : c.times
      ? c.direction === 'better'
        ? `${c.times}× ${less} than ${name}`
        : `${c.times}× the ${noun} of ${name}`
      : `${c.percent}% ${c.direction === 'better' ? less : more} than ${name}`;

/** "比 H100 低 29%": Chinese gives a saving as a percentage however large, a multiple only for an excess. */
const versusZh = (c: Comparison, name: string) =>
  c.direction === 'same'
    ? `与 ${name} 相同`
    : c.direction === 'better'
      ? `比 ${name} 低 ${c.percent}%`
      : c.times
        ? `为 ${name} 的 ${c.times} 倍`
        : `比 ${name} 高 ${c.percent}%`;

const STRINGS = {
  en: {
    pair: (a: string, b: string) => `${a} against ${b}`,
    against: 'against',
    unofficial: 'Unofficial run',
    official: (name: string) => `${name} official`,
    notMeasured: 'Not measured yet',
    diagnosticMetric: 'Not provided for this diagnostic.',
    speed: (name: string) => `Speed vs ${name}`,
    speedLossless: 'Speed vs lossless',
    speedRatio: {
      faster: (x: string) => `${x}× faster`,
      slower: (x: string) => `${x}× slower`,
      same: () => 'Same speed',
    },
    p50Pair: (a: string, b: string) => `p50 ${a} s vs ${b} s`,
    speedHelp: 'Ratio of the two cells’ median latency per clip.',
    scaling: (percent: number, from: number, to: number, a: string, b: string) =>
      `${percent}% scaling efficiency, ${from} → ${to} GPUs · ${a} vs ${b} GPU-s per clip`,
    totalTime: {
      faster: (x: string) => `By total time: ${x}× faster`,
      slower: (x: string) => `By total time: ${x}× slower`,
      same: () => 'By total time: same speed',
    },
    clipCounts: (
      valid: number,
      scheduled: number,
      failed: number | null,
      classes: string[],
      notStarted: number | null,
    ) =>
      [
        `${valid} of ${scheduled} valid clips`,
        failed ? `${failed} failed${classes.length > 0 ? ` (${classes.join(', ')})` : ''}` : '',
        notStarted ? `${notStarted} not started` : '',
      ]
        .filter(Boolean)
        .join(', '),
    eachSide: (counts: string) => `${counts} on each side`,
    countsUnrecorded: 'Valid clip count not recorded',
    failureClass: {
      timeout: (n: number) => `${n} timeout`,
      oom: (n: number) => `${n} out of memory`,
      engine: (n: number) => `${n} engine error`,
      transport: (n: number) => `${n} transport error`,
      other: (n: number) => `${n} other`,
    },
    concurrency: (n: number) => `concurrency ${n}`,
    notValid: (name: string | null) => (name === null ? 'Not valid' : `Not valid (${name})`),
    notValidItem: (id: string, seed: number | null, outcome: string, seconds: string | null) =>
      `${id}${seed === null ? '' : ` (seed ${seed})`}: ${outcome}${seconds === null ? '' : `, ${seconds} s`}`,
    // Between sides and between conditions, whose names already hold " · ".
    separator: '; ',
    colon: ': ',
    limits: {
      workload: 'Different workloads: no ratio is formed',
      runs: (days: number | null, dates: string[]) =>
        `Measured in different runs${days === null ? '' : days === 0 ? ', on the same day' : `, ${days} ${days === 1 ? 'day' : 'days'} apart`}${dates.length > 0 ? ` (${dates.join(', ')})` : ''}`,
      precision_unrecorded: (name: string) => `Precision not recorded for ${name}`,
      layout_unrecorded: (name: string) => `Server layout not recorded for ${name}`,
      power_invalid: (name: string) => `No valid power measurement for ${name}`,
    },
    differs: 'What differs between the two deployments',
    setting: 'Setting',
    sameOnBoth: 'Same on both',
    notRecorded: 'Not recorded',
    unset: 'Not set (engine default)',
    on: 'On',
    off: 'Off',
    none: 'None',
    settings: {
      gpus: 'GPUs serving one request',
      allocated_gpus: 'GPUs allocated to the job',
      tensor_parallel: 'Tensor parallel (TP)',
      sequence_parallel: 'Sequence parallel (Ulysses)',
      cfg_parallel: 'CFG parallel',
      ring: 'Ring',
      vae_patch_parallel: 'VAE patch parallel',
      vae_tiling: 'VAE tiling',
      engine: 'Engine',
      image: 'Engine image',
      image_digest: 'Image digest',
      runtime_revision: 'Runtime revision',
      weight_precision: 'Weight precision (recipe label)',
      quantization: 'Quantization flag',
      compute_precision: 'Compute precision',
      text_encoder_precision: 'Text-encoder precision',
      vae_precision: 'VAE precision',
      attention_backend: 'Attention backend',
      optimizations: 'Declared optimizations',
      torch_compile: 'Torch compile',
      cpu_offload: 'CPU offload',
      run: 'Run',
      measured: 'Measured',
      source_commit: 'Source commit',
      cluster: 'Cluster',
      hosts: 'Host',
      client_build: 'Client build',
    },
    wall: 'Wall time (this prompt)',
    psnr: 'PSNR vs reference',
    paired: 'Paired scores',
    planned: 'Planned',
    pairedScores: 'PSNR · SSIM · LPIPS vs lossless',
    pairedPending:
      'Scoring against the same engine’s lossless output is planned; no scorer computes it yet.',
    energy: 'Mean energy per clip',
    cost: '$ per clip',
    costHelp: (
      perSecond: string | null,
      allocated: string | null,
      allocatedPerSecond: string | null,
    ) =>
      `Modelled TCO per valid clip on the participating GPUs, from the selected tier and the recorded GPU count${perSecond === null ? '' : `: ${perSecond} per video-second`}. On the allocated GPUs: ${allocated === null ? 'not measured yet' : `${allocated} per clip${allocatedPerSecond === null ? '' : `, ${allocatedPerSecond} per video-second`}`}. The cost spreads the whole measurement wall time over the valid clips, so time spent on failed requests is included.`,
    versus: {
      cost: (c: Comparison, name: string) => versusEn(c, name, 'cost', 'cheaper', 'pricier'),
      energy: (c: Comparison, name: string) =>
        versusEn(c, name, 'energy', 'less energy', 'more energy'),
    },
    exactMatch: 'Exact match',
    incompatibleShort: 'Incompatible pair',
    incompatible: 'Paired media are incompatible; PSNR is unavailable.',
    psnrMeasured: (frames: number) =>
      `Higher is closer to the reference. Decoded RGB24 · all ${frames} frames · full-stream MSE. Descriptive cross-engine comparison; no quality pass/fail threshold. ${PIXELS_DIFFER.en}, so a low value alone does not indicate a defect.`,
    energyNote:
      'Mean GPU-board energy per valid clip in the selected measurement cell; not a per-clip energy trace.',
    psnrNote: 'No sealed paired PSNR result is available for this clip.',
    unscored: {
      invalid_candidate: 'Invalid clip',
      checksum_mismatch: 'Checksum mismatch',
      no_reference: 'No reference',
      settings_mismatch: 'Settings differ',
      unreadable: 'Unreadable artifact',
    },
    unscoredNote: {
      invalid_candidate: () =>
        'The quality scorer did not compare this clip because it is not a valid measured output.',
      checksum_mismatch: () =>
        'The quality scorer did not compare this clip because its bytes do not match the recorded SHA256.',
      no_reference: () =>
        'The quality scorer did not compare this clip because the reference set has no clip for this case.',
      settings_mismatch: (fields: string[]) =>
        `The quality scorer did not compare this clip because its settings differ from the reference${fields.length > 0 ? `: ${fields.join(', ')}` : ''}.`,
      unreadable: () =>
        'The quality scorer could not read this artifact, so none of its clips were compared.',
    },
  },
  zh: {
    pair: (a: string, b: string) => `${a} 对比 ${b}`,
    against: '对比',
    unofficial: '非官方运行',
    official: (name: string) => `${name} 官方运行`,
    notMeasured: '尚未测量',
    diagnosticMetric: '此次重跑未提供该指标。',
    speed: (name: string) => `速度（相对 ${name}）`,
    speedLossless: '速度（相对无损对照）',
    speedRatio: {
      faster: (x: string) => `加速 ${x}×`,
      slower: (x: string) => `耗时为其 ${x} 倍`,
      same: () => '速度相同',
    },
    p50Pair: (a: string, b: string) => `p50 ${a} s 对比 ${b} s`,
    speedHelp: '两个测量单元单条视频中位延迟之比。',
    scaling: (percent: number, from: number, to: number, a: string, b: string) =>
      `扩展效率 ${percent}%（${from} → ${to} 张 GPU）· 每条视频 ${a} 对比 ${b} GPU-s`,
    totalTime: {
      faster: (x: string) => `按总耗时计：加速 ${x}×`,
      slower: (x: string) => `按总耗时计：耗时为其 ${x} 倍`,
      same: () => '按总耗时计：速度相同',
    },
    clipCounts: (
      valid: number,
      scheduled: number,
      failed: number | null,
      classes: string[],
      notStarted: number | null,
    ) =>
      [
        `${scheduled} 条视频中 ${valid} 条有效`,
        failed ? `${failed} 条失败${classes.length > 0 ? `（${classes.join('、')}）` : ''}` : '',
        notStarted ? `${notStarted} 条未开始` : '',
      ]
        .filter(Boolean)
        .join('，'),
    eachSide: (counts: string) => `两侧均为 ${counts}`,
    countsUnrecorded: '未记录有效视频数',
    failureClass: {
      timeout: (n: number) => `超时 ${n} 条`,
      oom: (n: number) => `显存不足 ${n} 条`,
      engine: (n: number) => `引擎错误 ${n} 条`,
      transport: (n: number) => `传输错误 ${n} 条`,
      other: (n: number) => `其他 ${n} 条`,
    },
    concurrency: (n: number) => `并发 ${n}`,
    notValid: (name: string | null) => (name === null ? '无效请求' : `无效请求（${name}）`),
    notValidItem: (id: string, seed: number | null, outcome: string, seconds: string | null) =>
      `${id}${seed === null ? '' : `（seed ${seed}）`}：${outcome}${seconds === null ? '' : `，${seconds} s`}`,
    separator: '；',
    colon: '：',
    limits: {
      workload: '工作负载不同，不计算比值',
      runs: (days: number | null, dates: string[]) =>
        `两侧来自不同运行${days === null ? '' : days === 0 ? '，测量于同一天' : `，相隔 ${days} 天`}${dates.length > 0 ? `（${dates.join('、')}）` : ''}`,
      precision_unrecorded: (name: string) => `${name} 未记录精度`,
      layout_unrecorded: (name: string) => `${name} 未记录服务器布局`,
      power_invalid: (name: string) => `${name} 没有有效的功耗测量`,
    },
    differs: '两个部署的配置差异',
    setting: '配置项',
    sameOnBoth: '两侧相同',
    notRecorded: '未记录',
    unset: '未设置（引擎默认值）',
    on: '开启',
    off: '关闭',
    none: '无',
    settings: {
      gpus: '处理单个请求的 GPU 数',
      allocated_gpus: '作业分配的 GPU 数',
      tensor_parallel: 'Tensor parallel（TP）',
      sequence_parallel: 'Sequence parallel（Ulysses）',
      cfg_parallel: 'CFG parallel',
      ring: 'Ring',
      vae_patch_parallel: 'VAE patch parallel',
      vae_tiling: 'VAE tiling',
      engine: '引擎',
      image: '引擎镜像',
      image_digest: '镜像 digest',
      runtime_revision: 'Runtime 版本',
      weight_precision: '权重精度（测试配置标注）',
      quantization: '量化参数',
      compute_precision: '计算精度',
      text_encoder_precision: 'Text encoder 精度',
      vae_precision: 'VAE 精度',
      attention_backend: 'Attention backend',
      optimizations: '声明的优化',
      torch_compile: 'Torch compile',
      cpu_offload: 'CPU offload',
      run: '运行',
      measured: '测量日期',
      source_commit: '源码 commit',
      cluster: '集群',
      hosts: '主机',
      client_build: '客户端构建',
    },
    wall: '出片时间（当前 prompt）',
    psnr: '相对参考的 PSNR',
    paired: '配对评分',
    planned: '计划中',
    pairedScores: '相对无损对照的 PSNR · SSIM · LPIPS',
    pairedPending: '以同一引擎无损输出为基准的质量评分仍在计划中，目前还没有评分器计算。',
    energy: '每条视频平均能耗',
    cost: '每条视频成本',
    costHelp: (
      perSecond: string | null,
      allocated: string | null,
      allocatedPerSecond: string | null,
    ) =>
      `按所选成本档位和记录的 GPU 数量估算的参与 GPU 每条有效视频 TCO${perSecond === null ? '' : `，折合每视频秒 ${perSecond}`}。按分配 GPU 估算：${allocated === null ? '尚未测量' : `每条视频 ${allocated}${allocatedPerSecond === null ? '' : `，每视频秒 ${allocatedPerSecond}`}`}。成本按整个测量时段的总耗时摊到有效视频上，因此失败请求占用的时间也计入。`,
    // The cell's label names the quantity, so both metrics share one wording.
    versus: { cost: versusZh, energy: versusZh },
    exactMatch: '完全一致',
    incompatibleShort: '配对不兼容',
    incompatible: '配对媒体不兼容，无法提供 PSNR。',
    psnrMeasured: (frames: number) =>
      `数值越高越接近参考视频。解码后 RGB24 · 全部 ${frames} 帧 · 全流 MSE。仅作跨引擎数值对比，不设质量合格阈值。${PIXELS_DIFFER.zh}，因此仅凭 PSNR 偏低不能说明输出有问题。`,
    energyNote: '所选测量单元每条有效视频的平均 GPU 板卡能耗，不是单条视频的能耗轨迹。',
    psnrNote: '此视频尚无已封存的配对 PSNR 结果。',
    unscored: {
      invalid_candidate: '无效视频',
      checksum_mismatch: '校验和不符',
      no_reference: '无参考视频',
      settings_mismatch: '配置不一致',
      unreadable: '产物无法读取',
    },
    unscoredNote: {
      invalid_candidate: () => '该视频不是有效的测量输出，质量评分器未作比较。',
      checksum_mismatch: () => '该视频文件的 SHA256 与记录值不符，质量评分器未作比较。',
      no_reference: () => '参考集中没有该用例的视频，质量评分器未作比较。',
      settings_mismatch: (fields: string[]) =>
        `该视频的配置与参考不一致${fields.length > 0 ? `（${fields.join('、')}）` : ''}，质量评分器未作比较。`,
      unreadable: () => '质量评分器无法读取该产物，因此其中的视频均未比较。',
    },
  },
};

type Strings = (typeof STRINGS)['en'] | (typeof STRINGS)['zh'];

export interface ReadoutSide {
  /** "B200", "Diffusers reference", or "B200 lossless" for a twin, whose pill says lossless apart. */
  name: string;
  /** The side's stage pill: its color and unofficial tag. */
  pill: StageClip;
  /** Null for the Diffusers reference and for a missing lossless twin. */
  point: VideoPoint | null;
  /** The side's clip of the shown prompt; undefined while its media read is in flight. */
  clip: ResultsClip | null | undefined;
  cost?: ResultCell['cost'];
  /** "B200 · 4 GPU · FP8", which tells two deployments of one hardware apart. */
  label?: string;
  /** The side's published read, for its settings and request records; undefined while in flight. */
  side?: ResultsClipSide | null;
}

/** Per-side metrics: each reads one side, so a pair shows the subject's value and its pair's. */
type SideMetric = 'wall' | 'psnr' | 'energy' | 'cost';
/** `paired` stands for the PSNR, SSIM and LPIPS against the lossless twin that no scorer computes yet. */
type Metric = 'speed' | 'paired' | SideMetric;

/**
 * What each pair reads out, in order, one row of at most five cells. A pair against another
 * config leads with speed; quality comes next, then latency and cost as in the board, then energy.
 */
const ROWS: Record<StageOption['kind'], readonly Metric[]> = {
  reference: ['psnr', 'wall', 'cost', 'energy'],
  deployment: ['speed', 'psnr', 'wall', 'cost', 'energy'],
  twin: ['speed', 'paired', 'psnr', 'cost', 'energy'],
};

const PENDING = '…';

interface Reading {
  value: string;
  help?: string;
  /** A line under the value that is not about the pair. */
  sub?: string;
  /** Further lines under `sub`: how the deployment scales, and the speed by total time. */
  notes?: string[];
}

interface SideRead {
  /** The matched-noise rerun carries only its PSNR; every other value is not its own. */
  rerunHasIt?: true;
  read: (side: ReadoutSide, s: Strings) => Reading;
}

/**
 * The number behind a lower-is-better value, so its cell can say how the subject stands against
 * its pair. Wall time and PSNR have none: one prompt's times are never divided, and the readout
 * forms no cross-GPU quality score.
 */
const AMOUNTS = {
  cost: ({ cost }: ReadoutSide) => cost?.participating?.perVideo,
  energy: ({ point }: ReadoutSide) => point?.energyKj,
};
const compared = (metric: SideMetric): metric is keyof typeof AMOUNTS => metric in AMOUNTS;

const SIDE_METRICS: Record<SideMetric, SideRead> = {
  wall: {
    read: ({ clip }, s) => {
      if (clip === undefined) return { value: PENDING };
      const seconds = reading(clip?.record.seconds);
      return { value: seconds === null ? s.notMeasured : `${seconds} s` };
    },
  },
  psnr: {
    rerunHasIt: true,
    read: ({ clip }, s) => {
      if (clip === undefined) return { value: PENDING };
      const quality = clip?.quality;
      if (quality) {
        const psnr = reading(quality.psnrDb);
        return {
          value:
            quality.status === 'identical'
              ? s.exactMatch
              : quality.status === 'incompatible'
                ? s.incompatibleShort
                : psnr === null
                  ? s.notMeasured
                  : `${psnr} dB`,
          help:
            quality.status === 'incompatible'
              ? s.incompatible
              : s.psnrMeasured(quality.totalFrames),
        };
      }
      if (clip?.unscored)
        return {
          value: s.unscored[clip.unscored.reason],
          help: s.unscoredNote[clip.unscored.reason](clip.unscored.fields),
        };
      return { value: s.notMeasured, help: s.psnrNote };
    },
  },
  energy: {
    read: ({ point }, s) => {
      const kj = reading(point?.energyKj);
      return { value: kj === null ? s.notMeasured : `${kj} kJ`, help: s.energyNote };
    },
  },
  // The chart's basis is the participating GPUs; per video-second and the allocated basis sit in the help.
  cost: {
    read: ({ cost }, s) => ({
      value: dollars(cost?.participating?.perVideo) ?? s.notMeasured,
      help: s.costHelp(
        dollars(cost?.participating?.perVideoSecond),
        dollars(cost?.allocated?.perVideo),
        dollars(cost?.allocated?.perVideoSecond),
      ),
    }),
  },
};

/** One side's value of a per-side metric. */
function readSide(metric: SideMetric, side: ReadoutSide, diagnostic: boolean, s: Strings): Reading {
  // A missing twin has no cell, so none of its values will ever arrive.
  if (side.point === null) return { value: '—' };
  const { rerunHasIt, read } = SIDE_METRICS[metric];
  if (diagnostic && !rerunHasIt)
    return { value: '—', help: s.diagnosticMetric, sub: s.diagnosticMetric };
  return read(side, s);
}

interface Cell extends Reading {
  metric: Metric;
  label: string;
  /** The pair's line, after its color dot: how the subject stands against it, then its own value. */
  pair?: { words?: string; value: string };
  /** The lossy pair's headline trade, tinted; its value turns green only when the subject is faster. */
  lead?: { faster: boolean };
}

function cell(
  metric: Metric,
  kind: StageOption['kind'],
  a: ReadoutSide,
  b: ReadoutSide,
  diagnostic: boolean,
  s: Strings,
  comparison: PointComparison | null,
): Cell {
  // Two workloads are never read against each other.
  const comparable = comparison?.comparable !== false;
  if (metric === 'speed') {
    // Both pairs compare cell p50s, the deployment medians the chart plots; wall time is per prompt.
    const label = kind === 'twin' ? s.speedLossless : s.speed(b.name);
    if (diagnostic) return { metric, label, value: '—', sub: s.diagnosticMetric };
    const speed = comparable ? speedVs(a.point?.p50 ?? null, b.point?.p50 ?? null) : null;
    // No ratio is coming without both p50s, so this is a dash, not "Not measured yet".
    if (speed === null) return { metric, label, value: '—' };
    const subject = reading(a.point?.p50);
    const pair = reading(b.point?.p50);
    const notes: string[] = [];
    const used = comparison && {
      a: reading(comparison.gpuSecondsPerClip.candidate),
      b: reading(comparison.gpuSecondsPerClip.baseline),
    };
    if (
      comparison?.scalingEfficiency &&
      used?.a &&
      used.b &&
      a.point?.participating &&
      b.point?.participating
    )
      notes.push(
        s.scaling(
          Math.round(comparison.scalingEfficiency * 100),
          b.point.participating,
          a.point.participating,
          used.a,
          used.b,
        ),
      );
    // Total time over valid clips is what the cost is built from, so a different ratio is said.
    const byTotal = comparison?.limits.some((limit) => limit.kind === 'median_mean_disagree')
      ? speedVs(1, comparison.meanSpeedup)
      : null;
    if (byTotal) notes.push(s.totalTime[byTotal.direction](byTotal.times));
    return {
      metric,
      label,
      value: s.speedRatio[speed.direction](speed.times),
      sub: subject !== null && pair !== null ? s.p50Pair(subject, pair) : undefined,
      notes,
      help: s.speedHelp,
      lead: kind === 'twin' ? { faster: speed.direction === 'faster' } : undefined,
    };
  }
  if (metric === 'paired')
    // Paired scores need the lossless twin; without one they will never be measured.
    return b.point === null
      ? { metric, label: s.paired, value: '—' }
      : {
          metric,
          label: s.paired,
          value: s.planned,
          sub: s.pairedScores,
          help: s.pairedPending,
        };
  const own = { metric, label: s[metric], ...readSide(metric, a, diagnostic, s) };
  if (kind === 'reference') return own;
  const theirs = readSide(metric, b, diagnostic, s).value;
  // The rerun's cost and energy are not its own, so nothing is compared.
  const versus =
    compared(metric) && !diagnostic && comparable
      ? compareLower(AMOUNTS[metric](a), AMOUNTS[metric](b))
      : null;
  const words = versus && compared(metric) ? s.versus[metric](versus, b.name) : null;
  return { ...own, pair: words ? { words, value: theirs } : { value: `${b.name} ${theirs}` } };
}

/** The pill's name, the side's layout, precision and lossy optimizations, and its unofficial tag. */
function PairSide({
  side,
  diagnostic,
  locale,
}: {
  side: ReadoutSide;
  diagnostic: boolean;
  locale: 'en' | 'zh';
}) {
  const s = STRINGS[locale];
  const { pill, point } = side;
  // The matched-noise rerun has its own GPU count, which only the pill knows.
  const meta =
    point && !diagnostic
      ? [layoutLabel(point, locale), precisionTag(point), lossyLabel(optimizationsOf(point))]
          .filter(Boolean)
          .join(' · ')
      : pill.meta;
  return (
    <span
      className="inline-flex min-w-0 flex-wrap items-center gap-x-1.5"
      data-readout-side={pill.id}
    >
      <SideDot color={pill.color} />
      <b className="font-medium">{side.name}</b>
      {meta && <span className="text-muted-foreground">{meta}</span>}
      {pill.unofficial && (
        <span
          className="rounded border px-1 text-2xs"
          style={pill.color ? { borderColor: pill.color } : undefined}
        >
          {s.unofficial}
        </span>
      )}
    </span>
  );
}

/** "20 of 20 valid clips", or "18 of 20 valid clips, 2 failed (1 timeout), 1 not started". */
function clipCounts(p: ComparisonPopulation, s: Strings): string {
  if (p.valid === null || p.scheduled === null) return s.countsUnrecorded;
  const classes = Object.entries(p.failures ?? {})
    .filter(([, n]) => n > 0)
    .map(([key, n]) => s.failureClass[key as keyof typeof s.failureClass](n));
  return s.clipCounts(p.valid, p.scheduled, p.failed, classes, p.notStarted);
}

/** The sample population behind the readout: one phrase when both sides ran the same complete set. */
function populationLine(a: ReadoutSide, b: ReadoutSide | null, s: Strings): string | null {
  if (!a.point) return null;
  const own = cellPopulation({ point: a.point });
  const load = (point: VideoPoint) =>
    point.concurrency === null ? '' : ` · ${s.concurrency(point.concurrency)}`;
  if (!b?.point) return `${clipCounts(own, s)}${load(a.point)}`;
  const pair = cellPopulation({ point: b.point });
  const sameLoad = a.point.concurrency === b.point.concurrency;
  if (
    sameLoad &&
    own.valid !== null &&
    own.valid === own.scheduled &&
    pair.valid === own.valid &&
    pair.scheduled === own.scheduled
  )
    return `${s.eachSide(clipCounts(own, s))}${load(a.point)}`;
  const sides = [
    { side: a, point: a.point, counts: own },
    { side: b, point: b.point, counts: pair },
  ].map(
    ({ side, point, counts }) =>
      `${side.label ?? side.name}${s.colon}${clipCounts(counts, s)}${sameLoad ? '' : load(point)}`,
  );
  return `${sides.join(s.separator)}${sameLoad ? load(a.point) : ''}`;
}

/** "Not valid: drum-taps-s37 (seed 37): timed_out, 300 s" for each measured request without a valid clip. */
function notValidLine(side: ReadoutSide, named: boolean, s: Strings): string | null {
  const items = (side.side?.records ?? [])
    .filter((record) => !(record.status === 'succeeded' && record.valid === true))
    .map((record) =>
      s.notValidItem(
        record.caseId ?? record.slotId,
        record.seed,
        record.outcome ?? record.status,
        reading(record.seconds ?? record.attemptSeconds),
      ),
    );
  if (items.length === 0) return null;
  return `${s.notValid(named ? (side.label ?? side.name) : null)}${s.colon}${items.join(s.separator)}`;
}

/** The conditions that limit the pair, in words; the population line already says an incomplete side. */
function limitWords(
  limit: ComparisonLimit,
  names: Record<'baseline' | 'candidate', string>,
  locale: 'en' | 'zh',
): string | null {
  const s = STRINGS[locale];
  if (limit.kind === 'incomplete' || limit.kind === 'median_mean_disagree') return null;
  if (limit.kind !== 'runs') return s.limits[limit.kind](names[limit.side]);
  const dates = [limit.baseline.date, limit.candidate.date].filter((d) => d !== null).toSorted();
  const year = new Set(dates.map((date) => date.slice(0, 4))).size > 1;
  return s.limits.runs(
    limit.daysApart,
    [...new Set(dates)].map((date) =>
      new Date(date).toLocaleDateString(locale === 'zh' ? 'zh-CN' : 'en-US', {
        month: 'short',
        day: 'numeric',
        timeZone: 'UTC',
        ...(year ? { year: 'numeric' } : {}),
      }),
    ),
  );
}

/** Commits, digests and builds read by their first 12 characters; the full value is the title. */
const HASHES: readonly SettingId[] = [
  'image_digest',
  'runtime_revision',
  'source_commit',
  'client_build',
];

function SettingText({ id, value, s }: { id: SettingId; value: SettingValue; s: Strings }) {
  if (value.state !== 'recorded') return value.state === 'unset' ? s.unset : s.notRecorded;
  const recorded = value.value;
  if (typeof recorded === 'boolean') return recorded ? s.on : s.off;
  if (typeof recorded === 'object') return recorded.length > 0 ? recorded.join(', ') : s.none;
  const full = String(recorded);
  if (HASHES.includes(id))
    return <span title={full}>{full.replace(/^sha256:/u, '').slice(0, 12)}</span>;
  if (id === 'engine') return engineLabel(full);
  // The quantization flag names a precision ("fp8"), which reads as the precision above it does.
  return id === 'weight_precision' || id === 'quantization'
    ? getPrecisionLabel(full as Precision)
    : full;
}

/** The settings that differ between the two published cells, then what matches and what neither records. */
function SettingsDiff({ a, b, s }: { a: ReadoutSide; b: ReadoutSide; s: Strings }) {
  // Nothing until both sides' artifacts are read.
  if (!a.side?.settings || !b.side?.settings) return null;
  const diff = settingsDiff(b.side.settings, a.side.settings);
  return (
    <details
      data-testid="video-results-settings-diff"
      className="group/settings text-xs"
      open={diff.changed.length > 0}
    >
      <summary
        className="flex w-fit cursor-pointer list-none items-center gap-1.5 text-muted-foreground hover:text-foreground [&::-webkit-details-marker]:hidden"
        tabIndex={0}
        onClick={(event) =>
          track('video_results_settings_diff_toggled', {
            enabled: !event.currentTarget.parentElement?.hasAttribute('open'),
          })
        }
      >
        <ChevronRight
          aria-hidden="true"
          className="size-3.5 transition-transform group-open/settings:rotate-90"
        />
        {s.differs}
      </summary>
      {diff.changed.length > 0 && (
        <table className="mt-3 w-auto max-w-full text-left">
          <thead className="text-muted-foreground">
            <tr>
              <th className="pr-6 font-medium">{s.setting}</th>
              <th className="pr-6 font-medium">{b.label ?? b.name}</th>
              <th className="font-medium">{a.label ?? a.name}</th>
            </tr>
          </thead>
          <tbody>
            {diff.changed.map(({ id, baseline, candidate }) => (
              <tr key={id} data-setting={id} className="border-t align-top">
                <td className="pr-6 text-muted-foreground">{s.settings[id]}</td>
                <td className="pr-6 break-words">
                  <SettingText id={id} value={baseline} s={s} />
                </td>
                <td className="break-words">
                  <SettingText id={id} value={candidate} s={s} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {diff.same.length > 0 && (
        <p className="mt-3 break-words text-muted-foreground" data-settings="same">
          {s.sameOnBoth}
          {s.colon}
          {diff.same.map(({ id, value }, index) => (
            <span key={id}>
              {index > 0 && ' · '}
              {s.settings[id]}
              {/* A full-width closing bracket already carries its own space. */}
              {s.settings[id].endsWith('）') ? '' : ' '}
              <SettingText id={id} value={value} s={s} />
            </span>
          ))}
        </p>
      )}
      {diff.unrecorded.length > 0 && (
        <p className="mt-2 break-words text-muted-foreground" data-settings="unrecorded">
          {s.notRecorded}
          {s.colon}
          {diff.unrecorded.map((id) => s.settings[id]).join(' · ')}
        </p>
      )}
    </details>
  );
}

/** The readout's element id, which the detail page's PSNR link lands on in the phone layout. */
export const READOUT_ID = 'comparison-readout';

export interface VideoClipReadoutProps {
  kind: StageOption['kind'];
  a: ReadoutSide;
  /** Its pair: the reference, another deployment (the baseline), or the lossless twin. */
  b: ReadoutSide;
  /** The matched-noise rerun carries PSNR only; the cell's time, energy and cost are not its own. */
  diagnostic: boolean;
}

export default function VideoClipReadout({ kind, a, b: pair, diagnostic }: VideoClipReadoutProps) {
  const locale = useLocale();
  const s = STRINGS[locale];
  const touch = useIsCoarsePointer();
  // An unofficial run against its own GPU's official lead would otherwise read "B200 against B200".
  const official =
    a.pill.unofficial && !pair.pill.unofficial && pair.name === a.name
      ? { ...pair, name: s.official(pair.name) }
      : pair;
  // Two deployments of one GPU would both read "B200" in a cell, so there the pair goes by its identity.
  const b =
    kind === 'deployment' && official.name === a.name && pair.label
      ? { ...official, name: pair.label }
      : official;
  const deployments = kind === 'deployment' && !diagnostic && a.point && pair.point;
  const comparison = deployments
    ? comparePoints({ point: pair.point!, cost: pair.cost }, { point: a.point!, cost: a.cost })
    : null;
  const cells = ROWS[kind].map((metric) => cell(metric, kind, a, b, diagnostic, s, comparison));
  const names = { candidate: a.label ?? a.name, baseline: pair.label ?? pair.name };
  const limits = comparison
    ? [
        ...(comparison.comparable ? [] : [s.limits.workload]),
        ...comparison.limits.flatMap((limit) => limitWords(limit, names, locale) ?? []),
      ]
    : [];
  const population = diagnostic ? null : populationLine(a, deployments ? pair : null, s);
  const notValid = diagnostic
    ? []
    : [a, ...(deployments ? [pair] : [])].flatMap(
        (side) => notValidLine(side, Boolean(deployments), s) ?? [],
      );
  return (
    <section
      id={READOUT_ID}
      data-testid="video-results-readout"
      data-pair={kind}
      aria-label={s.pair(a.name, b.name)}
      aria-live="polite"
      className="scroll-mt-24 space-y-2 text-xs"
    >
      <p
        data-testid="video-results-readout-pair"
        className="flex flex-wrap items-center gap-x-2 gap-y-1"
      >
        <PairSide side={a} diagnostic={diagnostic} locale={locale} />
        <span className="text-muted-foreground">{s.against}</span>
        <PairSide side={official} diagnostic={diagnostic} locale={locale} />
      </p>
      {population && (
        <p data-testid="video-results-readout-population" className="text-muted-foreground">
          {population}
        </p>
      )}
      {notValid.map((line) => (
        <p key={line} data-testid="video-results-readout-not-valid" className="break-words">
          {line}
        </p>
      ))}
      {limits.length > 0 && (
        <p data-testid="video-results-readout-limits" className="text-muted-foreground">
          {limits.join(s.separator)}
        </p>
      )}
      {/* Auto columns keep every pair, four or five cells, on one row from lg. A phone lists the
          cells in one column, each a label over its value with the pair's line beside it. */}
      <dl className="m-0 grid grid-cols-2 overflow-hidden rounded-lg border border-border/30 bg-muted/10 tabular-nums max-md:grid-cols-1 max-md:divide-y max-md:divide-border/30 lg:auto-cols-fr lg:grid-flow-col lg:grid-cols-none lg:divide-x lg:divide-border/30">
        {cells.map((item) => (
          <div
            key={item.metric}
            data-metric={item.metric}
            data-lead={item.lead ? '' : undefined}
            title={item.help}
            className={cn(
              'flex min-w-0 flex-col gap-0.5 px-3.5 py-2.5 max-md:flex-row max-md:flex-wrap max-md:items-baseline max-md:gap-x-3',
              item.lead && 'bg-success/10',
            )}
          >
            <dt className="text-2xs text-muted-foreground max-md:basis-full max-md:text-xs">
              {item.label}
              {/* A touch screen never shows the cell's hover title. */}
              {touch && item.help && (
                <InfoHelp
                  label={item.label}
                  value={`readout-${item.metric}`}
                  align="start"
                  // The panel clips at its top edge, so the hit area sits a little lower.
                  triggerClassName="-my-1.5 ml-0.5 align-middle [--hit-y:4px]"
                >
                  {item.help}
                </InfoHelp>
              )}
            </dt>
            <dd
              className={cn(
                'm-0 font-mono text-base font-medium break-words max-md:font-sans max-md:text-lg max-md:font-semibold',
                item.lead?.faster && 'font-semibold text-success',
              )}
            >
              {item.value}
            </dd>
            {[item.sub, ...(item.notes ?? [])].map(
              (line) =>
                line && (
                  <dd
                    key={line}
                    className="m-0 text-2xs break-words text-muted-foreground max-md:text-xs"
                  >
                    {line}
                  </dd>
                ),
            )}
            {item.pair && (
              <dd className="m-0 flex min-w-0 items-center gap-1.5 text-2xs text-muted-foreground max-md:text-xs">
                <SideDot color={b.pill.color} />
                <span className="min-w-0 break-words">
                  {item.pair.words && <span className="text-foreground">{item.pair.words}</span>}
                  {item.pair.words && ' · '}
                  {item.pair.value}
                </span>
              </dd>
            )}
          </div>
        ))}
      </dl>
      {deployments && <SettingsDiff a={a} b={pair} s={s} />}
    </section>
  );
}
