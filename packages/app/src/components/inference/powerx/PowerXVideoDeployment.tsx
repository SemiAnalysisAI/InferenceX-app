'use client';

import { useMemo, useState, type ReactNode } from 'react';

import { GpuTelemetryPanels } from '@/components/gpu-power/GpuTelemetryPanels';
import type { InferenceData } from '@/components/inference/types';
import { EmptyState } from '@/components/ui/empty-state';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { videoPowerTelemetry } from '@/components/video-benchmark/power-telemetry';
import { usePublishedCell } from '@/components/video-benchmark/use-published-cell';
import { track } from '@/lib/analytics/analytics';
import { useLocale } from '@/lib/i18n/use-locale';
import { readUrlParams, writeUrlParams } from '@/lib/routing/url-state';
import {
  VIDEO_POWERX_NOT_MEASURED_PARTS,
  VIDEO_POWERX_NOT_MEASURED_REASON,
  videoDeploymentLabel,
  videoGpuBreakdown,
  videoPowerDeployments,
} from '@/lib/power/video-powerx';
import { usePowerXActivePoint } from '../ui/powerx-surface';

import { PowerBasisPill } from './PowerBasisPill';

const STRINGS = {
  en: {
    deployment: 'Deployment',
    loading: 'Reading the deployment’s power trace',
    failed: 'Could not read this deployment’s artifact.',
    noTrace: 'This deployment recorded no valid per-GPU power trace.',
    empty: 'No deployment in this view has valid measured GPU power.',
    traceNote: 'Measurement window of the video run, every GPU that generated clips',
    traceWindow: 'Measurement window',
    traceScope: 'Statistics over the measurement window.',
    breakdownTitle: 'Energy per clip by GPU and role',
    gpu: (index: number) => `GPU ${index}`,
    perClip: 'kJ/clip',
    share: 'Share',
    noRole: 'No role recorded',
    noPerGpu: 'This deployment did not record energy for every GPU, so it has no per-GPU split.',
    notMeasuredTitle: 'Not measured',
  },
  zh: {
    deployment: '部署',
    loading: '正在读取该部署的功耗曲线',
    failed: '无法读取该部署的产物。',
    noTrace: '该部署没有记录有效的逐 GPU 功耗曲线。',
    empty: '当前视图中没有部署具备有效的 GPU 实测功耗。',
    traceNote: '视频运行的测量窗口，包含所有参与生成的 GPU',
    traceWindow: '测量窗口',
    traceScope: '统计范围为测量窗口。',
    breakdownTitle: '按 GPU 与角色划分的每条视频能耗',
    gpu: (index: number) => `GPU ${index}`,
    perClip: 'kJ/clip',
    share: '占比',
    noRole: '未记录角色',
    noPerGpu: '该部署没有记录每块 GPU 的能耗，无法按 GPU 拆分。',
    notMeasuredTitle: '未测量',
  },
} as const;

/**
 * Over Time for the video scenario: one deployment's artifact, read on demand, as the PowerX
 * per-chip telemetry view. Only deployments with valid History power are offered. It opens on
 * the shared link's deployment, else the point pinned on the chart, else the GPU count most
 * GPUs ran on the first GPU in legend order, as token Over Time opens on its most covered load.
 */
