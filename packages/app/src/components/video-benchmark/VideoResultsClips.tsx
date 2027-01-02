'use client';

import {
  ChevronRight,
  Columns2,
  FlipHorizontal2,
  Layers2,
  MoveHorizontal,
  PanelLeftDashed,
} from 'lucide-react';
import { group as groupBy } from 'd3';
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { InfoHelp } from '@/components/ui/option-info';
import { SearchableSelect, type SearchableSelectOption } from '@/components/ui/searchable-select';
import { SegmentedToggle } from '@/components/ui/segmented-toggle';
import { Skeleton } from '@/components/ui/skeleton';
import { MOBILE_VIEWPORT_QUERY, useIsCoarsePointer } from '@/hooks/useMediaQuery';
import { track } from '@/lib/analytics/analytics';
import { useLocale } from '@/lib/i18n/use-locale';
import { overlayRunColor } from '@/lib/charts/overlay-run-style';
import { cn } from '@/lib/shared/utils';
import {
  compareOffered,
  defaultPairing,
  mayHaveClips,
  officialCounterpart,
  pairingValue,
  parseStage,
  phonePairing,
  promptKey,
  STAGE_ID,
  STAGE_VIEWS,
  stageOptions,
  stagePointKey,
  stagePrompt,
  stageSubject,
  writeStage,
  type StageOption,
  type StagePair,
} from './clip-stage';
import { useStageValue } from './use-stage-value';
import { layoutLabel, serverSplit } from './deployment';
import { engineLabel } from './engines';
import { cost as dollars, reading as measured } from './format';
import { hardwareLabel, type CostTier } from './hardware';
import type { VideoPoint } from './metrics';
import { isLossy, lossyLabel, optimizationsOf } from './optimizations';
import { readPointSide } from './point-artifact';
import {
  pairedGroup,
  resultsClipGroups,
  resultsClipReference,
  type ResultsClip,
  type ResultsClipGroup,
  type ResultsClipSide,
} from './results-clips';
import { RESULTS_HARDWARE } from './points';
import { precisionTag, resultMetadata, type ResultCell } from './results';
import { videoClipSourceKey as sourceKey, type VideoInitialData } from './initial-data';
import QualityMethod from './QualityMethod';
import styles from './results.module.css';
import { ScrollFade } from './use-scroll-fade';
import VideoClipReadout from './VideoClipReadout';
import VideoClipStage, {
  SideDot,
  STAGE_FIT_WIDTH,
  type StageClip,
  type ShowFrame,
} from './VideoClipStage';

const STRINGS = {
  en: {
    label: 'Comparison clips',
    approval: 'Approval',
    approved: 'Approved',
    unapproved: 'No matching receipt',
    prompts: 'Prompts',
    sources: 'Sources & original clips',
    source: 'Source',
    run: 'Run',
    runtime: 'Runtime',
    artifact: 'Artifact',
    media: 'Media',
    webEncode:
      'Playback and Difference use a web encode. PSNR and the media link use the original.',
    seed: 'seed',
    take: (n: number) => `take ${n}`,
    more: 'More',
    less: 'Less',
    morePrompts: (n: number) => `Show ${n} more prompts`,
    fewerPrompts: 'Show fewer prompts',
    noPair: 'No retained clips share a verified prompt, seed, take and generation configuration.',
    loading: 'Loading retained clips…',
    missing: 'No matched clip',
    error: 'Retained clips could not be loaded.',
    retry: 'Retry clips',
    view: 'Clip view',
    divider: 'Drag the divider',
    views: { wipe: 'Wipe', side: 'Side by side', toggle: 'Toggle', diff: 'Difference' },
    viewHelp: {
      wipe: 'Drag the handle to move the split. Click the clips to have it follow the pointer; click again to lock it.',
      side: 'Both clips next to each other.',
      toggle: 'Click the clips or press T to flip; hold Space to peek at the other clip.',
      diff: 'RGB difference ×4 between the two clips.',
    },
    viewHelpTouch: {
      wipe: 'Drag across the clips to slide the split; tap to play or pause. Tap the handle to lock the split.',
      side: 'Both clips at once; tap to play or pause.',
      toggle: 'Tap the clips to flip between them.',
      diff: 'RGB difference ×4 between the two clips; tap to play or pause.',
    },
    noReference: 'No matching reference for this clip. Select another comparison.',
    unpublishedMedia: 'Media is not shown for an unpublished run.',
    reference: 'Official Diffusers reference',
    referenceShort: 'Diffusers reference',
    schedule: (updates: number, sigmas: number) => `${updates} updates · ${sigmas} sigma points`,
    referenceNote:
      'Encoded reference MP4. PSNR compares every decoded RGB pixel and frame; it does not measure semantic quality.',
    referenceHardware: (hardware: string[]) =>
      ` This official Diffusers reference applies to ${hardware.join(' and ')}.`,
    metricsHelp:
      'Speed compares median generation times across valid clips. Mean energy comes from GPU measurements. Cost per clip depends on the selected pricing assumptions. Wall time and PSNR describe only the prompt shown. PSNR measures pixel similarity to the original Diffusers reference.',
    gpu: (n: number) => (n === 1 ? '1 GPU' : `${n} GPUs`),
    official: 'official',
    unofficial: 'unofficial run',
    playingConfig: 'Deployment',
    pairing: 'Baseline',
    pickerBasis: 'Per valid clip',
    pickerGpuCount: 'GPUs used',
    pickerMedian: 'Median',
    pickerCost: 'Est. cost',
    lossless: 'lossless',
    twin: (hardware: string) => `${hardware} lossless`,
    noTwin: 'This run has no lossless config with the same engine and server layout.',
  },
  zh: {
    label: '视频对比',
    approval: '发布批准',
    approved: '已批准',
    unapproved: '暂无匹配记录',
    prompts: 'Prompt 列表',
    sources: '数据来源与原始视频',
    source: '来源',
    run: '运行',
    runtime: 'Runtime',
    artifact: '产物',
    media: '视频文件',
    webEncode: '播放和“差异”视图使用网页转码版本；PSNR 和视频文件链接仍使用原始视频。',
    seed: 'seed',
    take: (n: number) => `第 ${n} 次`,
    more: '展开',
    less: '收起',
    morePrompts: (n: number) => `显示其余 ${n} 条 prompt`,
    fewerPrompts: '收起 prompt 列表',
    noPair: '没有 prompt、seed、重复次数和生成配置均已核实一致的保留视频。',
    loading: '正在加载保留视频…',
    missing: '没有匹配的视频',
    error: '无法加载保留视频。',
    retry: '重试加载视频',
    view: '视频视图',
    divider: '拖动分界线',
    views: { wipe: '卷帘', side: '并排', toggle: '切换', diff: '差异' },
    viewHelp: {
      wipe: '拖动分界线按钮可移动分界线。点击画面后分界线跟随指针，再次点击可锁定。',
      side: '两段视频并排显示。',
      toggle: '点击画面或按 T 切换，按住空格键可临时查看另一段视频。',
      diff: '两段视频的 RGB 差异 ×4。',
    },
    viewHelpTouch: {
      wipe: '在画面上左右拖动可移动分界线，轻点画面可播放或暂停；轻点分界线按钮可锁定。',
      side: '同时显示两段视频；轻点画面可播放或暂停。',
      toggle: '轻点画面可在两段视频之间切换。',
      diff: '两段视频的 RGB 差异 ×4；轻点画面可播放或暂停。',
    },
    noReference: '这段视频没有匹配的参考片，请选择其他对比项。',
    unpublishedMedia: '未发布的运行不显示视频。',
    reference: '官方 Diffusers 参考',
    referenceShort: 'Diffusers 参考',
    schedule: (updates: number, sigmas: number) => `${updates} 次更新 · ${sigmas} 个 sigma 点`,
    referenceNote: '已编码的参考 MP4。PSNR 对比全部解码 RGB 像素和帧，不衡量语义质量。',
    referenceHardware: (hardware: string[]) =>
      `这条官方 Diffusers 参考视频适用于 ${hardware.join(' 和 ')}。`,
    metricsHelp:
      '速度对比有效视频的生成耗时中位数。平均能耗来自 GPU 实测，每条视频的成本取决于所选价格。出片时间和 PSNR 仅针对当前 prompt。PSNR 衡量原始视频与 Diffusers 参考视频的像素相似度。',
    gpu: (n: number) => `${n} 张 GPU`,
    official: '官方',
    unofficial: '非官方运行',
    playingConfig: '部署配置',
    pairing: '对照配置',
    pickerBasis: '每条有效视频',
    pickerGpuCount: '参与 GPU',
    pickerMedian: '中位耗时',
    pickerCost: '估算成本',
    lossless: '无损',
    twin: (hardware: string) => `${hardware} 无损对照`,
    noTwin: '该运行中没有引擎和服务器布局都相同的无损配置。',
  },
};

