import { describe, expect, it } from 'bun:test';
import {
  deploymentKey,
  isQueueing,
  layoutLabel,
  leadCell,
  losslessTwin,
  unrecordedParallelism,
} from './deployment';
import type { VideoPoint } from './metrics';
import { resultsClipPoints } from './results-clips';
import type { ResultsEvidence } from './results-evidence';

const base: VideoPoint = {
  id: 'a',
  runId: '1',
  artifactId: 1,
  cell: 'c1',
  hardwareKey: 'h200',
  hardwareName: 'NVIDIA H200',
  runtime: 'r',
  model: 'm',
  workload: 'w',
  workloadKey: 'synthetic-workload',
  concurrency: 1,
  participating: 4,
  allocated: 8,
  replicas: null,
  valid: 20,
  completed: 20,
  scheduled: 20,
  failed: 0,
  samples: 20,
  p50: 150,
  p90: 151,
  wallSeconds: 3000,
  durationSeconds: 8,
  frameCount: 192,
  energyKj: 400,
  avgPowerW: 2700,
  enforcedLimitW: 2800,
  server: { tp: 2, ulysses: 2, attention: null },
  status: 'complete',
  observedAt: null,
};
const results = (optimizations: string[]) =>
  ({ engine: 'sol-engine', optimizations }) as unknown as ResultsEvidence;

const layout = (participating: number, tp: number | null, ulysses: number | null) => ({
  participating,
  server: { tp, ulysses, attention: null },
  replicas: null,
});

