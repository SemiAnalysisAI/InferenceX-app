import { buildTrainium3Result, parseTrainium3Dataset } from '../../trainium3/dataset';
import { BLACKWELL_LATENCY_DERIVATION } from '../load';
import data from './data.json';

/** The asynchronous copy view and the read-only API both read this one result. */
export const ASYNC_COPY_RESULT = buildTrainium3Result(parseTrainium3Dataset(data), {
  'mha-latency': BLACKWELL_LATENCY_DERIVATION,
  'mla-latency': BLACKWELL_LATENCY_DERIVATION,
});
