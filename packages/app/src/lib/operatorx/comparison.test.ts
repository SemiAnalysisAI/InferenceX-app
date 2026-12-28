import { describe, expect, it } from 'bun:test';

import {
  comparisonScope,
  comparisonView,
  type Comparison,
  type ComparisonRow,
} from '@semianalysisai/inferencex-db/operatorx/compare';

function row(
  hardware: string,
  backend: string,
  latencyUs: number | null,
  extra: Partial<ComparisonRow> = {},
): ComparisonRow {
  return {
    caseKey: `${JSON.stringify({ a: { dtype: 'bf16' }, b: { dtype: 'bf16' }, m: 1, n: 64, k: 128 })}|${backend}`,
    hardware,
    testlist: 'gemm',
    opType: 'gemm',
    parallel: '',
    workloads: ['gemm:test'],
    sources: [],
    shape: '1×64×128',
    precision: 'bf16',
    computePrecision: 'bf16',
    x: 1,
    dims: { m: 1, n: 64, k: 128 },
    status: 'ok',
    latencyUs,
    flops: 16384,
    bytes: 16768,
    work: null,
    kernel: backend,
    cudaGraph: false,
    runId: `${hardware}-${backend}`,
    resultIndex: 4,
    revision: 'rev',
    ...extra,
  };
}
function view(rows: ComparisonRow[]) {
  const hardware = [...new Set(rows.map((r) => r.hardware))];
  const comparison: Comparison = {
    op: 'gemm',
    rows,
    hardware: hardware.map((id) => ({ id, runner: id, runs: [] })),
    workloads: [{ id: 'gemm:test', label: 'Test', cases: rows.length, hardware }],
  };
  return comparisonView(comparison, null);
}

describe('cross-backend hardware comparison', () => {
  it('aligns identical arguments across vendor backends and retains source identities', () => {
    const result = view([row('ascend950pr', 'torch_npu_linear', 10), row('h200', 'vllm', 5)]);
    expect(result.cases).toHaveLength(1);
    expect(result.measurements.ascend950pr).toMatchObject({
      latencyUs: [10],
      backend: ['torch_npu_linear'],
      runId: ['ascend950pr-torch_npu_linear'],
      resultIndex: [4],
      revision: ['rev'],
    });
    expect(result.measurements.h200).toMatchObject({
      latencyUs: [5],
      backend: ['vllm'],
      runId: ['h200-vllm'],
    });
  });

  it('selects the fastest valid backend independent of row order and preserves its timeline', () => {
    const rows = [
      row('h200', 'slow', 20),
      row('h200', 'fast', 5, { resultIndex: 8 }),
      row('h200', 'failed', null, { status: 'error' }),
      row('h200', 'invalid', 0),
    ];
    for (const ordered of [rows, rows.toReversed()]) {
      const result = view(ordered);
      expect(result.measurements.h200).toMatchObject({
        latencyUs: [5],
        backend: ['fast'],
        runId: ['h200-fast'],
        resultIndex: [8],
      });
    }
  });

  it('does not merge different shapes, precisions, or quantization arguments', () => {
    const base = row('ascend950pr', 'torch_npu_linear', 10);
    const variants = [
      { a: { dtype: 'bf16' }, b: { dtype: 'bf16' }, m: 2, n: 64, k: 128 },
      { a: { dtype: 'e4m3' }, b: { dtype: 'e4m3' }, m: 1, n: 64, k: 128 },
      {
        a: { dtype: 'bf16', scale: { group: [1, 128] } },
        b: { dtype: 'bf16' },
        m: 1,
        n: 64,
        k: 128,
      },
    ];
    const result = view([
      base,
      ...variants.map((args) =>
        row('h200', 'vllm', 5, { caseKey: `${JSON.stringify(args)}|vllm` }),
      ),
    ]);
    expect(result.cases).toHaveLength(4);
    expect(result.measurements.ascend950pr.latencyUs).toEqual([10, null, null, null]);
    expect(result.measurements.h200.latencyUs).toEqual([null, 5, 5, 5]);
  });

  it('preserves failed measurements and missing hardware rather than inventing values', () => {
    const result = view([
      row('ascend950pr', 'torch_npu_linear', null, { status: 'error' }),
      row('h200', 'vllm', 5),
    ]);
    expect(result.measurements.ascend950pr.status).toEqual(['error']);
    expect(result.measurements.ascend950pr.latencyUs).toEqual([null]);
  });
  it('prefers an explicit failure to a missing backend and keeps tied measurements stable', () => {
    const failed = view([
      row('h200', 'missing', null, { status: 'missing' }),
      row('h200', 'failed', null, { status: 'unsupported' }),
    ]);
    expect(failed.measurements.h200.status).toEqual(['unsupported']);
    expect(failed.measurements.h200.backend).toEqual(['failed']);
    const tied = view([row('h200', 'first', 5), row('h200', 'second', 5)]);
    expect(tied.measurements.h200.backend).toEqual(['first']);
  });
});

const key = (m: number, parallel?: object) =>
  JSON.stringify({ a: { dtype: 'bf16' }, b: { dtype: 'bf16' }, m, n: 64, k: 128, parallel });
const source = (model: string, role: string) => [{ model, roles: [role] }];
const listed = (id: string, hardware: string[]) => ({ id, label: id, cases: 2, hardware });

