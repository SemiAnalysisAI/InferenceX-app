'use client';

import { ChevronLeft } from 'lucide-react';
import { useMemo, useState, type CSSProperties, type ReactNode } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { Distribution } from '@/components/inference/agentic-point/distribution';
import { summarizeDistribution } from '@/components/inference/agentic-point/lognormal';
import { GpuTelemetryPanels } from '@/components/gpu-power/GpuTelemetryPanels';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { DashboardSectionHeader } from '@/components/ui/dashboard-section-header';
import { ShareButton } from '@/components/ui/share-button';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useIsMobileViewport } from '@/hooks/useMediaQuery';
import { track } from '@/lib/analytics/analytics';
import { useLocale } from '@/lib/i18n/use-locale';
import { powerXVideoHref } from '@/lib/power/video-powerx-href';
import { useFeatureGate } from '@/lib/runtime/use-feature-gate';
import { layoutLabel } from './deployment';
import { detailLinks } from './detail-links';
import { runtimeLabel } from './optimizations';
import { costPerGpuHour, hardwareLabel } from './hardware';
import { finite, type VideoPoint } from './metrics';
import { cardMemoryGb, enginePeakMemoryMb } from './peak-memory';
import { repeatability, repeatabilityRows } from './repeatability';
import { precisionTag, type ResultCell, type ResultsState } from './results';
import { COST_BASES, costTierName, resultsPointKey } from './results-chart';
import { videoPowerTelemetry } from './power-telemetry';
import { deploymentSettings, gpuLayout } from './settings';
import { timeSplit, type TimeSplit } from './time-split';
import { usePublishedCell } from './use-published-cell';
import { ScrollFade } from './use-scroll-fade';
import { dollarFigures, kwhText, reading, signedPercent } from './format';
import VideoDeploymentConfig, { Panel } from './VideoDeploymentConfig';
import { resultsNumber as n } from './VideoResultsCharts';
import styles from './results.module.css';

const VideoReproduceSheet = dynamic(
  () => import('./VideoReproduceSheet').then((module) => module.VideoReproduceSheet),
  { ssr: false },
);

