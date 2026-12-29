import type {
  ComparisonOp,
  ComparisonView,
  ComputePrecision,
} from '@semianalysisai/inferencex-db/operatorx/compare';
import { compareSplits, parallelLabel } from '@semianalysisai/inferencex-db/operatorx/parallel';

import type { ComparisonValues } from '../compare/model';
import { slices } from '../compare/slices';
import { type LayerBlock, type OpSlot, slotCases } from './layers';
import { casesBySize, sizeBin, type SizeCases } from './OpBars';

const PRECISIONS: ComputePrecision[] = ['fp4', 'fp8', 'bf16'];

/** Default size: this many tokens, or the nearest size with data. */
export const DEFAULT_TOKENS = 128;

/** Device splits any of the model's ops has cases at, one device first. */
export function modelSplits(views: ComparisonView[]): { key: string; label: string }[] {
  const keys = new Set<string>();
  for (const v of views) for (const o of v.parallelOptions) keys.add(o.key);
  return [...keys]
    .map((key) => ({ key, label: parallelLabel(key) }))
    .sort((a, b) => compareSplits(a.key, b.key));
}

/** Compute precisions the views have cases at, and the one with the most cases. */
export function modelPrecisions(views: ComparisonView[]): {
  precisions: ComputePrecision[];
  preferred: ComputePrecision | null;
} {
  const counts = new Map<ComputePrecision, number>();
  for (const v of views)
    for (const c of v.cases)
      counts.set(c.computePrecision, (counts.get(c.computePrecision) ?? 0) + 1);
  const precisions = PRECISIONS.filter((p) => counts.has(p));
  const preferred =
    precisions.toSorted((a, b) => (counts.get(b) ?? 0) - (counts.get(a) ?? 0))[0] ?? null;
  return { precisions, preferred };
}

/** A slot resolved against the data: its cases, and those its GPUs are compared on. */
export interface ResolvedSlot<M extends ComparisonValues> {
  slot: OpSlot;
  /** Rows of its block it spans, and the row of its bars. */
  first: number;
  last: number;
  bar: number;
  block: LayerBlock;
  model: M | null;
  indices: number[];
  bySize: Map<number, SizeCases>;
}

/** Each block's slots' cases, as indices into the slot op's view. */
export function blockCases(
  blocks: LayerBlock[],
  views: Record<ComparisonOp, ComparisonView | undefined>,
  model: string,
  precision: ComputePrecision | null,
): number[][][] {
  return blocks.map((block) =>
    block.spans.map(({ slot }) => slotCases(views[slot.op], slot, model, precision)),
  );
}

export function resolveBlocks<M extends ComparisonValues>(
  blocks: LayerBlock[],
  models: Record<ComparisonOp, M | null>,
  cases: number[][][],
): { block: LayerBlock; slots: ResolvedSlot<M>[] }[] {
  return blocks.map((block, b) => ({
    block,
    slots: block.spans.map(({ slot, first, last, bar }, s) => {
      const model = models[slot.op];
      const indices = model ? cases[b][s] : [];
      return {
        slot,
        first,
        last,
        bar,
        block,
        model,
        indices,
        bySize: model ? casesBySize(model, indices) : new Map<number, SizeCases>(),
      };
    }),
  }));
}

/** Size bins any slot has a case in, smallest first. */
export function sizeBins(resolved: { slots: ResolvedSlot<ComparisonValues>[] }[]): number[] {
  const out = new Set<number>();
  for (const { slots } of resolved)
    for (const s of slots)
      for (const i of s.indices) {
        const x = s.model!.view.cases[i].x;
        if (x && x > 0) out.add(sizeBin(x));
      }
  return [...out].sort((a, b) => a - b);
}

export function defaultBin(bins: number[]): number | null {
  const wanted = sizeBin(DEFAULT_TOKENS);
  return bins.toSorted((a, b) => Math.abs(a - wanted) - Math.abs(b - wanted))[0] ?? null;
}

/** Every fused op `layersAt` can unfold, including those inside another. */
export function foldKeys(layersAt: (open: ReadonlySet<string>) => LayerBlock[]): string[] {
  const open = new Set<string>();
  for (;;) {
    const before = open.size;
    // opening one level can reveal the folds nested in it
    for (const block of layersAt(new Set(open))) {
      if (block.fold) open.add(block.fold.key);
      for (const n of block.nodes) if (n.fold) open.add(n.fold.key);
    }
    if (open.size === before) return [...open];
  }
}

/** The dim each op sweeps with the token count. */
export const SIZE_DIM: Partial<Record<string, string>> = {
  gemm: 'm',
  moe: 'tokens',
  attention: 'tokens',
};

/**
 * A slot's cases as the shapes Metric vs size sweeps (`sliceKey`): one shape over the token
 * count each. A layer runs at several shard sizes across serving configs (one per
 * tensor-parallel degree), so a slot can hold more than one. Largest shard first: the lowest
 * tensor-parallel degree.
 */
export function shapeFamilies(
  view: ComparisonView,
  indices: number[],
  op: ComparisonOp,
): [string, number[]][] {
  const size = SIZE_DIM[op] ?? 'tokens';
  const volume = (i: number) =>
    Object.entries(view.cases[i].dims)
      .filter(([k]) => k !== size)
      .reduce((t, [, v]) => t * v, 1);
  return [
    ...slices(
      op,
      indices.map((i) => view.cases[i]),
    ),
  ]
    .map(([key, at]): [string, number[]] => [key, at.map((j) => indices[j])])
    .sort(([ka, a], [kb, b]) => volume(b[0]) - volume(a[0]) || ka.localeCompare(kb));
}
