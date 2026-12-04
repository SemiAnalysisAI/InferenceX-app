import type { InferenceSeriesEntry, InferenceSeriesPoint } from '@/lib/views-api/series';

/**
 * The public views API as the tutorial widgets read it. Every measured number on the page comes
 * from here (or from the power model port fed with one of these points); nothing is embedded.
 */

export interface TutorialViewResponse {
  series: readonly InferenceSeriesEntry[];
  xAxis: { label: string };
  metric: { label: string; labelZh: string; unit: string | null };
  count: number;
}

interface TutorialPreset {
  model: string;
  sequence: string;
  /** Omitted when each GPU runs the precision it ships with (H100 has no FP4). */
  precisions?: string;
}

/** The validated-power pair on prod: Kimi-K3.1-Pro on AgentX traces, FP4. */
export const TUTORIAL_PRESET = {
  model: 'Kimi-K3.1-Pro',
  sequence: 'agentic-traces',
  precisions: 'fp4',
} as const satisfies TutorialPreset;

/**
 * The hero ladder, load strip and worked example read one model for every chip they offer:
 * Kimi-K3.1-Pro on AgentX traces, the PowerX default. Chips without a validated point for it
 * (H100, H200, MI300X, MI325X) run the ladder on its stated example input.
 */
export const LADDER_PRESET = {
  model: 'Kimi-K3.1-Pro',
  sequence: 'agentic-traces',
} as const satisfies TutorialPreset;

export function viewsInferenceUrl(
  metric: string,
  gpus: readonly string[],
  preset: TutorialPreset = TUTORIAL_PRESET,
): string {
  const params = new URLSearchParams({
    model: preset.model,
    sequence: preset.sequence,
    gpus: gpus.join(','),
  });
  if (preset.precisions) params.set('precisions', preset.precisions);
  params.set('metric', metric);
  return `/api/v1/views/inference?${params.toString()}`;
}

export interface PickedPoint {
  hwKey: string;
  label: string;
  gpu: string;
  x: number;
  y: number;
  concurrency: number;
  date: string;
}

/** The point of `gpu` whose interactivity is closest to `targetX`, or null when it has none. */
export function pickPoint(
  series: readonly InferenceSeriesEntry[],
  gpu: string,
  targetX: number,
): PickedPoint | null {
  let best: PickedPoint | null = null;
  for (const entry of series) {
    if (entry.gpu !== gpu) continue;
    for (const point of entry.points) {
      if (!Number.isFinite(point.x) || !Number.isFinite(point.y)) continue;
      if (best === null || Math.abs(point.x - targetX) < Math.abs(best.x - targetX)) {
        best = toPicked(entry, point);
      }
    }
  }
  return best;
}

function toPicked(entry: InferenceSeriesEntry, point: InferenceSeriesPoint): PickedPoint {
  return {
    hwKey: entry.hwKey,
    label: entry.label,
    gpu: entry.gpu,
    x: point.x,
    y: point.y,
    concurrency: point.concurrency,
    date: point.date,
  };
}

const cache = new Map<string, Promise<TutorialViewResponse>>();

/** Fetches a views-API URL once per page; a failure is forgotten so a later mount can retry. */
export function fetchView(url: string): Promise<TutorialViewResponse> {
  const cached = cache.get(url);
  if (cached) return cached;
  const request = fetch(url)
    .then(async (response) => {
      if (!response.ok) throw new Error(`views API ${response.status}`);
      return (await response.json()) as TutorialViewResponse;
    })
    .catch((error: unknown) => {
      cache.delete(url);
      throw error;
    });
  cache.set(url, request);
  return request;
}