const STRINGS = {
  en: {
    back: 'Back to Overview',
    unofficial: 'Unofficial run',
    preview: 'InferenceX Official Preview',
    previewRun: 'None (vendor-run official preview)',
    deployments: 'Deployments',
    clips: 'clips',
    notMeasuredGpus: (count: number) => `${count} GPU · not measured`,
    gpus: 'GPUs',
    gpuDetail: (participating: string, allocated: string) =>
      `${participating} participating · ${allocated} allocated`,
    concurrency: 'Concurrency',
    engine: 'Engine',
    runtime: 'Runtime',
    workload: 'Workload',
    valid: 'Valid clips',
    power: 'Power evidence',
    validPower: 'Valid',
    invalidPower: 'Invalid',
    notRecorded: 'Not recorded',
    telemetry: 'Telemetry',
    configuration: 'Configuration',
    validity: 'Validity',
    sources: 'Sources',
    latency: 'Per-Clip Latency',
    latencyBoundary: 'Submit to downloaded media',
    recorded: (p50: string) => `Recorded median ${p50}`,
    deadline: (seconds: string, share: string | null) =>
      share === null
        ? `Deadline ${seconds} s · attainment needs every valid request time`
        : `Deadline ${seconds} s · ${share} of valid clips met it`,
    trace: 'GPU Board Power over Time',
    traceLoading: 'Loading power trace…',
    traceFailed: 'Power trace could not be loaded',
    traceWindow: 'Measurement window',
    powerX: 'Compare GPU power across chips in PowerX',
    traceNote:
      'Measurement window only: first measurement submit to last downloaded clip. Server start-up and warmup are excluded.',
    traceStatsScope:
      'Measurement-window statistics; server start-up and warmup are excluded, and the selected chart window does not change this table.',
    energy: 'Energy',
    perClip: 'kJ per valid clip',
    perFrame: 'J per frame',
    energyNote: 'GPU boards only. Host, chassis and facility energy excluded.',
    throughput: 'Throughput',
    videoSecondsPerHour: 'video-s per hour',
    clipsPerSecond: 'valid clips per s',
    videoSecondsPerSecond: 'video-s per wall s',
    goodput: 'clips per s within deadline',
    cost: 'Modelled Cost',
    basis: 'GPU basis',
    participating: 'Participating',
    allocated: 'Allocated',
    perHour: '$ / hr',
    split: 'Where the Time Goes',
    timeFirst: 'first clip after load',
    timeFirstMissing: 'No warmup clip recorded',
    timeVsSteady: (seconds: string) => `against the steady median of ${seconds} s`,
    timeClient: 'Steady median clip · measured by the client',
    timeAccepted: 'Request accepted',
    timeEngine: 'Waiting on the engine',
    timeDownload: 'Download',
    timeStages: 'Inside the engine wait · reported by the engine',
    timeMinorStages: (count: number) => `Stages under 0.01 s, not listed: ${count}`,
    timeUnstaged: 'In no stage',
    timeStagesMissing: (reason: string | null) =>
      reason === null
        ? 'Stage timing not recorded for this run'
        : `Stage timing not recorded for this run (${reason})`,
    timeStartup: (seconds: string, minutes: string) =>
      `Server start to ready: ${seconds} s (${minutes} min)`,
    timeStartupNote:
      "From the server's entry point to the launcher's ready marker. Container start comes before it and is not counted; the marker is written a few seconds after the server first answers, on another clock.",
    startup: 'Failures',
    failures: 'Failed measured requests',
    timeout: 'Timeout',
    oom: 'OOM',
    engineError: 'Engine error',
    transport: 'Transport error',
    other: 'Unclassified',
    memory: 'GPU Memory',
    memoryPeak: 'peak reported by the engine',
    memoryShare: (hardware: string, gb: string) => `of one ${hardware}'s ${gb} GB`,
    memoryNote:
      "One engine process's high-water mark, the highest of the valid clips. Not a per-GPU maximum and not independently measured.",
    memoryMissing: 'Not recorded for this run',
    memoryFailed: 'Could not be loaded',
    identity: 'Workload Identity',
    workloadHash: 'Workload hash',
    manifestHash: 'Manifest hash',
    completion: 'Completion',
    scheduled: 'Scheduled',
    attempted: 'Attempted',
    completed: 'Completed',
    failed: 'Failed',
    notStarted: 'Not started',
    integrity: 'Integrity',
    sealed: 'SHA256SUMS',
    verified: 'Verified',
    psnr: 'Per-clip PSNR → Comparison clips',
    model: 'Model',
    run: 'Run ID',
    artifact: 'Artifact ID',
    point: 'Observation ID',
    approval: 'Publication approval',
    approved: 'Approved',
    unapproved: 'No matching approval receipt',
    actions: 'Run actions',
    actionRun: 'GitHub Actions Run',
    actionArtifact: 'Download artifact',
    actionReproduce: 'Reproduce',
    actionRunShort: 'GitHub run',
    actionArtifactShort: 'Artifact',
  },
  zh: {
    back: '返回概览',
    unofficial: '非官方运行',
    preview: 'InferenceX 官方预览',
    previewRun: '无（厂商自测的官方预览）',
    deployments: '部署',
    clips: '条视频',
    notMeasuredGpus: (count: number) => `${count} 张 GPU · 未测量`,
    gpus: 'GPU',
    gpuDetail: (participating: string, allocated: string) =>
      `参与计算 ${participating} 张 · 分配 ${allocated} 张`,
    concurrency: '并发数',
    engine: '引擎',
    runtime: 'Runtime',
    workload: '工作负载',
    valid: '有效视频',
    power: '功率证据',
    validPower: '有效',
    invalidPower: '无效',
    notRecorded: '未记录',
    telemetry: '遥测',
    configuration: '配置',
    validity: '有效性',
    sources: '来源',
    latency: '单条视频延迟',
    latencyBoundary: '从提交请求到下载完媒体',
    recorded: (p50: string) => `记录的中位耗时 ${p50}`,
    deadline: (seconds: string, share: string | null) =>
      share === null
        ? `截止时间 ${seconds} s · 需要全部有效请求的时间记录才能计算达成率`
        : `截止时间 ${seconds} s · ${share} 的有效视频按时完成`,
    trace: 'GPU 板卡功率时间序列',
    traceLoading: '正在加载功率时间序列…',
    traceFailed: '无法加载功率时间序列',
    traceWindow: '测量窗口',
    powerX: '在 PowerX 中对比各芯片的 GPU 功耗',
    traceNote: '仅含测量窗口：从首个测量请求提交到最后一条视频下载完成，不含服务启动与 warmup。',
    traceStatsScope: '测量窗口内的统计，不含服务启动与 warmup；不随图表所选时间窗口变化。',
    energy: '能耗',
    perClip: '每条有效视频能耗（kJ）',
    perFrame: '每帧能耗（J）',
    energyNote: '仅统计 GPU 板卡，不含主机、机箱和设施能耗。',
    throughput: '吞吐量',
    videoSecondsPerHour: '每小时生成的视频秒数',
    clipsPerSecond: '每秒有效视频数',
    videoSecondsPerSecond: '每测量秒生成的视频秒数',
    goodput: '每秒按时完成的视频数',
    cost: 'TCO 估算',
    basis: 'GPU 口径',
    participating: '参与计算',
    allocated: '分配',
    perHour: '$ / hr',
    split: '时间花在哪里',
    timeFirst: '加载后首条视频',
    timeFirstMissing: '未记录 warmup 视频',
    timeVsSteady: (seconds: string) => `相对于稳态中位数 ${seconds} s`,
    timeClient: '稳态视频的中位耗时 · 客户端测量',
    timeAccepted: '请求受理',
    timeEngine: '等待引擎',
    timeDownload: '下载',
    timeStages: '等待引擎期间 · 引擎上报',
    timeMinorStages: (count: number) => `另有 ${count} 个阶段不足 0.01 s，未列出`,
    timeUnstaged: '未计入任何阶段',
    timeStagesMissing: (reason: string | null) =>
      reason === null ? '本次运行未记录阶段耗时' : `本次运行未记录阶段耗时（${reason}）`,
    timeStartup: (seconds: string, minutes: string) =>
      `服务启动到就绪：${seconds} s（${minutes} min）`,
    timeStartupNote:
      '从服务入口启动算起，到启动器写下就绪标记为止。此前的容器启动不计入；就绪标记在服务首次响应数秒后才写下，且取自另一个时钟。',
    startup: '失败',
    failures: '失败的测量请求',
    timeout: '超时',
    oom: 'OOM',
    engineError: '引擎错误',
    transport: '传输错误',
    other: '未分类',
    memory: 'GPU 显存',
    memoryPeak: '引擎上报的峰值',
    memoryShare: (hardware: string, gb: string) => `占单张 ${hardware}（${gb} GB）显存`,
    memoryNote:
      '引擎单个进程的显存峰值，取各条有效视频中的最大值。不是各 GPU 中的最大值，也未经独立测量。',
    memoryMissing: '本次运行未记录',
    memoryFailed: '无法加载',
    identity: '工作负载身份',
    workloadHash: '工作负载哈希',
    manifestHash: 'Manifest 哈希',
    completion: '完成情况',
    scheduled: '计划',
    attempted: '已尝试',
    completed: '已完成',
    failed: '失败',
    notStarted: '未启动',
    integrity: '完整性',
    sealed: 'SHA256SUMS',
    verified: '已验证',
    psnr: '逐条视频 PSNR → 视频对比',
    model: '模型',
    run: '运行 ID',
    artifact: '产物 ID',
    point: '观测 ID',
    approval: '发布批准',
    approved: '已批准',
    unapproved: '未找到匹配的发布批准回执',
    actions: '运行操作',
    actionRun: 'GitHub Actions 运行',
    actionArtifact: '下载产物',
    actionReproduce: '复现',
    actionRunShort: 'GitHub 运行',
    actionArtifactShort: '产物',
  },
};

