import {
  buildTrainium3Result,
  parseTrainium3Dataset,
  trainium3Number,
  type Trainium3Derivation,
} from '../../trainium3/dataset';
import { blackwellCyclesToNs } from '../units';
import data from './data.json';

/** Memory bandwidth utilization: throughput as a percentage of the chart's HBM reference. */
const THROUGHPUT: Trainium3Derivation = {
  metrics: [{ key: 'mbu_pct', unit: '%' }],
  row: (row, _series, chart) => ({
    mbu_pct: (trainium3Number(row, 'throughput_tbps')! / chart.references[0].value) * 100,
  }),
};

/** The three latency columns in nanoseconds, at the fixed SM clock. */
const LATENCY: Trainium3Derivation = {
  metrics: [{ key: 'latency_ns', unit: 'ns' }],
  row: (row) => ({
    latency_ns: blackwellCyclesToNs(trainium3Number(row, 'latency_cycles')!),
    latency_min_ns: blackwellCyclesToNs(trainium3Number(row, 'latency_min_cycles')!),
    latency_max_ns: blackwellCyclesToNs(trainium3Number(row, 'latency_max_cycles')!),
  }),
};

/** The async copy view and the read-only API both read this one result. */
export const ASYNC_COPY_RESULT = buildTrainium3Result(parseTrainium3Dataset(data), {
  'mha-throughput': THROUGHPUT,
  'mla-throughput': THROUGHPUT,
  latency: LATENCY,
});
