import type { Trainium3Result } from '../trainium3/dataset';

/**
 * How the values of a Huawei result were obtained, as its data file states under
 * `extras.provenance`. `measured` values come from result files; `transcribed` values are printed
 * in a published figure and copied exactly; `digitized` values are read back from the marks of a
 * published figure, to the stated precision. A view reads this instead of knowing its own
 * provenance, so a data file of raw runs can replace a digitized one without a change to the view.
 */
export type HuaweiProvenanceKind = 'measured' | 'transcribed' | 'digitized';

export interface HuaweiProvenance {
  kind: HuaweiProvenanceKind;
  digitized: boolean;
  /** The columns read back from the figure, when digitized. */
  columns: readonly string[];
  /** One pixel of the figure in the unit of each digitized column. */
  precision: Readonly<Record<string, number>>;
}

const KINDS: readonly HuaweiProvenanceKind[] = ['measured', 'transcribed', 'digitized'];

/** The provenance of a result; throws when the data file does not state a coherent one. */
export function huaweiProvenance(result: Trainium3Result): HuaweiProvenance {
  const stated = result.extras?.provenance as Partial<HuaweiProvenance> | undefined;
  if (!stated || !KINDS.includes(stated.kind as HuaweiProvenanceKind))
    throw new Error(`Huawei result ${result.test} states no provenance`);
  if (stated.digitized !== (stated.kind === 'digitized'))
    throw new Error(`Huawei result ${result.test}: digitized does not match kind ${stated.kind}`);
  const columns = stated.columns ?? [];
  const precision = stated.precision ?? {};
  for (const column of columns)
    if (!(precision[column] > 0))
      throw new Error(`Huawei result ${result.test}: no precision for ${column}`);
  return { kind: stated.kind!, digitized: stated.digitized, columns, precision };
}
