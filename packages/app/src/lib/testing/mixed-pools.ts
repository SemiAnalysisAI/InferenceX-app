/** Test fixture: 192 B200 prefill chips and 128 SN50 decode chips, no worker counts. */
export const MIXED_POOLS = {
  disagg: true,
  num_prefill_gpu: 192,
  num_decode_gpu: 128,
  prefill_hw: 'b200',
  decode_hw: 'sn50',
};
