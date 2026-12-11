import huawei from './data/huawei-bandwidth.json';
import smallMessages from './data/huawei-bandwidth-small.json';
import trainium3 from './data/trainium3-bandwidth.json';
import { TRAINIUM3_CHIP_KEY, TRAINIUM3_CORE_KEY } from './trainium3-keys';

export interface UbenchxRow {
  readonly bytes: number;
  readonly timeMs: number;
  readonly bandwidthGbps: number;
  readonly observations?: number;
  readonly bandwidthP10Gbps?: number;
  readonly bandwidthP90Gbps?: number;
  readonly processBandwidthGbps?: readonly number[];
  readonly slots?: number;
  readonly combinedPoolBytes?: number;
  /** Share of the copy's bytes that the device profile recorded as read and as written. */
  readonly bytesCapturedFraction?: number;
}

export interface UbenchxRunMetadata {
  readonly gpu: string;
  readonly driver: string;
  readonly torch: string;
  readonly triton: string;
  readonly container: string;
  readonly date: string;
  readonly sourceUrl: string;
  readonly protocol?: 'rotating-pool-npu-graph' | 'nki-dma-copy-static-device-time';
  readonly dtype?: 'float16' | 'float32';
  readonly cann?: string;
  readonly torchNpu?: string;
  readonly missingSizesBytes?: readonly number[];
  readonly smallMessageExtension?: typeof smallMessages.metadata;
  /** Trainium3 only: the Neuron stack, the measured unit and the source series. */
  readonly nki?: string;
  readonly neuronxCc?: string;
  readonly runtimeLib?: string;
  readonly profiler?: string;
  readonly timing?: string;
  readonly method?: string;
  readonly comparability?: string;
  /** `chip`: the full chip. `core`: one NeuronCore (LNC=1) copying within its HBM stack. */
  readonly unit?: 'chip' | 'core';
  readonly kernel?: string;
  /** Index of the measured chip on its node. */
  readonly chipIndex?: number;
  readonly node?: string;
  readonly sourceSeries?: string;
  readonly sourceSha256?: string;
  readonly plateauGbps?: number;
  readonly chipVariation?: typeof trainium3.chipVariation;
}

export interface UbenchxRun {
  readonly metadata: UbenchxRunMetadata;
  readonly rows: readonly UbenchxRow[];
  readonly bandwidthReference?: { readonly gbps: number; readonly source: string };
}

export const UBENCHX_GPU_KEYS = [
  'B300 SXM',
  'GB200 NVL72',
  'B200 SXM',
  'H200 SXM',
  'H100 SXM',
  'MI355X',
  'MI325X',
  'MI300X',
  'Huawei 950PR',
  TRAINIUM3_CHIP_KEY,
  TRAINIUM3_CORE_KEY,
] as const;

export type UbenchxGpuKey = (typeof UBENCHX_GPU_KEYS)[number];

