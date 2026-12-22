import { median } from 'd3';
import type { ReferencePsnrScores } from '@/components/video-benchmark/quality-method';

/** An example of the kind of cut-off this guide argues against, not a rule anyone adopted. */
export const EXAMPLE_BAND = { from: 10, to: 17 } as const;

export function referencePsnrRow({ hardwareKey, scores }: ReferencePsnrScores) {
  return {
    hardwareKey,
    medianDb: median(scores, (score) => score.psnrDb) ?? null,
    belowExampleCutoff: scores.filter((score) => score.psnrDb < EXAMPLE_BAND.to).length,
    clips: scores.length,
  };
}

function psnrValues(hardware: readonly ReferencePsnrScores[]) {
  return hardware.flatMap((lead) => lead.scores.map((score) => score.psnrDb));
}

export function referencePsnrSpread(hardware: readonly ReferencePsnrScores[]) {
  const values = psnrValues(hardware);
  return values.length > 0 ? Math.max(...values) - Math.min(...values) : null;
}

/** Whole dB that contain every clip, as the guide's chart title states them. */
export function referencePsnrRange(hardware: readonly ReferencePsnrScores[]) {
  const values = psnrValues(hardware);
  return values.length > 0
    ? { from: Math.floor(Math.min(...values)), to: Math.ceil(Math.max(...values)) }
    : null;
}
