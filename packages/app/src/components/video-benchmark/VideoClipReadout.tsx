'use client';

import { InfoHelp } from '@/components/ui/option-info';
import { ArrowDownUp, ChevronDown, ChevronRight } from 'lucide-react';
import type { ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { useLocale } from '@/lib/i18n/use-locale';
import { cn } from '@/lib/shared/utils';
import { speedVs, type StageOption } from './clip-stage';
import { comparePoints, type ComparisonLimit, type PointComparison } from './comparison';
import { layoutLabel } from './deployment';
import { costTierName } from './results-chart';
import type { CostTier } from './hardware';
import { compareLower, cost as dollars, figures, reading, type Comparison } from './format';
import { positive, type VideoPoint } from './metrics';
import { lossyLabel, optimizationsOf } from './optimizations';
import { PIXELS_DIFFER } from './quality-method';
import { precisionTag, type ResultCell } from './results';
import type { ResultsClip, ResultsClipSide } from './results-clips';
import { shortTierName } from './VideoCostContext';
import { SideDot, stageLabel, type StageClip } from './VideoClipStage';

/** "29% cheaper than H100", "2.09× the energy of H100": a cost or an energy against the pair's. */
const versusEn = (c: Comparison, name: string, noun: string, less: string, more: string) =>
  c.direction === 'same'
    ? `Same ${noun} as ${name}`
    : c.direction === 'better'
      ? `${c.percent}% ${less} than ${name}`
      : c.times
        ? `${c.times}× the ${noun} of ${name}`
        : `${c.percent}% ${more} than ${name}`;

/** "比 H100 低 29%": Chinese gives a saving as a percentage however large, a multiple only for an excess. */
const versusZh = (c: Comparison, name: string) =>
  c.direction === 'same'
    ? `与 ${name} 相同`
    : c.direction === 'better'
      ? `比 ${name} 低 ${c.percent}%`
      : c.times
        ? `为 ${name} 的 ${c.times} 倍`
        : `比 ${name} 高 ${c.percent}%`;

/** Valid of scheduled clips, then the failed ones by class and those never started. */
type ClipCounts = (
  valid: number,
  scheduled: number,
  failed: number | null,
  classes: string[],
  notStarted: number | null,
) => string;

const STRINGS = {
  en: {
    pair: (a: string, b: string) => `${a} against ${b}`,
    perClip: 'Per valid clip',
    thisPrompt: 'This prompt',
    median: 'Median time',
    allocated: 'Full allocation',
    allocatedHelp:
      'Estimated cost per valid clip when you pay for all the allocated GPUs, including those that did not participate.',
    boardCount: (n: number) => (n === 1 ? '1 GPU' : `${n} GPUs`),
    vs: 'vs',
    estimate: 'Est. cost per clip',
    noEstimate: 'No estimate',
    reversedCost: (change: string) => `${change} on full allocation`,
    electricityHelp: (perSecond: string | null) =>
      `Measured GPU energy at the selected electricity rate${perSecond === null ? '' : ` (${perSecond} per video-second)`}. Energy used by idle GPUs was not metered.`,
    costHeadline: 'Est. cost · GPUs used',
    per: '/ clip',
    twin: 'lossless',
    editCost: 'Edit cost assumptions',
    costChange: {
      better: (pct: string) => `${pct}% lower`,
      worse: (pct: string) => `${pct}% higher`,
      same: 'Same cost',
    },
    unofficial: 'Unofficial run',
    telemetry: 'View telemetry',
    officialSource: 'Official source',
    official: (name: string) => `${name} official`,
    notMeasured: 'Not measured yet',
    speed: (name: string) => `Speed vs ${name}`,
    speedLossless: 'Speed vs lossless',
    speedRatio: {
      faster: (x: string) => `${x}× faster`,
      slower: (x: string) => `${x}× slower`,
      same: () => 'Same speed',
    },
    p50Pair: (a: string, b: string) => `p50 ${a} s vs ${b} s`,
    speedHelp: 'Ratio of the two cells’ median latency per clip.',
    scaling: (percent: number, from: number, to: number, usedFrom: string, usedTo: string) =>
      `${percent}% scaling efficiency, ${from} → ${to} GPUs · ${usedFrom} → ${usedTo} GPU-s per clip`,
    totalTime: {
      faster: (x: string) => `By total time: ${x}× faster`,
      slower: (x: string) => `By total time: ${x}× slower`,
      same: () => 'By total time: same speed',
    },
    clipCounts: ((valid, scheduled, failed, classes, notStarted) =>
      [
        `${valid} of ${scheduled} valid clips`,
        failed ? `${failed} failed${classes.length > 0 ? ` (${classes.join(', ')})` : ''}` : '',
        notStarted ? `${notStarted} not started` : '',
      ]
        .filter(Boolean)
        .join(', ')) satisfies ClipCounts,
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
    validityUnrecorded: (name: string | null) =>
      name === null ? 'Validity not recorded' : `Validity not recorded (${name})`,
    notValidItem: (id: string, seed: number | null, outcome: string, seconds: string | null) =>
      `${id}${seed === null ? '' : ` (seed ${seed})`}: ${outcome}${seconds === null ? '' : `, ${seconds} s`}`,
    // Between sides and between conditions, whose names already hold " · ".
    separator: '; ',
    colon: ': ',
    limits: {
      runs: (days: number | null, dates: string[]) =>
        `Measured in different runs${days === null ? '' : days === 0 ? ', on the same day' : `, ${days} ${days === 1 ? 'day' : 'days'} apart`}${dates.length > 0 ? ` (${dates.join(', ')})` : ''}`,
      precision_unrecorded: (name: string) => `Precision not recorded for ${name}`,
      layout_unrecorded: (name: string) => `Server layout not recorded for ${name}`,
      power_invalid: (name: string) => `No valid power measurement for ${name}`,
    },
    wall: 'Wall time',
    psnr: 'PSNR vs reference',
    paired: 'Paired scores',
    planned: 'Planned',
    pairedScores: 'PSNR · SSIM · LPIPS vs lossless',
    pairedPending:
      'Scoring against the same engine’s lossless output is planned; no scorer computes it yet.',
    energy: 'Mean energy',
    cost: 'GPUs used',
    costHelp: (
      perSecond: string | null,
      allocated: string | null,
      allocatedPerSecond: string | null,
    ) =>
      `Estimated cost of GPUs used${perSecond === null ? '' : ` (${perSecond} per video-second)`}. ${allocated === null ? 'No estimate for allocated GPUs.' : `All allocated GPUs cost ${allocated} per clip${allocatedPerSecond === null ? '' : ` (${allocatedPerSecond} per video-second)`}.`} The estimate splits the full measurement time across valid clips, including time spent on failed requests.`,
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
    perClip: '每条有效视频',
    thisPrompt: '当前 prompt',
    median: '耗时中位数',
    allocated: '按分配 GPU',
    allocatedHelp: '按分配的全部 GPU 估算每条有效视频的成本，包括未参与计算的 GPU。',
    boardCount: (n: number) => `${n} 张 GPU`,
    vs: '对比',
    estimate: '每条估算成本',
    noEstimate: '暂无估算',
    reversedCost: (change: string) => `按全部分配 GPU 计费则${change}`,
    electricityHelp: (perSecond: string | null) =>
      `按实测 GPU 板卡能耗和所选电价估算${perSecond === null ? '' : `，折合每视频秒 ${perSecond}`}。未测量闲置 GPU 的能耗。`,
    costHeadline: '参与 GPU 估价',
    per: '/ 条',
    twin: '无损对照',
    editCost: '修改成本假设',
    costChange: {
      better: (pct: string) => `低 ${pct}%`,
      worse: (pct: string) => `高 ${pct}%`,
      same: '成本相同',
    },
    unofficial: '非官方运行',
    telemetry: '查看遥测',
    officialSource: '官方来源',
    official: (name: string) => `${name} 官方运行`,
    notMeasured: '尚未测量',
    speed: (name: string) => `速度（相对 ${name}）`,
    speedLossless: '速度（相对无损对照）',
    speedRatio: {
      faster: (x: string) => `加速 ${x}×`,
      slower: (x: string) => `耗时为其 ${x} 倍`,
      same: () => '速度相同',
    },
    p50Pair: (a: string, b: string) => `p50 ${a} s 对比 ${b} s`,
    speedHelp: '两个测量单元单条视频中位耗时之比。',
    scaling: (percent: number, from: number, to: number, usedFrom: string, usedTo: string) =>
      `扩展效率 ${percent}%（${from} → ${to} 张 GPU）· 每条视频 ${usedFrom} → ${usedTo} GPU-s`,
    totalTime: {
      faster: (x: string) => `按总耗时计：加速 ${x}×`,
      slower: (x: string) => `按总耗时计：用时为基线的 ${x} 倍`,
      same: () => '按总耗时计：速度相同',
    },
    clipCounts: ((valid, scheduled, failed, classes, notStarted) =>
      [
        `${scheduled} 条视频中 ${valid} 条有效`,
        failed ? `${failed} 条失败${classes.length > 0 ? `（${classes.join('、')}）` : ''}` : '',
        notStarted ? `${notStarted} 条未开始` : '',
      ]
        .filter(Boolean)
        .join('，')) satisfies ClipCounts,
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
    validityUnrecorded: (name: string | null) =>
      name === null ? '未记录是否有效' : `未记录是否有效（${name}）`,
    notValidItem: (id: string, seed: number | null, outcome: string, seconds: string | null) =>
      `${id}${seed === null ? '' : `（seed ${seed}）`}：${outcome}${seconds === null ? '' : `，${seconds} s`}`,
    separator: '；',
    colon: '：',
    limits: {
      runs: (days: number | null, dates: string[]) =>
        `两侧来自不同运行${days === null ? '' : days === 0 ? '，测量于同一天' : `，相隔 ${days} 天`}${dates.length > 0 ? `（${dates.join('、')}）` : ''}`,
      precision_unrecorded: (name: string) => `${name} 未记录精度`,
      layout_unrecorded: (name: string) => `${name} 未记录服务端并行布局`,
      power_invalid: (name: string) => `${name} 没有有效的功率测量`,
    },
    wall: '出片时间',
    psnr: '相对参考的 PSNR',
    paired: '配对评分',
    planned: '计划中',
    pairedScores: '相对无损对照的 PSNR · SSIM · LPIPS',
    pairedPending: '以同一引擎无损输出为基准的质量评分仍在计划中，目前还没有评分器计算。',
    energy: '平均能耗',
    cost: '按参与 GPU',
    costHelp: (
      perSecond: string | null,
      allocated: string | null,
      allocatedPerSecond: string | null,
    ) =>
      `按所选成本层级和记录的 GPU 数量估算的参与 GPU 每条有效视频的成本${perSecond === null ? '' : `，折合每视频秒 ${perSecond}`}。按分配 GPU 估算：${allocated === null ? '暂无估算' : `每条视频 ${allocated}${allocatedPerSecond === null ? '' : `，每视频秒 ${allocatedPerSecond}`}`}。成本按整个测量时段的总耗时摊到有效视频上，因此失败请求占用的时间也计入。`,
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
  /** Opens this deployment's telemetry or the sealed reference's source. */
  onOpen?: () => void;
  /** The side's clip of the shown prompt; undefined while its media read is in flight. */
  clip: ResultsClip | null | undefined;
  cost?: ResultCell['cost'];
  /** "B200 · 4 GPU · FP8", which tells two deployments of one hardware apart. */
  label: string;
  /** The side's published read, for its CFG factor and request records; undefined while in flight. */
  side?: ResultsClipSide | null;
}

/** Per-side metrics: each reads one side, so a pair shows the subject's value and its pair's. */
type SideMetric = 'median' | 'wall' | 'psnr' | 'energy' | 'cost' | 'allocated';
const PENDING = '…';

interface Reading {
  value: string;
  help?: string;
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

const SIDE_METRICS: Record<SideMetric, (side: ReadoutSide, s: Strings, tier: CostTier) => Reading> =
  {
    median: ({ point }, s) => {
      const seconds = reading(point?.p50);
      return { value: seconds === null ? s.notMeasured : `${seconds} s` };
    },
    allocated: ({ cost }, s) => ({
      value: dollars(cost?.allocated?.perVideo) ?? s.noEstimate,
      help: s.allocatedHelp,
    }),
    wall: ({ clip }, s) => {
      if (clip === undefined) return { value: PENDING };
      const seconds = reading(clip?.record.seconds);
      return { value: seconds === null ? s.notMeasured : `${seconds} s` };
    },
    psnr: ({ clip }, s) => {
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
    energy: ({ point }, s) => {
      const kj = reading(point?.energyKj);
      return { value: kj === null ? s.notMeasured : `${kj} kJ`, help: s.energyNote };
    },
    cost: ({ cost }, s, tier) => ({
      value: dollars(cost?.participating?.perVideo) ?? s.noEstimate,
      help:
        tier === 'e'
          ? s.electricityHelp(dollars(cost?.participating?.perVideoSecond))
          : s.costHelp(
              dollars(cost?.participating?.perVideoSecond),
              dollars(cost?.allocated?.perVideo),
              dollars(cost?.allocated?.perVideoSecond),
            ),
    }),
  };

/** One side's value of a per-side metric. */
function readSide(metric: SideMetric, side: ReadoutSide, s: Strings, tier: CostTier): Reading {
  // A missing twin has no cell, so none of its values will ever arrive.
  if (side.point === null) return { value: '—' };
  return SIDE_METRICS[metric](side, s, tier);
}

function speedReading(
  kind: StageOption['kind'],
  a: ReadoutSide,
  b: ReadoutSide,
  s: Strings,
  comparison: PointComparison | null,
) {
  // Both pairs compare cell p50s, the deployment medians the chart plots; wall time is per prompt.
  const label = kind === 'twin' ? s.speedLossless : s.speed(b.name);
  const speed = speedVs(a.point?.p50 ?? null, b.point?.p50 ?? null);
  // No ratio is coming without both p50s, so this is a dash, not "Not measured yet".
  if (speed === null) return { label, value: '—', notes: [] };
  const subject = reading(a.point?.p50);
  const pair = reading(b.point?.p50);
  const notes: string[] = [];
  // A scaling efficiency is formed only from both sides' GPU counts and GPU-seconds per clip.
  if (comparison?.scalingEfficiency)
    notes.push(
      s.scaling(
        Math.round(comparison.scalingEfficiency * 100),
        b.point!.participating!,
        a.point!.participating!,
        figures(comparison.gpuSecondsPerClip.baseline!),
        figures(comparison.gpuSecondsPerClip.candidate!),
      ),
    );
  // Total time over valid clips is what the cost is built from, so a different ratio is said.
  const byTotal = comparison?.totalTimeSpeedup ? speedVs(1, comparison.totalTimeSpeedup) : null;
  if (byTotal) notes.push(s.totalTime[byTotal.direction](byTotal.times));
  return {
    label,
    value: s.speedRatio[speed.direction](speed.times),
    sub: subject !== null && pair !== null ? s.p50Pair(subject, pair) : undefined,
    notes,
    help: s.speedHelp,
  };
}

/** The pill's name, the side's layout, precision and lossy optimizations, and its unofficial tag. */
function PairSide({ side, locale }: { side: ReadoutSide; locale: 'en' | 'zh' }) {
  const s = STRINGS[locale];
  const { pill, point, onOpen } = side;
  const meta = point
    ? [
        // The side's artifact names its CFG factor once its read lands.
        pill.engine,
        layoutLabel(point, locale, side.side?.cfg ?? null),
        precisionTag(point),
        lossyLabel(optimizationsOf(point)),
      ]
        .filter(Boolean)
        .join(' · ')
    : pill.meta;
  const action = point ? s.telemetry : s.officialSource;
  const title = [
    action,
    side.name,
    point && meta,
    pill.unofficial && s.unofficial,
    point?.observedAt?.slice(0, 10),
  ]
    .filter(Boolean)
    .join(' · ');
  return (
    <span className="min-w-0 break-words" data-readout-side={pill.id}>
      {onOpen ? (
        <button
          type="button"
          className="flex min-h-6 w-full items-center gap-1 rounded-sm text-left text-brand-fill hover:underline"
          data-testid={
            point ? 'video-results-readout-telemetry' : 'video-results-readout-reference'
          }
          title={title}
          aria-label={title}
          onClick={onOpen}
        >
          <span className="min-w-0">{point && meta ? meta : action}</span>
          <ChevronRight aria-hidden="true" className="size-3.5 shrink-0" />
        </button>
      ) : (
        <>
          <b className="sr-only">{side.name} </b>
          {meta && <span className="text-muted-foreground">{meta}</span>}
        </>
      )}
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
function clipCounts(p: VideoPoint, s: Strings): string {
  if (p.valid === null || p.scheduled === null) return s.countsUnrecorded;
  const classes = Object.entries(p.results?.failures ?? {})
    .filter(([, n]) => n > 0)
    .map(([key, n]) => s.failureClass[key as keyof typeof s.failureClass](n));
  return s.clipCounts(p.valid, p.scheduled, p.failed, classes, p.results?.notStarted ?? null);
}

/** The sample population behind the readout: one phrase when both sides ran the same complete set. */
function populationLine(a: ReadoutSide, b: ReadoutSide | null, s: Strings): string | null {
  const own = a.point,
    pair = b?.point;
  if (!own) return null;
  const load = (point: VideoPoint) =>
    point.concurrency === null ? '' : ` · ${s.concurrency(point.concurrency)}`;
  if (!pair) return `${clipCounts(own, s)}${load(own)}`;
  const sameLoad = own.concurrency === pair.concurrency;
  if (
    sameLoad &&
    own.valid !== null &&
    own.valid === own.scheduled &&
    pair.valid === own.valid &&
    pair.scheduled === own.scheduled
  )
    return `${s.eachSide(clipCounts(own, s))}${load(own)}`;
  const sides = [[a.label, own] as const, [b.label, pair] as const].map(
    ([label, point]) => `${label}${s.colon}${clipCounts(point, s)}${sameLoad ? '' : load(point)}`,
  );
  return `${sides.join(s.separator)}${sameLoad ? load(own) : ''}`;
}

/**
 * "Not valid: drum-taps-s37 (seed 37): timed_out, 300 s" for each measured request without a valid
 * clip. A succeeded request whose receipt records no validity is listed apart, never as a failure.
 */
function requestLines(side: ReadoutSide, named: boolean, s: Strings) {
  const name = named ? side.label : null;
  return ([false, null] as const).flatMap((valid) => {
    const items = (side.side?.records ?? [])
      .filter((record) => (record.status === 'succeeded' ? record.valid : false) === valid)
      .map((record) =>
        s.notValidItem(
          record.caseId ?? record.slotId,
          record.seed,
          record.outcome ?? record.status,
          reading(record.seconds ?? record.attemptSeconds),
        ),
      );
    const head = valid === null ? s.validityUnrecorded(name) : s.notValid(name);
    return items.length === 0
      ? []
      : [{ unrecorded: valid === null, text: `${head}${s.colon}${items.join(s.separator)}` }];
  });
}

/** A condition that limits the pair, in words. */
function limitWords(
  limit: ComparisonLimit,
  names: Record<'baseline' | 'candidate', string>,
  locale: 'en' | 'zh',
): string {
  const s = STRINGS[locale];
  if (limit.kind !== 'runs') return s.limits[limit.kind](names[limit.side]);
  const year = new Set(limit.dates.map((date) => date.slice(0, 4))).size > 1;
  return s.limits.runs(
    limit.daysApart,
    [...new Set(limit.dates)].map((date) =>
      new Date(date).toLocaleDateString(locale === 'zh' ? 'zh-CN' : 'en-US', {
        month: 'short',
        day: 'numeric',
        timeZone: 'UTC',
        ...(year ? { year: 'numeric' } : {}),
      }),
    ),
  );
}

/** The readout's element id, which the detail page's PSNR link lands on in the phone layout. */
export const READOUT_ID = 'comparison-readout';

export interface VideoClipReadoutProps {
  kind: StageOption['kind'];
  a: ReadoutSide;
  /** Its pair: the reference, another deployment (the baseline), or the lossless twin. */
  b: ReadoutSide;
  swapped?: boolean;
  costTier?: CostTier;
  controls?: ReactNode;
  prompts?: ReactNode;
  onEditCost?: () => void;
}

const short = (side: ReadoutSide) => stageLabel(side.pill);
const summaryName = (side: ReadoutSide) =>
  !side.pill.compactLabel && positive(side.point?.participating)
    ? `${side.pill.label} ×${side.point.participating}`
    : short(side);

export default function VideoClipReadout({
  kind,
  a,
  b: pair,
  swapped,
  costTier = 'h',
  controls,
  prompts,
  onEditCost,
}: VideoClipReadoutProps) {
  const locale = useLocale();
  const s = STRINGS[locale];
  // An unofficial run against its own GPU's official lead would otherwise read "B200 against B200".
  const official =
    a.pill.unofficial && !pair.pill.unofficial && pair.name === a.name
      ? { ...pair, name: s.official(pair.name) }
      : pair;
  // Two deployments of one GPU would both read "B200" in a cell, so there the pair goes by its identity.
  const b =
    kind === 'deployment' && official.name === a.name
      ? { ...official, name: pair.label }
      : official;
  const comparison =
    kind === 'deployment' && a.point && pair.point ? comparePoints(pair.point, a.point) : null;

  const names = { candidate: a.label, baseline: pair.label };
  const limits = comparison
    ? comparison.limits.map((limit) => limitWords(limit, names, locale))
    : [];
  const population = populationLine(a, pair, s);
  const requests = [a, ...(pair.point ? [pair] : [])].flatMap((side) =>
    requestLines(side, pair.point !== null, s),
  );
  const pairOrder = swapped ? [a, official] : [official, a];
  // Diffusers lends a picture but has no serving measurements.
  const columns = kind === 'reference' ? [a] : pairOrder;
  const speed = kind === 'reference' ? null : speedReading(kind, a, b, s, comparison);
  const allocated =
    costTier !== 'e' &&
    columns.some(
      (side) =>
        positive(side.point?.allocated) && side.point.allocated !== side.point.participating,
    );
  const id = (side: ReadoutSide) => (side === a ? 'a' : 'b');
  const costDelta = speed && compareLower(AMOUNTS.cost(a), AMOUNTS.cost(pair));
  const estimatedCost = dollars(AMOUNTS.cost(a));
  const change = costDelta
    ? costDelta.direction === 'same'
      ? s.costChange.same
      : s.costChange[costDelta.direction](costDelta.percent)
    : null;
  const full =
    allocated && costDelta
      ? compareLower(a.cost?.allocated?.perVideo, pair.cost?.allocated?.perVideo)
      : null;
  const reversedCost =
    full &&
    costDelta &&
    full.direction !== 'same' &&
    costDelta.direction !== 'same' &&
    full.direction !== costDelta.direction
      ? s.reversedCost(s.costChange[full.direction](full.percent))
      : null;
  const row = (metric: SideMetric) => {
    const readings = columns.map((side) => readSide(metric, side, s, costTier));
    const help = readings.map((r) => r.help);
    const delta =
      metric === 'cost'
        ? costDelta
        : metric === 'energy' && speed
          ? compareLower(AMOUNTS.energy(a), AMOUNTS.energy(pair))
          : null;
    const versus = delta && compared(metric) ? s.versus[metric](delta, b.name) : null;
    const values = columns.map((side) =>
      metric === 'median'
        ? side.point?.p50
        : metric === 'allocated'
          ? side.cost?.allocated?.perVideo
          : compared(metric)
            ? AMOUNTS[metric](side)
            : null,
    );
    // Compare magnitudes on a zero-based scale within this row only. Never rank PSNR.
    const max =
      values.length === 2 && values.every(positive) ? Math.max(values[0]!, values[1]!) : null;
    return (
      <tr key={metric} data-metric={metric} className="border-t border-border/25">
        <th scope="row" className="py-2 text-left font-medium">
          <span className="inline-flex items-center gap-1">
            {s[metric]}
            {help.some(Boolean) && (
              <InfoHelp
                label={s[metric]}
                value={`readout-${metric}`}
                align="start"
                triggerTestId={`video-results-${metric}-help`}
              >
                {versus && (
                  <p>
                    <b>
                      {short(a)} · {versus}
                    </b>
                  </p>
                )}
                {help[0] && help.every((h) => h === help[0])
                  ? help[0]
                  : columns.map(
                      (side, i) =>
                        help[i] && (
                          <p key={id(side)}>
                            <b>{side.label}</b> · {help[i]}
                          </p>
                        ),
                    )}
              </InfoHelp>
            )}
          </span>
        </th>
        {columns.map((side, i) => (
          <td
            key={id(side)}
            data-side-value={id(side)}
            className="py-2 pl-2 text-right align-middle"
          >
            <span
              className={cn(
                'block font-semibold [overflow-wrap:anywhere]',
                readings[i]!.value === s.notMeasured || readings[i]!.value === s.noEstimate
                  ? 'text-xs font-normal text-muted-foreground'
                  : 'text-sm',
              )}
            >
              {readings[i]!.value}
            </span>
            {metric === 'allocated' && positive(side.point?.allocated) && (
              <span className="text-xs text-muted-foreground">
                {s.boardCount(side.point.allocated)}
              </span>
            )}
            {max !== null && (
              <span
                aria-hidden="true"
                className="mt-1 block h-1 overflow-hidden rounded bg-muted/30"
              >
                <span
                  className="block h-full rounded"
                  style={{
                    width: `${(100 * values[i]!) / max}%`,
                    background: side.pill.color ?? 'currentColor',
                  }}
                />
              </span>
            )}
          </td>
        ))}
      </tr>
    );
  };
  const head = (label: string) => (
    <tr className="text-muted-foreground">
      <th className="w-2/5 py-2 text-left font-semibold">{label}</th>
      {columns.map((side) => (
        <th
          key={id(side)}
          scope="col"
          title={side.label}
          className="py-2 pl-1 text-right font-medium"
        >
          <span className="inline-flex min-w-0 items-center justify-end gap-1.5 break-words">
            <SideDot color={side.pill.color} />
            {short(side)}
          </span>
        </th>
      ))}
    </tr>
  );

  return (
    <section
      id={READOUT_ID}
      data-testid="video-results-readout"
      data-pair={kind}
      aria-label={s.pair(a.name, b.name)}
      aria-live="polite"
      className="scroll-mt-24 space-y-3 text-xs tabular-nums"
    >
      <div className="rounded-lg bg-brand-fill/10 px-3 py-3 md:px-4">
        <div
          className="mb-1.5 flex items-center gap-1.5 text-sm"
          data-testid="video-results-headline"
        >
          <span className="min-w-0">
            <b>{summaryName(a)}</b>
            {speed && ` ${s.vs} ${kind === 'twin' ? s.twin : summaryName(official)}`}
          </span>
          {speed?.help && (
            <InfoHelp
              label={speed.label}
              value="readout-speed"
              triggerTestId="video-results-speed-help"
              align="start"
            >
              <p>{speed.help}</p>
              <p>{speed.sub}</p>
              {speed.notes.map((note) => (
                <p key={note}>{note}</p>
              ))}
            </InfoHelp>
          )}
        </div>
        <dl className="grid grid-flow-col auto-cols-fr grid-rows-[auto_auto_auto] gap-x-3">
          <div
            data-metric={speed ? 'speed' : 'median'}
            className="row-span-3 grid min-w-0 grid-rows-subgrid"
          >
            <dt className="text-muted-foreground">{s.median}</dt>
            <dd className="text-xl font-semibold tracking-tight sm:text-2xl">
              {readSide('median', a, s, costTier).value}
            </dd>
            {speed && (
              <dd data-relative className="font-semibold">
                {speed.value}
              </dd>
            )}
          </div>
          {estimatedCost !== null && (
            <div
              data-testid="video-results-price-summary"
              className="row-span-3 grid min-w-0 grid-rows-subgrid border-l border-brand-fill/20 pl-3 md:pl-4"
            >
              <dt className="text-muted-foreground">{s.costHeadline}</dt>
              <dd>
                <span className="text-xl font-semibold tracking-tight sm:text-2xl">
                  {estimatedCost}
                </span>{' '}
                {s.per}
              </dd>
              {change && (
                <dd data-relative className="font-semibold">
                  {change}
                </dd>
              )}
            </div>
          )}
        </dl>
        {reversedCost && (
          <p
            data-testid="video-results-cost-reversal"
            className="mt-2 flex items-center gap-1.5 border-t border-brand-fill/20 pt-2 font-medium"
          >
            <ArrowDownUp aria-hidden="true" className="size-3.5 shrink-0" />
            {reversedCost}
          </p>
        )}
      </div>
      <div className="space-y-1.5">
        {controls}
        <p data-testid="video-results-readout-pair" className="grid grid-cols-2 gap-3">
          {pairOrder.map((side) => (
            <PairSide key={id(side)} side={side} locale={locale} />
          ))}
        </p>
      </div>
      {prompts}
      <table className="w-full table-fixed text-xs">
        <thead>{head(s.perClip)}</thead>
        <tbody>
          {speed && row('median')}
          {row('energy')}
          <tr className="text-muted-foreground">
            <th className="py-2 text-left font-semibold">{s.estimate}</th>
            <td
              colSpan={columns.length}
              className="py-1 text-right"
              title={costTierName(costTier, locale)}
            >
              {onEditCost ? (
                <Button
                  size="xs"
                  variant="ghost"
                  type="button"
                  className="gap-1 px-1 font-medium text-brand-fill"
                  id="video-results-edit-cost"
                  data-testid="video-results-edit-cost"
                  aria-haspopup="dialog"
                  aria-label={`${s.editCost} · ${shortTierName(costTier, locale)}`}
                  onClick={onEditCost}
                >
                  {shortTierName(costTier, locale)}{' '}
                  <ChevronDown className="size-3.5" aria-hidden="true" />
                </Button>
              ) : (
                shortTierName(costTier, locale)
              )}
            </td>
          </tr>
          {row('cost')}
          {allocated && row('allocated')}
        </tbody>
      </table>
      {population && (
        <p data-testid="video-results-readout-population" className="text-muted-foreground">
          {population}
        </p>
      )}
      {requests.map(({ unrecorded, text }) => (
        <p
          key={text}
          data-testid={`video-results-readout-${unrecorded ? 'validity-unrecorded' : 'not-valid'}`}
          className="break-words"
        >
          {text}
        </p>
      ))}
      {limits.length > 0 && (
        <p data-testid="video-results-readout-limits" className="text-muted-foreground">
          {limits.join(s.separator)}
        </p>
      )}
      <table className="w-full table-fixed text-xs">
        <thead>{head(s.thisPrompt)}</thead>
        <tbody>
          {row('wall')}
          {row('psnr')}
          {kind === 'twin' && (
            <tr data-metric="paired" className="border-t border-border/25">
              <th scope="row" className="py-2 text-left font-medium">
                {s.paired}
              </th>
              <td colSpan={columns.length} className="py-2 text-right">
                {pair.point === null ? (
                  '—'
                ) : (
                  <>
                    {s.planned}{' '}
                    <InfoHelp label={s.paired} value="readout-paired">
                      <p>{s.pairedScores}</p>
                      <p>{s.pairedPending}</p>
                    </InfoHelp>
                  </>
                )}
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </section>
  );
}
