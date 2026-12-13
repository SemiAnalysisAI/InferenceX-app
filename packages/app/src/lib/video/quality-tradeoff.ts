export type Metric = 'psnr' | 'ssim' | 'lpips';
export type MarkId = 'anchor' | 'cache' | 'cache-sparse';

export const METRICS = ['psnr', 'ssim', 'lpips'] as const;

export const TRADEOFF_LABELS = {
  en: {
    metric: 'Quality score',
    metricTitles: {
      psnr: 'Peak signal-to-noise ratio in dB. Higher is closer.',
      ssim: 'Structural similarity, at most 1. Higher is closer.',
      lpips: 'Perceptual distance from neural-network features, 0 when identical. Lower is closer.',
    },
    illustrative: 'Illustrative, not measured',
    y: 'Speedup over the lossless twin',
    x: {
      psnr: 'PSNR against the same engine’s lossless output (dB) · right is closer',
      ssim: 'SSIM against the same engine’s lossless output · right is closer',
      lpips: 'LPIPS against the same engine’s lossless output · axis reversed, right is closer',
    },
    identical: 'identical',
    corner: '↗ faster and closer to lossless',
    marks: {
      anchor: 'Lossless twin',
      cache: 'Cross-step cache',
      'cache-sparse': 'Cache + sparse attention',
    },
    speedup: 'Speedup',
    spread: 'Median / worst clip',
    legendAnchor: 'Lossless twin: 1.0× and identical by definition',
    legendLossy: 'Lossy config: the median clip, with a whisker to the worst clip',
  },
  zh: {
    metric: '质量分数',
    metricTitles: {
      psnr: '峰值信噪比，单位 dB，越高越接近。',
      ssim: '结构相似度，最大为 1，越高越接近。',
      lpips: '基于神经网络特征的感知距离，完全一致时为 0，越低越接近。',
    },
    illustrative: '示意数据，非实测',
    y: '相对无损对照的加速倍数',
    x: {
      psnr: '与同一引擎无损输出比较的 PSNR（dB）· 越靠右越接近',
      ssim: '与同一引擎无损输出比较的 SSIM · 越靠右越接近',
      lpips: '与同一引擎无损输出比较的 LPIPS · 坐标反向，越靠右越接近',
    },
    identical: '完全一致',
    corner: '↗ 更快，也更接近无损',
    marks: {
      anchor: '无损对照',
      cache: '跨步 cache',
      'cache-sparse': 'cache + 稀疏注意力',
    },
    speedup: '加速倍数',
    spread: '中位数 / 最差视频',
    legendAnchor: '无损对照：1.0×，按定义完全一致',
    legendLossy: '有损配置：点为中位数视频，横线延伸到最差的一条',
  },
} as const;

/**
 * Placeholder configs that show how the chart will read once paired runs exist. These are not
 * measurements: the speedups apply one vendor-reported ratio and the quality scores are invented.
 */
export const TRADEOFF_EXAMPLES: readonly {
  id: Exclude<MarkId, 'anchor'>;
  speedup: number;
  quality: Record<Metric, readonly [median: number, worst: number]>;
}[] = [
  {
    id: 'cache',
    speedup: 2.27,
    quality: { psnr: [31.4, 24.8], ssim: [0.93, 0.85], lpips: [0.07, 0.15] },
  },
  {
    id: 'cache-sparse',
    speedup: 2.83,
    quality: { psnr: [27.2, 21.6], ssim: [0.88, 0.79], lpips: [0.12, 0.21] },
  },
];

export const DEFAULT_METRIC: Metric = 'psnr';
export const DEFAULT_MARK: MarkId = 'cache-sparse';