type Strings = (typeof STRINGS)['en'] | (typeof STRINGS)['zh'];
export interface VideoResultsClipsProps {
  /** One lead point per hardware: what the other side can show. */
  points: VideoPoint[];
  /** The deployment the stage opens on per hardware (`stageOpenings`); defaults to `points`. */
  openings?: readonly VideoPoint[];
  /** Chart points plus eligible off-chart points explicitly named by the comparison. */
  drawn?: readonly VideoPoint[];
  /** Every deployment of the workload, where a lossy subject finds its lossless twin. */
  deployments?: readonly VideoPoint[];
  /** Each hardware's official stage opening, which a subject from `unofficialRun` falls back to. */
  officialOpenings?: readonly VideoPoint[];
  /** Hardware color; a side from `unofficialRun` takes the overlay color. */
  colorFor: (key: string) => string;
  /** Modelled cost by `stagePointKey`. Separate runs can share an observation ID. */
  costs?: Readonly<Record<string, ResultCell['cost']>>;
  costTier?: CostTier;
  priceDialog?: ReactNode;
  unofficialRun?: string;
  initialSides?: VideoInitialData['sides'];
  /** The chart points the two sides play, for the chart's Playing and Baseline badges. */
  onPairChange?: (pair: StagePair) => void;
  /**
   * `StageOption.value` the reader picked (`v_vs`), or null for the subject's `defaultPairing`;
   * one the subject lacks pairs it by default too. Page state, so the chart can reset it with a new subject.
   */
  against: string | null;
  /** Null for the subject's default pairing, which stays out of the URL. */
  onAgainstChange: (value: string | null) => void;
  /** Plays the chart point with this key, as a chart click does. */
  onSubjectChange: (clipKey: string) => void;
  /** Plays a point against a `StageOption.value` in Wipe and asks for a reveal. */
  onShow: (point: VideoPoint, against: string) => void;
  onOpenTelemetry?: (pointKey: string) => void;
  /** Counts reveal requests; each scrolls the stage into view and focuses it once its reads land. */
  reveal: number;
  /** The drawn point the reader rests on in the chart; its clips are read ahead for its hover card. */
  peek?: string | null;
  /** The phone layout: a link that names no pair opens on `phonePairing`. */
  phone?: boolean;
  /** The cohort is still being read; a phone holds the stage block's place. */
  cohortLoading?: boolean;
}

const NO_POINTS: readonly VideoPoint[] = [];
const VIEW_ICONS = {
  wipe: PanelLeftDashed,
  side: Columns2,
  toggle: FlipHorizontal2,
  diff: Layers2,
};
const WORKSPACE =
  'grid min-w-0 items-start gap-4 lg:grid-cols-[minmax(0,1.88fr)_minmax(22rem,1fr)] lg:gap-6';
/** Whether a read side has a clip the stage can play. */
const playable = (side: ResultsClipSide) =>
  resultsClipGroups([side]).some((group) => [...group.clips.values()].some((clip) => clip.url));
const onRoster = (p: VideoPoint) => RESULTS_HARDWARE.some((key) => p.hardwareKey === key);
/** Strip geometry in px: a 92 px tile, the 40 px "+N" tile and the 8 px gap between them. */
const TILE = 92;
const MORE = 40;
const GAP = 8;
/** The most tiles the collapsed strip shows, so the prompt beside it stays the row's subject. */
const MAX_TILES = 3;
/** Four portrait tiles, up to eight before the strip hides at md (48rem). */
const INITIAL_STRIP_TILES = 4;
const WIDE_STRIP_TILES = 8;
const EMPTY_TILE = 'data:image/gif;base64,R0lGODlhAQABAAD/ACwAAAAAAQABAAACADs=';
/** The longest the stage holds the last pair for the next pair's first frames, in ms. */
const FRAME_WAIT_MS = 800;

/**
 * "FirstBlockCache + Sol-Attn" for a lossy side, so it never reads as its lossless twin, and
 * "FP8" for a side that is not at the BF16 reference's precision.
 */
const variantLabel = (p: VideoPoint) =>
  [precisionTag(p), isLossy(p) ? lossyLabel(optimizationsOf(p)) : null].filter(Boolean).join(' · ');

/** Use the compact deployment name unless another choice needs distinguishing. */
function pickerLabels(points: readonly VideoPoint[], locale: 'en' | 'zh', unofficialRun?: string) {
  const identity = (p: VideoPoint) =>
    [
      hardwareLabel(p.hardwareKey ?? ''),
      p.participating === null
        ? ''
        : layoutLabel({ participating: p.participating, server: null, replicas: null }, locale),
      variantLabel(p),
      p.runId === unofficialRun ? STRINGS[locale].unofficial : '',
    ]
      .filter(Boolean)
      .join(' · ');
  const names = new Map(points.map((p) => [stagePointKey(p), identity(p)]));
  const label = (p: VideoPoint) => names.get(stagePointKey(p)) ?? identity(p);
  const distinguish = (detail: (p: VideoPoint) => string | null | undefined) => {
    for (const [name, peers] of groupBy(points, label)) {
      if (peers.length < 2 || new Set(peers.map(detail)).size < 2) continue;
      for (const p of peers) names.set(stagePointKey(p), `${name} · ${detail(p) ?? '—'}`);
    }
  };
  distinguish((p) => p.results?.engine && engineLabel(p.results.engine));
  distinguish((p) => serverSplit(p, locale));
  distinguish((p) => p.observedAt?.slice(0, 10));
  distinguish((p) => `#${p.runId}`);
  return label;
}

