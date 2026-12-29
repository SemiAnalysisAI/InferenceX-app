import { measuredHardware } from '@/components/operatorx/compare/hardware';
import type { Metric } from '@/components/operatorx/compare/metrics';
import { type ComparisonValues, comparisonValues } from '@/components/operatorx/compare/model';
import { architecture, measuredRoles, modelLayers } from '@/components/operatorx/model-view/layers';
import { binTokens, gpuSweep, gpuValues } from '@/components/operatorx/model-view/OpBars';
import {
  blockCases,
  defaultBin,
  foldKeys,
  modelPrecisions,
  modelSplits,
  resolveBlocks,
  type ResolvedSlot,
  shapeFamilies,
  sizeBins,
} from '@/components/operatorx/model-view/resolve';
import type {
  ComparisonOp,
  ComparisonView,
  ComputePrecision,
} from '@semianalysisai/inferencex-db/operatorx/compare';

export type ModelViews = Record<ComparisonOp, ComparisonView>;

/** What a model has results for at one device split, as the model view's controls offer it. */
export function modelScope(views: ModelViews, requestedSplit: string | null) {
  const all = Object.values(views);
  const splits = modelSplits(all);
  const split = splits.find((s) => s.key === requestedSplit)?.key ?? splits[0]?.key ?? '';
  const atSplit = all.filter((v) => v.parallel === split);
  // A view without cases at the split falls back to another; its cases are not this split's.
  const at = (v: ComparisonView) => (v.parallel === split ? v : undefined);
  return {
    splits,
    split,
    views: { gemm: at(views.gemm), moe: at(views.moe), attention: at(views.attention) },
    hasMoe: views.moe.cases.length > 0,
    available: measuredHardware(atSplit),
    ...modelPrecisions(atSplit),
  };
}
export type ModelScope = ReturnType<typeof modelScope>;

/** The model's blocks with every fused op in `open` unfolded, and the keys that can be. */
export function modelDiagram(scope: ModelScope, model: string) {
  const arch = architecture(model);
  const present = measuredRoles(scope.views.gemm, model);
  const layersAt = (open: ReadonlySet<string>) =>
    modelLayers(arch, present, scope.views.attention, model, scope.hasMoe, open);
  return { layersAt, folds: foldKeys(layersAt) };
}

export interface BreakdownSelection {
  model: string;
  metric: Metric;
  hardware: string[];
  precision: ComputePrecision | null;
  open: ReadonlySet<string>;
}

function resolveSelection(
  scope: ModelScope,
  layersAt: ReturnType<typeof modelDiagram>['layersAt'],
  { model, metric, hardware, precision, open }: BreakdownSelection,
) {
  const blocks = layersAt(open);
  const values = (v: ComparisonView | undefined) =>
    v ? comparisonValues(v, metric, hardware) : null;
  const { gemm, moe, attention } = scope.views;
  return resolveBlocks(
    blocks,
    { gemm: values(gemm), moe: values(moe), attention: values(attention) },
    blockCases(blocks, scope.views, model, precision),
  );
}

function opBreakdown(
  { slot, model, indices, bySize }: ResolvedSlot<ComparisonValues>,
  bin: number | null,
  sweep: boolean,
) {
  const at = bin === null ? undefined : bySize.get(bin);
  return {
    id: slot.id,
    label: slot.label,
    op: slot.op,
    roles: slot.roles,
    types: slot.types ?? null,
    where: slot.where ?? null,
    cases: indices.length,
    slices: model
      ? shapeFamilies(model.view, indices, slot.op).map(([slice, of]) => ({
          slice,
          cases: of.length,
        }))
      : [],
    atSize:
      model && at
        ? {
            shard: at.shard || null,
            cases: at.indices.length,
            caseKeys: at.indices.map((i) => model.view.cases[i].key),
            values: gpuValues(model, at),
          }
        : null,
    sweep:
      sweep && model
        ? {
            sizes: [...bySize]
              .sort(([a], [b]) => a - b)
              .map(([size, of]) => ({
                bin: size,
                tokens: binTokens(size),
                shard: of.shard || null,
                cases: of.indices.length,
              })),
            series: gpuSweep(model, bySize).map(({ hardware, points }) => ({
              hardware,
              points: points.map((p) => ({
                bin: p.bin,
                tokens: binTokens(p.bin),
                value: p.value,
                measured: p.measured,
              })),
            })),
          }
        : null,
  };
}

/** The layers and measured ops of the model view, with the bars or lines it draws for them. */
export function modelBreakdown(
  scope: ModelScope,
  layersAt: ReturnType<typeof modelDiagram>['layersAt'],
  selection: BreakdownSelection,
) {
  const resolved = resolveSelection(scope, layersAt, selection);
  const bins = sizeBins(resolved);
  return {
    bins,
    defaultBin: defaultBin(bins),
    blocks: (bin: number | null, sweep: boolean) =>
      resolved.map(({ block, slots }) => ({
        id: block.id,
        label: block.label,
        kind: block.kind,
        repeat: block.repeat,
        alternative: block.alternative,
        fold: block.fold,
        nodes: block.nodes.map((n) => ({
          id: n.id,
          label: n.label,
          title: n.title ?? null,
          ops: n.slots,
          fold: n.fold ?? null,
          groups: n.groups ?? [],
        })),
        edges: block.edges,
        entries: block.entries,
        ops: slots.map((s) => opBreakdown(s, bin, sweep)),
      })),
  };
}
