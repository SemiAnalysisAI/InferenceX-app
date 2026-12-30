import { hidesDeployment } from '@/lib/catalog/serving-image';

export function withholdsLayout(model: string) {
  return hidesDeployment({ model });
}

// Required config columns contain placeholders on these externally measured snapshots.
const layoutFields = new Set([
  'num_prefill_gpu',
  'num_decode_gpu',
  'is_multinode',
  'disagg',
  'physical_chips',
  'mixed_pool_hardware',
  'offload_mode',
  'image',
  'workers',
  'recipe_fingerprint',
  'recipeFingerprint',
  // Composite keys and labels that embed the topology, recipe and image.
  'sourceKey',
  'configLabel',
  'parallelism',
  'topology',
  'tp',
  'dp',
  'pp',
  'dcp_size',
  'pcp_size',
  'ep',
  'dp_attention',
  'topologyKey',
  'physicalChips',
  'prefillGpus',
  'decodeGpus',
  'deployment',
  'kvOffload',
  'prefillHw',
  'decodeHw',
  'availableTopologies',
]);

export const isLayoutField = (key: string) =>
  layoutFields.has(key) || /^(?:prefill_|decode_|kv_offload|kv_p2p)/u.test(key);

/** Drops the layout fields of a row, including the ones ingest stores in its `metrics`. */
export function withoutLayout(row: object): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(row)
      .filter(([key]) => !isLayoutField(key))
      .map(([key, value]) => [
        key,
        key === 'metrics' && value !== null && typeof value === 'object' && !Array.isArray(value)
          ? withoutLayout(value)
          : value,
      ]),
  );
}

export function publicPreviewRow<T extends { model: string }>(row: T) {
  return withholdsLayout(row.model) ? withoutLayout(row) : row;
}

/** `withoutLayout` for every object nested in a payload. */
export function withoutNestedLayout(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(withoutNestedLayout);
  if (value === null || typeof value !== 'object') return value;
  return Object.fromEntries(
    Object.entries(withoutLayout(value)).map(([key, child]) => [key, withoutNestedLayout(child)]),
  );
}