export default function VideoResultsClips({
  points,
  openings,
  drawn = NO_POINTS,
  deployments = NO_POINTS,
  officialOpenings = NO_POINTS,
  colorFor,
  costs,
  costTier = 'h',
  priceDialog,
  unofficialRun,
  initialSides = {},
  onPairChange,
  against,
  onAgainstChange,
  onSubjectChange,
  onShow,
  onOpenTelemetry,
  reveal,
  peek = null,
  phone = false,
  cohortLoading = false,
}: VideoResultsClipsProps) {
  const locale = useLocale();
  const s = STRINGS[locale];
  const touch = useIsCoarsePointer();
  const sources = useRef<HTMLDetailsElement>(null);
  const viewHelp = touch ? s.viewHelpTouch : s.viewHelp;
  // Key by key, so a chart display switch does not render the clips again.
  const stage = {
    prompt: useStageValue('prompt'),
    view: useStageValue('view'),
    clip: useStageValue('clip'),
    swap: useStageValue('swap'),
  };
  // Callers pick one clip per hardware, which may be a lossy named run's.
  const selected = useMemo(() => points.filter(onRoster), [points]);
  const opening = useMemo(() => (openings ?? points).filter(onRoster), [openings, points]);
  /** Every deployment either side can play: each opening and each drawn point, once. */
  const offered = useMemo(
    () =>
      [...new Map([...opening, ...drawn].map((p) => [stagePointKey(p), p])).values()].toSorted(
        compareOffered,
      ),
    [opening, drawn],
  );
  const cache = useRef(new Map<string, ResultsClipSide | null>(Object.entries(initialSides)));
  const [revision, setRevision] = useState(0);
  /** Sources whose last read failed; a source added since is still pending, not missing. */
  const [failedKeys, setFailedKeys] = useState<ReadonlySet<string>>(new Set());
  const failed = failedKeys.size > 0;
  const [retry, setRetry] = useState(0);
  /**
   * A named run's point is read live when it has no published copy, so its read is kept apart
   * from published reads, except a published side, which holds whether or not the run is named.
   */
  const sideKey = (point: VideoPoint) => {
    const key = sourceKey(point);
    return point.runId === unofficialRun && !cache.current.get(key) ? `${key}\nlive` : key;
  };
  /** Undefined while its read is in flight; null when there is none. */
  const sideOf = (point: VideoPoint) => {
    const key = sideKey(point);
    if (cache.current.has(key)) return cache.current.get(key) ?? null;
    return failedKeys.has(key) ? null : undefined;
  };
  /** Whether a pairing candidate has clips: a read side says so, a stored one still being read may. */
  const mayPlay = (p: VideoPoint) => {
    const side = sideOf(p);
    return side === undefined ? mayHaveClips(p) : side !== null && playable(side);
  };
  const ownLead = (p: VideoPoint) =>
    officialCounterpart(p, deployments, officialOpenings, unofficialRun);
  /** The subject a selection plays, and the side it is compared with. */
  const pairFor = (clipKey: string | null, value: string | null) => {
    const picked = clipKey ? drawn.find((p) => stagePointKey(p) === clipKey) : undefined;
    const subject = stageSubject(
      [...opening, ...(picked && !opening.includes(picked) ? [picked] : [])].map((point) => ({
        point,
        side: sideOf(point),
      })),
      unofficialRun,
      clipKey,
    );
    // A candidate run is read against production on its own GPU.
    const own = subject ? ownLead(subject.point) : null;
    const options = subject ? stageOptions(subject.point, offered, deployments, own) : [];
    const fallback = subject ? defaultPairing(subject.point, own) : 'reference';
    // Clips with no sealed reference for any prompt would open beside an empty pane.
    const unreferenced =
      subject !== null &&
      subject.groups.length > 0 &&
      subject.groups.every((group) => resultsClipReference(group, NO_HIDDEN) === null);
    /** What plays when the link names no pair: `fallback`, or another GPU on a phone or without a reference. */
    const opened =
      (subject && fallback === 'reference' && (phone || unreferenced)
        ? phonePairing(subject.point, options, mayPlay)
        : null) ?? fallback;
    const named = subject ? pairingValue(value, subject.point, opening, own) : value;
    const option =
      options.find((item) => item.value === named) ??
      options.find((item) => item.value === opened) ??
      options.find((item) => item.value === fallback) ??
      options[0];
    return {
      picked,
      subject,
      own,
      options,
      option,
      fallback,
      opened,
      other: option?.point ?? null,
    };
  };
  type Pair = ReturnType<typeof pairFor>;
  const ready = ({ subject, other }: Pair) =>
    subject !== null && !subject.pending && (other === null || sideOf(other) !== undefined);
  // The reader's pick: the chart's badges and the Compare row follow it at once.
  const next = useMemo(
    () => pairFor(stage.clip, against),
    [
      opening,
      drawn,
      revision,
      failedKeys,
      unofficialRun,
      selected,
      deployments,
      officialOpenings,
      stage.clip,
      against,
      phone,
    ],
  );
  const nextReady = ready(next);
  // A phone's opening pair is not the link's default, so the URL names it once its clips are
  // read, and a shared link reopens the same two clips on any screen. A wider screen that opens
  // on another GPU for want of a reference leaves the link as it is.
  const openedPair =
    against === null &&
    nextReady &&
    next.option?.value === next.opened &&
    next.opened !== next.fallback
      ? next.opened
      : null;
  useEffect(() => {
    if (!openedPair) return;
    // Hydration renders with the server's guess, so the URL and the screen are read here.
    const live = parseStage(location.search);
    if (live.vs === null && matchMedia(MOBILE_VIEWPORT_QUERY).matches)
      writeStage({ ...live, vs: openedPair });
  }, [openedPair]);
  /** The first frames a pair shows for a prompt. */
  const framesOf = (
    { subject: shown, option: choice, other: paired }: Pair,
    prompt: string | null,
  ) => {
    const shownGroup = stagePrompt(shown?.groups ?? [], prompt);
    const own = shown?.side ? shownGroup?.clips.get(shown.side.hardwareKey)?.posterUrl : undefined;
    const pairedSide = paired ? sideOf(paired) : null;
    const pairs =
      !choice || choice.kind === 'reference'
        ? resultsClipReference(shownGroup, NO_HIDDEN)?.posterUrl
        : pairedSide
          ? pairedGroup(resultsClipGroups([pairedSide]), shownGroup)?.clips.get(
              pairedSide.hardwareKey,
            )?.posterUrl
          : undefined;
    return [own, pairs].filter((url): url is string => Boolean(url));
  };
  const nextFrames = nextReady ? framesOf(next, stage.prompt) : [];
  const nextFramesKey = nextFrames.join('\n');
  /** First frames that loaded, failed or ran out of time; the stage waits for no others. */
  const [settledFrames, setSettledFrames] = useState<ReadonlySet<string>>(new Set());
  /** First frames that loaded, which the stage's idle frame never covers. */
  const [loadedFrames, setLoadedFrames] = useState<ReadonlySet<string>>(new Set());
  const requestedFrames = useRef(new Set<string>());
  const frameTimers = useRef<ReturnType<typeof setTimeout>[]>([]);
  useEffect(() => () => frameTimers.current.forEach(clearTimeout), []);
  useEffect(() => {
    for (const url of nextFramesKey.split('\n')) {
      if (!url || requestedFrames.current.has(url)) continue;
      requestedFrames.current.add(url);
      const settle = () => setSettledFrames((previous) => new Set([...previous, url]));
      const image = new Image();
      image.addEventListener(
        'load',
        () => {
          setLoadedFrames((previous) => new Set([...previous, url]));
          settle();
        },
        { once: true },
      );
      image.addEventListener('error', settle, { once: true });
      image.src = url;
      // A slow frame shows black for a moment rather than hold the last pair.
      frameTimers.current.push(setTimeout(settle, FRAME_WAIT_MS));
    }
  }, [nextFramesKey]);
  // The stage and readout keep the last pair on screen until the next pair's reads land, as
  // the inference chart keeps its data while it refetches, dimmed by `motion-stale`. They also
  // keep it, undimmed, until the next pair's first frames load. A switch so never blanks the
  // stage or collapses the prompt row above it.
  const shownNext = nextReady && nextFrames.every((url) => settledFrames.has(url));
  // The pair itself, not its selection: a workload switch keeps `v_clip` and `v_vs` but draws
  // other points, so a selection read again against them would name nothing to hold.
  // Its costs too: after a model or run switch the current projection no longer prices its points.
  const [held, setHeld] = useState<{
    pair: Pair;
    prompt: string | null;
    costs: VideoResultsClipsProps['costs'];
  } | null>(null);
  // The first ready pair is on screen as soon as it is read, so it is held at once; only a switch
  // away from a held pair waits for frames.
  if ((nextReady && !held) || (shownNext && (held?.pair !== next || held.prompt !== stage.prompt)))
    setHeld({ pair: next, prompt: stage.prompt, costs });
  const costOf = (key: string) => costs?.[key] ?? held?.costs?.[key];
  // A selection with nothing to play shows that at once instead of holding the last pair.
  const heldPair = !shownNext && held && next.subject !== null ? held.pair : null;
  const holding = heldPair !== null;
  // A hold that waited on a read stays dimmed through its first frames, so the last pair never
  // brightens just before the next replaces it.
  const [reading, setReading] = useState(false);
  if (holding && !nextReady && !reading) setReading(true);
  if (!holding && reading) setReading(false);
  const stale = holding && (reading || !nextReady);
  const { subject, option, other } = holding ? heldPair : next;
  const shownPrompt = holding && held ? held.prompt : stage.prompt;
  const wantedPoints = [
    ...new Set([
      ...selected,
      ...opening,
      ...(next.picked ? [next.picked] : []),
      ...(next.other ? [next.other] : []),
    ]),
  ];
  // Callers rebuild `points` on every render; reads restart only when the set of sides changes.
  const wantedKey = wantedPoints.map(sourceKey).join('\n');
  const wanted = useMemo(() => wantedPoints, [wantedKey]);
  // Derived in render, so it is true from the render that asks for a new side, not one effect later.
  const loading = wanted.some((point) => sideOf(point) === undefined);
  useEffect(() => {
    const controller = new AbortController();
    const missing = wanted.flatMap((point) => {
      const key = sideKey(point);
      return cache.current.has(key) ? [] : [{ point, key }];
    });
    setFailedKeys((previous) => (previous.size > 0 ? new Set() : previous));
    void Promise.allSettled(
      missing.map(async ({ point, key }) => {
        const side = await readPointSide(point, unofficialRun, controller.signal);
        if (controller.signal.aborted) return null;
        cache.current.set(key, side);
        setRevision((n) => n + 1);
        return side;
      }),
    ).then((results) => {
      if (controller.signal.aborted) return;
      setFailedKeys(
        new Set(
          missing.filter((_, index) => results[index].status === 'rejected').map(({ key }) => key),
        ),
      );
    });
    return () => controller.abort();
  }, [wanted, retry, unofficialRun]);
  // A rested-on chart point's read never counts as loading; moving on to another point drops it.
  /** Rested-on points whose read failed, so their hover card stops waiting; a click reads again. */
  const [failedPeeks, setFailedPeeks] = useState<ReadonlySet<string>>(new Set());
  const peeked = useMemo(
    () => (peek ? drawn.find((p) => stagePointKey(p) === peek) : undefined),
    [peek, drawn],
  );
  useEffect(() => {
    if (!peeked) return undefined;
    const key = sideKey(peeked);
    if (cache.current.has(key) || wanted.some((p) => sideKey(p) === key)) return undefined;
    const controller = new AbortController();
    readPointSide(peeked, unofficialRun, controller.signal)
      .then((side) => {
        if (controller.signal.aborted) return;
        cache.current.set(key, side);
        setRevision((n) => n + 1);
      })
      .catch(() => {
        if (!controller.signal.aborted) setFailedPeeks((previous) => new Set([...previous, key]));
      });
    return () => controller.abort();
  }, [peeked, wanted, unofficialRun]);
  const stageRef = useRef<HTMLDivElement>(null);
  const showFrame = useRef<ShowFrame>(null);
  const revealed = useRef(reveal);
  // Wait for the selected deployment before scrolling to its player.
  useEffect(() => {
    if (reveal === revealed.current || loading) return;
    revealed.current = reveal;
    document.querySelector(`#${STAGE_ID}`)?.scrollIntoView({ block: 'nearest' });
    // Space and T act on the focused stage.
    stageRef.current?.focus({ preventScroll: true });
  }, [reveal, loading]);
  // A failed preview falls back to the original. A failed original leaves its checks readable.
  const [failedMedia, setFailedMedia] = useState<ReadonlySet<string>>(new Set());
  const groups = subject?.groups ?? [];
  const group = stagePrompt(groups, shownPrompt);
  const playing = next.subject ? stagePointKey(next.subject.point) : null;
  const baseline = next.other ? stagePointKey(next.other) : null;
  // Each read point lends its first frame of the shown prompt, or null when it has none.
  const postersJson = useMemo(
    () =>
      JSON.stringify(
        [...new Set([...wanted, ...drawn])].flatMap((p) => {
          const side = sideOf(p);
          if (side === undefined)
            return failedPeeks.has(sideKey(p)) ? [[stagePointKey(p), null, null]] : [];
          const found = side
            ? pairedGroup(resultsClipGroups([side]), group)?.clips.get(side.hardwareKey)
            : undefined;
          return [
            [stagePointKey(p), found?.posterUrl ?? null, found?.previewUrl || found?.url || null],
          ];
        }),
      ),
    [wanted, drawn, revision, failedKeys, failedPeeks, group],
  );
  // Before paint, so the chart's badges and hover card never lag the stage they describe.
  const promptId = group ? caseOf(group) : null;
  const promptSeed = group?.seed ?? null;
  useLayoutEffect(() => {
    const read: [string, string | null, string | null][] = JSON.parse(postersJson);
    onPairChange?.({
      playing,
      baseline,
      posters: Object.fromEntries(read.map(([key, poster]) => [key, poster])),
      media: Object.fromEntries(read.map(([key, , media]) => [key, media])),
      prompt: promptId === null || promptSeed === null ? null : { id: promptId, seed: promptSeed },
    });
  }, [playing, baseline, postersJson, promptId, promptSeed, onPairChange]);
  const clip = group && subject?.side ? (group.clips.get(subject.side.hardwareKey) ?? null) : null;
  const reference = resultsClipReference(group, NO_HIDDEN);
  const point = subject?.point;
  const hardware = point?.hardwareKey ?? '';
  const otherSide = other ? sideOf(other) : null;
  // The other side plays its clip of the subject's prompt, seed and take.
  const otherClip = useMemo(() => {
    const match = otherSide && pairedGroup(resultsClipGroups([otherSide]), group);
    return match ? (match.clips.get(otherSide.hardwareKey) ?? null) : null;
  }, [otherSide, group]);
  const media = (url = '', previewUrl?: string) => {
    if (!failedMedia.has(url))
      return {
        url,
        previewUrl: previewUrl && !failedMedia.has(previewUrl) ? previewUrl : undefined,
      };
    return {
      url: '',
      retry: () =>
        setFailedMedia((previous) => {
          const remaining = new Set(previous);
          remaining.delete(url);
          return remaining;
        }),
    };
  };
  const colorOf = (p: VideoPoint) =>
    p.runId === unofficialRun ? overlayRunColor(0) : colorFor(p.hardwareKey ?? '');
  const sameHardware = other && point && other.hardwareKey === point.hardwareKey;
  /** A chart point's side: its clip of the shown prompt, or why it has none. */
  const pointSide = (
    p: VideoPoint,
    found: ResultsClip | null,
    pending: boolean,
    variant: string,
  ): StageClip => {
    const { engine } = resultMetadata(p);
    const label = hardwareLabel(p.hardwareKey ?? '');
    const counted = sameHardware && p.participating && other.participating !== point.participating;
    const compactLabel = counted
      ? `${label} ×${p.participating}`
      : sameHardware
        ? p === point
          ? s.playingConfig
          : s.pairing
        : undefined;
    return {
      source: stagePointKey(p),
      id: p.hardwareKey ?? '',
      label,
      compactLabel,
      engine: engine ? engineLabel(engine) : undefined,
      meta: [
        sameHardware && !counted ? label : '',
        !counted && typeof p.participating === 'number' ? s.gpu(p.participating) : '',
        variant,
      ]
        .filter(Boolean)
        .join(' · '),
      color: colorOf(p),
      ...media(found?.url, found?.previewUrl),
      posterUrl: found?.posterUrl,
      empty: found ? s.unpublishedMedia : pending ? s.loading : s.missing,
      unofficial: unofficialRun !== undefined && p.runId === unofficialRun,
    };
  };
  const a: StageClip | null = point
    ? pointSide(point, clip, subject.pending, variantLabel(point))
    : null;
  const b: StageClip =
    !option || option.kind === 'reference'
      ? {
          source: 'reference',
          id: 'reference',
          label: s.referenceShort,
          meta: s.official,
          color: null,
          ...media(reference?.url, reference?.previewUrl),
          posterUrl: reference?.posterUrl,
          empty: subject?.pending ? s.loading : s.noReference,
        }
      : other
        ? pointSide(
            other,
            otherClip,
            otherSide === undefined,
            option.kind === 'twin'
              ? [precisionTag(other), s.lossless].filter(Boolean).join(' · ')
              : variantLabel(other),
          )
        : {
            source: 'twin',
            id: hardware,
            label: s.twin(hardwareLabel(hardware)),
            meta: '',
            color: a?.color ?? null,
            url: '',
            empty: s.noTwin,
          };
  // The Compare row and its pairing follow the reader's pick at once, not the held pair.
  const nextHardware = next.subject?.point.hardwareKey ?? '';
  const configLabel = useMemo(
    () => pickerLabels(offered, locale, unofficialRun),
    [offered, locale, unofficialRun],
  );
  const badge = (p: VideoPoint | null) => (
    <PickerMetrics
      s={s}
      seconds={p?.p50}
      price={p && costs?.[stagePointKey(p)]?.participating?.perVideo}
    />
  );
  const optionLabel = (item: StageOption) => {
    if (item.kind === 'reference') return s.referenceShort;
    if (item.kind === 'twin' || !item.point) return s.twin(hardwareLabel(nextHardware));
    const name = configLabel(item.point);
    return item.point === next.own ? `${name} ${s.official}` : name;
  };
  // A held pair may belong to the previous selection or workload.
  const telemetry = (shown: string, selectedKey: string | null) =>
    onOpenTelemetry && shown === selectedKey ? () => onOpenTelemetry(shown) : undefined;
  const openSources = () => {
    const details = sources.current;
    if (!details) return;
    track('video_results_reference_sources_revealed');
    details.open = true;
    details.querySelector('summary')?.focus({ preventScroll: true });
    details.scrollIntoView({ block: 'center' });
  };
  const paired = Boolean(a?.url && b.url);
  const viewModes = (
    <div className="@container/views flex min-w-0 items-center gap-1.5 max-[343px]:gap-1">
      <SegmentedToggle
        role="group"
        ariaLabel={s.view}
        value={stage.view}
        size="sm"
        className="border-transparent bg-foreground/5 max-md:flex-1 dark:border-transparent"
        activeButtonClassName="bg-foreground text-background"
        // Four modes and the help button fit the card from a 320 px screen up.
        buttonClassName="whitespace-nowrap max-md:flex-auto max-[400px]:px-1 max-[374px]:text-xs max-[343px]:px-0.5 max-[343px]:tracking-tight"
        options={STAGE_VIEWS.map((mode) => {
          const Icon = VIEW_ICONS[mode];
          return {
            icon: <Icon aria-hidden="true" className="size-3.5 max-md:hidden" />,
            value: mode,
            label: s.views[mode],
            title: viewHelp[mode],
            testId: `video-results-view-${mode}`,
          };
        })}
        onValueChange={(view) => {
          track('video_results_clips_view', { view });
          writeStage({ ...parseStage(location.search), view });
        }}
      />
      <InfoHelp
        label={s.label}
        value="clip-metrics"
        triggerTestId="video-results-metrics-help"
        // Clear of the view switcher beside it.
        triggerClassName="[--hit-x:4px]"
      >
        {/* Hover titles never show on touch, so the shown view's gestures lead the help. */}
        <p>{viewHelp[stage.view]}</p>
        <p>{s.metricsHelp}</p>
      </InfoHelp>
      {stage.view === 'wipe' && (
        <span className="ml-auto hidden items-center gap-1.5 text-xs text-muted-foreground md:@min-[38rem]/views:inline-flex">
          <MoveHorizontal aria-hidden="true" className="size-3.5" />
          {s.divider}
        </span>
      )}
    </div>
  );
  const deploymentSelect = (
    <ConfigSelect
      key="deployment"
      color={next.subject ? colorOf(next.subject.point) : null}
      ariaLabel={s.playingConfig}
      testId="video-results-config"
      value={playing ?? ''}
      options={offered.map((p) => ({
        value: stagePointKey(p),
        label: configLabel(p),
        badge: badge(p),
      }))}
      onValueChange={(value) => {
        const config = offered.find((p) => stagePointKey(p) === value);
        if (!config) return;
        track('video_results_compare_selected', {
          gpu: config.hardwareKey,
          gpu_count: config.participating,
        });
        onSubjectChange(value);
      }}
    />
  );
  const baselineSelect = next.option && (
    <ConfigSelect
      key="baseline"
      color={next.other ? colorOf(next.other) : null}
      ariaLabel={s.pairing}
      testId="video-results-against"
      value={next.option.value}
      options={next.options.map((item) => ({
        value: item.value,
        label: optionLabel(item),
        badge: item.kind === 'reference' ? null : badge(item.point),
      }))}
      onValueChange={(value) => {
        const choice = next.options.find((item) => item.value === value);
        track('video_results_against_selected', {
          against: choice?.kind,
          gpu: choice?.point?.hardwareKey ?? null,
          gpu_count: choice?.point?.participating ?? null,
        });
        // Only the default every screen shares stays out of the URL.
        onAgainstChange(value === next.fallback && next.opened === next.fallback ? null : value);
      }}
    />
  );
  const pickPrompt = (item: ResultsClipGroup, index: number, poster: boolean, strip = false) => {
    track('video_results_prompt_selected', {
      index,
      case: caseOf(item),
      poster,
      ...(strip && { source: 'strip' }),
    });
    writeStage({ ...parseStage(location.search), prompt: promptKey(item) });
  };
  const selectedPrompt = stagePrompt(groups, stage.prompt);
  const fit = { maxWidth: stage.view === 'side' ? STAGE_FIT_WIDTH.side : STAGE_FIT_WIDTH.overlay };
  return (
    <section
      id="comparison-clips"
      aria-label={s.label}
      data-testid="video-results-clips"
      className="min-w-0 scroll-mt-24 space-y-4"
    >
      <p role="status" className="sr-only">
        {loading ? s.loading : ''}
      </p>
      {failed && (
        <div role="status" className="flex flex-wrap items-center gap-3 text-sm">
          <span>{s.error}</span>
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              track('video_results_clips_retry');
              setRetry((n) => n + 1);
            }}
          >
            {s.retry}
          </Button>
        </div>
      )}
      {/* Until the cohort and the first pair are read, the stage holds its height instead of
          saying no clips exist. */}
      {subject?.pending || (cohortLoading && !point) ? (
        <ClipsSkeleton />
      ) : a && point ? (
        <>
          <div className={WORKSPACE}>
            <div className="min-w-0 max-md:contents md:space-y-3" data-testid="video-results-lead">
              <div className="mx-auto flex w-full min-w-0 flex-col gap-2.5" style={fit}>
                {paired && viewModes}
                <div
                  className="motion-stale"
                  data-stale={stale || undefined}
                  aria-busy={stale || undefined}
                  data-testid="video-results-pair"
                >
                  <VideoClipStage
                    ref={stageRef}
                    showFrame={showFrame}
                    a={a}
                    b={b}
                    view={stage.view}
                    selection={JSON.stringify([a.source, b.source, group?.key ?? null])}
                    prompt={group?.prompt}
                    fps={resultMetadata(point).fps}
                    frames={point.frameCount}
                    onMediaError={(url) =>
                      setFailedMedia((previous) => new Set([...previous, url]))
                    }
                    loadedFrames={loadedFrames}
                    swapped={stage.swap}
                    onSwappedChange={(swap) => writeStage({ ...parseStage(location.search), swap })}
                  />
                </div>
              </div>
              <PromptRow
                fullRow={stage.view === 'side' && !phone}
                groups={groups}
                group={selectedPrompt}
                s={s}
                onPick={pickPrompt}
              />
            </div>
            <div
              className="motion-stale min-w-0 lg:border-l lg:border-border/30 lg:pl-5"
              data-stale={stale || undefined}
              aria-busy={stale || undefined}
            >
              <VideoClipReadout
                onEvidence={(role, seconds) => {
                  track('video_results_visual_seek', { side: role });
                  if (paired) writeStage({ ...parseStage(location.search), view: 'toggle' });
                  showFrame.current?.(role, seconds);
                  stageRef.current?.focus({ preventScroll: true });
                  stageRef.current?.scrollIntoView({ block: 'center' });
                }}
                swapped={stage.swap}
                costTier={costTier}
                priceDialog={priceDialog}
                prompts={
                  groups.length > 1 && (
                    <PromptStrip
                      groups={groups}
                      group={selectedPrompt}
                      s={s}
                      onPick={(item, index, poster) => pickPrompt(item, index, poster, true)}
                    />
                  )
                }
                controls={
                  <div data-testid="video-results-compare" className="grid grid-cols-2 gap-3">
                    {stage.swap
                      ? [deploymentSelect, baselineSelect]
                      : [baselineSelect, deploymentSelect]}
                  </div>
                }
                kind={option?.kind ?? 'reference'}
                a={{
                  name: a.label,
                  label: configLabel(point),
                  pill: a,
                  onOpen: telemetry(a.source, playing),
                  point,
                  clip,
                  cost: costOf(a.source),
                  side: subject?.side,
                }}
                b={{
                  name: option?.kind === 'twin' ? s.twin(hardwareLabel(hardware)) : b.label,
                  label: other ? configLabel(other) : b.label,
                  pill: b,
                  onOpen:
                    b.source === 'reference' && reference && !holding
                      ? openSources
                      : telemetry(b.source, baseline),
                  point: other,
                  clip: other && otherSide === undefined ? undefined : otherClip,
                  cost: costOf(b.source),
                  side: otherSide,
                }}
              />
            </div>
          </div>
          <QualityMethod
            leads={selected.map((lead) => ({ point: lead, side: sideOf(lead) }))}
            namedRun={unofficialRun}
            onShowMe={(target) => onShow(target, 'reference')}
          />
          <details
            ref={sources}
            data-testid="video-results-sources"
            className="group/sources min-w-0 text-xs"
            onToggle={(event) =>
              track('video_results_sources_toggled', { enabled: event.currentTarget.open })
            }
          >
            <summary
              className="flex w-fit cursor-pointer list-none items-center gap-1.5 text-muted-foreground hover:text-foreground [&::-webkit-details-marker]:hidden"
              tabIndex={0}
            >
              <ChevronRight
                aria-hidden="true"
                className="size-3.5 transition-transform group-open/sources:rotate-90"
              />
              {s.sources}
            </summary>
            {(a.previewUrl || b.previewUrl) && (
              <p className="mt-3 text-muted-foreground">{s.webEncode}</p>
            )}
            <ScrollFade className="mt-3 overflow-x-auto">
              <table className="w-full min-w-[44rem] text-left">
                <thead className="whitespace-nowrap text-muted-foreground">
                  <tr>
                    <th className="pr-3 font-medium">{s.source}</th>
                    <th className="pr-3 font-medium">{s.run}</th>
                    <th className="pr-3 font-medium">{s.artifact}</th>
                    <th className="pr-3 font-medium">{s.runtime}</th>
                    <th className="pr-3 font-medium">{s.approval}</th>
                    <th className="font-medium">{s.media}</th>
                  </tr>
                </thead>
                <tbody>
                  <SourceRow label={a.label} point={point} url={clip?.url} s={s} />
                  {other && <SourceRow label={b.label} point={other} url={otherClip?.url} s={s} />}
                  {reference && b.source === 'reference' && (
                    <tr className="border-t align-top">
                      <td className="pr-3 whitespace-nowrap">
                        <span className="inline-flex items-center gap-1">
                          {s.reference}
                          <InfoHelp label={s.reference} value="reference-method">
                            {s.referenceNote}
                            {reference.hardware?.length
                              ? s.referenceHardware(reference.hardware.map(hardwareLabel))
                              : null}
                          </InfoHelp>
                        </span>
                      </td>
                      <td className="pr-3">—</td>
                      <td className="pr-3 break-all" title={reference.receipt_sha256}>
                        {reference.receipt_sha256.slice(0, 12)}
                      </td>
                      <td className="pr-3 break-all">
                        Diffusers {reference.diffusers_revision.slice(0, 12)} ·{' '}
                        {s.schedule(reference.denoising_updates, reference.sigma_points)}
                      </td>
                      <td className="pr-3">—</td>
                      <td className="whitespace-nowrap">
                        <MediaLink
                          url={reference.url}
                          label={s.media}
                          onOpen={() => track('video_results_reference_opened')}
                        />
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </ScrollFade>
          </details>
        </>
      ) : (
        !loading && <p className="text-sm text-muted-foreground">{s.noPair}</p>
      )}
    </section>
  );
}

