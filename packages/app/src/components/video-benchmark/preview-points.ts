import type { VideoHistoryPage } from './history';
import type { VideoPoint } from './metrics';
import { byHardware, toPoint, videoPoints } from './points';
import preview from './preview-ascend950pr.json';

const { workload, workloadKey, runs } = preview;

/** Huawei's vendor-run Ascend 950PR results, built by `scripts/build-video-preview.ts`. */
const PREVIEW_POINTS: VideoPoint[] = runs.map(({ observedAt, ...observation }) => ({
  ...toPoint({ ...observation, workload, workloadKey }, 'preview-ascend950pr', 0, observedAt),
  preview: true,
}));

/**
 * What /vgx and its API chart: approved History, joined by the preview results once History holds
 * an approved point of their workload. Before that they would add only an empty legend row;
 * after it `resultProjection` decides when they show. History itself stays CI publications only.
 */
export function dashboardPoints(pages: VideoHistoryPage[]): VideoPoint[] {
  const official = videoPoints(pages);
  const previewWorkload = PREVIEW_POINTS[0]?.workloadKey;
  return official.some((point) => point.workloadKey === previewWorkload)
    ? [...official, ...PREVIEW_POINTS].toSorted(byHardware)
    : official;
}
