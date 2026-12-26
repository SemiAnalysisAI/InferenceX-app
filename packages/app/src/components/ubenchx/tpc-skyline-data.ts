export interface TpcSkylineRun {
  readonly gpu: string;
  readonly driver: string;
  readonly cuda: string;
  readonly container: string;
  readonly date: string;
  /** The public source of the run; absent when the run has none. */
  readonly sourceUrl?: string;
  readonly tpcsPerGpc: readonly number[];
  /**
   * The groups of each die, largest first, for a GPU of more than one die. The flat `tpcsPerGpc`
   * of such a GPU is every die's groups together, so it alone does not say which die a group is on.
   */
  readonly tpcsPerGpcByDie?: readonly (readonly number[])[];
}

const SOURCE_URL = 'https://github.com/SemiAnalysisAI/InferenceX/tree/main/ubenchX/gpc_query';
const CONTAINER = 'nvidia/cuda:13.0.3-devel-ubuntu24.04';

export const TPC_SKYLINE_RUNS: Record<string, TpcSkylineRun> = {
  'H100 SXM': {
    gpu: 'NVIDIA H100 80GB HBM3',
    driver: '580.159.03',
    cuda: '13.0 (V13.0.88)',
    container: CONTAINER,
    date: '2026-10-09',
    sourceUrl: SOURCE_URL,
    tpcsPerGpc: [9, 9, 8, 8, 8, 8, 8, 4, 1, 1, 1, 1],
  },
  'H200 SXM': {
    gpu: 'NVIDIA H200',
    driver: '580.173.02',
    cuda: '13.0 (V13.0.88)',
    container: CONTAINER,
    date: '2026-10-09',
    sourceUrl: SOURCE_URL,
    tpcsPerGpc: [9, 9, 8, 8, 8, 8, 8, 4, 1, 1, 1, 1],
  },
  'B200 SXM': {
    gpu: 'NVIDIA B200',
    driver: '580.159.03',
    cuda: '13.0 (V13.0.88)',
    container: CONTAINER,
    date: '2026-10-09',
    sourceUrl: SOURCE_URL,
    tpcsPerGpc: [10, 10, 10, 9, 9, 9, 9, 5, 1, 1, 1],
  },
  'B300 SXM': {
    gpu: 'NVIDIA B300 SXM6 AC',
    driver: '580.159.03',
    cuda: '13.0 (V13.0.88)',
    container: CONTAINER,
    date: '2026-10-09',
    sourceUrl: SOURCE_URL,
    tpcsPerGpc: [10, 10, 10, 9, 9, 9, 9, 5, 1, 1, 1],
  },
  'GB200 NVL72': {
    gpu: 'NVIDIA GB200',
    driver: '580.126.20',
    cuda: '13.0 (V13.0.88)',
    container: CONTAINER,
    date: '2026-10-09',
    sourceUrl: SOURCE_URL,
    tpcsPerGpc: [10, 10, 10, 10, 10, 9, 9, 6, 1, 1],
  },
  // One Vera Rubin GPU, both dies. The groups come from the cluster discovery of the Rubin set's
  // SM-to-SM Latency run (`rubin/sm-l2-latency`), which groups SMs the same way gpc_query does.
  // `rubin/sm-l2-latency/result.test.ts` checks this entry against that run's own SM map.
  'VR NVL72': {
    gpu: 'NVIDIA VR NVL72',
    driver: '620.70.10',
    cuda: '13.5 (V13.5.37)',
    container: 'nvcr.io/nvidia/pytorch:26.11-py3',
    date: '2026-12-19',
    tpcsPerGpc: [14, 14, 12, 12, 12, 12, 8, 8, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1],
    tpcsPerGpcByDie: [
      [14, 12, 12, 8, 1, 1, 1, 1, 1],
      [14, 12, 12, 8, 1, 1, 1, 1, 1, 1, 1, 1, 1],
    ],
  },
};
