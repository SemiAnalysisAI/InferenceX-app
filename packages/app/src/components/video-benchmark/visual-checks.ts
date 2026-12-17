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

export interface VisualClip {
  cell: string;
  slot: string;
  mediaSha: string;
  assessment: VisualAssessment;
}
