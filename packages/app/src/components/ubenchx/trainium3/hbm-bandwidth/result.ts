import {
  buildTrainium3Result,
  parseTrainium3Dataset,
  trainium3Number,
  type Trainium3Derivation,
} from '../dataset';
import data from './data.json';

const CORE_COLUMNS = Array.from({ length: 8 }, (_, core) => `core_${core}_gbps`);

/** Memory bandwidth utilization: bandwidth as a percentage of the chart's reference value (Amazon's chip figure, or one eighth of it). */
const referenceShare: Trainium3Derivation['row'] = (row, _series, chart) => ({
  mbu_pct: (trainium3Number(row, 'bandwidth_gbps')! / chart.references[0].value) * 100,
});

const DERIVATIONS: Record<string, Trainium3Derivation> = {
  'one-neuroncore': {
    metrics: [{ key: 'mbu_pct', unit: '%' }],
    row: referenceShare,
  },
  'full-chip': {
    metrics: [{ key: 'mbu_pct', unit: '%' }],
    row: (row, series, chart) => {
      const perCore = CORE_COLUMNS.map((column) => trainium3Number(row, column)!);
      const mean = trainium3Number(row, 'bandwidth_gbps')! / trainium3Number(row, 'cores')!;
      return {
        ...referenceShare(row, series, chart),
        per_neuroncore_gbps: mean,
        slowest_neuroncore_gbps: Math.min(...perCore),
        fastest_neuroncore_gbps: Math.max(...perCore),
        // How far the mean NeuronCore falls when all eight run, against one running alone.
        change_from_alone_pct: (mean / trainium3Number(row, 'alone_gbps')! - 1) * 100,
      };
    },
  },
};

/** The HBM bandwidth view and the read-only API both read this one result. */
export const HBM_BANDWIDTH_RESULT = buildTrainium3Result(parseTrainium3Dataset(data), DERIVATIONS);
