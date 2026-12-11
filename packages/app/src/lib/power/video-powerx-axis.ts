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

/** The server and facility parts video runs never measure, as Breakdown lists them. */
export const VIDEO_POWERX_NOT_MEASURED_PARTS = {
  en: [
    'CPU and host memory',
    'NIC and network share',
    'Fans and PSU loss',
    'Facility overhead (PUE)',
  ],
  zh: ['CPU 与主机内存', 'NIC 与网络分摊', '风扇与电源损耗', '数据中心开销（PUE）'],
} as const;

export const VIDEO_POWERX_NOT_MEASURED_REASON = {
  en: 'VideoGenX runs record GPU board power only, so these parts of the server and facility are neither measured nor modeled here.',
  zh: 'VideoGenX 运行只记录 GPU 板卡功耗，因此服务器与数据中心的这些部分既未测量，也未在此建模。',
} as const;

/** One line for the GPU comparison: the parts not measured and why. */
export const VIDEO_POWERX_NOT_MEASURED = {
  en: `Not measured: ${VIDEO_POWERX_NOT_MEASURED_PARTS.en.join(', ')}. ${VIDEO_POWERX_NOT_MEASURED_REASON.en}`,
  zh: `未测量：${VIDEO_POWERX_NOT_MEASURED_PARTS.zh.join('、')}。${VIDEO_POWERX_NOT_MEASURED_REASON.zh}`,
} as const;

/** What video runs never collect, named wherever a PowerX row would otherwise show it. */
export const VIDEO_POWERX_UNAVAILABLE = {
  it: 'Video runs collect GPU board power only; no CPU, host memory, NIC or fan components are measured.',
  facility: 'Video runs record no IT draw, so there is no facility (PUE) boundary to apply.',
  p90: 'Video History records each run’s average and observed peak power, not a P75/P90 sample statistic.',
  tokenUnits: 'Video workloads generate clips, not tokens: energy is per clip.',
} as const;

/** A deployment named by its GPU count: `8 GPUs`, `8 块 GPU`. */
export const videoGpuCountName = (gpus: number, locale: 'en' | 'zh'): string =>
  locale === 'zh' ? `${gpus} 块 GPU` : `${gpus} GPU${gpus === 1 ? '' : 's'}`;
