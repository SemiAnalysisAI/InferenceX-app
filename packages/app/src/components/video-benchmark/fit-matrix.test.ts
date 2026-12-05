import { describe, expect, it } from 'bun:test';
import { fitMatrix, fitRuns } from './fit-matrix';
import type { VideoPoint } from './metrics';
import type { ResultsEvidence } from './results-evidence';

/** One published 20-clip C1 cell: `id` is "<model>:<precision>:<card>:<engine>:<gpus>". */
function cell(
  id: string,
  tp = 1,
  results: Partial<ResultsEvidence> = {},
  more: Partial<VideoPoint> = {},
): VideoPoint {
  const [model, precision, hardwareKey, engine, gpus] = id.split(':');
  return {
    id,
    runId: '1',
    artifactId: 1,
    cell: 'c1',
    hardwareKey,
    hardwareName: hardwareKey,
    runtime: 'r',
    model,
    workload: model,
    workloadKey: model,
    concurrency: 1,
    participating: Number(gpus),
    allocated: 8,
    replicas: null,
    valid: 20,
    completed: 20,
    scheduled: 20,
    failed: 0,
    samples: 20,
    p50: 17,
    p90: 18,
    wallSeconds: 340,
    durationSeconds: 5,
    frameCount: 81,
    energyKj: 100,
    avgPowerW: 700,
    enforcedLimitW: null,
    server: { tp, ulysses: Number(gpus) / tp, attention: null },
    status: 'complete',
    observedAt: null,
    results: { engine, precision, optimizations: [], ...results } as ResultsEvidence,
    ...more,
  };
}

/** Layouts of published runs, cut to the cards and GPU counts the cases need. */
const POINTS = [
  cell('wan:bf16:b200:vllm-omni:1'),
  cell('wan:bf16:b200:vllm-omni:8'),
  cell('wan:bf16:h200:sglang:1'),
  cell('wan:bf16:h200:vllm-omni:1'),
  cell('wan:fp8:b200:vllm-omni:1'),
  cell('h3:bf16:b200:sglang:1'),
  cell('h3:bf16:b200:vllm-omni:1'),
  cell('h3:bf16:h100:sglang:2', 2),
  cell('h3:bf16:h100:vllm-omni:2', 2),
  cell('h3:bf16:h100:vllm-omni:4', 2),
  cell('h3:bf16:a100:sglang:2', 2),
];
/** Engine-reported peaks in MB from those runs' receipts; MiniMax-H3 on B200 reported none. */
const PEAKS = new Map<string, number | null>([
  ['wan:bf16:b200:vllm-omni:1', 70398],
  ['wan:bf16:h200:sglang:1', 94730],
  ['wan:bf16:h200:vllm-omni:1', 72120],
  ['wan:fp8:b200:vllm-omni:1', 45212],
  ['h3:bf16:b200:sglang:1', null],
  ['h3:bf16:b200:vllm-omni:1', null],
  ['h3:bf16:h100:sglang:2', null],
  ['h3:bf16:h100:vllm-omni:2', 68778],
  ['h3:bf16:a100:sglang:2', 70666],
]);

const matrix = fitMatrix(POINTS, PEAKS);
const column = (card: string) => matrix.cards.findIndex(({ label }) => label === card);
/** The cell of a row ("wan:bf16") on a card, with its points cut to their ids. */
function at(row: string, card: string) {
  const [model, precision] = row.split(':');
  const found = matrix.rows.find(
    ({ point }) => point.model === model && point.results?.precision === precision,
  );
  const fit = found!.cells[column(card)];
  return {
    ...fit,
    ...('point' in fit ? { point: fit.point.id } : {}),
    ...('from' in fit ? { from: fit.from.id } : {}),
  };
}

/** A MiniMax-H3 cell of one prompt set: the published cohorts share model, resolution and clip. */
const promptSet = (id: string, prompts: string, width = 1344) =>
  cell(
    id,
    1,
    {},
    {
      id: `${id}:${prompts}`,
      workloadKey: JSON.stringify({
        plan: { model_id: 'h3', generation: { width, height: 768, fps: 24 }, cases: [prompts] },
      }),
    },
  );

