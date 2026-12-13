import { buildTrainium3Result, parseTrainium3Dataset } from '../../trainium3/dataset';
import { huaweiProvenance } from '../provenance';
import data from './data.json';

/** The die sharing groups view and the read-only API both read this one result. */
export const DIE_SHARING_GROUPS_RESULT = buildTrainium3Result(parseTrainium3Dataset(data));

export const DIE_SHARING_GROUPS_PROVENANCE = huaweiProvenance(DIE_SHARING_GROUPS_RESULT);

/** The grid every die is drawn on: rows and columns of cells. */
export const DIE_SHARING_LAYOUT: { rows: number; columns: number } = data.extras.layout;