export function PowerXVideoDeployment({ points }: { points: readonly InferenceData[] }) {
  const locale = useLocale();
  const t = STRINGS[locale];
  const { deployments, preferred } = useMemo(() => videoPowerDeployments(points), [points]);
  const active = usePowerXActivePoint();
  const [picked, setPicked] = useState(() => readUrlParams().i_vpoint || null);
  const selected =
    deployments.find((point) => point.video!.key === picked) ??
    deployments.find((point) => point.video!.key === active?.video?.key) ??
    preferred;
  if (!selected) {
    return (
      <EmptyState bare className="min-h-40 text-xs" data-testid="powerx-video-deployment-empty">
        {t.empty}
      </EmptyState>
    );
  }
  const selector = (
    <div className="min-w-0 space-y-1">
      <Label htmlFor="powerx-video-deployment-select">{t.deployment}</Label>
      <Select
        value={selected.video!.key}
        onValueChange={(key) => {
          setPicked(key);
          writeUrlParams({ i_vpoint: key });
          track('powerx_video_deployment_selected', { view: 'time', key });
        }}
      >
        <SelectTrigger
          id="powerx-video-deployment-select"
          size="sm"
          className="w-full truncate sm:w-80"
          data-testid="powerx-video-deployment-select"
        >
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {deployments.map((point) => (
            <SelectItem key={point.video!.key} value={point.video!.key}>
              {videoDeploymentLabel(point, locale)}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
  return <VideoDeploymentTimeline key={selected.video!.key} point={selected} selector={selector} />;
}

/** One deployment's stored artifact and the per-GPU telemetry read from it. */
function useVideoDeploymentTelemetry(point: InferenceData) {
  const video = point.video!;
  const read = usePublishedCell(video, null);
  const stored = read.status === 'ready' ? read.published : null;
  // Older History has no sample count, so only a recorded zero rules a trace out.
  const traced = video.powerSamples !== 0;
  const telemetry = useMemo(
    () => (traced && stored ? videoPowerTelemetry(stored.bundle, stored.cell) : null),
    [traced, stored],
  );
  return { status: read.status, telemetry };
}

function TelemetryStatus({ status }: { status: 'loading' | 'failed' | 'ready' }) {
  const t = STRINGS[useLocale()];
  if (status === 'loading')
    return <Skeleton className="h-40 w-full" role="status" aria-label={t.loading} />;
  return status === 'failed' ? (
    <p className="text-xs text-muted-foreground" data-testid="powerx-video-read-failed">
      {t.failed}
    </p>
  ) : (
    <p className="text-xs text-muted-foreground" data-testid="powerx-video-no-trace">
      {t.noTrace}
    </p>
  );
}

function VideoDeploymentTimeline({
  point,
  selector,
}: {
  point: InferenceData;
  selector: ReactNode;
}) {
  const t = STRINGS[useLocale()];
  const { status, telemetry } = useVideoDeploymentTelemetry(point);
  const hardware = String(point.hwKey).slice(0, -(String(point.framework).length + 1));
  return telemetry ? (
    <div className="flex min-w-0 flex-col gap-4" data-testid="powerx-video-timeline">
      <GpuTelemetryPanels
        series={telemetry}
        hardware={hardware}
        provisionedLine={false}
        analyticsPrefix="powerx_video_power"
        analyticsProps={{ gpu: hardware }}
        note={t.traceNote}
        windowLabel={t.traceWindow}
        statsScope={t.traceScope}
        selector={selector}
      />
    </div>
  ) : (
    <div className="flex min-w-0 flex-col gap-3" data-testid="powerx-video-timeline">
      {selector}
      <TelemetryStatus status={status} />
    </div>
  );
}

/**
 * Breakdown's drill-in for a video deployment, in place of the token parts list: the compared
 * deployment's energy per clip by GPU and role, read from its artifact, and every part past the
 * GPU boards named as not measured.
 */
export function PowerXVideoGpuSplit({ point }: { point: InferenceData }) {
  const locale = useLocale();
  const t = STRINGS[locale];
  const { status, telemetry } = useVideoDeploymentTelemetry(point);
  const rows = telemetry ? videoGpuBreakdown(telemetry.chips, point.video!.validClips) : [];
  return (
    <div className="flex min-w-0 flex-col gap-4" data-testid="powerx-video-breakdown">
      <section className="min-w-0 space-y-2">
        <h3 className="text-sm font-medium">
          {videoDeploymentLabel(point, locale)} · {t.breakdownTitle}
          <PowerBasisPill tag="gpu" />
        </h3>
        {telemetry && rows.length > 0 ? (
          <ul className="space-y-1.5" data-testid="powerx-video-breakdown-gpus">
            {rows.map((row) => (
              <li
                key={row.uuid}
                className="grid grid-cols-[minmax(0,11rem)_1fr_auto] items-center gap-3 text-xs"
                data-testid="powerx-video-breakdown-gpu"
              >
                <span className="min-w-0 truncate" title={row.uuid}>
                  {t.gpu(row.index)} · {row.role ?? t.noRole}
                </span>
                <span className="h-3 min-w-0 rounded-sm bg-muted">
                  <span
                    className="block h-full rounded-sm bg-foreground/70"
                    style={{ width: `${row.sharePercent}%` }}
                  />
                </span>
                <span className="whitespace-nowrap tabular-nums">
                  {row.kjPerClip.toFixed(1)} {t.perClip} · {Math.round(row.sharePercent)}%
                </span>
              </li>
            ))}
          </ul>
        ) : telemetry ? (
          <p className="text-xs text-muted-foreground">{t.noPerGpu}</p>
        ) : (
          <TelemetryStatus status={status} />
        )}
      </section>
      <section className="min-w-0 space-y-1.5" data-testid="powerx-video-not-measured">
        <h3 className="text-sm font-medium">{t.notMeasuredTitle}</h3>
        <ul className="list-disc space-y-0.5 pl-4 text-xs text-muted-foreground">
          {VIDEO_POWERX_NOT_MEASURED_PARTS[locale].map((part) => (
            <li key={part}>{part}</li>
          ))}
        </ul>
        <p className="text-xs text-muted-foreground">{VIDEO_POWERX_NOT_MEASURED_REASON[locale]}</p>
      </section>
    </div>
  );
}