export const UBENCHX_RUNS: Record<string, UbenchxRun> = {
  'H100 SXM': {
    metadata: {
      gpu: 'NVIDIA H100 80GB HBM3 (SXM)',
      driver: '580.159.03',
      torch: '2.5.1+cu124',
      triton: '3.1.0',
      container: 'pytorch/pytorch:2.5.1-cuda12.4-cudnn9-runtime',
      date: '2026-10-09',
      sourceUrl: 'https://github.com/SemiAnalysisAI/InferenceX/pull/3874',
    },
    rows: [
      { bytes: 8, timeMs: 0.0053, bandwidthGbps: 0 },
      { bytes: 16, timeMs: 0.0052, bandwidthGbps: 0.01 },
      { bytes: 32, timeMs: 0.0052, bandwidthGbps: 0.01 },
      { bytes: 64, timeMs: 0.0052, bandwidthGbps: 0.02 },
      { bytes: 128, timeMs: 0.0052, bandwidthGbps: 0.05 },
      { bytes: 256, timeMs: 0.0052, bandwidthGbps: 0.1 },
      { bytes: 512, timeMs: 0.0052, bandwidthGbps: 0.2 },
      { bytes: 1024, timeMs: 0.0052, bandwidthGbps: 0.39 },
      { bytes: 2048, timeMs: 0.0053, bandwidthGbps: 0.78 },
      { bytes: 4096, timeMs: 0.0053, bandwidthGbps: 1.55 },
      { bytes: 8192, timeMs: 0.0054, bandwidthGbps: 3.02 },
      { bytes: 16384, timeMs: 0.0054, bandwidthGbps: 6.02 },
      { bytes: 32768, timeMs: 0.0055, bandwidthGbps: 11.94 },
      { bytes: 65536, timeMs: 0.0056, bandwidthGbps: 23.55 },
      { bytes: 131072, timeMs: 0.0057, bandwidthGbps: 46.02 },
      { bytes: 262144, timeMs: 0.0058, bandwidthGbps: 90.37 },
      { bytes: 524288, timeMs: 0.006, bandwidthGbps: 174.92 },
      { bytes: 1048576, timeMs: 0.0065, bandwidthGbps: 322.85 },
      { bytes: 2097152, timeMs: 0.0073, bandwidthGbps: 572.01 },
      { bytes: 4194304, timeMs: 0.0085, bandwidthGbps: 982.39 },
      { bytes: 8388608, timeMs: 0.0115, bandwidthGbps: 1464.47 },
      { bytes: 16777216, timeMs: 0.0174, bandwidthGbps: 1924.45 },
      { bytes: 33554432, timeMs: 0.0284, bandwidthGbps: 2359.04 },
      { bytes: 67108864, timeMs: 0.0503, bandwidthGbps: 2668.08 },
      { bytes: 134217728, timeMs: 0.0939, bandwidthGbps: 2857.65 },
      { bytes: 268435456, timeMs: 0.1816, bandwidthGbps: 2955.83 },
      { bytes: 536870912, timeMs: 0.3598, bandwidthGbps: 2984.55 },
      { bytes: 1073741824, timeMs: 0.7107, bandwidthGbps: 3021.67 },
      { bytes: 2147483648, timeMs: 1.4129, bandwidthGbps: 3039.73 },
      { bytes: 4294967296, timeMs: 2.8182, bandwidthGbps: 3048.04 },
      { bytes: 8589934592, timeMs: 5.6289, bandwidthGbps: 3052.09 },
      { bytes: 17179869184, timeMs: 11.2539, bandwidthGbps: 3053.14 },
    ],
  },
  'H200 SXM': {
    metadata: {
      gpu: 'NVIDIA H200',
      driver: '580.173.02',
      torch: '2.13.0+cu130',
      triton: '3.7.1',
      container: 'lmsysorg/sglang:nightly-dev-cu13-20260923-06008c17',
      date: '2026-10-09',
      sourceUrl: 'https://github.com/SemiAnalysisAI/InferenceX/pull/3879',
    },
    rows: [
      { bytes: 8, timeMs: 0.0047, bandwidthGbps: 0 },
      { bytes: 16, timeMs: 0.0047, bandwidthGbps: 0.01 },
      { bytes: 32, timeMs: 0.0047, bandwidthGbps: 0.01 },
      { bytes: 64, timeMs: 0.0047, bandwidthGbps: 0.03 },
      { bytes: 128, timeMs: 0.0046, bandwidthGbps: 0.06 },
      { bytes: 256, timeMs: 0.0047, bandwidthGbps: 0.11 },
      { bytes: 512, timeMs: 0.0048, bandwidthGbps: 0.22 },
      { bytes: 1024, timeMs: 0.0047, bandwidthGbps: 0.44 },
      { bytes: 2048, timeMs: 0.0048, bandwidthGbps: 0.86 },
      { bytes: 4096, timeMs: 0.0048, bandwidthGbps: 1.7 },
      { bytes: 8192, timeMs: 0.005, bandwidthGbps: 3.26 },
      { bytes: 16384, timeMs: 0.0051, bandwidthGbps: 6.48 },
      { bytes: 32768, timeMs: 0.0052, bandwidthGbps: 12.64 },
      { bytes: 65536, timeMs: 0.0052, bandwidthGbps: 25.25 },
      { bytes: 131072, timeMs: 0.0053, bandwidthGbps: 49.29 },
      { bytes: 262144, timeMs: 0.0053, bandwidthGbps: 98.37 },
      { bytes: 524288, timeMs: 0.0055, bandwidthGbps: 189.57 },
      { bytes: 1048576, timeMs: 0.0059, bandwidthGbps: 353.41 },
      { bytes: 2097152, timeMs: 0.0066, bandwidthGbps: 637.75 },
      { bytes: 4194304, timeMs: 0.0075, bandwidthGbps: 1125.56 },
      { bytes: 8388608, timeMs: 0.01, bandwidthGbps: 1678.2 },
      { bytes: 16777216, timeMs: 0.0148, bandwidthGbps: 2262.72 },
      { bytes: 33554432, timeMs: 0.0227, bandwidthGbps: 2955.85 },
      { bytes: 67108864, timeMs: 0.0381, bandwidthGbps: 3524.23 },
      { bytes: 134217728, timeMs: 0.0686, bandwidthGbps: 3910.52 },
      { bytes: 268435456, timeMs: 0.1306, bandwidthGbps: 4109.35 },
      { bytes: 536870912, timeMs: 0.2576, bandwidthGbps: 4168.79 },
      { bytes: 1073741824, timeMs: 0.507, bandwidthGbps: 4235.84 },
      { bytes: 2147483648, timeMs: 1.0051, bandwidthGbps: 4273.02 },
      { bytes: 4294967296, timeMs: 2.0022, bandwidthGbps: 4290.17 },
      { bytes: 8589934592, timeMs: 3.9939, bandwidthGbps: 4301.48 },
      { bytes: 17179869184, timeMs: 7.9806, bandwidthGbps: 4305.39 },
    ],
  },
  'B200 SXM': {
    metadata: {
      gpu: 'NVIDIA B200',
      driver: '580.159.03',
      torch: '2.13.0+cu130',
      triton: '3.7.1',
      container: 'lmsysorg/sglang nightly 2026-09-22 (582389ce)',
      date: '2026-10-09',
      sourceUrl: 'https://github.com/SemiAnalysisAI/InferenceX/pull/3879',
    },
    rows: [
      { bytes: 8, timeMs: 0.0062, bandwidthGbps: 0 },
      { bytes: 16, timeMs: 0.0062, bandwidthGbps: 0.01 },
      { bytes: 32, timeMs: 0.0062, bandwidthGbps: 0.01 },
      { bytes: 64, timeMs: 0.0062, bandwidthGbps: 0.02 },
      { bytes: 128, timeMs: 0.0062, bandwidthGbps: 0.04 },
      { bytes: 256, timeMs: 0.0062, bandwidthGbps: 0.08 },
      { bytes: 512, timeMs: 0.0062, bandwidthGbps: 0.17 },
      { bytes: 1024, timeMs: 0.0062, bandwidthGbps: 0.33 },
      { bytes: 2048, timeMs: 0.0062, bandwidthGbps: 0.66 },
      { bytes: 4096, timeMs: 0.0062, bandwidthGbps: 1.32 },
      { bytes: 8192, timeMs: 0.0062, bandwidthGbps: 2.64 },
      { bytes: 16384, timeMs: 0.0062, bandwidthGbps: 5.27 },
      { bytes: 32768, timeMs: 0.0062, bandwidthGbps: 10.56 },
      { bytes: 65536, timeMs: 0.0062, bandwidthGbps: 21.09 },
      { bytes: 131072, timeMs: 0.0062, bandwidthGbps: 42.23 },
      { bytes: 262144, timeMs: 0.0062, bandwidthGbps: 84.53 },
      { bytes: 524288, timeMs: 0.0062, bandwidthGbps: 168.9 },
      { bytes: 1048576, timeMs: 0.0062, bandwidthGbps: 338.02 },
      { bytes: 2097152, timeMs: 0.0071, bandwidthGbps: 589.9 },
      { bytes: 4194304, timeMs: 0.0081, bandwidthGbps: 1031.27 },
      { bytes: 8388608, timeMs: 0.0096, bandwidthGbps: 1741.01 },
      { bytes: 16777216, timeMs: 0.0123, bandwidthGbps: 2737.36 },
      { bytes: 33554432, timeMs: 0.0167, bandwidthGbps: 4014.08 },
      { bytes: 67108864, timeMs: 0.0285, bandwidthGbps: 4703.45 },
      { bytes: 134217728, timeMs: 0.049, bandwidthGbps: 5482 },
      { bytes: 268435456, timeMs: 0.0881, bandwidthGbps: 6092.95 },
      { bytes: 536870912, timeMs: 0.173, bandwidthGbps: 6208.1 },
      { bytes: 1073741824, timeMs: 0.3329, bandwidthGbps: 6451.71 },
      { bytes: 2147483648, timeMs: 0.6542, bandwidthGbps: 6565.09 },
      { bytes: 4294967296, timeMs: 1.3024, bandwidthGbps: 6595.38 },
      { bytes: 8589934592, timeMs: 2.6048, bandwidthGbps: 6595.58 },
      { bytes: 17179869184, timeMs: 5.2022, bandwidthGbps: 6604.83 },
    ],
  },
  'B300 SXM': {
    metadata: {
      gpu: 'NVIDIA B300 SXM6 AC',
      driver: '580.159.03',
      torch: '2.14.0+cu130',
      triton: '3.8.0',
      container: 'pytorch/pytorch:2.14.0-cuda13.0-cudnn9-runtime',
      date: '2026-10-09',
      sourceUrl: 'https://github.com/SemiAnalysisAI/InferenceX/pull/3879',
    },
    rows: [
      { bytes: 8, timeMs: 0.0072, bandwidthGbps: 0 },
      { bytes: 16, timeMs: 0.0072, bandwidthGbps: 0 },
      { bytes: 32, timeMs: 0.0072, bandwidthGbps: 0.01 },
      { bytes: 64, timeMs: 0.0072, bandwidthGbps: 0.02 },
      { bytes: 128, timeMs: 0.0072, bandwidthGbps: 0.04 },
      { bytes: 256, timeMs: 0.0072, bandwidthGbps: 0.07 },
      { bytes: 512, timeMs: 0.0072, bandwidthGbps: 0.14 },
      { bytes: 1024, timeMs: 0.0072, bandwidthGbps: 0.29 },
      { bytes: 2048, timeMs: 0.0072, bandwidthGbps: 0.57 },
      { bytes: 4096, timeMs: 0.0072, bandwidthGbps: 1.14 },
      { bytes: 8192, timeMs: 0.0072, bandwidthGbps: 2.29 },
      { bytes: 16384, timeMs: 0.0072, bandwidthGbps: 4.57 },
      { bytes: 32768, timeMs: 0.0072, bandwidthGbps: 9.13 },
      { bytes: 65536, timeMs: 0.0072, bandwidthGbps: 18.28 },
      { bytes: 131072, timeMs: 0.0072, bandwidthGbps: 36.52 },
      { bytes: 262144, timeMs: 0.0072, bandwidthGbps: 73.06 },
      { bytes: 524288, timeMs: 0.0072, bandwidthGbps: 146.23 },
      { bytes: 1048576, timeMs: 0.0072, bandwidthGbps: 292.5 },
      { bytes: 2097152, timeMs: 0.0072, bandwidthGbps: 584.99 },
      { bytes: 4194304, timeMs: 0.0086, bandwidthGbps: 972.91 },
      { bytes: 8388608, timeMs: 0.0093, bandwidthGbps: 1808.96 },
      { bytes: 16777216, timeMs: 0.0126, bandwidthGbps: 2659 },
      { bytes: 33554432, timeMs: 0.0174, bandwidthGbps: 3852.77 },
      { bytes: 67108864, timeMs: 0.0279, bandwidthGbps: 4814.03 },
      { bytes: 134217728, timeMs: 0.0484, bandwidthGbps: 5541.51 },
      { bytes: 268435456, timeMs: 0.0891, bandwidthGbps: 6025.65 },
      { bytes: 536870912, timeMs: 0.1731, bandwidthGbps: 6201.46 },
      { bytes: 1073741824, timeMs: 0.3347, bandwidthGbps: 6416.4 },
      { bytes: 2147483648, timeMs: 0.6564, bandwidthGbps: 6543.71 },
      { bytes: 4294967296, timeMs: 1.3001, bandwidthGbps: 6607.36 },
      { bytes: 8589934592, timeMs: 2.5872, bandwidthGbps: 6640.29 },
      { bytes: 17179869184, timeMs: 5.1624, bandwidthGbps: 6655.8 },
    ],
  },
  'GB200 NVL72': {
    metadata: {
      gpu: 'NVIDIA GB200',
      driver: '580.126.20',
      torch: '2.13.0+cu130',
      triton: '3.7.1',
      container: 'lmsysorg/sglang:nightly-dev-cu13-20260922-582389ce (arm64)',
      date: '2026-10-09',
      sourceUrl: 'https://github.com/SemiAnalysisAI/InferenceX/pull/3879',
    },
    rows: [
      { bytes: 8, timeMs: 0.0059, bandwidthGbps: 0 },
      { bytes: 16, timeMs: 0.006, bandwidthGbps: 0.01 },
      { bytes: 32, timeMs: 0.0061, bandwidthGbps: 0.01 },
      { bytes: 64, timeMs: 0.0165, bandwidthGbps: 0.01 },
      { bytes: 128, timeMs: 0.0062, bandwidthGbps: 0.04 },
      { bytes: 256, timeMs: 0.0061, bandwidthGbps: 0.08 },
      { bytes: 512, timeMs: 0.0061, bandwidthGbps: 0.17 },
      { bytes: 1024, timeMs: 0.0062, bandwidthGbps: 0.33 },
      { bytes: 2048, timeMs: 0.0062, bandwidthGbps: 0.67 },
      { bytes: 4096, timeMs: 0.0062, bandwidthGbps: 1.33 },
      { bytes: 8192, timeMs: 0.0063, bandwidthGbps: 2.62 },
      { bytes: 16384, timeMs: 0.0063, bandwidthGbps: 5.17 },
      { bytes: 32768, timeMs: 0.0064, bandwidthGbps: 10.31 },
      { bytes: 65536, timeMs: 0.0063, bandwidthGbps: 20.94 },
      { bytes: 131072, timeMs: 0.0063, bandwidthGbps: 41.64 },
      { bytes: 262144, timeMs: 0.0063, bandwidthGbps: 82.63 },
      { bytes: 524288, timeMs: 0.0063, bandwidthGbps: 166.85 },
      { bytes: 1048576, timeMs: 0.0063, bandwidthGbps: 332.99 },
      { bytes: 2097152, timeMs: 0.0064, bandwidthGbps: 655.17 },
      { bytes: 4194304, timeMs: 0.0081, bandwidthGbps: 1041.3 },
      { bytes: 8388608, timeMs: 0.0086, bandwidthGbps: 1962.21 },
      { bytes: 16777216, timeMs: 0.0121, bandwidthGbps: 2783.55 },
      { bytes: 33554432, timeMs: 0.0165, bandwidthGbps: 4071.01 },
      { bytes: 67108864, timeMs: 0.027, bandwidthGbps: 4972.59 },
      { bytes: 134217728, timeMs: 0.0472, bandwidthGbps: 5684.16 },
      { bytes: 268435456, timeMs: 0.0861, bandwidthGbps: 6234.39 },
      { bytes: 536870912, timeMs: 0.1685, bandwidthGbps: 6371.67 },
      { bytes: 1073741824, timeMs: 0.324, bandwidthGbps: 6627.59 },
      { bytes: 2147483648, timeMs: 0.6347, bandwidthGbps: 6766.66 },
      { bytes: 4294967296, timeMs: 1.2561, bandwidthGbps: 6838.7 },
      { bytes: 8589934592, timeMs: 2.5004, bandwidthGbps: 6870.95 },
      { bytes: 17179869184, timeMs: 4.9854, bandwidthGbps: 6892.07 },
    ],
  },
  MI355X: {
    metadata: {
      gpu: 'AMD Instinct MI355X',
      driver: 'amdgpu 6.16.6',
      torch: '2.11.0+rocm7.2',
      triton: '3.7.0',
      container: 'sglang_local-rocm724-mi35x.sqsh',
      date: '2026-10-09',
      sourceUrl: 'https://github.com/SemiAnalysisAI/InferenceX/pull/3880',
    },
    rows: [
      { bytes: 8, timeMs: 0.0066, bandwidthGbps: 0 },
      { bytes: 16, timeMs: 0.0064, bandwidthGbps: 0 },
      { bytes: 32, timeMs: 0.0064, bandwidthGbps: 0.01 },
      { bytes: 64, timeMs: 0.0069, bandwidthGbps: 0.02 },
      { bytes: 128, timeMs: 0.0064, bandwidthGbps: 0.04 },
      { bytes: 256, timeMs: 0.0064, bandwidthGbps: 0.08 },
      { bytes: 512, timeMs: 0.0064, bandwidthGbps: 0.16 },
      { bytes: 1024, timeMs: 0.0068, bandwidthGbps: 0.3 },
      { bytes: 2048, timeMs: 0.0069, bandwidthGbps: 0.59 },
      { bytes: 4096, timeMs: 0.0065, bandwidthGbps: 1.27 },
      { bytes: 8192, timeMs: 0.0065, bandwidthGbps: 2.54 },
      { bytes: 16384, timeMs: 0.0069, bandwidthGbps: 4.74 },
      { bytes: 32768, timeMs: 0.0064, bandwidthGbps: 10.16 },
      { bytes: 65536, timeMs: 0.0065, bandwidthGbps: 20.29 },
      { bytes: 131072, timeMs: 0.007, bandwidthGbps: 37.43 },
      { bytes: 262144, timeMs: 0.0065, bandwidthGbps: 81.25 },
      { bytes: 524288, timeMs: 0.0068, bandwidthGbps: 155.01 },
      { bytes: 1048576, timeMs: 0.0065, bandwidthGbps: 322.14 },
      { bytes: 2097152, timeMs: 0.0066, bandwidthGbps: 639.2 },
      { bytes: 4194304, timeMs: 0.0068, bandwidthGbps: 1230.68 },
      { bytes: 8388608, timeMs: 0.0094, bandwidthGbps: 1792.67 },
      { bytes: 16777216, timeMs: 0.0128, bandwidthGbps: 2612.33 },
      { bytes: 33554432, timeMs: 0.0201, bandwidthGbps: 3344.7 },
      { bytes: 67108864, timeMs: 0.0374, bandwidthGbps: 3590.99 },
      { bytes: 134217728, timeMs: 0.0666, bandwidthGbps: 4028.26 },
      { bytes: 268435456, timeMs: 0.1176, bandwidthGbps: 4563.78 },
      { bytes: 536870912, timeMs: 0.2194, bandwidthGbps: 4894.92 },
      { bytes: 1073741824, timeMs: 0.4289, bandwidthGbps: 5006.37 },
      { bytes: 2147483648, timeMs: 0.865, bandwidthGbps: 4965.54 },
      { bytes: 4294967296, timeMs: 1.7379, bandwidthGbps: 4942.58 },
      { bytes: 8589934592, timeMs: 3.5014, bandwidthGbps: 4906.56 },
      { bytes: 17179869184, timeMs: 7.0016, bandwidthGbps: 4907.43 },
    ],
  },
  MI325X: {
    metadata: {
      gpu: 'AMD Instinct MI325X',
      driver: 'amdgpu 6.16.13',
      torch: '2.10.0+rocm7.2.4',
      triton: '3.6.0',
      container: 'rocm/pytorch:rocm7.2.4_ubuntu24.04_py3.12_pytorch_release_2.10.0',
      date: '2026-10-09',
      sourceUrl: 'https://github.com/SemiAnalysisAI/InferenceX/pull/3880',
    },
    rows: [
      { bytes: 8, timeMs: 0.0063, bandwidthGbps: 0 },
      { bytes: 16, timeMs: 0.0061, bandwidthGbps: 0.01 },
      { bytes: 32, timeMs: 0.0061, bandwidthGbps: 0.01 },
      { bytes: 64, timeMs: 0.0061, bandwidthGbps: 0.02 },
      { bytes: 128, timeMs: 0.0061, bandwidthGbps: 0.04 },
      { bytes: 256, timeMs: 0.0061, bandwidthGbps: 0.08 },
      { bytes: 512, timeMs: 0.0061, bandwidthGbps: 0.17 },
      { bytes: 1024, timeMs: 0.0061, bandwidthGbps: 0.34 },
      { bytes: 2048, timeMs: 0.0061, bandwidthGbps: 0.67 },
      { bytes: 4096, timeMs: 0.0061, bandwidthGbps: 1.34 },
      { bytes: 8192, timeMs: 0.0062, bandwidthGbps: 2.64 },
      { bytes: 16384, timeMs: 0.0062, bandwidthGbps: 5.3 },
      { bytes: 32768, timeMs: 0.0062, bandwidthGbps: 10.55 },
      { bytes: 65536, timeMs: 0.0062, bandwidthGbps: 21.15 },
      { bytes: 131072, timeMs: 0.0062, bandwidthGbps: 42.27 },
      { bytes: 262144, timeMs: 0.0062, bandwidthGbps: 84.65 },
      { bytes: 524288, timeMs: 0.0063, bandwidthGbps: 166.77 },
      { bytes: 1048576, timeMs: 0.0063, bandwidthGbps: 332.4 },
      { bytes: 2097152, timeMs: 0.0064, bandwidthGbps: 651.57 },
      { bytes: 4194304, timeMs: 0.0069, bandwidthGbps: 1214.07 },
      { bytes: 8388608, timeMs: 0.0094, bandwidthGbps: 1783.53 },
      { bytes: 16777216, timeMs: 0.014, bandwidthGbps: 2391.9 },
      { bytes: 33554432, timeMs: 0.0212, bandwidthGbps: 3167.95 },
      { bytes: 67108864, timeMs: 0.0463, bandwidthGbps: 2897.23 },
      { bytes: 134217728, timeMs: 0.0812, bandwidthGbps: 3307.72 },
      { bytes: 268435456, timeMs: 0.1436, bandwidthGbps: 3739.84 },
      { bytes: 536870912, timeMs: 0.2678, bandwidthGbps: 4009.63 },
      { bytes: 1073741824, timeMs: 0.5211, bandwidthGbps: 4120.82 },
      { bytes: 2147483648, timeMs: 1.0361, bandwidthGbps: 4145.2 },
      { bytes: 4294967296, timeMs: 2.0703, bandwidthGbps: 4149.18 },
      { bytes: 8589934592, timeMs: 4.1607, bandwidthGbps: 4129.04 },
      { bytes: 17179869184, timeMs: 8.3611, bandwidthGbps: 4109.5 },
    ],
  },
  MI300X: {
    metadata: {
      gpu: 'AMD Instinct MI300X',
      driver: 'amdgpu 6.16.13',
      torch: '2.10.0+rocm7.2.4',
      triton: '3.6.0',
      container: 'rocm/pytorch:rocm7.2.4_ubuntu24.04_py3.12_pytorch_release_2.10.0',
      date: '2026-10-09',
      sourceUrl: 'https://github.com/SemiAnalysisAI/InferenceX/pull/3880',
    },
    rows: [
      { bytes: 8, timeMs: 0.0063, bandwidthGbps: 0 },
      { bytes: 16, timeMs: 0.0064, bandwidthGbps: 0 },
      { bytes: 32, timeMs: 0.0065, bandwidthGbps: 0.01 },
      { bytes: 64, timeMs: 0.0065, bandwidthGbps: 0.02 },
      { bytes: 128, timeMs: 0.0065, bandwidthGbps: 0.04 },
      { bytes: 256, timeMs: 0.0065, bandwidthGbps: 0.08 },
      { bytes: 512, timeMs: 0.0065, bandwidthGbps: 0.16 },
      { bytes: 1024, timeMs: 0.0065, bandwidthGbps: 0.32 },
      { bytes: 2048, timeMs: 0.0065, bandwidthGbps: 0.63 },
      { bytes: 4096, timeMs: 0.0065, bandwidthGbps: 1.26 },
      { bytes: 8192, timeMs: 0.0065, bandwidthGbps: 2.53 },
      { bytes: 16384, timeMs: 0.0065, bandwidthGbps: 5.06 },
      { bytes: 32768, timeMs: 0.0065, bandwidthGbps: 10.1 },
      { bytes: 65536, timeMs: 0.0065, bandwidthGbps: 20.18 },
      { bytes: 131072, timeMs: 0.0065, bandwidthGbps: 40.39 },
      { bytes: 262144, timeMs: 0.0065, bandwidthGbps: 80.85 },
      { bytes: 524288, timeMs: 0.0066, bandwidthGbps: 159.75 },
      { bytes: 1048576, timeMs: 0.0065, bandwidthGbps: 321 },
      { bytes: 2097152, timeMs: 0.0067, bandwidthGbps: 627.14 },
      { bytes: 4194304, timeMs: 0.0071, bandwidthGbps: 1177.2 },
      { bytes: 8388608, timeMs: 0.0098, bandwidthGbps: 1708.96 },
      { bytes: 16777216, timeMs: 0.0148, bandwidthGbps: 2271.34 },
      { bytes: 33554432, timeMs: 0.0241, bandwidthGbps: 2786.12 },
      { bytes: 67108864, timeMs: 0.0524, bandwidthGbps: 2563.66 },
      { bytes: 134217728, timeMs: 0.0936, bandwidthGbps: 2868.32 },
      { bytes: 268435456, timeMs: 0.162, bandwidthGbps: 3314.87 },
      { bytes: 536870912, timeMs: 0.3077, bandwidthGbps: 3489.44 },
      { bytes: 1073741824, timeMs: 0.6069, bandwidthGbps: 3538.2 },
      { bytes: 2147483648, timeMs: 1.2029, bandwidthGbps: 3570.44 },
      { bytes: 4294967296, timeMs: 2.4049, bandwidthGbps: 3571.83 },
      { bytes: 8589934592, timeMs: 4.826, bandwidthGbps: 3559.87 },
      { bytes: 17179869184, timeMs: 9.675, bandwidthGbps: 3551.41 },
    ],
  },
};

