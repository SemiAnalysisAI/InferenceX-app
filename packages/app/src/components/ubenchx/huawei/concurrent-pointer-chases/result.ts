import {
  buildTrainium3Result,
  parseTrainium3Dataset,
  trainium3Number,
  type Trainium3Derivation,
} from '../../trainium3/dataset';
import { huaweiProvenance } from '../provenance';
import data from './data.json';

/**
 * Aggregate throughput in million loads per second: the launched blocks over the whole-launch
 * time of one step. It is what the right panel of the article's figure draws, computed here from
 * the one stored quantity so that the two columns cannot disagree.
 */
const THROUGHPUT: Trainium3Derivation = {
  metrics: [{ key: 'aggregate_mloads_per_s', unit: 'M loads/s' }],
  row: (row) => ({
    aggregate_mloads_per_s:
      (trainium3Number(row, 'launched_blocks')! /
        trainium3Number(row, 'whole_launch_ns_per_step')!) *
      1000,
  }),
};

/** The concurrent pointer chases view and the read-only API both read this one result. */
export const CONCURRENT_POINTER_CHASES_RESULT = buildTrainium3Result(parseTrainium3Dataset(data), {
  'whole-launch': THROUGHPUT,
});

export const CONCURRENT_POINTER_CHASES_PROVENANCE = huaweiProvenance(
  CONCURRENT_POINTER_CHASES_RESULT,
);

/** The Vector cores of the SKU, where the figure draws its reference line. */
export const POINTER_CHASE_VECTOR_CORES: number = data.extras.vector_cores.value;
