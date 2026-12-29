import { NextRequest, NextResponse } from 'next/server';
import { beforeEach, expect, it, vi, mock } from 'bun:test';
import { mocked } from '@/test/helpers';

import {
  type Comparison,
  type ComparisonOp,
  type ComparisonRow,
  comparisonView,
} from '@semianalysisai/inferencex-db/operatorx/compare';

import { metricById } from '@/components/operatorx/compare/metrics';
import { comparisonValues } from '@/components/operatorx/compare/model';
import {
  architecture,
  measuredRoles,
  modelLayers,
  slotCases,
} from '@/components/operatorx/model-view/layers';
import {
  casesBySize,
  gpuSweep,
  gpuValues,
  sizeBin,
} from '@/components/operatorx/model-view/OpBars';
import { cachedJson } from '@/lib/cache/api-cache';
import { getComparisonScope, isPartialComparison } from '@/lib/operatorx/service';

import { GET } from './route';

mock.module('@/lib/operatorx/service', () => ({
  getComparison: vi.fn(),
  getComparisonScope: vi.fn(),
  getTimelines: vi.fn(),
  listRuns: vi.fn(),
  isPartialComparison: vi.fn(() => false),
}));
mock.module('@/lib/cache/api-cache', () => ({
  cachedJson: vi.fn((_request: Request, body: unknown) => NextResponse.json(body)),
  operatorXCacheTag: vi.fn(() => 'opx'),
}));

const MODEL = 'DeepSeek-V4-Pro';

const row = (
  hardware: string,
  m: number,
  over: Partial<ComparisonRow> & { model?: string; role?: string } = {},
): ComparisonRow => {
  const { model = MODEL, role = 'attn.wq_a', ...rest } = over;
  const precision = rest.computePrecision ?? 'fp8';
  return {
    caseKey: `${model}-${role}-${precision}-${m}-${rest.parallel ?? ''}`,
    hardware,
    testlist: 'gemm',
    opType: 'gemm',
    parallel: '',
    workloads: [`gemm:${model}`],
    sources: [{ model, roles: [role] }],
    shape: `${m}×4096×512`,
    precision,
    computePrecision: precision,
    x: m,
    dims: { m, n: 4096, k: 512 },
    status: 'ok',
    latencyUs: m / (hardware === 'b200' ? 40 : 20),
    flops: 2 * m * 4096 * 512,
    bytes: m * 4096,
    work: null,
    kernel: null,
    cudaGraph: false,
    runId: `${hardware}-run`,
    resultIndex: m,
    revision: 'rev',
    ...rest,
  };
};

const attentionRow = (hardware: string, tokens: number) =>
  row(hardware, tokens, {
    role: 'attn',
    opType: 'dsv4_attn',
    shape: `V4 attention ÷4 · 1×q${tokens} ctx1024`,
    dims: { tokens, hidden: 7168, heads: 128, compressRatio: 4 },
  });

const comparison = (op: ComparisonOp, rows: ComparisonRow[]): Comparison => ({
  op,
  hardware: ['h200', 'b200'].map((id) => ({ id, runner: id, runs: [] })),
  workloads: [],
  rows,
});

let data: Record<ComparisonOp, Comparison>;
const view = (query = '') =>
  GET(new NextRequest(`http://localhost/api/v1/views/operatorx?view=model${query}`));
async function json(query: string) {
  const response = await view(query);
  expect(response.status).toBe(200);
  return response.json();
}

interface Op {
  id: string;
  cases: number;
  atSize: { values: unknown[] } | null;
  sweep: unknown;
}
const opsOf = (body: { blocks: { ops: Op[] }[] }) => body.blocks.flatMap((b) => b.ops);

beforeEach(() => {
  mocked(isPartialComparison).mockImplementation(() => false);
  mocked(cachedJson).mockClear();
  data = {
    gemm: comparison('gemm', [
      ...['h200', 'b200'].flatMap((hw) => [
        ...[64, 128, 1024].map((m) => row(hw, m)),
        row(hw, 128, { computePrecision: 'bf16' }),
      ]),
      // tp8 was only measured on one GPU, at one size
      row('h200', 256, { parallel: 'tp8' }),
      row('h200', 128, { model: 'MiniMax-M4' }),
    ]),
    moe: comparison('moe', []),
    attention: comparison(
      'attention',
      ['h200', 'b200'].flatMap((hw) => [attentionRow(hw, 1), attentionRow(hw, 128)]),
    ),
  };
  mocked(getComparisonScope).mockImplementation((op) => Promise.resolve(data[op]));
});

const nodes = (b: { blocks: { nodes: unknown[] }[] }) => b.blocks.flatMap((x) => x.nodes).length;

/** The page's own computation, from the functions its hooks call. */
function page(metric: string, hardware: string[], open: string[] = []) {
  const gemm = comparisonView(data.gemm, null, MODEL);
  const attention = comparisonView(data.attention, null, MODEL);
  const views = { gemm, moe: undefined, attention };
  return modelLayers(
    architecture(MODEL),
    measuredRoles(gemm, MODEL),
    attention,
    MODEL,
    false,
    new Set(open),
  ).map((block) => ({
    block,
    ops: block.spans.map(({ slot }) => {
      const v = views[slot.op as 'gemm' | 'attention'];
      if (!v) return { slot, cases: [], values: [], sweep: [] };
      const model = comparisonValues(v, metricById(metric), hardware);
      const cases = slotCases(v, slot, MODEL, 'fp8');
      const bySize = casesBySize(model, cases);
      const at = bySize.get(sizeBin(128));
      return {
        slot,
        cases,
        values: at ? gpuValues(model, at) : [],
        sweep: gpuSweep(model, bySize),
      };
    }),
  }));
}