for (const [gpu, points] of Object.entries(huawei.curves)) {
  UBENCHX_RUNS[gpu] = {
    metadata: {
      gpu: 'Ascend950PR_9579',
      driver: '25.7.rc1.10',
      torch: '2.10.0+cpu',
      torchNpu: '2.10.0.post4',
      cann: '9.1.0',
      triton: 'Not used',
      container: 'Not recorded',
      date: '2026-10-07',
      dtype: 'float16',
      protocol: 'rotating-pool-npu-graph',
      missingSizesBytes: [],
      smallMessageExtension: smallMessages.metadata,
      sourceUrl:
        'https://github.com/SemiAnalysisAI/InferenceX-app/blob/0e7525c9b62124a43856d26e1ce2ac5b2ae31b93/packages/app/src/components/ubenchx/data/huawei-bandwidth.json',
    },
    bandwidthReference: {
      gbps: 1638.4,
      source:
        '950PR peak 1638.4 GB/s: 8 HBM stacks × 256 bits × 6.4 Gbps, which Huawei rounds to 1.6 TB/s',
    },
    rows: [...smallMessages.points, ...points].map((point) => ({
      bytes: point.size_bytes,
      timeMs: point.amortized_copy_ms,
      bandwidthGbps: point.effective_GBps,
      observations: point.samples,
      bandwidthP10Gbps: point.GBps_low,
      bandwidthP90Gbps: point.GBps_high,
      processBandwidthGbps: point.process_GBps,
      slots: point.slots,
      combinedPoolBytes: point.combined_pool_bytes,
    })),
  };
}

