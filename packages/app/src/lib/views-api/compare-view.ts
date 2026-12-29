import { HW_REGISTRY, rowToScenario } from '@semianalysisai/inferencex-constants';

import { buildGpuGroups } from '@/components/calculator/throughput-data';
import type { GPUDataPoint, InterpolatedResult } from '@/components/calculator/types';
import type { BenchmarkRow } from '@/lib/api/api';
import type { Scenario } from '@/lib/catalog/data-mappings';
import {
  buildGpuDataPointsForScenario,
  computeCompareImageRows,
  computeCompareStat,
  computeCompareTableData,
  KNOWN_PRECISIONS,
  type CompareStat,
  type SsrInterpolatedRow,
} from '@/lib/compare/compare-ssr';
import {
  resultAtTarget,
  splitPointsByGpu,
  splitPointsByPrecision,
  splitPointsBySpecMethod,
} from '@/lib/compare/compare-table-view';
import { canonicalCompareSlug, type CompareModelSlug } from '@/lib/compare/compare-slug';
import {
  canonicalPrecisionCompareSlug,
  canonicalSpecDecodeCompareSlug,
  precisionDisplayLabel,
  specMethodDisplayLabel,
} from '@/lib/compare/compare-variant-slug';
import {
  computeVariantCompareImageRows,
  type VariantCompareSide,
} from '@/lib/compare/compare-variant-ssr';

export const COMPARE_VARIANTS = ['default', 'per-dollar', 'precision', 'spec-decode'] as const;
export type CompareVariant = (typeof COMPARE_VARIANTS)[number];

/** What the two sides of a comparison are, one kind per compare page family. */
export type CompareSelection =
  | { kind: 'gpu'; modelEntry: CompareModelSlug; a: string; b: string }
  | { kind: 'precision'; modelEntry: CompareModelSlug; gpu: string; precA: string; precB: string }
  | {
      kind: 'spec-decode';
      modelEntry: CompareModelSlug;
      gpu: string;
      precision: string;
      method: string;
    };
export type VariantSelection = Exclude<CompareSelection, { kind: 'gpu' }>;

export interface CompareViewSide {
  /** What `winner` names. */
  id: string;
  label: string;
  hardware: string;
  /** Null when `precisions` sets it for both sides. */
  precision: string | null;
  specMethod: string | null;
}

export function compareSelectionSlug(selection: CompareSelection): string {
  const model = selection.modelEntry.slug;
  if (selection.kind === 'gpu') return canonicalCompareSlug(model, selection.a, selection.b);
  if (selection.kind === 'precision')
    return canonicalPrecisionCompareSlug(model, selection.gpu, selection.precA, selection.precB);
  return canonicalSpecDecodeCompareSlug(
    model,
    selection.gpu,
    selection.precision,
    selection.method,
  );
}

const gpuSide = (hardware: string): CompareViewSide => ({
  id: hardware,
  label: HW_REGISTRY[hardware]?.label ?? hardware.toUpperCase(),
  hardware,
  precision: null,
  specMethod: null,
});

export function compareSelectionSides(selection: CompareSelection): {
  a: CompareViewSide;
  b: CompareViewSide;
} {
  if (selection.kind === 'gpu') {
    return { a: gpuSide(selection.a), b: gpuSide(selection.b) };
  }
  if (selection.kind === 'precision') {
    const side = (precision: string): CompareViewSide => ({
      id: precision,
      label: precisionDisplayLabel(precision),
      hardware: selection.gpu,
      precision,
      specMethod: null,
    });
    return { a: side(selection.precA), b: side(selection.precB) };
  }
  const side = (specMethod: string): CompareViewSide => ({
    id: specMethod,
    label: specMethodDisplayLabel(selection.modelEntry.displayName, specMethod),
    hardware: selection.gpu,
    precision: selection.precision,
    specMethod,
  });
  return { a: side(selection.method), b: side('none') };
}

