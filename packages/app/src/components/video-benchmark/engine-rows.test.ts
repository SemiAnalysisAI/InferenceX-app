import { describe, expect, it } from 'bun:test';
import { engineRows } from './engine-rows';
import type { VideoPoint } from './metrics';

const base: VideoPoint = {
  id: 'a',
  runId: '1',
  artifactId: 1,
  cell: 'c1',
  hardwareKey: 'mi355x',
  hardwareName: 'AMD MI355X',
  runtime: 'r',
  model: 'm',
  workload: 'w',
  concurrency: 1,
  participating: 1,
  allocated: 8,
  replicas: null,
  valid: 20,
  completed: 20,
  scheduled: 20,
  failed: 0,
  samples: 20,
  p50: null,
  p90: null,
  wallSeconds: null,
  durationSeconds: 5,
  frameCount: 120,
  energyKj: null,
  avgPowerW: null,
  enforcedLimitW: null,
  server: null,
  status: 'complete',
  observedAt: null,
};

/** A cell by engine, GPU count and median seconds; `more` sets its chip, precision or optimizations. */
const cell = (
  engine: string,
  participating: number,
  p50: number,
  more: { hardwareKey?: string; precision?: string; optimizations?: string[] } = {},
) => ({
  point: {
    ...base,
    id: `${more.hardwareKey ?? base.hardwareKey}-${engine}-${participating}g-${p50}`,
    hardwareKey: more.hardwareKey ?? base.hardwareKey,
    participating,
    p50,
    results: {
      engine,
      precision: more.precision ?? 'bf16',
      optimizations: more.optimizations ?? [],
    } as VideoPoint['results'],
  },
});

describe('engineRows', () => {
  it('puts both engines of one chip and GPU count on one row and names the faster', () => {
    const sglang = cell('sglang', 8, 20),
      omni = cell('vllm-omni', 8, 25);
    const { engines, rows } = engineRows([omni, sglang], new Map([['mi355x', 'sglang']]));
    expect(engines).toEqual(['sglang', 'vllm-omni']);
    expect(rows).toHaveLength(1);
    const [row] = rows;
    expect([row.hardwareKey, row.precision, row.gpus]).toEqual(['mi355x', 'bf16', 8]);
    expect(row.cells.get('sglang')).toBe(sglang);
    expect(row.cells.get('vllm-omni')).toBe(omni);
    expect(row.faster).toBe('sglang');
    // 25 s against 20 s.
    expect(row.speedup).toBe(1.25);
    expect(row.drawn).toBe('sglang');
    expect(row.behind).toBeNull();
  });

  it('marks the row where the drawn engine is the slower one', () => {
    // The chart draws SGLang for the chip; at 1 GPU vLLM-Omni's 160 s beats its 200 s.
    const { rows } = engineRows(
      [cell('sglang', 1, 200), cell('vllm-omni', 1, 160), cell('sglang', 8, 20)],
      new Map([['mi355x', 'sglang']]),
    );
    expect(rows.map((row) => [row.gpus, row.faster, row.speedup, row.behind])).toEqual([
      [1, 'vllm-omni', 1.25, 'slower'],
      [8, null, null, null],
    ]);
  });

  it('keeps a GPU count only one engine measured, and tells a missing count from a missing engine', () => {
    const { rows } = engineRows(
      [
        cell('vllm-omni', 1, 210),
        cell('vllm-omni', 4, 63),
        cell('sglang', 4, 52),
        cell('vllm-omni', 1, 100, { hardwareKey: 'b200' }),
      ],
      new Map([
        ['mi355x', 'sglang'],
        ['b200', 'vllm-omni'],
      ]),
    );
    // B200 sorts ahead of MI355X in the hardware registry.
    expect(
      rows.map((row) => [row.hardwareKey, row.gpus, [...row.cells.keys()], [...row.measured]]),
    ).toEqual([
      ['b200', 1, ['vllm-omni'], ['vllm-omni']],
      ['mi355x', 1, ['vllm-omni'], ['vllm-omni', 'sglang']],
      ['mi355x', 4, ['sglang', 'vllm-omni'], ['vllm-omni', 'sglang']],
    ]);
    // SGLang is drawn for MI355X and has no 1-GPU result; B200's only engine is the drawn one.
    expect(rows.map((row) => [row.faster, row.speedup, row.behind])).toEqual([
      [null, null, null],
      [null, null, 'missing'],
      ['sglang', 63 / 52, null],
    ]);
  });

  it('names no faster engine when the medians are equal', () => {
    const { rows } = engineRows(
      [cell('vllm-omni', 2, 80), cell('sglang', 2, 80)],
      new Map([['mi355x', 'vllm-omni']]),
    );
    expect(rows[0].faster).toBeNull();
    expect(rows[0].speedup).toBe(1);
    expect(rows[0].behind).toBeNull();
    // Display order breaks the tie.
    expect([...rows[0].cells.keys()]).toEqual(['sglang', 'vllm-omni']);
  });

  it('never mixes precisions or lets a lossy cell stand for its engine', () => {
    const { rows } = engineRows(
      [
        cell('sglang', 8, 30),
        cell('vllm-omni', 8, 33),
        // Faster than both, but FP8 has no SGLang twin and the cached run is lossy.
        cell('vllm-omni', 8, 15, { precision: 'fp8' }),
        cell('sglang', 8, 10, { optimizations: ['first-block-cache'] }),
      ],
      new Map(),
    );
    expect(
      rows.map((row) => [row.precision, [...row.cells.keys()], row.faster, [...row.measured]]),
    ).toEqual([
      // The page lists FP8 ahead of BF16.
      ['fp8', ['vllm-omni'], null, ['vllm-omni']],
      ['bf16', ['sglang', 'vllm-omni'], 'sglang', ['sglang', 'vllm-omni']],
    ]);
    expect(rows[1].cells.get('sglang')!.point.p50).toBe(30);
    expect(rows[1].drawn).toBeNull();
  });

  it('lets an engine’s faster layout stand for a GPU count it measured twice', () => {
    const { rows } = engineRows(
      [cell('sglang', 4, 60), cell('sglang', 4, 50), cell('vllm-omni', 4, 55)],
      new Map(),
    );
    expect(rows).toHaveLength(1);
    expect(rows[0].cells.get('sglang')!.point.p50).toBe(50);
    expect(rows[0].faster).toBe('sglang');
    expect(rows[0].speedup).toBe(1.1);
  });
});
