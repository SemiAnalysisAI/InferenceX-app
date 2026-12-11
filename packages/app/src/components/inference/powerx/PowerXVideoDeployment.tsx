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
import { videoDeploymentLabel, videoGpuBreakdown } from '@/lib/power/video-powerx';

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
    notMeasured: [
      'CPU and host memory',
      'NIC and network share',
      'Fans and PSU loss',
      'Facility overhead (PUE)',
    ],
    notMeasuredReason:
      'VideoGenX runs record GPU board power only, so these parts of the server and facility are neither measured nor modeled here.',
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
    notMeasured: ['CPU 与主机内存', 'NIC 与网络分摊', '风扇与电源损耗', '数据中心开销（PUE）'],
    notMeasuredReason:
      'VideoGenX 运行只记录 GPU 板卡功耗，因此服务器与数据中心的这些部分既未测量，也未在此建模。',
  },
} as const;

type Strings = (typeof STRINGS)[keyof typeof STRINGS];

/**
 * Breakdown and Over Time for the video scenario: one deployment's artifact, read on demand,
 * as its per-GPU energy split by role or the PowerX per-chip telemetry view. Only deployments
 * with valid History power are offered; everything past the GPU boards is listed as not measured.
 */
export function PowerXVideoDeployment({
  points,
  view,
}: {
  points: readonly InferenceData[];
  view: 'breakdown' | 'time';
}) {
  const locale = useLocale();
  const t = STRINGS[locale];
  const deployments = useMemo(
    () =>
      points
        .filter((point) => point.video?.powerValid)
        .map((point) => ({ point, label: videoDeploymentLabel(point, locale) }))
        .toSorted((a, b) => a.label.localeCompare(b.label)),
    [points, locale],
  );
  const [picked, setPicked] = useState(() => readUrlParams().i_vpoint || null);
  const selected =
    deployments.find((entry) => entry.point.video!.key === picked) ?? deployments[0] ?? null;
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
        value={selected.point.video!.key}
        onValueChange={(key) => {
          setPicked(key);
          writeUrlParams({ i_vpoint: key });
          track('powerx_video_deployment_selected', { view, key });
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
          {deployments.map((entry) => (
            <SelectItem key={entry.point.video!.key} value={entry.point.video!.key}>
              {entry.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
  return (
    <VideoDeploymentPower
      key={selected.point.video!.key}
      point={selected.point}
      view={view}
      selector={selector}
      t={t}
    />
  );
}

function VideoDeploymentPower({
  point,
  view,
  selector,
  t,
}: {
  point: InferenceData;
  view: 'breakdown' | 'time';
  selector: ReactNode;
  t: Strings;
}) {
  const video = point.video!;
  const read = usePublishedCell(video, null);
  const stored = read.status === 'ready' ? read.published : null;
  // Older History has no sample count, so only a recorded zero rules a trace out.
  const traced = video.powerSamples !== 0;
  const telemetry = useMemo(
    () => (traced && stored ? videoPowerTelemetry(stored.bundle, stored.cell) : null),
    [traced, stored],
  );
  const hardware = String(point.hwKey).slice(0, -(String(point.framework).length + 1));
  const status =
    read.status === 'loading' ? (
      <Skeleton className="h-80 w-full" role="status" aria-label={t.loading} />
    ) : read.status === 'failed' ? (
      <p className="text-xs text-muted-foreground" data-testid="powerx-video-read-failed">
        {t.failed}
      </p>
    ) : (
      <p className="text-xs text-muted-foreground" data-testid="powerx-video-no-trace">
        {t.noTrace}
      </p>
    );

  if (view === 'time') {
    return telemetry ? (
      <div className="flex min-w-0 flex-col gap-4" data-testid="powerx-video-timeline">
        <GpuTelemetryPanels
          series={telemetry}
          hardware={hardware}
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
        {status}
      </div>
    );
  }

  const rows = telemetry ? videoGpuBreakdown(telemetry.chips, video.validClips) : [];
  return (
    <div className="flex min-w-0 flex-col gap-4" data-testid="powerx-video-breakdown">
      {selector}
      {telemetry ? (
        <section className="min-w-0 space-y-2">
          <h3 className="text-sm font-medium">
            {t.breakdownTitle}
            <PowerBasisPill tag="gpu" />
          </h3>
          {rows.length === 0 ? (
            <p className="text-xs text-muted-foreground">{t.noPerGpu}</p>
          ) : (
            <ul className="space-y-1.5" data-testid="powerx-video-breakdown-gpus">
              {rows.map((row) => (
                <li
                  key={row.uuid}
                  className="grid grid-cols-[minmax(0,10rem)_1fr_auto] items-center gap-3 text-xs"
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
          )}
        </section>
      ) : (
        status
      )}
      <section className="min-w-0 space-y-1.5" data-testid="powerx-video-not-measured">
        <h3 className="text-sm font-medium">{t.notMeasuredTitle}</h3>
        <ul className="list-disc space-y-0.5 pl-4 text-xs text-muted-foreground">
          {t.notMeasured.map((part) => (
            <li key={part}>{part}</li>
          ))}
        </ul>
        <p className="text-xs text-muted-foreground">{t.notMeasuredReason}</p>
      </section>
    </div>
  );
}
