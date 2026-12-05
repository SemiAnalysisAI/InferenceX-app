import { HW_REGISTRY } from '@semianalysisai/inferencex-constants';
import { GPU_SPECS, parseNumericFromString } from '@/lib/catalog/gpu-specs';
import { at, number, rows, type Bundle } from './bundle';
import type { ServingCell } from './serving';

/**
 * The highest peak memory the serving engine reported over a cell's valid measured clips, in the
 * engine's MB; null when it reported none. Runs whose InferenceX aggregate already carries that
 * maximum (`engine_peak_memory_mb_max`) are read from it, older receipts from each request's
 * `provider_metrics`. The figure is one engine process's own high-water mark per request: not a
 * per-GPU maximum and not independently measured.
 */
export function enginePeakMemoryMb(
  bundle: Pick<Bundle, 'documents'>,
  cell: Pick<ServingCell, 'id' | 'run'>,
): number | null {
  const aggregate = number(
    at(bundle.documents.get(`gpu/${cell.id}/aggregate.json`), 'engine_peak_memory_mb_max'),
  );
  if (aggregate !== null) return aggregate;
  const peaks = rows(at(cell.run, 'records')).flatMap((record) => {
    const peak = number(at(record, 'provider_metrics', 'peak_memory_mb'));
    return at(record, 'phase') === 'measurement' &&
      at(record, 'status') === 'succeeded' &&
      at(record, 'media', 'valid') === true &&
      peak !== null
      ? [peak]
      : [];
  });
  return peaks.length > 0 ? Math.max(...peaks) : null;
}

/** One card's memory in GB from the chip specs table; null for a card the table lacks, such as A100. */
export function cardMemoryGb(hardwareKey: string): number | null {
  const label = HW_REGISTRY[hardwareKey]?.label;
  const spec =
    label && GPU_SPECS.find((row) => row.name === label || row.name.startsWith(`${label} `));
  return spec ? parseNumericFromString(spec.memory) : null;
}
