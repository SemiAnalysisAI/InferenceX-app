import { buildTrainium3Result, parseTrainium3Dataset } from '../../trainium3/dataset';
import { huaweiProvenance } from '../provenance';
import data from './data.json';

/** The GEMM view and the read-only API both read this one result. */
export const GEMM_RESULT = buildTrainium3Result(parseTrainium3Dataset(data));

export const GEMM_PROVENANCE = huaweiProvenance(GEMM_RESULT);