describe('does-it-fit matrix', () => {
  it('lists every card with results in registry order, then the workstation cards', () => {
    expect(matrix.cards).toEqual([
      { label: 'B200', memoryGb: 180 },
      { label: 'H200', memoryGb: 141 },
      { label: 'H100', memoryGb: 80 },
      { label: 'A100', memoryGb: null },
      { label: 'RTX 5090', memoryGb: 32 },
      { label: 'RTX 4090', memoryGb: 24 },
    ]);
    expect(matrix.rows.map(({ point }) => `${point.model}:${point.results?.precision}`)).toEqual([
      'h3:bf16',
      'wan:bf16',
      'wan:fp8',
    ]);
  });

  it('reads one receipt per engine, for the fewest GPUs that keep the weights whole', () => {
    expect(
      fitRuns([
        ...POINTS,
        cell('wan:bf16:b200:sol:1', 1, { optimizations: ['teacache'] }),
        cell('wan:bf16:h100:vllm-omni:1', 1, {}, { status: 'incomplete' }),
      ]).map(({ id }) => id),
    ).toEqual([...PEAKS.keys()]);
  });

  it('shows a measured peak with its share of the card', () => {
    const fit = at('wan:bf16', 'B200');
    expect(fit).toMatchObject({ state: 'measured', point: 'wan:bf16:b200:vllm-omni:1' });
    expect(fit).toMatchObject({ peakGb: 70.398 });
    expect((fit as { share: number }).share).toBeCloseTo(0.3911, 4);
  });

  it('shows the lowest peak when two engines ran the card', () => {
    const fit = at('wan:bf16', 'H200');
    expect(fit).toMatchObject({ point: 'wan:bf16:h200:vllm-omni:1', peakGb: 72.12 });
    expect((fit as { share: number }).share).toBeCloseTo(0.5115, 4);
  });

  it('says a run happened when its engine reported no peak', () => {
    expect(at('h3:bf16', 'B200')).toEqual({
      state: 'measured',
      point: 'h3:bf16:b200:sglang:1',
      peakGb: null,
      share: null,
    });
  });

  it('marks a card that only ran with the weights split, and keeps its peak off one card', () => {
    expect(at('h3:bf16', 'H100')).toEqual({
      state: 'split',
      point: 'h3:bf16:h100:vllm-omni:2',
      peakGb: 68.778,
      shards: 2,
    });
  });

  it('predicts a card that did not run from the lowest peak measured at that precision', () => {
    const fromB200 = { needsGb: 70.398, from: 'wan:bf16:b200:vllm-omni:1' };
    expect(at('wan:bf16', 'RTX 5090')).toEqual({ state: 'wouldNotFit', ...fromB200 });
    expect(at('wan:bf16', 'RTX 4090')).toEqual({ state: 'wouldNotFit', ...fromB200 });
    expect(at('wan:bf16', 'H100')).toEqual({ state: 'wouldFit', ...fromB200 });
    // FP8 is its own row: 45.2 GB fits an 80 GB card and still not a 32 GB one.
    const fp8 = { needsGb: 45.212, from: 'wan:fp8:b200:vllm-omni:1' };
    expect(at('wan:fp8', 'H100')).toEqual({ state: 'wouldFit', ...fp8 });
    expect(at('wan:fp8', 'RTX 5090')).toEqual({ state: 'wouldNotFit', ...fp8 });
  });

  it('predicts nothing from a split run or without a recorded peak', () => {
    expect(at('h3:bf16', 'RTX 5090')).toEqual({ state: 'unknown' });
    expect(at('h3:bf16', 'H200')).toEqual({ state: 'unknown' });
  });

  it('gives two prompt sets of one model one row, where each card’s newest run stands', () => {
    const points = [
      promptSet('h3:bf16:b200:sglang:1', 'new'),
      promptSet('h3:bf16:b200:sglang:1', 'old'),
      promptSet('h3:bf16:h200:sglang:1', 'old'),
      promptSet('h3:bf16:b200:sglang:1', 'wide', 1920),
    ];
    expect(fitRuns(points).map(({ id }) => id)).toEqual([
      'h3:bf16:b200:sglang:1:new',
      'h3:bf16:h200:sglang:1:old',
      'h3:bf16:b200:sglang:1:wide',
    ]);
    const merged = fitMatrix(points, new Map([['h3:bf16:b200:sglang:1:new', 128000]]));
    expect(merged.rows).toHaveLength(2);
    expect(merged.rows[0].cells.slice(0, 2)).toMatchObject([
      { state: 'measured', peakGb: 128 },
      { state: 'measured', peakGb: null },
    ]);
  });

  it('neither predicts for nor takes a share of a card whose memory is unknown', () => {
    expect(at('wan:bf16', 'A100')).toEqual({ state: 'unknown' });
    expect(at('h3:bf16', 'A100')).toEqual({
      state: 'split',
      point: 'h3:bf16:a100:sglang:2',
      peakGb: 70.666,
      shards: 2,
    });
    const unlisted = fitMatrix(
      [cell('wan:bf16:a100:vllm-omni:1')],
      new Map([['wan:bf16:a100:vllm-omni:1', 70398]]),
    );
    expect(unlisted.rows[0].cells[0]).toMatchObject({
      state: 'measured',
      peakGb: 70.398,
      share: null,
    });
  });
});
