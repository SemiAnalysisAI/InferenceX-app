import { buildTrainium3Result, parseTrainium3Dataset } from '../../trainium3/dataset';
import { BLACKWELL_LATENCY_DERIVATION } from '../load';
import data from './data.json';

/** The TMA view and the read-only API both read this one result. */
export const TMA_RESULT = buildTrainium3Result(parseTrainium3Dataset(data), {
  latency: BLACKWELL_LATENCY_DERIVATION,
});