/** A cost under a "$" column heading, or a dash when it could not be modelled. */
const costFigures = (value: number | null | undefined) =>
  finite(value) ? dollarFigures(value) : '—';

/** Pairs two facts per row on phones; a `wide` fact (long prose) takes the full row there. */
type FactRow = [string, ReactNode, { wide?: boolean }?];

function Facts({ rows }: { rows: FactRow[] }) {
  return (
    <dl className="grid min-w-0 grid-cols-2 gap-x-4 gap-y-2 text-sm sm:gap-x-6 lg:grid-cols-4">
      {rows.map(([label, value, options]) => (
        <div key={label} className={options?.wide ? 'col-span-2 min-w-0 sm:col-span-1' : 'min-w-0'}>
          <dt className="text-xs text-muted-foreground">{label}</dt>
          <dd className="break-words">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

function Stat({ value, label }: { value: string; label: string }) {
  return (
    <div className="min-w-0">
      <div className="text-xl font-semibold tabular-nums">{value}</div>
      <div className="text-xs text-muted-foreground">{label}</div>
    </div>
  );
}

interface TimePart {
  label: string;
  seconds: number;
  /** The fill of its bar segment and of its swatch. */
  className?: string;
  style?: CSSProperties;
}

/**
 * One thin bar drawn to scale with each part's seconds and share of the clip beside it. `lead` and
 * `trail` are seconds left empty at either end, which places a bar under one segment of another.
 */
function TimeParts({
  caption,
  parts,
  clip,
  lead = 0,
  trail = 0,
}: {
  caption: string;
  parts: TimePart[];
  clip: number;
  lead?: number;
  trail?: number;
}) {
  const drawn = parts.reduce((sum, part) => sum + part.seconds, lead + trail);
  const width = (seconds: number) => ({ width: `${(seconds / drawn) * 100}%` });
  return (
    <div className="flex flex-col gap-1.5">
      <p className="text-xs text-muted-foreground">{caption}</p>
      <div className="flex h-2 overflow-hidden rounded-sm" aria-hidden="true">
        <span style={width(lead)} />
        {parts.map((part) => (
          <span
            key={part.label}
            className={part.className}
            style={{ ...part.style, ...width(part.seconds) }}
          />
        ))}
      </div>
      <dl className="grid grid-cols-[auto_1fr_4.5rem_3rem] items-center gap-x-3 gap-y-1 text-xs tabular-nums">
        {parts.map((part) => (
          <div key={part.label} className="contents">
            <dt className="contents">
              <span
                className={`size-2.5 rounded-sm ${part.className ?? ''}`}
                style={part.style}
                aria-hidden="true"
              />
              <span className="min-w-0 break-words">{part.label}</span>
            </dt>
            <dd className="text-right">{reading(part.seconds)} s</dd>
            <dd className="text-right">{n((part.seconds / clip) * 100)}%</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

/** Engine-reported stages share the engine segment's hue, fading by rank. */
const STAGE_OPACITY = [1, 0.6, 0.35, 0.2];

function TimeSplitBody({
  time,
  color,
  s,
}: {
  time: TimeSplit;
  color: string;
  s: (typeof STRINGS)['en'];
}) {
  const { client, stages, steadySeconds: clip } = time;
  const shown = stages?.filter((stage) => stage.seconds >= 0.01) ?? [];
  return (
    <div className="flex flex-col gap-3" data-testid="results-detail-time">
      <div className={time.firstSeconds === null ? undefined : 'grid grid-cols-2 gap-4'}>
        <Stat
          value={
            time.firstSeconds === null ? s.timeFirstMissing : `${reading(time.firstSeconds)} s`
          }
          label={s.timeFirst}
        />
        {time.firstOverSteady !== null && (
          <Stat
            value={signedPercent(time.firstOverSteady, 1)}
            label={s.timeVsSteady(reading(clip) ?? '—')}
          />
        )}
      </div>
      {client && clip !== null ? (
        <TimeParts
          caption={s.timeClient}
          clip={clip}
          parts={[
            {
              label: s.timeAccepted,
              seconds: client.accepted,
              className: 'bg-muted-foreground/40',
            },
            { label: s.timeEngine, seconds: client.engine, style: { background: color } },
            { label: s.timeDownload, seconds: client.download, className: 'bg-foreground' },
          ]}
        />
      ) : (
        <p className="text-xs text-muted-foreground">
          {s.timeClient}: {s.notRecorded}
        </p>
      )}
      {client && clip !== null && stages ? (
        <>
          <TimeParts
            caption={s.timeStages}
            clip={clip}
            lead={client.accepted}
            trail={client.download}
            parts={[
              ...shown.map((stage, index) => ({
                label: stage.name,
                seconds: stage.seconds,
                className: styles.reported,
                style: {
                  backgroundColor: color,
                  opacity: STAGE_OPACITY[Math.min(index, STAGE_OPACITY.length - 1)],
                },
              })),
              ...(time.unstagedSeconds === null
                ? []
                : [
                    {
                      label: s.timeUnstaged,
                      seconds: time.unstagedSeconds,
                      className: 'border border-dashed border-muted-foreground/60',
                    },
                  ]),
            ]}
          />
          {shown.length < stages.length && (
            <p className="text-xs text-muted-foreground">
              {s.timeMinorStages(stages.length - shown.length)}
            </p>
          )}
        </>
      ) : (
        <p className="text-xs text-muted-foreground">
          {s.timeStagesMissing(time.stagesUnavailable)}
        </p>
      )}
      {time.startupSeconds !== null && (
        <div className="flex flex-col gap-1 text-xs">
          <p>{s.timeStartup(n(time.startupSeconds, 0), n(time.startupSeconds / 60, 1))}</p>
          <p className="text-muted-foreground">{s.timeStartupNote}</p>
        </div>
      )}
    </div>
  );
}

export default function VideoDeploymentDetail({
  cell,
  published,
  siblings,
  gpuCounts,
  workloadLabel,
  state,
  color,
  notMeasured,
  onBack,
  onSelect,
  onPsnr,
}: {
  cell: ResultCell;
  /** Every published point, for the cell's repeatability; null until the whole History is read. */
  published: readonly VideoPoint[] | null;
  /** Deployments of the same hardware, runtime and run channel across every GPU count. */
  siblings: ResultCell[];
  gpuCounts: number[];
  workloadLabel: string;
  state: ResultsState;
  color: string;
  notMeasured: string;
  onBack: () => void;
  onSelect: (cell: ResultCell) => void;
  onPsnr: () => void;
}) {
  const locale = useLocale();
  const featureGateUnlocked = useFeatureGate();
  const s = STRINGS[locale];
  const { point, evidence } = cell;
  const hardware = hardwareLabel(point.hardwareKey ?? '');
  const engine =
    [runtimeLabel(cell.metadata.engine, cell.metadata.optimizations), precisionTag(cell.point)]
      .filter(Boolean)
      .join(' · ') || s.notRecorded;
  const powerEvidence =
    evidence?.powerValid === true
      ? s.validPower
      : evidence?.powerValid === false
        ? s.invalidPower
        : s.notRecorded;
  const measuredCounts = new Set(siblings.map((sibling) => sibling.point.participating));
  const failures = evidence?.failures ?? null;
  // History carries none of the power trace, the launch record, the peak memory and the time
  // split: one artifact read supplies them all.
  const read = usePublishedCell(point, state.unofficialRun);
  const stored = read.status === 'ready' ? read.published : null;
  const stale = read.status === 'ready' && read.stale === true;
  const readPoint = read.status === 'ready' ? read.point : null;
  const settings = useMemo(
    () => stored && readPoint && deploymentSettings(stored.bundle, stored.cell, readPoint),
    [stored, readPoint],
  );
  // Older History has no sample count, so only a recorded zero rules a trace out.
  const traced = evidence?.powerValid === true && evidence.powerSamples !== 0;
  const telemetry = useMemo(
    () => (traced && stored ? videoPowerTelemetry(stored.bundle, stored.cell) : null),
    [traced, stored],
  );
  const peakMb = useMemo(
    () => (stored ? enginePeakMemoryMb(stored.bundle, stored.cell) : null),
    [stored],
  );
  const time = useMemo(() => (stored ? timeSplit(stored.cell) : null), [stored]);
  const cardGb = cardMemoryGb(point.hardwareKey ?? '');
  const actionLabel = { run: s.actionRun, artifact: s.actionArtifact };
  const actionShortLabel = { run: s.actionRunShort, artifact: s.actionArtifactShort };
  const [reproducing, setReproducing] = useState(false);
  // The latency histogram reads in milliseconds; a phone gets a narrower canvas so its labels stay legible.
  const latenciesMs = useMemo(
    () => evidence?.latencies?.map((seconds) => seconds * 1000) ?? null,
    [evidence?.latencies],
  );
  const phone = useIsMobileViewport();
  const median = reading(point.p50);
  const repeat = published && repeatability(point, published);
  const code = (value: string | null | undefined) => (
    <span className="break-all font-mono text-xs">{value || s.notRecorded}</span>
  );

  return (
    <div className="flex min-w-0 flex-col gap-4" data-testid="video-results-detail">
      <div>
        <Button
          variant="ghost"
          size="sm"
          className="-ml-2 text-muted-foreground hover:text-foreground"
          data-testid="results-detail-back"
          onClick={onBack}
        >
          <ChevronLeft aria-hidden="true" />
          {s.back}
        </Button>
      </div>
      <Card>
        <div className="flex min-w-0 flex-col gap-4">
          <DashboardSectionHeader
            headingAs="h1"
            title={
              <span>
                <span
                  className={`${styles.dot} mr-2 align-middle`}
                  style={{ background: color }}
                  aria-hidden="true"
                />
                {[hardware, cell.metadata.model, engine].join(' · ')}
              </span>
            }
            description={[
              cell.metadata.date ?? s.notRecorded,
              ...(cell.overlay ? [`${s.unofficial} #${point.runId}`] : []),
              ...(point.preview ? [s.preview] : []),
            ].join(' · ')}
            actions={<ShareButton />}
          />
          <div
            className="flex flex-wrap items-center gap-2 text-xs"
            role="group"
            aria-label={s.deployments}
            data-testid="results-detail-deployments"
          >
            <span className="text-muted-foreground">{s.deployments}</span>
            {siblings.map((sibling) => {
              const selected = resultsPointKey(sibling) === resultsPointKey(cell);
              return (
                <Button
                  key={resultsPointKey(sibling)}
                  type="button"
                  size="sm"
                  variant="outline"
                  aria-pressed={selected}
                  className="text-xs"
                  onClick={() => {
                    if (!selected) onSelect(sibling);
                  }}
                >
                  {layoutLabel(
                    sibling.point,
                    locale,
                    // Only the open cell's artifact is read, so only its CFG factor is known.
                    selected && settings && !stale ? gpuLayout(settings).cfg : null,
                  )}{' '}
                  · c={sibling.point.concurrency} · {n(sibling.point.valid, 0)} {s.clips}
                </Button>
              );
            })}
            {gpuCounts
              .filter((count) => !measuredCounts.has(count))
              .toSorted((a, b) => a - b)
              .map((count) => (
                <span
                  key={count}
                  className="inline-flex h-8 items-center rounded-md border border-dashed px-3 text-muted-foreground"
                >
                  {s.notMeasuredGpus(count)}
                </span>
              ))}
          </div>
          <Facts
            rows={[
              [s.gpus, s.gpuDetail(n(point.participating, 0), n(point.allocated, 0))],
              [s.concurrency, n(point.concurrency, 0)],
              [s.engine, engine],
              [s.runtime, code(point.runtime.slice(0, 12))],
              [s.workload, workloadLabel, { wide: true }],
              [s.valid, `${n(point.valid, 0)} / ${n(point.scheduled, 0)}`],
              [s.power, powerEvidence],
              // The price behind the modelled cost: the reader's $/kWh, or the tier's $/GPU-hr.
              state.costTier === 'e'
                ? [`$/kWh · ${costTierName('e', locale)}`, kwhText(state.kwhPrice)]
                : [
                    `$/GPU-hr · ${costTierName(state.costTier, locale)}`,
                    n(costPerGpuHour(point.hardwareKey ?? '', state.costTier, state.userRates), 2),
                  ],
            ]}
          />
          <div
            className="grid grid-cols-3 gap-2 border-t border-border/70 pt-4 empty:hidden sm:flex sm:flex-wrap"
            role="group"
            aria-label={s.actions}
            data-testid="results-detail-actions"
          >
            {detailLinks(point).map((link) => (
              <Button key={link.action} asChild variant="outline" size="sm" className="min-w-0">
                <a
                  aria-label={actionLabel[link.action]}
                  href={link.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  data-action={link.action}
                  onClick={() =>
                    track('video_results_detail_action_opened', { action: link.action })
                  }
                >
                  <span className="truncate sm:hidden">{actionShortLabel[link.action]}</span>
                  <span className="max-sm:hidden">{actionLabel[link.action]}</span>
                </a>
              </Button>
            ))}
            {/* A preview result has no CI run to reproduce from. */}
            {!point.preview && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="min-w-0"
                data-action="reproduce"
                onClick={() => {
                  setReproducing(true);
                  track('video_results_detail_action_opened', { action: 'reproduce' });
                }}
              >
                <span className="truncate">{s.actionReproduce}</span>
              </Button>
            )}
          </div>
          {reproducing && (
            <VideoReproduceSheet
              point={point}
              read={read}
              meta={[
                hardware,
                cell.metadata.model,
                engine,
                layoutLabel(point, locale, settings && !stale ? gpuLayout(settings).cfg : null),
                `c=${point.concurrency}`,
                cell.overlay ? `${s.unofficial} #${point.runId}` : `#${point.runId}`,
              ].join(' · ')}
              details={[workloadLabel, cell.metadata.date ?? s.notRecorded].join(' · ')}
              overlay={cell.overlay}
              source="detail"
              onClose={() => setReproducing(false)}
            />
          )}
        </div>
      </Card>
      <Card>
        <Tabs
          defaultValue="telemetry"
          onValueChange={(tab) => track('video_results_detail_tab_changed', { tab })}
        >
          <TabsList aria-label={hardware} className="border-b">
            <TabsTrigger value="telemetry" data-testid="results-detail-tab-telemetry">
              {s.telemetry}
            </TabsTrigger>
            <TabsTrigger value="configuration" data-testid="results-detail-tab-configuration">
              {s.configuration}
            </TabsTrigger>
            <TabsTrigger value="validity" data-testid="results-detail-tab-validity">
              {s.validity}
            </TabsTrigger>
            <TabsTrigger value="sources" data-testid="results-detail-tab-sources">
              {s.sources}
            </TabsTrigger>
          </TabsList>
          <TabsContent value="telemetry" className="flex flex-col gap-4 pt-2">
            <div className="grid min-w-0 gap-4 lg:grid-cols-2">
              <Panel title={s.latency} note={s.latencyBoundary}>
                {latenciesMs ? (
                  <Distribution
                    summary={summarizeDistribution(latenciesMs)}
                    unit="ms"
                    percentiles={['p50']}
                    width={phone ? 380 : 720}
                    height={phone ? 240 : 260}
                  />
                ) : (
                  <p className="text-xs text-muted-foreground">{s.notRecorded}</p>
                )}
                <p className="text-xs" data-testid="results-detail-latency">
                  {s.recorded(median === null ? '—' : `${median} s`)}
                </p>
                {repeat && (
                  <p className="text-xs" data-testid="results-detail-repeatability">
                    {repeatabilityRows(repeat, locale)
                      .map((row) => `${row.label} · ${row.value}`)
                      .join(' · ')}
                  </p>
                )}
                <p className="text-xs">
                  {s.deadline(
                    n(state.deadlineSeconds),
                    cell.deadlineAttainment === null
                      ? null
                      : `${n(cell.deadlineAttainment * 100, 0)}%`,
                  )}
                </p>
              </Panel>
              <Panel title={s.energy}>
                <div className="grid grid-cols-2 gap-4">
                  <Stat
                    value={
                      reading(cell.joulesPerClip === null ? null : cell.joulesPerClip / 1000) ?? '—'
                    }
                    label={s.perClip}
                  />
                  <Stat value={reading(cell.joulesPerFrame) ?? '—'} label={s.perFrame} />
                </div>
                <p className="text-xs text-muted-foreground">{s.energyNote}</p>
              </Panel>
              <Panel title={s.throughput}>
                <div className="grid grid-cols-2 gap-4">
                  <Stat value={n(point.videoSecondsPerHour, 0)} label={s.videoSecondsPerHour} />
                  <Stat value={n(cell.videoSecondsPerSecond, 3)} label={s.videoSecondsPerSecond} />
                  <Stat value={n(cell.clipsPerSecond, 4)} label={s.clipsPerSecond} />
                  <Stat value={n(cell.deadlineGoodput, 4)} label={s.goodput} />
                </div>
              </Panel>
              <Panel title={s.cost} note={costTierName(state.costTier, locale)}>
                <ScrollFade className={styles.scroll}>
                  <table className={`${styles.table} text-xs`} data-testid="results-detail-cost">
                    <thead>
                      <tr>
                        {[s.basis, s.gpus, '$ / video', '$ / video-s', s.perHour].map((label) => (
                          <th key={label}>{label}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {COST_BASES.map((basis) => (
                        <tr key={basis} data-basis={basis}>
                          <td>{s[basis]}</td>
                          <td>{n(point[basis], 0)}</td>
                          <td data-value={cell.cost[basis]?.perVideo}>
                            {costFigures(cell.cost[basis]?.perVideo)}
                          </td>
                          <td>{costFigures(cell.cost[basis]?.perVideoSecond)}</td>
                          <td>{n(cell.cost[basis]?.perHour, 2)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </ScrollFade>
              </Panel>
              <Panel title={s.split} note={s.latencyBoundary} stale={stale}>
                {read.status === 'loading' ? (
                  <Skeleton className="h-11 w-32" />
                ) : time ? (
                  <TimeSplitBody time={time} color={color} s={s} />
                ) : (
                  <p className="text-xs text-muted-foreground">
                    {read.status === 'failed' ? s.memoryFailed : s.notRecorded}
                  </p>
                )}
              </Panel>
              <Panel title={s.startup}>
                <dl
                  className="grid grid-cols-3 gap-x-4 gap-y-2 text-xs sm:grid-cols-5"
                  data-testid="results-detail-failures"
                >
                  {(
                    [
                      ['timeout', s.timeout],
                      ['oom', s.oom],
                      ['engine', s.engineError],
                      ['transport', s.transport],
                      ['other', s.other],
                    ] as const
                  ).map(([key, label]) => (
                    <div key={key} className="min-w-0">
                      <dt className="text-muted-foreground">{label}</dt>
                      <dd className="tabular-nums">{failures ? failures[key] : s.notRecorded}</dd>
                    </div>
                  ))}
                </dl>
                <p className="text-xs text-muted-foreground">
                  {s.failures}: {n(point.failed, 0)}
                </p>
              </Panel>
              <Panel title={s.memory} stale={stale}>
                {read.status === 'loading' ? (
                  <Skeleton className="h-11 w-32" />
                ) : (
                  <div
                    className={peakMb === null ? undefined : 'grid grid-cols-2 gap-4'}
                    data-testid="results-detail-memory"
                  >
                    <Stat
                      value={
                        read.status === 'failed'
                          ? s.memoryFailed
                          : peakMb === null
                            ? s.memoryMissing
                            : `${reading(peakMb / 1000)} GB`
                      }
                      label={s.memoryPeak}
                    />
                    {peakMb !== null && cardGb !== null && (
                      <Stat
                        value={`${n((peakMb / 1000 / cardGb) * 100, 0)}%`}
                        label={s.memoryShare(hardware, n(cardGb, 0))}
                      />
                    )}
                  </div>
                )}
                {peakMb !== null && <p className="text-xs text-muted-foreground">{s.memoryNote}</p>}
              </Panel>
            </div>
            <Panel
              title={s.trace}
              stale={stale}
              className="border-0 p-0 sm:p-0"
              data-testid="results-power-trace"
            >
              {telemetry ? (
                <div className="flex min-w-0 flex-col gap-4">
                  <GpuTelemetryPanels
                    series={telemetry}
                    hardware={point.hardwareKey ?? undefined}
                    analyticsPrefix="video_results_power"
                    analyticsProps={{ gpu: point.hardwareKey ?? '' }}
                    note={s.traceNote}
                    windowLabel={s.traceWindow}
                    statsScope={s.traceStatsScope}
                  />
                  {featureGateUnlocked && (
                    <Link
                      href={powerXVideoHref(cell, state.workload, locale)}
                      className="self-start text-xs text-primary underline-offset-4 hover:underline"
                      data-testid="results-power-trace-powerx"
                      onClick={() =>
                        track('video_results_power_powerx_opened', { gpu: point.hardwareKey ?? '' })
                      }
                    >
                      {s.powerX} →
                    </Link>
                  )}
                </div>
              ) : traced && (read.status === 'loading' || stale) ? (
                <Skeleton className="h-150 w-full" role="status" aria-label={s.traceLoading} />
              ) : (
                <p className="text-xs text-muted-foreground">
                  {traced && read.status === 'failed' ? s.traceFailed : s.notRecorded}
                </p>
              )}
            </Panel>
            <p className="text-xs text-muted-foreground">{notMeasured}</p>
          </TabsContent>
          <TabsContent value="configuration" className="pt-2">
            <div className="motion-stale" data-stale={stale || undefined}>
              <VideoDeploymentConfig
                status={read.status}
                cell={stored?.cell ?? null}
                settings={settings}
              />
            </div>
          </TabsContent>
          <TabsContent value="validity" className="flex flex-col gap-4 pt-2">
            <Panel title={s.identity}>
              <Facts
                rows={[
                  [s.workloadHash, code(evidence?.workloadHash), { wide: true }],
                  [s.manifestHash, code(evidence?.manifestHash), { wide: true }],
                ]}
              />
            </Panel>
            <Panel title={s.completion}>
              <ScrollFade className={styles.scroll}>
                <table className={`${styles.table} text-xs`} data-testid="results-detail-counts">
                  <thead>
                    <tr>
                      {[s.scheduled, s.attempted, s.completed, s.valid, s.failed, s.notStarted].map(
                        (label) => (
                          <th key={label}>{label}</th>
                        ),
                      )}
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      {[
                        point.scheduled,
                        evidence?.attempted,
                        point.completed,
                        point.valid,
                        point.failed,
                        evidence?.notStarted,
                      ].map((value, index) => (
                        <td key={index}>{n(value, 0)}</td>
                      ))}
                    </tr>
                  </tbody>
                </table>
              </ScrollFade>
            </Panel>
            <Panel title={s.integrity}>
              <Facts
                rows={[
                  [s.sealed, evidence?.verified ? s.verified : s.notRecorded],
                  [s.power, powerEvidence],
                  [s.runtime, code(point.runtime), { wide: true }],
                ]}
              />
              {!point.preview && (
                <a
                  href="#comparison-clips"
                  className="text-sm underline"
                  onClick={(event) => {
                    event.preventDefault();
                    track('video_results_quality_clips_opened', { metric: 'psnr' });
                    onPsnr();
                  }}
                >
                  {s.psnr}
                </a>
              )}
            </Panel>
          </TabsContent>
          <TabsContent value="sources" className="pt-2">
            <Panel title={s.sources}>
              <Facts
                rows={[
                  [s.model, cell.metadata.model],
                  [s.workload, point.workload, { wide: true }],
                  [s.runtime, code(point.runtime), { wide: true }],
                  // A preview result has no CI run, so no artifact or approval receipt either.
                  [s.run, point.preview ? s.previewRun : code(point.runId)],
                  ...(point.preview
                    ? []
                    : [[s.artifact, code(String(point.artifactId))] satisfies FactRow]),
                  [s.point, code(point.id)],
                  ...(point.preview
                    ? []
                    : [[s.approval, point.approved ? s.approved : s.unapproved] satisfies FactRow]),
                ]}
              />
            </Panel>
          </TabsContent>
        </Tabs>
      </Card>
    </div>
  );
}
