'use client';

import { LabelWithTooltip } from '@/components/ui/label-with-tooltip';
import { SearchableSelect } from '@/components/ui/searchable-select';
import { track } from '@/lib/analytics/analytics';
import { useLocale } from '@/lib/i18n/use-locale';
import { cn } from '@/lib/shared/utils';
import {
  VIDEO_POWERX_X_METRICS,
  videoXAxisOption,
  type VideoPowerXXMetric,
} from '@/lib/power/video-powerx-axis';

import { useInferenceActions, useInferenceDisplay } from '../InferenceContext';

const STRINGS = {
  en: {
    xAxis: 'X-Axis Metric',
    xAxisHelp:
      'The video scenario’s horizontal axis: median seconds to generate one clip, videos generated per GPU-hour, or GPUs per deployment, as on VideoGenX.',
    workload: 'Workload',
    workloadHelp:
      'The VideoGenX workload (resolution, duration, steps) the chart reads; each one is its own comparison, as on VideoGenX.',
  },
  zh: {
    xAxis: 'X 轴指标',
    xAxisHelp:
      '视频场景的横轴：生成一条视频的中位秒数、每 GPU 小时生成的视频数，或每个部署的 GPU 数，与 VideoGenX 一致。',
    workload: '工作负载',
    workloadHelp:
      '图表读取的 VideoGenX 工作负载（分辨率、时长、步数）；与 VideoGenX 一样，每个工作负载单独对比。',
  },
} as const;

/** The video scenario's X-Axis Metric, in the cell the token X-Axis Metric takes. */
export function VideoXAxisSelector({ className }: { className?: string }) {
  const locale = useLocale();
  const t = STRINGS[locale];
  const { video } = useInferenceDisplay();
  const { setVideoXAxisMetric } = useInferenceActions();
  if (!video) return null;
  return (
    <div className={cn('flex min-w-36 flex-1 flex-col space-y-1.5', className)}>
      <LabelWithTooltip htmlFor="video-x-axis-select" label={t.xAxis} tooltip={t.xAxisHelp} />
      <SearchableSelect
        value={video.x}
        triggerId="video-x-axis-select"
        triggerTestId="video-x-axis-selector"
        placeholder={t.xAxis}
        initialLabel={videoXAxisOption(video.x, locale)}
        searchable={false}
        onValueChange={(next) => {
          setVideoXAxisMetric(next as VideoPowerXXMetric);
          track('powerx_video_x_axis_selected', { x: next });
        }}
        groups={[
          {
            label: '',
            options: VIDEO_POWERX_X_METRICS.map((x) => ({
              value: x,
              label: videoXAxisOption(x, locale),
              testId: `video-x-axis-${x}`,
            })),
          },
        ]}
      />
    </div>
  );
}

/** The video model's workloads, in Benchmark Config's Scenario cell; hidden with only one. */
export function VideoWorkloadSelector() {
  const locale = useLocale();
  const t = STRINGS[locale];
  const { video } = useInferenceDisplay();
  const { setVideoWorkload } = useInferenceActions();
  if (!video || video.workloads.length <= 1 || video.workload === null) return null;
  const current = video.workloads.find((option) => option.key === video.workload);
  return (
    <div className="flex min-w-0 flex-col space-y-1.5">
      <LabelWithTooltip
        htmlFor="video-workload-select"
        label={t.workload}
        tooltip={t.workloadHelp}
      />
      <SearchableSelect
        value={video.workload}
        triggerId="video-workload-select"
        triggerTestId="video-workload-selector"
        placeholder={t.workload}
        initialLabel={current?.label ?? video.workload}
        searchable={false}
        onValueChange={(next) => {
          setVideoWorkload(next);
          track('powerx_video_workload_selected', { workload: next });
        }}
        groups={[
          {
            label: '',
            options: video.workloads.map((option) => ({
              value: option.key,
              label: option.label,
              testId: `video-workload-${option.key}`,
            })),
          },
        ]}
      />
    </div>
  );
}
