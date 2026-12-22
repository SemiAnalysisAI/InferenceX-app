import { buildTrainium3Result, parseTrainium3Dataset } from '../../trainium3/dataset';
import { huaweiProvenance } from '../provenance';
import data from './data.json';

/** The AICPU vs host CPU view and the read-only API both read this one result. */
export const AICPU_OFFLOAD_RESULT = buildTrainium3Result(parseTrainium3Dataset(data));

export const AICPU_OFFLOAD_PROVENANCE = huaweiProvenance(AICPU_OFFLOAD_RESULT);