const METRIC_COLUMNS =
  'ml-auto grid w-30 shrink-0 grid-cols-2 gap-1 text-right text-xs tabular-nums sm:w-36';

/** Format only the options in an open list. The closed trigger shows the label alone. */
function PickerMetrics({
  s,
  seconds,
  price,
}: {
  s: Strings;
  seconds?: number | null;
  price?: number | null;
}) {
  const median = measured(seconds);
  return (
    <span data-option-metrics className={METRIC_COLUMNS}>
      <span>
        <span className="sr-only"> {s.pickerMedian} </span>
        {median === null ? '—' : `${median} s`}
      </span>
      <span>
        <span className="sr-only"> {s.pickerCost} </span>
        {dollars(price) ?? '—'}
      </span>
    </span>
  );
}

/** The baseline and deployment menus share column headings and a compact trigger. */
function ConfigSelect({
  color,
  ariaLabel,
  testId,
  value,
  options,
  onValueChange,
}: {
  color: string | null;
  ariaLabel: string;
  testId: string;
  value: string;
  options: SearchableSelectOption[];
  onValueChange: (value: string) => void;
}) {
  const s = STRINGS[useLocale()];
  const selected = options.find((option) => option.value === value)?.label;
  const heading = (
    <span className="flex items-center gap-2 pr-6">
      <span>
        {s.pickerBasis}
        <span className="hidden sm:inline"> · </span>
        <span className="block sm:inline">{s.pickerGpuCount}</span>
      </span>
      <span className={METRIC_COLUMNS}>
        <span>{s.pickerMedian}</span>
        <span>{s.pickerCost}</span>
      </span>
    </span>
  );
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <label
        htmlFor={testId}
        className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground"
      >
        <SideDot color={color} />
        {ariaLabel}
      </label>
      <SearchableSelect
        triggerId={testId}
        triggerTestId={testId}
        initialLabel={selected}
        className="h-auto min-h-11 flex-1 gap-1 px-2 py-1 font-medium max-[360px]:text-xs md:h-auto md:min-h-9 [&>span]:break-words [&>span]:whitespace-normal"
        // Names the side and its pick, as a native select did.
        triggerAriaLabel={`${ariaLabel}: ${selected ?? ''}`}
        size="sm"
        searchable={options.length > 8}
        placeholder={ariaLabel}
        contentClassName="flex max-h-[var(--radix-popover-content-available-height)] min-w-[min(26rem,calc(100vw-1rem))] flex-col [&_[role=option]]:[overflow-wrap:anywhere] max-md:[&_[role=option]]:min-h-11"
        value={value}
        groups={[
          { label: options.some((option) => option.badge) ? ariaLabel : '', heading, options },
        ]}
        onValueChange={onValueChange}
      />
    </div>
  );
}

