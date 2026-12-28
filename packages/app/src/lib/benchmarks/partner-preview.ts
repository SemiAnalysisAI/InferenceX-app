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
  'kv_offloading',
  'image',
  'workers',
  'recipe_fingerprint',
  'parallelism',
  'topology',
  'tp',
  'dp',
  'pp',
  'ep',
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

export function withoutLayout(row: object) {
  return Object.fromEntries(
    Object.entries(row).filter(
      ([key]) =>
        !layoutFields.has(key) && !key.startsWith('prefill_') && !key.startsWith('decode_'),
    ),
  );
}

export function publicPreviewRow<T extends { model: string }>(row: T) {
  return withholdsLayout(row.model) ? withoutLayout(row) : row;
}
