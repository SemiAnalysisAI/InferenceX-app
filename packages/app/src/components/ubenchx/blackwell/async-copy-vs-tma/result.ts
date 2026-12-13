import { buildTrainium3Result, parseTrainium3Dataset } from '../../trainium3/dataset';
import { BLACKWELL_LATENCY_DERIVATION, BLACKWELL_THROUGHPUT_DERIVATION } from '../load';
import data from './data.json';

/** The async copy vs. TMA view and the read-only API both read this one result. */
export const ASYNC_COPY_VS_TMA_RESULT = buildTrainium3Result(parseTrainium3Dataset(data), {
  throughput: BLACKWELL_THROUGHPUT_DERIVATION,
  latency: BLACKWELL_LATENCY_DERIVATION,
});