it('returns the layers and op bars the page draws, at its defaults', async () => {
  const body = await json(`&model=${MODEL.toLowerCase()}`);
  expect(body.params).toMatchObject({
    view: 'model',
    model: MODEL,
    parallel: '1',
    metric: 'tflops',
    precision: 'fp8',
    bin: sizeBin(128),
    sweep: false,
    unfold: [],
  });
  expect(body).toMatchObject({ unit: 'TFLOPS', tokens: 128, url: `/opx/model?model=${MODEL}` });
  const drawn = page('tflops', body.params.hardware);
  expect(body.blocks.map((b: { id: string }) => b.id)).toEqual(drawn.map((d) => d.block.id));
  expect(body.blocks.map((b: { edges: unknown }) => b.edges)).toEqual(
    drawn.map((d) => d.block.edges),
  );
  const expected = drawn.flatMap((d) => d.ops);
  expect(opsOf(body).map((o) => [o.id, o.cases, o.atSize?.values ?? []])).toEqual(
    expected.map((o) => [o.slot.id, o.cases.length, o.values]),
  );
  expect(expected.some((o) => o.values.length === 2)).toBe(true);
  expect(opsOf(body).every((o) => o.sweep === null)).toBe(true);
});

it('sweeps every size with the page’s line values', async () => {
  const body = await json(`&model=${MODEL}&metric=latency&sweep=true&hardware=b200`);
  expect(body.params).toMatchObject({ hardware: ['b200'], sweep: true });
  expect(body.url).toContain('modelSweep=true');
  const lines = opsOf(body).map((o) =>
    ((o.sweep as { series: { hardware: string; points: object[] }[] } | null)?.series ?? []).map(
      (s) => s.points,
    ),
  );
  const expected = page('latency', ['b200'])
    .flatMap((d) => d.ops)
    .map((o) =>
      o.sweep.map((s) =>
        s.points.map(({ bin, value, measured }) =>
          expect.objectContaining({ bin, value, measured }),
        ),
      ),
    );
  expect(lines).toEqual(expected as never);
  expect(lines.flat(2).length).toBeGreaterThan(2);
});

it('unfolds the fused ops it lists', async () => {
  const folded = await json(`&model=${MODEL}`);
  const { folds } = folded.options;
  expect(folds.length).toBeGreaterThan(0);
  const all = await json(`&model=${MODEL}&unfold=all`);
  expect(all.params.unfold).toEqual(folds);
  expect(nodes(all)).toBeGreaterThan(nodes(folded));
  const drawn = page('tflops', all.params.hardware, folds);
  expect(all.blocks.map((b: { nodes: { id: string }[] }) => b.nodes.map((n) => n.id))).toEqual(
    drawn.map((d) => d.block.nodes.map((n) => n.id)),
  );
  const one = await json(`&model=${MODEL}&unfold=${encodeURIComponent(folds[0])}`);
  expect(one.params.unfold).toEqual([folds[0]]);
});

it('selects the split, precision and size', async () => {
  const split = await json(`&model=${MODEL}&parallel=tp8`);
  expect(split.params).toMatchObject({ parallel: 'tp8', hardware: ['h200'], bin: sizeBin(256) });
  expect(split.options.parallel.map((o: { key: string }) => o.key)).toEqual(['1', 'tp8']);
  const bf16 = await json(`&model=${MODEL}&precision=bf16&bin=${sizeBin(128)}`);
  expect(bf16.options.bins).toEqual([{ bin: sizeBin(128), tokens: 128 }]);
  expect(bf16.url).toContain(`modelPrecision=bf16&modelBin=${sizeBin(128)}`);
  const one = await json(`&model=${MODEL}&parallel=1`);
  expect(one.params.parallel).toBe('1');
});

it('rejects values the model has no results for', async () => {
  for (const query of [
    '&model=Unknown',
    `&model=${MODEL}&parallel=tp4`,
    `&model=${MODEL}&hardware=mi355x`,
    `&model=${MODEL}&parallel=tp8&hardware=b200`,
    `&model=${MODEL}&precision=fp4`,
    `&model=${MODEL}&bin=99`,
    `&model=${MODEL}&bin=x`,
    `&model=${MODEL}&unfold=nope`,
    `&model=${MODEL}&metric=speed`,
    `&model=${MODEL}&sweep=maybe`,
    `&model=${MODEL}&format=csv`,
    `&model=${MODEL}&op=gemm`,
    `&model=${MODEL}&model=${MODEL}`,
  ]) {
    const { status } = await view(query);
    expect([query, status]).toEqual([query, 400]);
  }
});

it('never offers or resolves a layout-withheld model', async () => {
  const body = await json('');
  expect(body.params.model).toBe(MODEL);
  expect(body.options.models).toEqual([MODEL]);
  const denied = await view('&model=MiniMax-M4');
  expect(denied.status).toBe(400);
  expect(await denied.json()).toHaveProperty('allowed', [MODEL]);
});

it('does not cache a partial comparison and answers 503 when the source fails', async () => {
  mocked(isPartialComparison).mockImplementation((c) => c === data.attention);
  await json(`&model=${MODEL}`);
  expect(mocked(cachedJson)).toHaveBeenLastCalledWith(expect.anything(), expect.anything(), {
    cacheControl: 'no-store',
  });
  mocked(getComparisonScope).mockRejectedValue(new Error('db down'));
  const failed = await view(`&model=${MODEL}`);
  expect(failed.status).toBe(503);
});
