import type { ChangelogLinkRow } from './changelog';

// Captured from origin/main (30bbf0a4f) linkRows with the two identified
// MI325X documents in collectivex-db.test.ts (first pair period 871 → 640.5 µs).
export const historical: ChangelogLinkRow = {
  run_id: '1793232000',
  entry_index: 3,
  pr_number: 4581,
  pr_link: 'https://github.com/SemiAnalysisAI/InferenceX/pull/4581',
  date: '2026-10-29',
  pools: ['mi300x', 'mi325x'],
  selectors: {},
  description: 'Run the MI300X and MI325X pools on the vLLM ROCm image.',
  changes: [
    {
      sku: 'mi325x',
      case_id: 'mi325x-deepep-v2-deepseek-v4-pro-normal-decode-ep8-uniform-bf16',
      before: {
        run_id: '1793145600',
        status: 'success',
        kernel_generation: null,
        library_version: null,
        pair_period_p50_us: [
          [1, 871],
          [2, 872],
          [4, 873],
          [8, 874],
          [16, 875],
          [32, 876],
          [64, 877],
          [128, 878],
          [256, 879],
          [512, 880],
        ],
      },
      after: {
        run_id: '1793232000',
        status: 'success',
        kernel_generation: null,
        library_version: null,
        pair_period_p50_us: [
          [1, 640.5],
          [2, 872],
          [4, 873],
          [8, 874],
          [16, 875],
          [32, 876],
          [64, 877],
          [128, 878],
          [256, 879],
          [512, 880],
        ],
      },
    },
  ],
};