/** Keep the player and readout in place while the initial pair loads. */
function ClipsSkeleton() {
  return (
    <div aria-hidden="true" className={WORKSPACE} data-testid="video-results-clips-skeleton">
      <div className="mx-auto w-full space-y-3" style={{ maxWidth: STAGE_FIT_WIDTH.overlay }}>
        <Skeleton className="h-11 w-full md:h-8 md:w-96" />
        <Skeleton className="aspect-video w-full rounded-lg" />
        <Skeleton className="h-8 w-full max-md:h-24" />
        <Skeleton className="h-18 w-full" />
      </div>
      <Skeleton className="h-96 w-full" />
    </div>
  );
}

function SourceRow({
  label,
  point,
  url,
  s,
}: {
  label: string;
  point: VideoPoint;
  url?: string;
  s: Strings;
}) {
  return (
    <tr className="border-t align-top">
      <td className="pr-3 whitespace-nowrap">{label}</td>
      <td className="pr-3 break-all">{point.runId}</td>
      <td className="pr-3 break-all">{point.artifactId}</td>
      <td className="pr-3 break-all">{point.runtime || '—'}</td>
      <td className="pr-3 whitespace-nowrap">
        {point.approved === true ? s.approved : s.unapproved}
      </td>
      <td className="whitespace-nowrap">
        <MediaLink
          url={url}
          label={s.media}
          onOpen={() => track('video_results_media_source_opened', { gpu: point.hardwareKey })}
        />
      </td>
    </tr>
  );
}

