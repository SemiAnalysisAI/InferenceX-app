import { buildTrainium3Result, parseTrainium3Dataset } from '../../trainium3/dataset';
import data from './data.json';

/** The TMA multicast view and the read-only API both read this one result. */
export const TMA_MULTICAST_RESULT = buildTrainium3Result(parseTrainium3Dataset(data));
