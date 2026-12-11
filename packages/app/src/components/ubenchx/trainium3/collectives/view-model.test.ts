import { describe, expect, it } from 'bun:test';

import { trainium3Chart } from '../dataset';
import {
  COLLECTIVE_GENERATIONS,
  COLLECTIVE_SCALES,
  COLLECTIVES,
  COLLECTIVES_RESULT,
  type Collective,
} from './result';
import {
  COLLECTIVE_METRICS,
  COLLECTIVE_VARIANTS,
  collectiveRuns,
  collectiveVariants,
  collectivesCsvTable,
  collectivesSeries,
  missingRuns,
  runVariants,
  selectedRuns,
  sizesWithoutResult,
  type CollectivesSelection,
} from './view-model';

const MIB = 1024 * 1024;
const GIB = 1024 * MIB;

/** The page's default: all four scales on Trainium3, no variant. */
const DEFAULT: CollectivesSelection = {
  collective: 'all-reduce',
  scales: COLLECTIVE_SCALES,
  generations: ['trainium3'],
  variants: [],
};
const keys = (selection: CollectivesSelection) =>
  collectivesSeries(COLLECTIVES_RESULT, selection, 'bus_bandwidth_gbps').map((entry) => entry.key);
const missing = (selection: CollectivesSelection) =>
  missingRuns(COLLECTIVES_RESULT, selection).map((entry) => [entry.series, entry.status]);

/** The rows the read-only API serves as `charts[collective].series[series].rows`. */
const apiRows = (collective: Collective, series: string) =>
  trainium3Chart(COLLECTIVES_RESULT, collective).series.find(
    (candidate) => candidate.key === series,
  )!.rows;

/** The point each default series quotes in the legend, by series key. */
const best = (metric: (typeof COLLECTIVE_METRICS)[number]) =>
  Object.fromEntries(
    collectivesSeries(COLLECTIVES_RESULT, DEFAULT, metric).map((entry) => [entry.key, entry.best]),
  );

