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

export type VisualAssessment = FrameScan | { status: 'pending' | 'failed' };

/** An artifact's scans by point id, each under its clip's slot. */
export type FrameScans = Record<string, [slotId: string, VisualAssessment][]>;
