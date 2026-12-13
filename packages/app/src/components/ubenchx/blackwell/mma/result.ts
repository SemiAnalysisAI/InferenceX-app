import {
  buildTrainium3Result,
  parseTrainium3Dataset,
  trainium3Number,
  type Trainium3Derivation,
} from '../../trainium3/dataset';
import data from './data.json';

/**
 * FLOP utilization: the measured FLOPs per cycle as a percentage of the hardware peak of the
 * row's precision and MMA mode (`peak_flops_per_cycle`: 512 x K for 1SM, 1,024 x K for 2SM,
 * whatever M is, so 1SM with M = 64 reads about half).
 */
const UTILIZATION: Trainium3Derivation = {
  metrics: [{ key: 'flop_utilization_pct', unit: '%' }],
  row: (row) => ({
    flop_utilization_pct:
      (trainium3Number(row, 'throughput_flops_per_cycle')! /
        trainium3Number(row, 'peak_flops_per_cycle')!) *
      100,
  }),
};

/** The tensor core MMA view and the read-only API both read this one result. */
export const MMA_RESULT = buildTrainium3Result(parseTrainium3Dataset(data), {
  'n-sweep': UTILIZATION,
});
