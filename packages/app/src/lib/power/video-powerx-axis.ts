/**
 * The PowerX video scenario's axes and fixed copy, without the VideoGenX History transforms.
 * Global providers, the chart config and the breakdown read these on every inference route, so
 * this module imports nothing from `components/video-benchmark`; `video-powerx.ts` (the rows,
 * loaded only when the video scenario is open) re-exports it.
 */

/** The video scenario's x axes, as agentic swaps in its own: /vgx's two plus its throughput. */
export const VIDEO_POWERX_X_METRICS = ['p50', 'videosPerGpuHour', 'gpus'] as const;
export type VideoPowerXXMetric = (typeof VIDEO_POWERX_X_METRICS)[number];
export const VIDEO_POWERX_DEFAULT_X: VideoPowerXXMetric = 'p50';

export const isVideoPowerXXMetric = (
  value: string | null | undefined,
): value is VideoPowerXXMetric =>
  (VIDEO_POWERX_X_METRICS as readonly string[]).includes(value ?? '');

/** The x field a video point stores each axis under; also the chart's `x_scale_field`. */
export const VIDEO_X_FIELDS = {
  p50: 'video_clip_p50_s',
  videosPerGpuHour: 'video_videos_per_gpu_hour',
  gpus: 'video_gpus',
} as const satisfies Record<VideoPowerXXMetric, string>;

/** The X-Axis Metric menu's names: short enough for the Chart Config cell at every width. */
const X_OPTION_NAMES = {
  p50: { en: 'Clip time (P50)', zh: '单条视频耗时（P50）' },
  videosPerGpuHour: { en: 'Videos per GPU-hour', zh: '每 GPU 小时视频数' },
  gpus: { en: 'GPUs per deployment', zh: '每部署 GPU 数' },
} as const satisfies Record<VideoPowerXXMetric, Record<'en' | 'zh', string>>;

export const videoXAxisOption = (x: VideoPowerXXMetric, locale: 'en' | 'zh'): string =>
  X_OPTION_NAMES[x][locale];

/** What video History cannot give PowerX, named wherever a token PowerX row would show it. */
export const VIDEO_POWERX_UNAVAILABLE = {
  p90: 'Video History records each run’s average and observed peak power, not a P75/P90 sample statistic.',
  tokenUnits: 'Video workloads generate clips, not tokens: energy is per clip.',
} as const;

/** A deployment named by its GPU count: `8 GPUs`, `8 块 GPU`. */
export const videoGpuCountName = (gpus: number, locale: 'en' | 'zh'): string =>
  locale === 'zh' ? `${gpus} 块 GPU` : `${gpus} GPU${gpus === 1 ? '' : 's'}`;
