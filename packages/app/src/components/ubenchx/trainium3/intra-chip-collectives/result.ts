import {
  buildTrainium3Result,
  parseTrainium3Dataset,
  trainium3Number,
  type Trainium3Derivation,
} from '../dataset';
import data from './data.json';

const dataset = parseTrainium3Dataset(data);

const fileName = (path: string) => path.slice(path.lastIndexOf('/') + 1);

const DERIVATIONS: Record<string, Trainium3Derivation> = {
  'one-chip': {
    metrics: [],
    // The result file a point was read from, by name; the data file keeps its position in `sources`.
    row: (row) => ({
      source_file: fileName(dataset.sources[trainium3Number(row, 'source_index')!].path),
    }),
  },
};

/** The intra-chip collectives view and the read-only API both read this one result. */
export const INTRA_CHIP_COLLECTIVES_RESULT = buildTrainium3Result(dataset, DERIVATIONS);