const TRAINIUM3_SOURCE_URL = `https://github.com/${trainium3.source.repository}/blob/${trainium3.source.commit}/${trainium3.source.path}`;

for (const series of trainium3.series) {
  UBENCHX_RUNS[series.gpu] = {
    metadata: {
      gpu: trainium3.software.gpu,
      driver: trainium3.software.driver,
      torch: 'Not used',
      triton: 'Not used',
      container: trainium3.software.container,
      date: trainium3.software.date,
      dtype: 'float32',
      protocol: 'nki-dma-copy-static-device-time',
      nki: trainium3.software.nki,
      neuronxCc: trainium3.software.neuronxCc,
      runtimeLib: trainium3.software.runtimeLib,
      profiler: trainium3.software.profiler,
      timing: trainium3.software.timing,
      method: trainium3.method,
      comparability: trainium3.comparability,
      unit: series.unit === 'chip' ? 'chip' : 'core',
      kernel: series.kernel,
      chipIndex: series.chip,
      node: trainium3.chipVariation.node,
      sourceSeries: series.sourceSeries,
      sourceSha256: trainium3.source.sha256,
      plateauGbps: series.plateauGbps,
      chipVariation: trainium3.chipVariation,
      sourceUrl: TRAINIUM3_SOURCE_URL,
    },
    bandwidthReference: {
      gbps: series.peakBandwidthGbps,
      source: series.peakBandwidthSource,
    },
    rows: series.rows.map(
      ([
        bytes,
        timeMs,
        bandwidthGbps,
        bandwidthP10Gbps,
        bandwidthP90Gbps,
        observations,
        bytesCapturedFraction,
      ]) => ({
        bytes,
        timeMs,
        bandwidthGbps,
        observations,
        bandwidthP10Gbps,
        bandwidthP90Gbps,
        bytesCapturedFraction,
      }),
    ),
  };
}