describe('repeated views of one comparison', () => {
  it('match views of a fresh copy whatever was asked before', () => {
    const rows = [
      row('h200', 'vllm', 5, { caseKey: `${key(1)}|vllm`, sources: source('A', 'q_proj') }),
      row('b200', 'vllm', 3, { caseKey: `${key(2)}|vllm`, sources: source('B', 'o_proj') }),
      row('h200', 'aiter', 4, { caseKey: `${key(2)}|aiter`, sources: source('B', 'k_proj') }),
      row('b200', 'vllm', 2, {
        caseKey: `${key(4, { tp: 8 })}|vllm`,
        parallel: 'tp8',
        kernel: 'k8',
        sources: source('A', 'q_proj'),
      }),
      row('h200', 'vllm', 7, { caseKey: `${key(1)}|vllm`, sources: source('B', 'v_proj') }),
      row('mi300x', 'aiter', 9, {
        caseKey: `${key(8)}|aiter`,
        status: 'missing',
        sources: source('A', 'q_proj'),
      }),
    ];
    const comparison = (): Comparison => ({
      op: 'gemm',
      rows: structuredClone(rows),
      hardware: ['h200', 'b200', 'mi300x'].map((id) => ({ id, runner: id, runs: [] })),
      workloads: [{ id: 'gemm:test', label: 'Test', cases: 4, hardware: ['b200', 'h200'] }],
    });
    const shared = comparison();
    const asks: [string | null, string | null, string | null][] = [
      ['gemm:test', null, null],
      [null, 'B', null],
      [null, 'A', 'tp8'],
      [null, 'A', null],
      [null, 'missing', null],
      [null, 'B', 'tp8'],
    ];
    for (const [workload, model, parallel] of asks)
      expect(comparisonView(shared, workload, model, parallel)).toEqual(
        comparisonView(comparison(), workload, model, parallel),
      );
    const b = comparisonView(shared, null, 'B');
    expect(b.cases.map((c) => c.key)).toEqual([key(2), key(1)]);
    expect(b.measurements.h200.latencyUs).toEqual([4, 7]);
    expect(b.measurements.h200.backend).toEqual(['aiter', 'vllm']);
    expect(b.measurements.b200.latencyUs).toEqual([3, null]);
    expect(comparisonView(shared, null, 'A', 'tp8').kernels).toEqual(['k8']);
  });
});

describe('one scope of a comparison', () => {
  const whole: Comparison = {
    op: 'gemm',
    hardware: ['h200', 'b200', 'mi300x'].map((id) => ({ id, runner: id, runs: [] })),
    workloads: [listed('gemm:a', ['b200', 'h200']), listed('gemm:b', ['b200'])],
    rows: [
      row('h200', 'vllm', 5, {
        caseKey: `${key(1)}|vllm`,
        workloads: ['gemm:a'],
        sources: source('A', 'q_proj'),
      }),
      row('b200', 'vllm', 3, {
        caseKey: `${key(2)}|vllm`,
        workloads: ['gemm:b'],
        sources: source('B', 'o_proj'),
      }),
      row('b200', 'aiter', 4, {
        caseKey: `${key(2)}|aiter`,
        workloads: ['gemm:b'],
        sources: source('B', 'k_proj'),
      }),
      row('b200', 'vllm', 2, {
        caseKey: `${key(4, { tp: 8 })}|vllm`,
        parallel: 'tp8',
        workloads: ['gemm:a', 'gemm:b'],
        sources: [...source('A', 'q_proj'), ...source('B', 'v_proj')],
      }),
      row('mi300x', 'aiter', 9, {
        caseKey: `${key(8)}|aiter`,
        status: 'missing',
        workloads: ['gemm:a'],
        sources: source('C', 'q_proj'),
      }),
    ],
  };

  it.each([
    [null, null, 3],
    ['gemm:a', null, 3],
    ['gemm:b', null, 3],
    ['gemm:nope', null, 3],
    [null, 'A', 2],
    [null, 'B', 3],
    [null, 'C', 1],
    [null, 'nope', 0],
  ])('gives the view of the whole comparison for workload %s, model %s', (id, model, rows) => {
    const stored = JSON.stringify(comparisonScope(whole, id, model));
    const scope: Comparison = JSON.parse(stored);

    expect(scope.rows).toHaveLength(rows);
    for (const parallel of [null, '', 'tp8', 'tp999'])
      expect(comparisonView(scope, id, model, parallel)).toEqual(
        comparisonView(whole, id, model, parallel),
      );
  });
});

function moe(ids: string[]): Comparison {
  return {
    op: 'moe',
    rows: [],
    hardware: [],
    // Listed in API order: most hardware first, so DeepSeek-R1-0528 would win by position.
    workloads: ids.map((id) => ({ id, label: id, cases: 0, hardware: [] })),
  };
}

describe('default workload', () => {
  it('opens MoE on DeepSeek-V4.1-Flash when the request names no valid workload', () => {
    const c = moe(['moe:DeepSeek-R1-0528', 'moe:DeepSeek-V4.1-Flash']);
    expect(comparisonView(c, null).workload).toBe('moe:DeepSeek-V4.1-Flash');
    // `/opx/moe?workload=moe` names no real workload.
    expect(comparisonView(c, 'moe').workload).toBe('moe:DeepSeek-V4.1-Flash');
  });

  it('keeps an explicit workload choice', () => {
    const c = moe(['moe:DeepSeek-R1-0528', 'moe:DeepSeek-V4.1-Flash']);
    expect(comparisonView(c, 'moe:DeepSeek-R1-0528').workload).toBe('moe:DeepSeek-R1-0528');
  });

  it('falls back to the first listed workload when the preferred one has no data', () => {
    expect(comparisonView(moe(['moe:DeepSeek-R1-0528']), null).workload).toBe(
      'moe:DeepSeek-R1-0528',
    );
  });

  it('leaves GEMM on its first listed workload', () => {
    const gemm = comparisonView(
      { ...moe(['gemm:DeepSeek-V4-Pro', 'gemm:GLM-5']), op: 'gemm' },
      null,
    );
    expect(gemm.workload).toBe('gemm:DeepSeek-V4-Pro');
  });
});
