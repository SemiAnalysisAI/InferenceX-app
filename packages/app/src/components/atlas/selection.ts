import type { InferenceData } from '@/components/inference/types';
import { scatterSeriesKey } from '@/components/inference/utils/point-identity';
import { parseComparisonEntry } from '@/components/inference/utils/comparisonEntry';

// Saved comparisons can list the older run first. Cite the focused series
// rather than depending on the order in which the two responses arrived.
export function focusedPoint(rows: InferenceData[], hardware?: string, entry?: string) {
  const keys = hardware?.split(',').filter(Boolean);
  const candidates = keys?.length ? rows.filter((p) => keys.includes(p.hwKey)) : rows;
  const { date, runId } = parseComparisonEntry(entry ?? '');
  if (runId) {
    const exact = candidates.find((p) => p.run_url?.split('/runs/')[1]?.split('/')[0] === runId);
    if (exact) return exact;
  }
  const dated =
    date &&
    candidates.find((p) => p.date === entry || (p.actualDate || p.curve_date || p.date) === date);
  return dated || candidates.find((p) => p.run_url) || candidates[0] || rows[0];
}

// Rank actual observations, never a smoothed point on the curve. In the three
// overview metrics a larger y is always better. The lab keeps its full selection.
export function atlasSeries(data: InferenceData[]) {
  const peaks = new Map<string, InferenceData>();
  const observations = data.filter(
    (point) => Number.isFinite(point.x) && Number.isFinite(point.y) && !point.hidden,
  );
  for (const point of observations) {
    const id = scatterSeriesKey(point);
    const previous = peaks.get(id);
    if (!previous || point.y > previous.y) peaks.set(id, point);
  }
  const ranked = [...peaks.values()].sort((a, b) => b.y - a.y);
  const hardware = new Set<string>();
  const published = ranked.filter((point) => point.run_url && /^https?:\/\//u.test(point.run_url));
  const selected = (published.length > 0 ? published : ranked)
    .filter((point) => {
      if (hardware.has(point.hwKey)) return false;
      hardware.add(point.hwKey);
      return true;
    })
    .slice(0, 5);
  const visible = new Set(selected.map(scatterSeriesKey));
  return {
    selected,
    points: observations.filter((point) => visible.has(scatterSeriesKey(point))),
    total: ranked.length,
  };
}

// A hardware publication can report two prices (external / internal). Only
// mark a winner if the same system wins at both prices.
function values(text: string) {
  return text.split('/').map((value) => Number.parseFloat(value.trim()));
}
export function scoreWinner(a: string, b: string) {
  const left = values(a),
    right = values(b);
  if (!left.every(Number.isFinite) || !right.every(Number.isFinite)) return null;
  if (Math.min(...left) > Math.max(...right)) return 1;
  if (Math.min(...right) > Math.max(...left)) return 2;
  return null;
}