describe('deployment', () => {
  it('keys a deployment by boards and model split, not by concurrency', () => {
    const c4: VideoPoint = { ...base, concurrency: 4 };
    expect(deploymentKey(base)).toBe('na:4g:tp2:u2');
    expect(deploymentKey(c4)).toBe('na:4g:tp2:u2');
    expect(
      deploymentKey({
        ...base,
        server: { tp: 1, ulysses: 4, attention: null },
      }),
    ).toBe('na:4g:tp1:u4');
    expect(deploymentKey({ ...base, participating: null, server: null })).toBe('na:nag:tpna:una');
  });
  it('treats concurrency above the replica count as queueing, with one replica when unknown', () => {
    expect(isQueueing(base)).toBe(false);
    expect(isQueueing({ ...base, concurrency: 2 })).toBe(true);
    expect(isQueueing({ ...base, concurrency: 4, replicas: 4 })).toBe(false);
    expect(isQueueing({ ...base, concurrency: 8, replicas: 4 })).toBe(true);
    expect(isQueueing({ ...base, concurrency: null })).toBe(false);
  });
  it('labels the layout in both locales and omits unknown parts', () => {
    expect(layoutLabel(base, 'en')).toBe('4 GPU · TP2 × Ulysses 2');
    expect(layoutLabel({ ...base, replicas: 2 }, 'zh')).toBe(
      '4 张 GPU · TP2 × Ulysses 2 · 2 个副本',
    );
    expect(layoutLabel({ ...base, server: null }, 'en')).toBe('4 GPU');
    expect(layoutLabel({ ...base, participating: null, server: null }, 'en')).toBe('—');
  });
  it('prints a known CFG factor and marks what the named factors leave of the GPUs', () => {
    // The published 8-GPU B200 Wan2.2 cell: the point carries TP 1 and Ulysses 4, its launch CFG 2.
    const wan = { ...base, participating: 8, server: { tp: 1, ulysses: 4, attention: null } };
    expect(layoutLabel(wan, 'en', 2)).toBe('8 GPU · TP1 × CFG 2 × Ulysses 4');
    expect(layoutLabel(wan, 'en')).toBe('8 GPU · TP1 × Ulysses 4 × other 2');
    expect(layoutLabel(wan, 'zh')).toBe('8 张 GPU · TP1 × Ulysses 4 × 其他 2');
    expect(layoutLabel({ ...wan, participating: 4 }, 'zh')).toBe('4 张 GPU · TP1 × Ulysses 4');
    // Factors beyond the GPU count leave no whole factor to number.
    expect(layoutLabel({ ...wan, participating: 2 }, 'en')).toBe('2 GPU · TP1 × Ulysses 4 × other');
  });
  it('leaves 1 when the factors account for every GPU, and nothing to say without a split', () => {
    expect(unrecordedParallelism(layout(8, 2, 4))).toBe(1);
    expect(unrecordedParallelism(layout(2, 1, 1))).toBe(2);
    expect(unrecordedParallelism(layout(8, 1, 4), 2)).toBe(1);
    expect(unrecordedParallelism(layout(4, null, 4))).toBeNull();
    expect(unrecordedParallelism({ participating: 4, server: null, replicas: null })).toBeNull();
    // Replicas multiply the GPUs outside one request's layout.
    expect(unrecordedParallelism({ ...layout(8, 1, 4), replicas: 2 })).toBeNull();
  });
  it('leads with the most efficient non-queued, lossless deployment of the hardware', () => {
    const eightBoards = {
      ...base,
      id: 'b',
      participating: 8,
      server: { tp: 4, ulysses: 2, attention: null },
      p50: 90,
      wallSeconds: 1800, // 20 × 3600 / (1800 × 8) = 5.0 videos per GPU-hour
    };
    const queued = { ...base, id: 'c', concurrency: 2, wallSeconds: 2900 }; // higher rate, but queued
    // base: 20 × 3600 / (3000 × 4) = 6.0 videos per GPU-hour
    expect(leadCell([eightBoards, queued, base], 'h200')?.id).toBe('a');
    expect(leadCell([eightBoards, queued, base], 'b200')).toBeUndefined();
    // Both deployments use 2,424 GPU-seconds for 20 clips; lower P50 breaks the tie.
    const threeBoards = { ...base, participating: 3, wallSeconds: 808, p50: 40 };
    const fourBoards = { ...base, wallSeconds: 606, p50: 30 };
    expect(leadCell([threeBoards, fourBoards], 'h200')).toBe(fourBoards);
    const noRate = { ...base, id: 'e', wallSeconds: null };
    expect(leadCell([noRate], 'h200')?.id).toBe('e');
    const cached = {
      ...base,
      id: 'f',
      wallSeconds: 1000,
      results: { engine: 'sol-engine', optimizations: ['first-block-cache'] } as ResultsEvidence,
    };
    expect(leadCell([base, cached], 'h200')?.id).toBe('a');
    // A named run owns its hardware's clip even when its only deployment is lossy.
    const clips = resultsClipPoints([
      { point: base, overlay: false },
      { point: cached, overlay: true },
    ]);
    expect(clips.map((p) => p.id)).toEqual(['f']);
  });
  it('pairs a lossy cell only with its own run’s lossless cell on the same workload, engine, precision and layout', () => {
    const lossy = { ...base, id: 'lossy', results: results(['cuda-graph', 'first-block-cache']) };
    const twin = { ...base, id: 'twin', results: results(['cuda-graph']) };
    const strangers: VideoPoint[] = [
      { ...twin, id: 'other-run', runId: '2' },
      { ...twin, id: 'other-workload', workloadKey: 'other' },
      { ...twin, id: 'other-split', server: { tp: 4, ulysses: 1, attention: null } },
      { ...twin, id: 'other-count', participating: 8 },
      { ...twin, id: 'other-engine', results: { ...twin.results!, engine: 'sglang' } },
      { ...twin, id: 'other-precision', results: { ...twin.results!, precision: 'fp8' } },
      { ...twin, id: 'also-lossy', results: results(['teacache']) },
    ];
    expect(losslessTwin(lossy, strangers)).toBeNull();
    const elsewhere = { ...twin, id: 'c2', concurrency: 2 };
    expect(losslessTwin(lossy, [...strangers, elsewhere, twin])?.id).toBe('twin');
    expect(losslessTwin(lossy, [elsewhere])?.id).toBe('c2');
    expect(losslessTwin(twin, [twin])).toBeNull();
  });
});