describe('Trainium3 collectives view model', () => {
  it('draws the four scales of Trainium3 by default, one line each', () => {
    for (const collective of ['all-reduce', 'all-gather', 'reduce-scatter'] as const) {
      const selection = { ...DEFAULT, collective };
      expect(keys(selection)).toEqual([
        'trainium3_chip',
        'trainium3_1n',
        'trainium3_2n_rack',
        'trainium3_4n',
      ]);
      expect(missing(selection)).toEqual([]);
    }
    // All-to-all failed at every size on four nodes, so that scale has no line.
    expect(keys({ ...DEFAULT, collective: 'all-to-all' })).toEqual([
      'trainium3_chip',
      'trainium3_1n',
      'trainium3_2n_rack',
    ]);
    expect(missing({ ...DEFAULT, collective: 'all-to-all' })).toEqual([['trainium3_4n', 'failed']]);
  });

  it('plots the API rows of a series, value for value, for every metric', () => {
    for (const collective of COLLECTIVES)
      for (const metric of COLLECTIVE_METRICS) {
        const selection: CollectivesSelection = {
          collective,
          scales: COLLECTIVE_SCALES,
          generations: COLLECTIVE_GENERATIONS,
          variants: COLLECTIVE_VARIANTS,
        };
        const drawn = collectivesSeries(COLLECTIVES_RESULT, selection, metric);
        // Everything switched on is every series of the collective's API chart, in its order.
        expect(drawn.map((entry) => entry.key)).toEqual(
          trainium3Chart(COLLECTIVES_RESULT, collective).series.map((series) => series.key),
        );
        for (const entry of drawn) {
          const rows = apiRows(collective, entry.key);
          expect(entry.points.map((point) => [point.x, point.y])).toEqual(
            rows.map((row) => [row.message_bytes as number, row[metric] as number]),
          );
          expect(entry.points.every((point) => point.seriesKey === entry.key)).toBe(true);
          expect(entry.points.map((point) => point.row)).toEqual([...rows]);
        }
      }
    const total = COLLECTIVES.flatMap((collective) =>
      collectivesSeries(
        COLLECTIVES_RESULT,
        {
          collective,
          scales: COLLECTIVE_SCALES,
          generations: COLLECTIVE_GENERATIONS,
          variants: COLLECTIVE_VARIANTS,
        },
        'time_us',
      ).flatMap((entry) => entry.points),
    );
    expect(total).toHaveLength(1072);
  });

  it('quotes the peak for a bandwidth and the lowest time for latency', () => {
    expect(best('bus_bandwidth_gbps')).toEqual({
      trainium3_chip: { value: 505.17903722180904, bytes: 64 * MIB },
      trainium3_1n: { value: 446.47687649601204, bytes: 4 * GIB },
      trainium3_2n_rack: { value: 444.95968276838545, bytes: GIB },
      trainium3_4n: { value: 423.9704242904581, bytes: GIB },
    });
    // Algorithm bandwidth peaks at the same size as bus bandwidth.
    expect(best('algorithm_bandwidth_gbps').trainium3_chip).toEqual({
      value: 336.78602481453936,
      bytes: 64 * MIB,
    });
    expect(best('time_us')).toEqual({
      trainium3_chip: { value: 3.96, bytes: 16 },
      trainium3_1n: { value: 7.14, bytes: 32 },
      trainium3_2n_rack: { value: 13.83, bytes: 32 },
      trainium3_4n: { value: 22.81, bytes: 8 },
    });
    for (const metric of COLLECTIVE_METRICS)
      for (const entry of collectivesSeries(COLLECTIVES_RESULT, DEFAULT, metric)) {
        const values = entry.points.map((point) => point.y);
        expect(entry.best.value).toBe(
          metric === 'time_us' ? Math.min(...values) : Math.max(...values),
        );
      }
  });

  it('narrows to the checked scales and keeps the legend order', () => {
    expect(keys({ ...DEFAULT, scales: ['chip'] })).toEqual(['trainium3_chip']);
    expect(keys({ ...DEFAULT, scales: ['server', 'node'] })).toEqual([
      'trainium3_1n',
      'trainium3_4n',
    ]);
    // One chip with its SBUF run: the earlier intra-chip comparison.
    expect(keys({ ...DEFAULT, scales: ['chip'], variants: ['sbuf'] })).toEqual([
      'trainium3_chip',
      'trainium3_chip_sbuf',
    ]);
    // SBUF runs exist on one chip and on one node only.
    expect(keys({ ...DEFAULT, scales: ['rack', 'server'], variants: ['sbuf'] })).toEqual([
      'trainium3_2n_rack',
      'trainium3_4n',
    ]);
    expect(keys({ ...DEFAULT, variants: ['sbuf'] })).toEqual([
      'trainium3_chip',
      'trainium3_chip_sbuf',
      'trainium3_1n',
      'trainium3_1n_sbuf',
      'trainium3_2n_rack',
      'trainium3_4n',
    ]);
  });

  it('adds the cross-rack paths to the rack scale: the earlier two-node comparison', () => {
    const selection: CollectivesSelection = { ...DEFAULT, scales: ['rack'], variants: ['paths'] };
    expect(keys(selection)).toEqual([
      'trainium3_2n_rack',
      'trainium3_2n_cable',
      'trainium3_2n_efa',
    ]);
    expect(missing(selection)).toEqual([]);
    // The paths belong to the rack scale: without it they are not drawn.
    expect(keys({ ...DEFAULT, scales: ['node', 'server'], variants: ['paths'] })).toEqual([
      'trainium3_1n',
      'trainium3_4n',
    ]);
    // All-to-all in one replica group failed on both cross-rack paths.
    const allToAll: CollectivesSelection = { ...selection, collective: 'all-to-all' };
    expect(keys(allToAll)).toEqual(['trainium3_2n_rack']);
    expect(missing(allToAll)).toEqual([
      ['trainium3_2n_cable', 'failed'],
      ['trainium3_2n_efa', 'failed'],
    ]);
    // With one rank per node as well, the rack and the EFA path have a line.
    const grouped: CollectivesSelection = { ...allToAll, variants: ['paths', 'groups'] };
    expect(keys(grouped)).toEqual([
      'trainium3_2n_rack',
      'trainium3_2n_rack_g2',
      'trainium3_2n_efa_g2',
    ]);
    expect(missing(grouped)).toEqual([
      ['trainium3_2n_cable', 'failed'],
      ['trainium3_2n_cable_g2', 'failed'],
      ['trainium3_2n_efa', 'failed'],
    ]);
    expect(
      missing({ ...DEFAULT, collective: 'all-to-all', scales: ['server'], variants: ['groups'] }),
    ).toEqual([
      ['trainium3_4n', 'failed'],
      ['trainium3_4n_g4', 'failed'],
    ]);
  });

  it('pairs Trainium3 with Trainium3n and reports what Trainium3n lacks', () => {
    const both: CollectivesSelection = { ...DEFAULT, generations: COLLECTIVE_GENERATIONS };
    expect(keys(both)).toEqual([
      'trainium3_chip',
      'trainium3_1n',
      'trainium3n_1n',
      'trainium3_2n_rack',
      'trainium3n_2n_rack',
      'trainium3_4n',
      'trainium3n_4n',
    ]);
    expect(missing(both)).toEqual([['trainium3n_chip', 'not_run']]);
    expect(keys({ ...DEFAULT, generations: ['trainium3n'] })).toEqual([
      'trainium3n_1n',
      'trainium3n_2n_rack',
      'trainium3n_4n',
    ]);
    // Trainium3n at chip scale alone has nothing to draw.
    const empty: CollectivesSelection = {
      ...DEFAULT,
      generations: ['trainium3n'],
      scales: ['chip'],
    };
    expect(keys(empty)).toEqual([]);
    expect(missing(empty)).toEqual([['trainium3n_chip', 'not_run']]);
    expect(collectivesCsvTable(COLLECTIVES_RESULT, empty).rows).toEqual([]);
    expect(missing({ ...both, variants: ['sbuf', 'paths'] })).toEqual([
      ['trainium3n_chip', 'not_run'],
      ['trainium3n_chip_sbuf', 'not_run'],
      ['trainium3n_2n_cable', 'not_run'],
      ['trainium3n_2n_efa', 'not_run'],
    ]);
    expect(
      keys({
        collective: 'all-to-all',
        scales: COLLECTIVE_SCALES,
        generations: ['trainium3n'],
        variants: [],
      }),
    ).toEqual(['trainium3n_1n', 'trainium3n_2n_rack']);
  });

  it('offers a variant only for a collective that has such a run', () => {
    expect(collectiveVariants(COLLECTIVES_RESULT, 'all-reduce')).toEqual(['sbuf', 'paths']);
    expect(collectiveVariants(COLLECTIVES_RESULT, 'all-gather')).toEqual(['sbuf', 'paths']);
    expect(collectiveVariants(COLLECTIVES_RESULT, 'reduce-scatter')).toEqual(['sbuf', 'paths']);
    expect(collectiveVariants(COLLECTIVES_RESULT, 'all-to-all')).toEqual([
      'sbuf',
      'paths',
      'groups',
    ]);
    const runs = collectiveRuns(COLLECTIVES_RESULT);
    expect(runs).toHaveLength(72);
    const variantsOf = (series: string) =>
      runVariants(runs.find((run) => run.collective === 'all-to-all' && run.series === series)!);
    expect(variantsOf('trainium3_chip')).toEqual([]);
    expect(variantsOf('trainium3_chip_sbuf')).toEqual(['sbuf']);
    expect(variantsOf('trainium3_2n_efa')).toEqual(['paths']);
    expect(variantsOf('trainium3_2n_rack_g2')).toEqual(['groups']);
    expect(variantsOf('trainium3_2n_efa_g2')).toEqual(['paths', 'groups']);
    // Every run of the result is reachable: the union over all selections is all 72.
    const reachable = COLLECTIVES.flatMap((collective) =>
      selectedRuns(COLLECTIVES_RESULT, {
        collective,
        scales: COLLECTIVE_SCALES,
        generations: COLLECTIVE_GENERATIONS,
        variants: COLLECTIVE_VARIANTS,
      }),
    );
    expect(reachable).toHaveLength(72);
  });

  it('knows the requested sizes a partial run left without a result', () => {
    const runs = collectiveRuns(COLLECTIVES_RESULT);
    const find = (collective: string, series: string) =>
      runs.find((run) => run.collective === collective && run.series === series)!;
    expect(
      sizesWithoutResult(COLLECTIVES_RESULT, find('all-reduce', 'trainium3_chip_sbuf')),
    ).toEqual([24 * MIB]);
    expect(
      sizesWithoutResult(COLLECTIVES_RESULT, find('all-to-all', 'trainium3_2n_efa_g2')),
    ).toEqual([4 * GIB]);
    expect(sizesWithoutResult(COLLECTIVES_RESULT, find('all-reduce', 'trainium3_chip'))).toEqual(
      [],
    );
    expect(sizesWithoutResult(COLLECTIVES_RESULT, find('all-to-all', 'trainium3_4n'))).toHaveLength(
      24,
    );
  });

  it('exports the drawn series to CSV, one line per point', () => {
    const table = collectivesCsvTable(COLLECTIVES_RESULT, DEFAULT);
    expect(table.rows).toHaveLength(32 + 30 + 30 + 30);
    const column = (name: string) => table.headers.indexOf(name);
    for (const name of [
      'message_bytes',
      'bus_bandwidth_gbps',
      'algorithm_bandwidth_gbps',
      'time_us',
      'algorithm',
      'source_file',
      'run_date',
    ])
      expect(column(name)).toBeGreaterThanOrEqual(0);
    const peak = table.rows.find(
      (row) => row.includes('trainium3_chip') && row[column('message_bytes')] === 64 * MIB,
    )!;
    expect(peak[column('bus_bandwidth_gbps')]).toBe(505.17903722180904);
    expect(peak[column('algorithm')]).toBe('Mesh');
    const chipOnly = collectivesCsvTable(COLLECTIVES_RESULT, {
      ...DEFAULT,
      scales: ['chip'],
      variants: ['sbuf'],
    });
    expect(chipOnly.rows).toHaveLength(32 + 18);
  });
});
