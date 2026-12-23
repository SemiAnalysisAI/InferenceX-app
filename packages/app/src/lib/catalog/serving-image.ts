/**
 * Configurations whose serving image is not shown: GPT-Ada runs on a fork built from a vLLM base
 * image, so the base image reference reads as a plain vLLM run. Matches a framework key
 * (`gpt-ada`, `dynamo-gpt-ada`) or a hardware + engine key (`gb300_dynamo-gpt-ada`).
 */
export function hidesServingImage(frameworkOrKey: string | null | undefined): boolean {
  return Boolean(frameworkOrKey) && /(?:^|[_-])gpt-ada$/u.test(frameworkOrKey ?? '');
}

/** Engine layout fields as benchmark rows, chart points and sibling rows name them. */
export interface EngineLayout {
  framework?: string | null;
  disagg?: boolean | null;
  prefill_tp?: number | null;
  decode_tp?: number | null;
  prefill_num_workers?: number | null;
  decode_num_workers?: number | null;
}

const poolChips = (tp?: number | null, workers?: number | null) =>
  (tp ?? 0) * Math.max(workers ?? 0, 1);

/** Chips the layout accounts for: each pool's TP width times its worker count. */
export function layoutChipCount(r: EngineLayout): number {
  if (r.disagg) {
    return (
      poolChips(r.prefill_tp, r.prefill_num_workers) + poolChips(r.decode_tp, r.decode_num_workers)
    );
  }
  return r.decode_tp
    ? poolChips(r.decode_tp, r.decode_num_workers)
    : poolChips(r.prefill_tp, r.prefill_num_workers);
}

/** A GPT-Ada layout that does not account for every chip is hidden, so only the chip count shows. */
export const hidesParallelism = (r: EngineLayout, chips: number): boolean =>
  hidesServingImage(r.framework) && layoutChipCount(r) !== chips;

/** Label shown in place of a hidden GPT-Ada layout: `AGIP` and the chip count, e.g. `AGIP56`. */
export const hiddenLayoutLabel = (chips: number): string => `AGIP${chips}`;