export function variantSelectionSides(selection: VariantSelection): {
  sideA: VariantCompareSide;
  sideB: VariantCompareSide;
} {
  return selection.kind === 'precision'
    ? { sideA: { precision: selection.precA }, sideB: { precision: selection.precB } }
    : {
        sideA: { precision: selection.precision, specMethod: selection.method },
        sideB: { precision: selection.precision, specMethod: 'none' },
      };
}

/**
 * Both sides' points as the page builds them once its date or precision control leaves the
 * server-rendered default: every engine on a chip is pooled into one side.
 */
export function comparePagePoints(
  rows: BenchmarkRow[],
  selection: CompareSelection,
  sequence: string,
  precisions: readonly string[],
): { pointsA: GPUDataPoint[]; pointsB: GPUDataPoint[] } {
  const { grouped } = buildGpuGroups(rows, {
    sequence: sequence as Scenario,
    precisions: [...precisions],
    classify: (hwKey) => ({ key: hwKey, meta: { hwKey } }),
  });
  const points = Object.values(grouped).flat();
  if (selection.kind === 'gpu') return splitPointsByGpu(points, selection.a, selection.b);
  if (selection.kind === 'precision')
    return splitPointsByPrecision(points, selection.gpu, selection.precA, selection.precB);
  return splitPointsBySpecMethod(points, selection.gpu, selection.precision, selection.method);
}

/** Requested tiers read from both sides' points; tiers outside the measured range are dropped. */
export function pointRowsAtTiers(
  { pointsA, pointsB }: { pointsA: GPUDataPoint[]; pointsB: GPUDataPoint[] },
  { min, max }: { min: number; max: number },
  tiers: readonly number[],
): SsrInterpolatedRow[] {
  if (max <= min) return [];
  return tiers
    .filter((tier) => tier >= min && tier <= max)
    .map((target) => ({
      target,
      a: resultAtTarget(pointsA, target),
      b: resultAtTarget(pointsB, target),
    }));
}

export interface CompareViewCell {
  hardware: string;
  configKey: string;
  throughputPerGpu: number;
  inputThroughputPerGpu: number;
  outputThroughputPerGpu: number;
  /** Null, like the input and output costs, when the chip has no published rate. */
  costPerMtok: number | null;
  costPerMtokInput: number | null;
  costPerMtokOutput: number | null;
  throughputPerMw: number;
  concurrency: number;
  precision: string | null;
  clamped: boolean;
}

// The calculator stores the cost of a chip without a published rate as 0.
const publishedCost = (cost: number): number | null => (cost > 0 ? cost : null);

export function projectCompareCell(
  result: InterpolatedResult | null,
  hardware: string,
): CompareViewCell | null {
  if (!result) return null;
  return {
    hardware,
    configKey: result.hwKey,
    throughputPerGpu: result.value,
    inputThroughputPerGpu: result.inputTputValue,
    outputThroughputPerGpu: result.outputTputValue,
    costPerMtok: publishedCost(result.cost),
    costPerMtokInput: publishedCost(result.costInput),
    costPerMtokOutput: publishedCost(result.costOutput),
    throughputPerMw: result.tpPerMw,
    concurrency: result.concurrency,
    precision: result.precision ?? null,
    clamped: result.clamped ?? false,
  };
}

