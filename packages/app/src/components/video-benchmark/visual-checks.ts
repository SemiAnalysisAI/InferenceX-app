export interface VisualItem {
  id: string;
  en: string;
  zh: string;
  verdict: 'yes' | 'partly' | 'no' | 'uncertain';
  seconds: number[];
}
export type VisualAssessment =
  | { status: 'pending' | 'failed' | 'paused' }
  | {
      status: 'complete';
      model: string;
      revision: string;
      checkedAt: string;
      darkFrames?: { count: number; first: number };
      items: VisualItem[];
    };

export interface VisualClip {
  cell: string;
  slot: string;
  mediaSha: string;
  assessment: VisualAssessment;
}
