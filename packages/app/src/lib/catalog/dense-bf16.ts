/**
 * Dense BF16 tensor-core peak per GPU in TFLOP/s, by the GPU specs page's SKU name. `GPU_SPECS`
 * reads its `bf16` column from here, so a page that needs only the peak skips the full table.
 */
export const DENSE_BF16_TFLOPS = {
  'H100 SXM': 989,
  'H200 SXM': 989,
  'B200 SXM': 2250,
  'B300 SXM': 2250,
  'GB200 NVL72': 2500,
  'GB300 NVL72': 2500,
  MI300X: 1307,
  MI325X: 1307,
  MI355X: 2516,
} as const satisfies Record<string, number>;

type DenseBf16Sku = keyof typeof DENSE_BF16_TFLOPS;

/** The GPU specs page's SKU name for each VideoGenX hardware key; the page keys rows by SKU. */
const SPEC_SKU: Readonly<Record<string, DenseBf16Sku>> = {
  gb200: 'GB200 NVL72',
  h100: 'H100 SXM',
  h200: 'H200 SXM',
  b200: 'B200 SXM',
  b300: 'B300 SXM',
  mi355x: 'MI355X',
};

/** Dense BF16 tensor-core peak of one GPU in TFLOP/s; null for hardware the specs page does not list. */
export const denseBf16Tflops = (key: string): number | null =>
  Object.hasOwn(SPEC_SKU, key) ? DENSE_BF16_TFLOPS[SPEC_SKU[key]] : null;
