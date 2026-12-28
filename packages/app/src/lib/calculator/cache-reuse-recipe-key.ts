import type { BenchmarkRow } from '@/lib/api/api';

/** Names one result in links from its detail page. */
export function cacheReuseRecipeKey(
  row: Pick<
    BenchmarkRow,
    | 'disagg'
    | 'is_multinode'
    | 'prefill_tp'
    | 'prefill_ep'
    | 'prefill_dp_attention'
    | 'prefill_num_workers'
    | 'decode_tp'
    | 'decode_ep'
    | 'decode_dp_attention'
    | 'decode_num_workers'
    | 'num_prefill_gpu'
    | 'num_decode_gpu'
    | 'recipe_fingerprint'
    | 'spec_method'
  > & { offload_mode: string | null },
): string {
  return [
    row.disagg ? 'disagg' : 'agg',
    row.is_multinode ? 'mn' : 'sn',
    `p${row.prefill_num_workers}x${row.prefill_tp}/${row.prefill_ep}/${row.prefill_dp_attention ? 'dpa' : '-'}`,
    `d${row.decode_num_workers}x${row.decode_tp}/${row.decode_ep}/${row.decode_dp_attention ? 'dpa' : '-'}`,
    `g${row.num_prefill_gpu}+${row.num_decode_gpu}`,
    `spec-${row.spec_method || 'none'}`,
    `offload-${row.offload_mode || 'off'}`,
    row.recipe_fingerprint ? `fp-${row.recipe_fingerprint}` : '',
  ].join('|');
}
