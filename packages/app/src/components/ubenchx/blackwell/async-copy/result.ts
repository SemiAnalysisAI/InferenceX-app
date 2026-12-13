import { buildTrainium3Result, parseTrainium3Dataset } from '../../trainium3/dataset';
import { BLACKWELL_LATENCY_DERIVATION, BLACKWELL_THROUGHPUT_DERIVATION } from '../load';
import data from './data.json';

/** The async copy view and the read-only API both read this one result. */
export const ASYNC_COPY_RESULT = buildTrainium3Result(parseTrainium3Dataset(data), {
  'mha-throughput': BLACKWELL_THROUGHPUT_DERIVATION,
  'mla-throughput': BLACKWELL_THROUGHPUT_DERIVATION,
  latency: BLACKWELL_LATENCY_DERIVATION,
});
