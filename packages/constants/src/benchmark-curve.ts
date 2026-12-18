import {
  DB_MODEL_TO_DISPLAY,
  INTERCHANGEABLE_RELEASE_MODEL,
  engineFamilyOf,
  modelDrafterVariants,
} from './models';

export interface BenchmarkCurveInput {
  model?: string;
  hardware: string;
  framework: string;
  precision: string;
  benchmark_type?: string;
  isl?: number | null;
  osl?: number | null;
  spec_method: string;
  disagg: boolean;
  offload_mode?: string | null;
}

// Only engines whose spec method selects a drafter graph need a narrower scope.
// Primary engines already have distinct framework keys. Unassigned methods share
// the original scope. Keep benchmark_curve_scope in sync (migration 032).
function agenticDrafterScope({ model, framework, spec_method }: BenchmarkCurveInput): string {
  if (!model) return '';
  const variants = modelDrafterVariants(DB_MODEL_TO_DISPLAY[model] ?? model);
  if (variants.length === 0) return '';
  const family = engineFamilyOf(framework);
  if (!family) return '';
  const variant = variants.find(
    (v) => v.drafterEngines?.includes(family) && v.drafterSpecMethods?.includes(spec_method),
  );
  return variant ? `drafter:${variant.id}` : '';
}

export function benchmarkCurveScope(row: BenchmarkCurveInput): string {
  const agentic = row.benchmark_type === 'agentic_traces';
  return JSON.stringify([
    row.model ?? '',
    row.hardware,
    row.framework,
    row.precision,
    row.benchmark_type ?? 'single_turn',
    row.isl ?? null,
    row.osl ?? null,
    agentic ? agenticDrafterScope(row) : row.spec_method,
    agentic ? false : row.disagg,
    agentic ? '' : (row.offload_mode ?? 'off'),
  ]);
}

/**
 * The chart line a curve is drawn on: its curve scope, with the model that groups the row's
 * DB key when that model's point releases are interchangeable (`glm5.2`, `glm5.3`), so those
 * releases share a line. Any other key keeps a line of its own.
 */
export function benchmarkLineScope(row: BenchmarkCurveInput): string {
  const model =
    row.model === undefined ? undefined : (INTERCHANGEABLE_RELEASE_MODEL[row.model] ?? row.model);
  return benchmarkCurveScope({ ...row, model });
}

export type CurveLineImages = ReadonlyMap<string, string>;

/**
 * The image of each line one run contributes to a curve, or null when a row has no
 * image. Lines split one curve by AGG/disagg and offload, as InferenceX's append-only
 * check does. A line that already mixes images within the run is left out: it pins no
 * image, so it neither blocks nor constrains an append-only chain. Mirrors
 * `line_images` in packages/db/migrations/030_append_only_mixed_image_lines.sql.
 */
export function curveLineImages(
  rows: readonly (BenchmarkCurveInput & { image?: string | null })[],
): CurveLineImages | null {
  const images = new Map<string, Set<string>>();
  for (const row of rows) {
    if (typeof row.image !== 'string') return null;
    const line = JSON.stringify([row.disagg, row.offload_mode ?? 'off']);
    images.set(line, (images.get(line) ?? new Set()).add(row.image));
  }
  return new Map(
    [...images].filter(([, set]) => set.size === 1).map(([line, set]) => [line, [...set][0]]),
  );
}

/**
 * Extends an append-only chain with the run before it when every line both hold
 * keeps its image. Null ends the chain.
 */
export function extendCurveLineImages(
  chain: CurveLineImages | null,
  older: CurveLineImages | null,
): CurveLineImages | null {
  if (!chain || !older) return null;
  for (const [line, image] of older) if ((chain.get(line) ?? image) !== image) return null;
  return new Map([...older, ...chain]);
}
