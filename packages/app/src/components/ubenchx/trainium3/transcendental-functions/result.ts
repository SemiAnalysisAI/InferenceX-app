import {
  buildTrainium3Result,
  parseTrainium3Dataset,
  trainium3Chart,
  trainium3Number,
  trainium3Table,
  type Trainium3Chart,
  type Trainium3Derivation,
  type Trainium3Result,
  type Trainium3Row,
} from '../dataset';
import data from './data.json';

const dataset = parseTrainium3Dataset(data);

const CHART_IDS = ['softmax-fp32', 'softmax-bf16', 'activations'] as const;
const FITS_TABLE = 'linear-fits';
const AGREEMENT_TABLE = 'activation-agreement';

/** Upstream's linear model of every curve, read from the data file's `linear-fits` table. */
const fitParameters = (() => {
  const table = dataset.tables?.find((candidate) => candidate.id === FITS_TABLE);
  if (!table) throw new Error(`Trainium3 dataset ${dataset.test} has no ${FITS_TABLE} table`);
  const cell = (cells: (typeof table.rows)[number], column: string) =>
    cells[table.columns.indexOf(column)];
  return new Map(
    table.rows.map((cells) => [
      `${cell(cells, 'chart')}/${cell(cells, 'series')}`,
      {
        overhead: cell(cells, 'overhead_cycles') as number,
        slope: cell(cells, 'slope_cycles_per_element') as number,
        minFdim: cell(cells, 'fit_min_fdim') as number,
      },
    ]),
  );
})();

const derivation: Trainium3Derivation = {
  metrics: [{ key: 'datapath_utilization_pct', unit: '%' }],
  row: (row, series, chart) => {
    const fit = fitParameters.get(`${chart.id}/${series.key}`);
    if (!fit) throw new Error(`No linear fit for ${chart.id}/${series.key}`);
    const fdim = trainium3Number(row, 'fdim')!;
    const throughput = trainium3Number(row, 'throughput_elements_per_cycle')!;
    const fitted = fit.overhead + fit.slope * fdim;
    return {
      // Data-path utilization: throughput against the modelled data-path width of this series'
      // engine and input precision.
      datapath_utilization_pct:
        (throughput / trainium3Number(row, 'datapath_width_elements_per_cycle')!) * 100,
      // Per partition (lane): the unit of the upstream CSV and report tables.
      lane_elements_per_cycle: throughput / trainium3Number(row, 'partitions')!,
      // The model's interval at this fdim, and how far the measurement sits above it.
      fit_interval_cycles: fitted,
      fit_residual_cycles: trainium3Number(row, 'interval_cycles')! - fitted,
      // Below the sizes the fit was made over, the model line is an extrapolation.
      fit_extrapolated: fdim < fit.minFdim,
    };
  },
};

const built = buildTrainium3Result(
  dataset,
  Object.fromEntries(CHART_IDS.map((id) => [id, derivation])),
);

const mean = (values: readonly number[]) =>
  values.reduce((sum, value) => sum + value, 0) / values.length;

/**
 * The six activation functions as one curve. Upstream draws them that way: it checks that the six
 * agree within 0.1% and plots the mean of their medians at each fdim (plot_act.py:30-33). The
 * interval is averaged the same way, and the spread over the six stays on every row.
 */
function activationMeanChart(activations: Trainium3Chart): Trainium3Chart {
  const [first] = activations.series;
  const shared = (key: string) => {
    const values = new Set(activations.series.map((series) => series.dimensions[key]));
    if (values.size !== 1) throw new Error(`The activation functions do not share one ${key}`);
    return first.dimensions[key];
  };
  const dimensions = {
    function: 'activation_mean',
    engine: shared('engine'),
    input_dtype: shared('input_dtype'),
    instance: shared('instance'),
    run_date: shared('run_date'),
  };
  return {
    id: 'activations-mean',
    x: activations.x,
    metrics: [
      { key: 'throughput_elements_per_cycle', unit: 'elements/cycle', derived: true },
      { key: 'interval_cycles', unit: 'cycles', derived: true },
      { key: 'datapath_utilization_pct', unit: '%', derived: true },
    ],
    dimensions: Object.entries(dimensions).map(([key, value]) => ({ key, values: [value] })),
    references: activations.references,
    series: [
      {
        key: 'act_mean',
        dimensions,
        rows: first.rows.map((row, index) => {
          const rows = activations.series.map((series) => series.rows[index]);
          const column = (key: string) => rows.map((entry) => trainium3Number(entry, key)!);
          // What every function has in common at this fdim: the tile and the model width.
          const same = (key: string) => {
            const values = new Set(column(key));
            if (values.size !== 1)
              throw new Error(`The activation functions differ in ${key} at fdim ${row.fdim}`);
            return column(key)[0];
          };
          const throughput = mean(column('throughput_elements_per_cycle'));
          const width = same('datapath_width_elements_per_cycle');
          return {
            fdim: same('fdim'),
            functions: rows.length,
            partitions: same('partitions'),
            tile_elements: same('tile_elements'),
            input_bytes: same('input_bytes'),
            interval_ns: mean(column('interval_ns')),
            interval_cycles: mean(column('interval_cycles')),
            interval_lowest_cycles: Math.min(...column('interval_cycles')),
            interval_highest_cycles: Math.max(...column('interval_cycles')),
            throughput_elements_per_cycle: throughput,
            throughput_lowest_elements_per_cycle: Math.min(
              ...column('throughput_elements_per_cycle'),
            ),
            throughput_highest_elements_per_cycle: Math.max(
              ...column('throughput_elements_per_cycle'),
            ),
            datapath_width_elements_per_cycle: width,
            datapath_utilization_pct: (throughput / width) * 100,
            lane_elements_per_cycle: throughput / same('partitions'),
            input_gbps: mean(column('input_gbps')),
            clock_ghz: same('clock_ghz'),
            executions: same('executions'),
          };
        }),
      },
    ],
  };
}

/**
 * The transcendental-functions view and the read-only API both read this one result: the three
 * measured charts, and the six activation functions as the one mean curve the page draws.
 */
export const TRANSCENDENTAL_FUNCTIONS_RESULT: Trainium3Result = {
  ...built,
  charts: [...built.charts, activationMeanChart(trainium3Chart(built, 'activations'))],
};

/** The linear-fit row of one series of one chart; throws for an unknown pair. */
export function transcendentalFit(chartId: string, seriesKey: string): Trainium3Row {
  const row = trainium3Table(TRANSCENDENTAL_FUNCTIONS_RESULT, FITS_TABLE).rows.find(
    (candidate) => candidate.chart === chartId && candidate.series === seriesKey,
  );
  if (!row) throw new Error(`No linear fit for ${chartId}/${seriesKey}`);
  return row;
}

/** How closely the six activation functions agree at one fdim; throws for an unmeasured fdim. */
export function activationAgreement(fdim: number): Trainium3Row {
  const row = trainium3Table(TRANSCENDENTAL_FUNCTIONS_RESULT, AGREEMENT_TABLE).rows.find(
    (candidate) => candidate.fdim === fdim,
  );
  if (!row) throw new Error(`No activation agreement at fdim ${fdim}`);
  return row;
}
