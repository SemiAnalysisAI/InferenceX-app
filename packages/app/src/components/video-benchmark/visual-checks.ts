export type Observation = { count: number; first: number } | null;

export interface FrameScan {
  status: 'complete';
  revision: string;
  checkedAt: string;
  frameCount: number;
  darkFrames: Observation;
  stillSpans: Observation;
  brightnessAlternation: Observation;
}

export type VisualAssessment =
  | FrameScan
  | { status: 'pending' }
  | { status: 'failed'; reason?: 'invalid_result' };

/** An artifact's scans by point id, each under its clip's slot. */
export type FrameScans = Record<string, [slotId: string, VisualAssessment][]>;

export type PointScans = ReadonlyMap<string, VisualAssessment> | null;

export function scansBySlot(scans: FrameScans | null, pointId: string): PointScans {
  if (scans === null) return null;
  const slots = scans[pointId];
  if (!Array.isArray(slots)) throw new TypeError('Missing frame scan point');
  return new Map(slots);
}

/** A successful read can have no entry for this slot. Only a completed scan counts patterns. */
export function clipScan(
  scans: PointScans | 'read_failed',
  slotId: string,
): VisualAssessment | 'read_failed' | 'unavailable' | 'no_result' {
  if (scans === 'read_failed') return scans;
  if (scans === null) return 'unavailable';
  return scans.get(slotId) ?? 'no_result';
}
