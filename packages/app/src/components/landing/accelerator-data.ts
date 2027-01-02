import { HW_REGISTRY } from '@semianalysisai/inferencex-constants';
import { group } from 'd3';
import { Model } from '@/lib/catalog/data-mappings';

import { rankSystems, systemGpu } from '@/components/inference/utils/system-readings';
import { bracket, readingsAt, compareAt } from '@/components/inference/benchmark/benchmark-scale';
import type { ChipCounts } from '@/lib/benchmarks/chip-basis';
import type { InferenceSeriesEntry } from '@/lib/views-api/series';

export interface AcceleratorCurve {
  gpu: string;
  name: string;
  vendor: string;
  source: 'official';
  runIndex: null;
  hwKey: string;
  precision: string;
  date: string;
  preview: boolean;
  points: (ChipCounts & { x: number; y: number; date?: string; run_url?: string })[];
}

export type AcceleratorReading = AcceleratorCurve & { value: number };

export interface AcceleratorSnapshot {
  model: string;
  date: string;
  curves: AcceleratorCurve[];
}

interface InferenceView {
  params: { model: string; date: string | null };
  series: readonly InferenceSeriesEntry[];
}

const EXAMPLE_SPEED = 300;
export const LANDING_MODEL = Model.DeepSeek_V4_1_Flash;
const selection = {
  model: LANDING_MODEL,
  scenario: 'agentic-traces',
  precisions: 'fp4',
  percentile: 'p90',
  xmode: 'interactivity',
  metric: 'y_tokensPerDollarH',
  tokenBasis: 'total',
  tcoBasis: 'external',
  memoryBasis: 'provisioned',
  best: 'true',
  optimal: 'true',
};

export function landingSnapshot({ params, series }: InferenceView): AcceleratorSnapshot {
  if (params.model !== selection.model) throw new Error('Unexpected model for landing comparison');
  const curves: AcceleratorCurve[] = [];
  let latest = '';
  // The API can select more than one curve per SKU. Preserve all eligible curves
  // until we know which ones cover the visitor's chosen interactivity.
  const ranked = series.some((entry) => entry.bestPerSku);
  for (const entry of series) {
    if (ranked && !entry.bestPerSku) continue;
    const gpu = systemGpu(entry.hwKey);
    const hardware = HW_REGISTRY[gpu];
    const eligible = entry.points.filter(
      (p) =>
        p.frontier &&
        p.precision === selection.precisions &&
        Number.isFinite(p.x) &&
        Number.isFinite(p.y),
    );
    // The API computes a single frontier for a stitched snapshot. Keep the
    // original test day on each point, even when it predates the snapshot.
    for (const [curveDate, points] of group(eligible, (p) => p.curveDate ?? p.date)) {
      if (curveDate > latest) latest = curveDate;
      curves.push({
        gpu,
        name: hardware?.label ?? gpu.toUpperCase(),
        vendor: hardware?.vendor ?? entry.vendor ?? '',
        source: 'official',
        runIndex: null,
        hwKey: entry.hwKey,
        precision: selection.precisions,
        date: curveDate,
        preview: points.some((p) => p.preview),
        // Preserve the same run identifier used by knownIssueNotices. This
        // path is only for issue matching and is never used as a link.
        points: points
          .map(({ x, y, date, runId, prefillHw, decodeHw, prefillGpus, decodeGpus }) => ({
            x,
            y,
            date,
            ...(runId === undefined ? {} : { run_url: `/runs/${runId}` }),
            // The API names both chips only for a mixed deployment. The SKU alone
            // identifies its decode chip, so retain the split on those points.
            ...(prefillHw && decodeHw && prefillGpus && decodeGpus
              ? {
                  disagg: true,
                  prefill_hw: prefillHw,
                  decode_hw: decodeHw,
                  num_prefill_gpu: prefillGpus,
                  num_decode_gpu: decodeGpus,
                }
              : {}),
          }))
          .sort((a, b) => a.x - b.x),
      });
    }
  }
  // An unpinned request echoes a null date. Its measurements keep their own dates.
  return { model: params.model, date: params.date ?? latest, curves };
}

export async function fetchAcceleratorSnapshot(signal: AbortSignal): Promise<AcceleratorSnapshot> {
  const query = new URLSearchParams(selection);
  const response = await fetch(`/api/v1/views/inference?${query}`, { signal });
  if (!response.ok) throw new Error(`Inference view returned ${response.status}`);
  return landingSnapshot(await response.json());
}

/** A mixed-date estimate has no single test day. */
export function landingTestDate(curve: AcceleratorCurve, speed: number): string | null {
  const [left, right] = bracket(curve.points, speed);
  const date = left?.date ?? curve.date;
  return right && (right.date ?? curve.date) !== date ? null : date;
}

export function landingReadings(
  curves: readonly AcceleratorCurve[],
  speed: number,
): AcceleratorReading[] {
  return rankSystems(readingsAt(curves, speed));
}

/** Prefer a cross-vendor example. If coverage changes, use a real overlapping
 * pair at the closest covered whole speed, or leave the dashboard link alone. */
export function featuredComparison(curves: readonly AcceleratorCurve[]) {
  const preferred = { subject: 'b200', baseline: 'mi355x' };
  const candidates = new Set([EXAMPLE_SPEED]);
  for (const curve of curves) {
    if (curve.points.length < 2 || !Object.hasOwn(HW_REGISTRY, curve.gpu)) continue;
    candidates.add(Math.max(1, Math.ceil(curve.points[0].x)));
    if (curve.points.at(-1)!.x >= 1) candidates.add(Math.floor(curve.points.at(-1)!.x));
  }
  const nearest = [...candidates].sort(
    (a, b) => Math.abs(a - EXAMPLE_SPEED) - Math.abs(b - EXAMPLE_SPEED) || a - b,
  );
  for (const speed of nearest) {
    const eligible = landingReadings(curves, speed).filter(
      (row) => row.value > 0 && Object.hasOwn(HW_REGISTRY, row.gpu),
    );
    if (eligible.length < 2) continue;
    const first = eligible[0];
    const other = eligible.find((row) => row.vendor !== first.vendor) ?? eligible[1];
    const pair = compareAt(eligible, preferred)
      ? preferred
      : { subject: first.gpu, baseline: other.gpu };
    return { speed, pair };
  }
  return null;
}
