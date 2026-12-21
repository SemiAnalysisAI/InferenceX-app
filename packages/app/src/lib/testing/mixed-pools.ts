/** Test fixture: 192 B200 prefill chips and 128 SN50 decode chips, no worker counts. */
export const MIXED_POOLS = {
  disagg: true,
  num_prefill_gpu: 192,
  num_decode_gpu: 128,
  prefill_hw: 'b200',
  decode_hw: 'sn50',
};

/** Test fixture: eight chips per pool and no worker counts, the legacy mirrored shape. */
export const EQUAL_POOL_COUNTS = {
  disagg: true,
  num_prefill_gpu: 8,
  num_decode_gpu: 8,
  prefill_num_workers: 0,
  decode_num_workers: 0,
};
