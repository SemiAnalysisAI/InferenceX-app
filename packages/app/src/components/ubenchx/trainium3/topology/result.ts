import {
  buildTrainium3Result,
  parseTrainium3Dataset,
  trainium3Number,
  type Trainium3Derivation,
  type Trainium3Result,
  type Trainium3Row,
} from '../dataset';
import data from './data.json';

/** The configured NeuronCore clock: upstream converts every time with cycles = nanoseconds x 1.2. */
const CLOCK_GHZ = data.extras.clock_ghz;

/** The measured time behind a cycle count, undoing upstream's unit conversion. */
const latencyNs = (row: Trainium3Row) => ({
  latency_ns: trainium3Number(row, 'latency_cycles')! / CLOCK_GHZ,
});

const DERIVATIONS: Record<string, Trainium3Derivation> = {
  'core-pairs': {
    metrics: [{ key: 'latency_ns', unit: 'ns' }],
    row: latencyNs,
  },
  'chip-pairs': {
    metrics: [
      { key: 'latency_ns', unit: 'ns' },
      { key: 'budget_share_pct', unit: '%' },
    ],
    row: (row) => {
      const budget = trainium3Number(row, 'budget_gbps');
      return {
        ...latencyNs(row),
        // Measured rate as a share of the link's design budget; null where no budget exists.
        budget_share_pct:
          budget === null ? null : (trainium3Number(row, 'bandwidth_gbps')! / budget) * 100,
      };
    },
  },
};

const measured = buildTrainium3Result(parseTrainium3Dataset(data), DERIVATIONS);

/**
 * The topology view and the read-only API both read this one result. A table has no chart
 * derivation, so the class table gets its nanoseconds here, by the same conversion.
 */
export const TOPOLOGY_RESULT: Trainium3Result = {
  ...measured,
  tables: measured.tables!.map((table) =>
    table.id === 'classes'
      ? { ...table, rows: table.rows.map((row) => ({ ...row, ...latencyNs(row) })) }
      : table,
  ),
};