function MediaLink({ url, label, onOpen }: { url?: string; label: string; onOpen: () => void }) {
  return url ? (
    <a className="underline" href={url} onClick={onOpen}>
      {label}
    </a>
  ) : (
    '—'
  );
}

const caseOf = (group: ResultsClipGroup) =>
  [...group.clips.values()][0]?.record.caseId ?? promptKey(group);

/** "take N" tells a group apart only when another loaded take shares its prompt and seed. */
const namesTake = (groups: readonly ResultsClipGroup[], group: ResultsClipGroup) =>
  groups.some(
    (other) => other !== group && other.prompt === group.prompt && other.seed === group.seed,
  );

const NO_HIDDEN: ReadonlySet<string> = new Set();

/** A shorter side-by-side player has room below it for a whole row of prompts. */
function PromptRow({
  groups,
  group,
  s,
  onPick,
  fullRow,
}: {
  groups: readonly ResultsClipGroup[];
  group: ResultsClipGroup | null;
  s: Strings;
  onPick: (group: ResultsClipGroup, index: number, poster: boolean) => void;
  fullRow: boolean;
}) {
  const row = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(Infinity);
  const [expanded, setExpanded] = useState(false);
  /** Posters that failed to load; their tiles fall back to the next poster, then to text. */
  const [failedPosters, setFailedPosters] = useState<ReadonlySet<string>>(new Set());
  useLayoutEffect(() => {
    const element = row.current;
    if (!element || typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(() => setWidth(element.clientWidth));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  const limit = fullRow && Number.isFinite(width) ? groups.length : MAX_TILES;
  const fits = (room: number) => Math.min(limit, Math.floor(room / (TILE + GAP)));
  const count = expanded
    ? groups.length
    : groups.length <= fits(width + GAP)
      ? groups.length
      : Math.max(1, fits(width - MORE));
  const head = groups.slice(0, count);
  const shown = !group || head.includes(group) ? head : [...head.slice(0, count - 1), group];
  const rest = groups.length - shown.length;
  return (
    <div
      ref={row}
      data-testid="video-results-prompt-row"
      className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-3 max-md:order-last"
    >
      {groups.length > 1 && (
        <div
          role="group"
          aria-label={s.prompts}
          data-testid="video-results-prompts"
          className={cn(
            // The padding keeps the selected tile's ring inside the clip. A phone picks prompts
            // from the strip under the stage, which shows them all.
            '-m-0.5 flex min-w-0 items-start gap-2 p-0.5 max-md:hidden',
            expanded ? 'basis-full flex-wrap' : 'overflow-hidden max-[820px]:basis-full',
            fullRow && 'basis-full',
          )}
        >
          <PromptTiles
            items={shown}
            groups={groups}
            group={group}
            s={s}
            failedPosters={failedPosters}
            onPosterError={(url) => setFailedPosters((previous) => new Set([...previous, url]))}
            onPick={onPick}
          />
          {(rest > 0 || expanded) && (
            <button
              type="button"
              data-testid="video-results-prompts-more"
              aria-expanded={expanded}
              aria-label={expanded ? s.fewerPrompts : s.morePrompts(rest)}
              title={expanded ? s.fewerPrompts : s.morePrompts(rest)}
              className={cn(
                styles.hit,
                'relative h-13 w-10 shrink-0 rounded-md border border-dashed border-border bg-muted/20 text-2xs font-medium text-muted-foreground hover:border-foreground hover:text-foreground',
              )}
              onClick={() => {
                track('video_results_prompts_expanded', { enabled: !expanded });
                setExpanded(!expanded);
              }}
            >
              {expanded ? s.less : `+${rest}`}
            </button>
          )}
        </div>
      )}
      {group ? (
        <PromptLine group={group} take={namesTake(groups, group)} s={s} fullRow={fullRow} />
      ) : (
        <span className="flex-1" />
      )}
    </div>
  );
}

/** The tiles of `items`, for the prompt row or the phone strip. */
function PromptTiles({
  items,
  groups,
  group,
  s,
  failedPosters,
  onPosterError,
  onPick,
  stripPosters,
}: {
  items: readonly ResultsClipGroup[];
  groups: readonly ResultsClipGroup[];
  group: ResultsClipGroup | null;
  s: Strings;
  /** Posters that failed to load; their tiles fall back to the next poster, then to text. */
  failedPosters: ReadonlySet<string>;
  onPosterError: (url: string) => void;
  onPick: (group: ResultsClipGroup, index: number, poster: boolean) => void;
  stripPosters?: ReadonlySet<string>;
}) {
  return items.map((item, index) => {
    // The clip whose first frame a tile shows: the reference's, else the first clip's.
    const face = [resultsClipReference(item, NO_HIDDEN), [...item.clips.values()][0]].find(
      (clip) => clip?.posterUrl && !failedPosters.has(clip.posterUrl),
    );
    const poster = face?.posterUrl;
    const take = namesTake(groups, item) ? s.take(item.take) : null;
    return (
      <PromptTile
        key={item.key}
        prompt={promptKey(item)}
        caseId={caseOf(item)}
        label={poster ? take : [`${s.seed} ${item.seed}`, take].filter(Boolean).join(' · ')}
        poster={poster}
        preview={face?.previewUrl}
        pressed={item === group}
        strip={stripPosters !== undefined}
        deferredIndex={
          stripPosters !== undefined &&
          index >= INITIAL_STRIP_TILES &&
          item !== group &&
          !stripPosters.has(promptKey(item))
            ? index
            : undefined
        }
        onPick={() => onPick(item, groups.indexOf(item), Boolean(poster))}
        onPosterError={onPosterError}
      />
    );
  });
}

/**
 * A phone's prompt picker under the stage: every prompt's tile in one row that scrolls sideways
 * and snaps, the next tile cut by the card's edge. A sideways swipe scrolls the row and an
 * upright one the page; a tap picks the prompt as a tile in the prompt row does.
 */
function PromptStrip({
  groups,
  group,
  s,
  onPick,
}: {
  groups: readonly ResultsClipGroup[];
  group: ResultsClipGroup | null;
  s: Strings;
  onPick: (group: ResultsClipGroup, index: number, poster: boolean) => void;
}) {
  const strip = useRef<HTMLDivElement>(null);
  const [stripPosters, setStripPosters] = useState<ReadonlySet<string>>(new Set());
  // Selection can move twice before the observer delivers its first batch.
  useLayoutEffect(() => {
    if (!group) return;
    const key = promptKey(group);
    setStripPosters((seen) => (seen.has(key) ? seen : new Set(seen).add(key)));
  }, [group]);
  // Native lazy loading looks several screens ahead in a horizontal scroller. Give the
  // stage a head start and admit one more tile on either side of the visible strip.
  useEffect(() => {
    const row = strip.current;
    if (!row || groups.length <= INITIAL_STRIP_TILES) return;
    if (typeof IntersectionObserver === 'undefined') {
      setStripPosters(new Set(groups.map(promptKey)));
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        const nearby = entries.filter((entry) => entry.isIntersecting);
        if (nearby.length === 0) return;
        for (const { target } of nearby) observer.unobserve(target);
        setStripPosters((previous) => {
          const next = new Set(previous);
          for (const { target } of nearby) next.add((target as HTMLElement).dataset.stripPrompt!);
          return next;
        });
      },
      { root: row, rootMargin: `0px ${TILE + GAP}px` },
    );
    row.querySelectorAll('[data-strip-prompt]').forEach((tile, index) => {
      if (index >= INITIAL_STRIP_TILES) observer.observe(tile);
    });
    return () => observer.disconnect();
  }, [groups]);
  const [failedPosters, setFailedPosters] = useState<ReadonlySet<string>>(new Set());
  const shown = group?.key;
  // The shown prompt's tile stays in view; only the row scrolls, never the page.
  useLayoutEffect(() => {
    const row = strip.current;
    const tile = row?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (!row || !tile || row.clientWidth === 0) return;
    const box = row.getBoundingClientRect();
    const at = tile.getBoundingClientRect();
    if (at.left < box.left || at.right > box.right) row.scrollLeft += at.left - box.left - 12;
  }, [shown]);
  return (
    <div
      ref={strip}
      role="group"
      aria-label={s.prompts}
      data-testid="video-results-prompt-strip"
      // The row bleeds to the card's edges, so a cut tile shows there is more to swipe to.
      className="-mx-3 flex snap-x scroll-px-3 items-start gap-2 overflow-x-auto overscroll-x-contain px-3 py-0.5 [scrollbar-width:none] md:hidden [&::-webkit-scrollbar]:hidden"
    >
      <PromptTiles
        items={groups}
        groups={groups}
        group={group}
        s={s}
        failedPosters={failedPosters}
        onPosterError={(url) => setFailedPosters((previous) => new Set([...previous, url]))}
        onPick={onPick}
        stripPosters={stripPosters}
      />
    </div>
  );
}

/**
 * A prompt's first frame over its case id, or a text tile while it has no poster. Resting the
 * mouse on it, or focusing it from the keyboard, loops its muted preview over the frame.
 */
function PromptTile({
  prompt,
  caseId,
  label,
  poster,
  preview,
  pressed,
  strip = false,
  deferredIndex,
  onPick,
  onPosterError,
}: {
  prompt: string;
  caseId: string;
  /** Seed and take; a poster tile shows only what tells it apart. */
  label: string | null;
  poster: string | undefined;
  /** The poster clip's web rendition; fetched only once the tile is hovered. */
  preview: string | undefined;
  pressed: boolean;
  /** A tile of the phone strip, which the prompt row's own tiles must not be mistaken for. */
  strip?: boolean;
  deferredIndex?: number;
  onPick: () => void;
  onPosterError: (url: string) => void;
}) {
  const focus = 'group-focus-visible/tile:ring-2 group-focus-visible/tile:ring-ring';
  const [previewing, setPreviewing] = useState(false);
  const [moving, setMoving] = useState(false);
  const [loadedPoster, setLoadedPoster] = useState<string | undefined>(undefined);
  const image = useRef<HTMLImageElement>(null);
  // A poster cached before hydration loaded before React listened for it.
  useLayoutEffect(() => {
    if (
      image.current?.complete &&
      image.current.naturalWidth > 0 &&
      image.current.currentSrc !== EMPTY_TILE
    )
      setLoadedPoster(poster);
  }, [poster, deferredIndex]);
  const start = () => {
    if (preview && !matchMedia('(prefers-reduced-motion: reduce)').matches) setPreviewing(true);
  };
  const stop = () => {
    setPreviewing(false);
    setMoving(false);
  };
  return (
    <button
      type="button"
      {...{ [strip ? 'data-strip-prompt' : 'data-prompt']: prompt }}
      aria-pressed={pressed}
      title={caseId}
      className={cn(
        'group/tile flex w-23 shrink-0 flex-col gap-1 text-left outline-none',
        strip && 'snap-start',
      )}
      onClick={onPick}
      // A touch would start a download only to pick the prompt.
      onPointerEnter={(event) => event.pointerType === 'mouse' && start()}
      onPointerLeave={stop}
      onFocus={(event) => event.currentTarget.matches(':focus-visible') && start()}
      onBlur={stop}
    >
      {poster ? (
        <>
          <span
            className={cn(
              'relative block aspect-[1344/768] overflow-hidden rounded-md bg-accent',
              loadedPoster !== poster && 'animate-pulse',
              pressed
                ? 'ring-2 ring-brand-fill'
                : 'ring-1 ring-border-alt group-hover/tile:ring-2 group-hover/tile:ring-muted-foreground',
              focus,
            )}
          >
            {deferredIndex !== undefined && deferredIndex >= WIDE_STRIP_TILES ? (
              <span className="sr-only">{caseId}</span>
            ) : (
              <picture>
                {deferredIndex !== undefined && (
                  <source media={`(min-width: ${deferredIndex * 6.25}rem)`} srcSet={poster} />
                )}
                <img
                  ref={image}
                  src={deferredIndex === undefined ? poster : EMPTY_TILE}
                  alt={caseId}
                  data-loaded={loadedPoster === poster}
                  onLoad={(event) => {
                    if (event.currentTarget.currentSrc !== EMPTY_TILE) setLoadedPoster(poster);
                  }}
                  width={TILE}
                  height={Math.round((TILE * 768) / 1344)}
                  loading="lazy"
                  decoding="async"
                  className="motion-media absolute inset-0 size-full object-cover"
                  onError={() => onPosterError(poster)}
                />
              </picture>
            )}
            {previewing && (
              <video
                src={preview}
                muted
                loop
                autoPlay
                playsInline
                aria-hidden="true"
                data-testid="video-results-prompt-preview"
                className={cn(
                  'absolute inset-0 size-full object-cover transition-opacity duration-150',
                  moving ? 'opacity-100' : 'opacity-0',
                )}
                onPlaying={() => setMoving(true)}
                onError={stop}
              />
            )}
          </span>
          <span
            aria-hidden="true"
            className={cn(
              'truncate text-2xs first-letter:uppercase',
              pressed ? 'font-medium text-foreground' : 'text-muted-foreground',
            )}
          >
            {/^[a-z]+(?:-[a-z]+)+$/.test(caseId) ? caseId.replaceAll('-', ' ') : caseId}
          </span>
          {label && <span className="truncate text-3xs text-muted-foreground">{label}</span>}
        </>
      ) : (
        <span
          className={cn(
            'flex aspect-[1344/768] flex-col justify-center gap-0.5 rounded-md border px-2',
            pressed
              ? 'border-foreground bg-muted'
              : 'border-border-alt group-hover/tile:border-muted-foreground',
            focus,
          )}
        >
          <span className="truncate font-mono text-2xs">{caseId}</span>
          <span className="truncate text-2xs text-muted-foreground">{label}</span>
        </span>
      )}
    </button>
  );
}

function PromptLine({
  group,
  take,
  s,
  fullRow,
}: {
  group: ResultsClipGroup;
  take: boolean;
  s: Strings;
  fullRow: boolean;
}) {
  const text = useRef<HTMLParagraphElement>(null);
  const [open, setOpen] = useState(false);
  const [clamped, setClamped] = useState(false);
  useLayoutEffect(() => {
    const element = text.current;
    if (!element) return undefined;
    const measure = () => {
      if (!open) setClamped(element.scrollHeight > element.clientHeight + 1);
    };
    measure();
    // The row reflows as the strip expands or the window resizes, which moves the clamp.
    if (typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [group.prompt, open]);
  return (
    <div
      data-testid="video-results-prompt"
      className="min-w-0 flex-1 basis-56 space-y-1 max-[820px]:basis-full"
    >
      <div className="flex items-baseline justify-between gap-2">
        <span className="min-w-0 text-xs font-semibold break-words text-foreground">
          {[caseOf(group), `${s.seed} ${group.seed}`, take ? s.take(group.take) : null]
            .filter(Boolean)
            .join(' · ')}
        </span>
        {(clamped || open) && (
          <button
            type="button"
            aria-expanded={open}
            className="shrink-0 text-xs font-medium text-brand-fill hover:underline"
            onClick={() => {
              track('video_results_prompt_toggled', { enabled: !open });
              setOpen(!open);
            }}
          >
            {open ? s.less : s.more}
          </button>
        )}
      </div>
      <p
        ref={text}
        className={cn(
          'text-sm leading-5 break-words text-muted-foreground',
          !open && (fullRow ? 'line-clamp-5' : 'line-clamp-2'),
        )}
      >
        {group.prompt}
      </p>
    </div>
  );
}