export interface CompareViewTableRow {
  tier: number;
  a: CompareViewCell | null;
  b: CompareViewCell | null;
  basis: 'throughputPerGpu' | 'costPerMtok';
  deltaPct: number | null;
  winner: string | null;
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

export function buildCompareTable(
  ssrRows: readonly SsrInterpolatedRow[],
  variant: CompareVariant,
  aKey: string,
  bKey: string,
  hardware?: { a: string; b: string },
): CompareViewTableRow[] {
  const basis = variant === 'per-dollar' ? ('costPerMtok' as const) : ('throughputPerGpu' as const);
  return ssrRows.map((row) => {
    const a = projectCompareCell(row.a, hardware?.a ?? aKey);
    const b = projectCompareCell(row.b, hardware?.b ?? bKey);
    let deltaPct: number | null = null;
    let winner: string | null = null;
    if (a && b) {
      const [aValue, bValue] =
        basis === 'costPerMtok'
          ? [a.costPerMtok, b.costPerMtok]
          : [a.throughputPerGpu, b.throughputPerGpu];
      // Like the page table, a cost comparison needs a published rate on both sides.
      if (aValue !== null && bValue !== null) {
        if (bValue !== 0) deltaPct = round1(((aValue - bValue) / bValue) * 100);
        if (aValue !== bValue) {
          const aWins = basis === 'costPerMtok' ? aValue < bValue : aValue > bValue;
          winner = aWins ? aKey : bKey;
        }
      }
    } else if ((a ?? b)?.[basis] !== null && (a || b)) {
      winner = a ? aKey : bKey;
    }
    return { tier: row.target, a, b, basis, deltaPct, winner };
  });
}

export function compareRowsAtTiers(
  rows: BenchmarkRow[],
  a: string,
  b: string,
  sequence: string,
  precision: string,
  interactivityRange: { min: number; max: number },
  tiers: readonly number[],
): SsrInterpolatedRow[] {
  const sampled = computeCompareImageRows(rows, a, b, sequence, precision, interactivityRange, [
    ...tiers,
  ]);
  const wanted = new Set(tiers);
  return sampled.filter((row) => wanted.has(row.target));
}

export function variantRowsAtTiers(
  rows: BenchmarkRow[],
  selection: VariantSelection,
  sequence: string,
  interactivityRange: { min: number; max: number },
  tiers: readonly number[],
): SsrInterpolatedRow[] {
  const { sideA, sideB } = variantSelectionSides(selection);
  const wanted = new Set(tiers);
  return computeVariantCompareImageRows(
    rows,
    selection.gpu,
    sequence,
    sideA,
    sideB,
    interactivityRange,
    [...tiers],
  ).filter((row) => wanted.has(row.target));
}

export interface CompareHeadToHead {
  faster: string;
  slower: string;
  tputPct: number;
  cheaper: string;
  pricier: string;
  costPct: number;
}

export function projectCompareStat(
  stat: Omit<CompareStat, 'gpuLabel'> | null,
): CompareHeadToHead | null {
  if (!stat) return null;
  return {
    faster: stat.faster,
    slower: stat.slower,
    tputPct: stat.tputPct,
    cheaper: stat.cheaper,
    pricier: stat.pricier,
    costPct: stat.costPct,
  };
}

export interface PrecisionBreakdownEntry {
  precision: string;
  tiers: number[];
  headToHead: CompareHeadToHead | null;
}

export function buildPrecisionBreakdown(
  rows: BenchmarkRow[],
  a: string,
  b: string,
  sequence: string,
): PrecisionBreakdownEntry[] {
  const entries: PrecisionBreakdownEntry[] = [];
  for (const precision of KNOWN_PRECISIONS) {
    const { defaultTargets, ssrRows } = computeCompareTableData(rows, a, b, sequence, precision);
    if (ssrRows.length === 0) continue;
    entries.push({
      precision,
      tiers: defaultTargets,
      headToHead: projectCompareStat(computeCompareStat(a, b, ssrRows)),
    });
  }
  return entries;
}

export interface SpecDecodeBreakdownEntry {
  specMethod: string;
  tier: number;
  a: CompareViewCell | null;
  b: CompareViewCell | null;
}

export function buildSpecDecodeBreakdown(
  rows: BenchmarkRow[],
  a: string,
  b: string,
  sequence: string,
  precisions: readonly string[],
  tiers: readonly number[],
): SpecDecodeBreakdownEntry[] {
  if (tiers.length === 0) return [];
  const tier = tiers[Math.floor((tiers.length - 1) / 2)];
  const methods = [
    ...new Set(
      rows
        .filter(
          (row) =>
            (row.hardware === a || row.hardware === b) &&
            rowToScenario(row) === sequence &&
            precisions.includes(row.precision),
        )
        .map((row) => row.spec_method)
        .filter((method): method is string => typeof method === 'string'),
    ),
  ].toSorted();
  return methods.map((specMethod) => {
    const pointsFor = (hardware: string) =>
      precisions.flatMap((precision) =>
        buildGpuDataPointsForScenario(rows, hardware, sequence, precision, specMethod),
      );
    return {
      specMethod,
      tier,
      a: projectCompareCell(resultAtTarget(pointsFor(a), tier), a),
      b: projectCompareCell(resultAtTarget(pointsFor(b), tier), b),
    };
  });
}

export function compareViewCsvRows(
  table: readonly CompareViewTableRow[],
  model: string,
  a: Pick<CompareViewSide, 'id' | 'hardware'>,
  b: Pick<CompareViewSide, 'id' | 'hardware'>,
  scenario: string | null,
): Record<string, unknown>[] {
  return table.map((row) => ({
    model,
    scenario,
    tier: row.tier,
    basis: row.basis,
    delta_pct: row.deltaPct,
    winner: row.winner,
    a_hardware: a.hardware,
    a_throughput_per_gpu: row.a?.throughputPerGpu ?? null,
    a_cost_per_mtok: row.a?.costPerMtok ?? null,
    a_concurrency: row.a?.concurrency ?? null,
    a_clamped: row.a?.clamped ?? null,
    b_hardware: b.hardware,
    b_throughput_per_gpu: row.b?.throughputPerGpu ?? null,
    b_cost_per_mtok: row.b?.costPerMtok ?? null,
    b_concurrency: row.b?.concurrency ?? null,
    b_clamped: row.b?.clamped ?? null,
    a_side: a.id,
    b_side: b.id,
  }));
}

export interface CompareAvailableEntry {
  kind: CompareSelection['kind'];
  slug: string;
  model: string;
  gpus: string[];
  /** The two compared precisions, or the one a spec-decode pair runs at. Empty for GPU pairs. */
  precisions: string[];
  specMethod: string | null;
}

export function buildCompareAvailable(slugs: {
  gpu: readonly { modelSlug: string; a: string; b: string }[];
  precision: readonly { modelSlug: string; gpu: string; precA: string; precB: string }[];
  specDecode: readonly { modelSlug: string; gpu: string; precision: string; method: string }[];
}): CompareAvailableEntry[] {
  return [
    ...slugs.gpu.map(({ modelSlug, a, b }) => ({
      kind: 'gpu' as const,
      slug: canonicalCompareSlug(modelSlug, a, b),
      model: modelSlug,
      gpus: [a, b],
      precisions: [],
      specMethod: null,
    })),
    ...slugs.precision.map(({ modelSlug, gpu, precA, precB }) => ({
      kind: 'precision' as const,
      slug: canonicalPrecisionCompareSlug(modelSlug, gpu, precA, precB),
      model: modelSlug,
      gpus: [gpu],
      precisions: [precA, precB],
      specMethod: null,
    })),
    ...slugs.specDecode.map(({ modelSlug, gpu, precision, method }) => ({
      kind: 'spec-decode' as const,
      slug: canonicalSpecDecodeCompareSlug(modelSlug, gpu, precision, method),
      model: modelSlug,
      gpus: [gpu],
      precisions: [precision],
      specMethod: method,
    })),
  ];
}

export function compareAvailableCsvRows(
  available: readonly CompareAvailableEntry[],
): Record<string, unknown>[] {
  return available.map((entry) => ({
    kind: entry.kind,
    slug: entry.slug,
    model: entry.model,
    gpus: entry.gpus.join(' '),
    precisions: entry.precisions.join(' '),
    spec_method: entry.specMethod,
  }));
}
