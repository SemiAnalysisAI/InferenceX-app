import { describe, expect, it } from 'bun:test';

import { trainium3Chart } from '../dataset';
import { COLLECTIVE_GENERATIONS, COLLECTIVES, COLLECTIVES_RESULT, type Collective } from './result';
import {
  COLLECTIVE_COMPARISONS,
  COLLECTIVE_METRICS,
  collectiveComparison,
  collectiveComparisons,
  collectiveRuns,
  collectivesCsvTable,
  collectivesSeries,
  drawnRuns,
  selectedRuns,
  sizesWithoutResult,
  sweepKey,
  type CollectivesSelection,
} from './view-model';

const MIB = 1024 * 1024;
const GIB = 1024 * MIB;

/** The page's default: all-gather by world size on Trainium3. */
const DEFAULT: CollectivesSelection = {
  collective: 'all-gather',
  comparison: 'world-size',
  generations: ['trainium3'],
};
const TWO_NODES: CollectivesSelection = { ...DEFAULT, comparison: 'two-node-connection' };
const keys = (selection: CollectivesSelection) =>
  collectivesSeries(COLLECTIVES_RESULT, selection, 'bus_bandwidth_gbps').map((entry) => entry.key);
/** The sweeps a selection asks for that have no result: every size failed, or it was not run. */
const missing = (selection: CollectivesSelection) =>
  selectedRuns(COLLECTIVES_RESULT, selection)
    .filter((entry) => entry.sizes_passed === 0)
    .map((entry) => [entry.series, entry.status]);
/** The sweeps that have a result and are not drawn, because the other switch tray has none. */
const leftOut = (selection: CollectivesSelection) => {
  const shown = new Set(drawnRuns(COLLECTIVES_RESULT, selection).map((entry) => entry.series));
  return selectedRuns(COLLECTIVES_RESULT, selection)
    .filter((entry) => entry.sizes_passed > 0 && !shown.has(entry.series))
    .map((entry) => entry.series);
};
/** One switch tray alone, then both: every choice the Switch tray control offers. */
const TRAY_CHOICES = [['trainium3'], ['trainium3n'], COLLECTIVE_GENERATIONS] as const;

/** The rows the read-only API serves as `charts[collective].series[series].rows`. */
const apiRows = (collective: Collective, series: string) =>
  trainium3Chart(COLLECTIVES_RESULT, collective).series.find(
    (candidate) => candidate.key === series,
  )!.rows;

describe('Trainium3 collectives view model', () => {
  it('offers bus bandwidth and latency, and two comparisons', () => {
    expect([...COLLECTIVE_METRICS]).toEqual(['bus_bandwidth_gbps', 'time_us']);
    expect([...COLLECTIVE_COMPARISONS]).toEqual(['world-size', 'two-node-connection']);
    // All-gather leads the selector, as it leads the charts of the API.
    expect(COLLECTIVES[0]).toBe('all-gather');
    expect(COLLECTIVES_RESULT.charts.map((chart) => chart.id)).toEqual([...COLLECTIVES]);
  });

  it('draws the world sizes of Trainium3 by default, the intra-LNC exchange first', () => {
    expect(keys(DEFAULT)).toEqual([
      'trainium3_lnc_sbuf',
      'trainium3_chip',
      'trainium3_1n',
      'trainium3_2n_rack',
      'trainium3_4n',
    ]);
    expect(missing(DEFAULT)).toEqual([]);
    // The intra-LNC exchange is an all-gather; the other collectives start at one chip.
    for (const collective of ['all-reduce', 'reduce-scatter'] as const) {
      const selection = { ...DEFAULT, collective };
      expect(keys(selection)).toEqual([
        'trainium3_chip',
        'trainium3_1n',
        'trainium3_2n_rack',
        'trainium3_4n',
      ]);
      expect(missing(selection)).toEqual([]);
    }
    // All-to-all failed at every size on four nodes, so that world size has no line.
    expect(keys({ ...DEFAULT, collective: 'all-to-all' })).toEqual([
      'trainium3_chip',
      'trainium3_1n',
      'trainium3_2n_rack',
    ]);
    expect(missing({ ...DEFAULT, collective: 'all-to-all' })).toEqual([['trainium3_4n', 'failed']]);
  });

  it('draws one line per world size: one replica group, and HBM buffers from one chip up', () => {
    for (const collective of COLLECTIVES) {
      const runs = selectedRuns(COLLECTIVES_RESULT, {
        collective,
        comparison: 'world-size',
        generations: COLLECTIVE_GENERATIONS,
      });
      for (const run of runs) {
        expect(run.replica_groups).toBe('one_group');
        expect(run.buffer).toBe(run.configuration === 'lnc' ? 'sbuf' : 'hbm');
        expect(['lnc', 'chip', '1n', '2n_rack', '4n']).toContain(run.configuration);
      }
      // One sweep per world size and generation, so a rank count names a line.
      const identities = runs.map((run) => `${run.generation}/${run.ranks}`);
      expect(new Set(identities).size).toBe(identities.length);
    }
  });

  it('compares the connections of the two-node job', () => {
    for (const collective of ['all-gather', 'all-reduce', 'reduce-scatter'] as const) {
      const selection = { ...TWO_NODES, collective };
      expect(keys(selection)).toEqual([
        'trainium3_2n_rack',
        'trainium3_2n_cable',
        'trainium3_2n_efa',
      ]);
      expect(missing(selection)).toEqual([]);
    }
    for (const collective of COLLECTIVES)
      for (const run of selectedRuns(COLLECTIVES_RESULT, {
        collective,
        comparison: 'two-node-connection',
        generations: COLLECTIVE_GENERATIONS,
      })) {
        expect([run.nodes, run.ranks, run.buffer]).toEqual([2, 128, 'hbm']);
        expect(['2n_rack', '2n_cable', '2n_efa']).toContain(run.configuration);
      }
    // All-to-all in one replica group failed across racks. With one rank per node it ran inside
    // a rack and over EFA, and both groupings are drawn.
    const allToAll: CollectivesSelection = { ...TWO_NODES, collective: 'all-to-all' };
    expect(keys(allToAll)).toEqual([
      'trainium3_2n_rack',
      'trainium3_2n_rack_g2',
      'trainium3_2n_efa_g2',
    ]);
    expect(missing(allToAll)).toEqual([
      ['trainium3_2n_cable', 'failed'],
      ['trainium3_2n_cable_g2', 'failed'],
      ['trainium3_2n_efa', 'failed'],
    ]);
  });

  it('draws one switch tray alone with every job it ran, and says what Trainium3n lacks', () => {
    expect(keys({ ...DEFAULT, generations: ['trainium3n'] })).toEqual([
      'trainium3n_1n',
      'trainium3n_2n_rack',
      'trainium3n_4n',
    ]);
    expect(missing({ ...DEFAULT, generations: ['trainium3n'] })).toEqual([
      ['trainium3n_lnc_sbuf', 'not_run'],
      ['trainium3n_chip', 'not_run'],
    ]);
    expect(missing({ ...DEFAULT, collective: 'all-reduce', generations: ['trainium3n'] })).toEqual([
      ['trainium3n_chip', 'not_run'],
    ]);
    // Trainium3n has the two-node job inside one rack only.
    expect(keys({ ...TWO_NODES, generations: ['trainium3n'] })).toEqual(['trainium3n_2n_rack']);
    expect(missing({ ...TWO_NODES, generations: ['trainium3n'] })).toEqual([
      ['trainium3n_2n_cable', 'not_run'],
      ['trainium3n_2n_efa', 'not_run'],
    ]);
    expect(
      missing({ ...TWO_NODES, collective: 'all-to-all', generations: ['trainium3n'] }),
    ).toEqual([
      ['trainium3n_2n_rack_g2', 'not_run'],
      ['trainium3n_2n_cable', 'not_run'],
      ['trainium3n_2n_cable_g2', 'not_run'],
      ['trainium3n_2n_efa', 'not_run'],
      ['trainium3n_2n_efa_g2', 'not_run'],
    ]);
    // One tray never leaves a measured job out.
    for (const collective of COLLECTIVES)
      for (const comparison of COLLECTIVE_COMPARISONS)
        for (const generation of COLLECTIVE_GENERATIONS)
          expect(leftOut({ collective, comparison, generations: [generation] })).toEqual([]);
  });

  it('draws both switch trays with the jobs both ran, and names the lines it leaves out', () => {
    const both: CollectivesSelection = { ...DEFAULT, generations: COLLECTIVE_GENERATIONS };
    // Trainium3n has no run inside one logical NeuronCore or on one chip.
    expect(keys(both)).toEqual([
      'trainium3_1n',
      'trainium3n_1n',
      'trainium3_2n_rack',
      'trainium3n_2n_rack',
      'trainium3_4n',
      'trainium3n_4n',
    ]);
    expect(leftOut(both)).toEqual(['trainium3_lnc_sbuf', 'trainium3_chip']);
    expect(missing(both)).toEqual([
      ['trainium3n_lnc_sbuf', 'not_run'],
      ['trainium3n_chip', 'not_run'],
    ]);
    for (const collective of ['all-reduce', 'reduce-scatter'] as const) {
      expect(keys({ ...both, collective })).toEqual([
        'trainium3_1n',
        'trainium3n_1n',
        'trainium3_2n_rack',
        'trainium3n_2n_rack',
        'trainium3_4n',
        'trainium3n_4n',
      ]);
      expect(leftOut({ ...both, collective })).toEqual(['trainium3_chip']);
    }
    // All-to-all on four nodes failed on Trainium3 and was not run on Trainium3n.
    const allToAll: CollectivesSelection = { ...both, collective: 'all-to-all' };
    expect(keys(allToAll)).toEqual([
      'trainium3_1n',
      'trainium3n_1n',
      'trainium3_2n_rack',
      'trainium3n_2n_rack',
    ]);
    expect(leftOut(allToAll)).toEqual(['trainium3_chip']);
    expect(missing(allToAll)).toEqual([
      ['trainium3n_chip', 'not_run'],
      ['trainium3_4n', 'failed'],
      ['trainium3n_4n', 'not_run'],
    ]);
    // Every drawn job has one line per tray, and the two lines are the same job.
    for (const collective of COLLECTIVES)
      for (const comparison of COLLECTIVE_COMPARISONS) {
        const drawn = drawnRuns(COLLECTIVES_RESULT, {
          collective,
          comparison,
          generations: COLLECTIVE_GENERATIONS,
        });
        for (const generation of COLLECTIVE_GENERATIONS)
          expect(
            drawn.filter((run) => run.generation === generation).map((run) => sweepKey(run)),
          ).toEqual([...new Set(drawn.map((run) => sweepKey(run)))]);
        expect(drawn.every((run) => run.sizes_passed > 0)).toBe(true);
      }
  });

  it('offers with both switch trays only a comparison that has two jobs on both', () => {
    for (const collective of COLLECTIVES) {
      for (const generation of COLLECTIVE_GENERATIONS)
        expect(collectiveComparisons(COLLECTIVES_RESULT, collective, [generation])).toEqual([
          ...COLLECTIVE_COMPARISONS,
        ]);
      // Between two nodes Trainium3n ran the same-rack job alone: nothing to compare.
      expect(collectiveComparisons(COLLECTIVES_RESULT, collective, COLLECTIVE_GENERATIONS)).toEqual(
        ['world-size'],
      );
      expect(
        keys({
          collective,
          comparison: 'two-node-connection',
          generations: COLLECTIVE_GENERATIONS,
        }),
      ).toEqual(['trainium3_2n_rack', 'trainium3n_2n_rack']);
      // The reader's choice is drawn where it is offered and gives way to World size where not.
      expect(
        collectiveComparison(
          COLLECTIVES_RESULT,
          collective,
          COLLECTIVE_GENERATIONS,
          'two-node-connection',
        ),
      ).toBe('world-size');
      expect(
        collectiveComparison(COLLECTIVES_RESULT, collective, ['trainium3n'], 'two-node-connection'),
      ).toBe('two-node-connection');
      expect(
        collectiveComparison(COLLECTIVES_RESULT, collective, COLLECTIVE_GENERATIONS, 'world-size'),
      ).toBe('world-size');
    }
  });

  it('has a line for every choice of the controls, so the page needs no empty state', () => {
    for (const collective of COLLECTIVES)
      for (const generations of TRAY_CHOICES) {
        const offered = collectiveComparisons(COLLECTIVES_RESULT, collective, generations);
        expect(offered.length).toBeGreaterThan(0);
        for (const comparison of offered)
          expect(keys({ collective, comparison, generations }).length).toBeGreaterThan(0);
      }
  });

  it('plots the API rows of a series, value for value, for both metrics', () => {
    const drawnKeys = new Set<string>();
    const states = COLLECTIVES.flatMap((collective) =>
      COLLECTIVE_COMPARISONS.flatMap((comparison) =>
        TRAY_CHOICES.map((generations) => ({ collective, comparison, generations })),
      ),
    );
    for (const selection of states) {
      const { collective } = selection;
      for (const metric of COLLECTIVE_METRICS) {
        const drawn = collectivesSeries(COLLECTIVES_RESULT, selection, metric);
        // In the order of the collective's API chart.
        const order = trainium3Chart(COLLECTIVES_RESULT, collective).series.map(
          (series) => series.key,
        );
        expect(drawn.map((entry) => entry.key)).toEqual(
          order.filter((key) => drawn.some((entry) => entry.key === key)),
        );
        for (const entry of drawn) {
          drawnKeys.add(`${collective}/${entry.key}`);
          const rows = apiRows(collective, entry.key);
          expect(entry.points.map((point) => [point.x, point.y])).toEqual(
            rows.map((row) => [row.message_bytes as number, row[metric] as number]),
          );
          expect(entry.points.every((point) => point.seriesKey === entry.key)).toBe(true);
          expect(entry.points.map((point) => point.row)).toEqual([...rows]);
        }
      }
    }
    // The series of the API that no comparison draws are the ten with the buffers in SBUF.
    const undrawn = COLLECTIVES_RESULT.charts.flatMap((chart) =>
      chart.series
        .filter((series) => !drawnKeys.has(`${chart.id}/${series.key}`))
        .map((series) => `${chart.id}/${series.key}`),
    );
    expect(undrawn).toEqual([
      'all-gather/trainium3_chip_sbuf',
      'all-gather/trainium3_1n_sbuf',
      'all-gather/trainium3n_1n_sbuf',
      'all-reduce/trainium3_chip_sbuf',
      'all-reduce/trainium3_1n_sbuf',
      'all-reduce/trainium3n_1n_sbuf',
      'reduce-scatter/trainium3_chip_sbuf',
      'reduce-scatter/trainium3_1n_sbuf',
      'reduce-scatter/trainium3n_1n_sbuf',
      'all-to-all/trainium3_chip_sbuf',
    ]);
  });

  it('marks in the runs table which sweeps each comparison draws', () => {
    const runs = collectiveRuns(COLLECTIVES_RESULT);
    expect(runs).toHaveLength(74);
    const drawnBy = (column: 'world_size_comparison' | 'two_node_comparison') =>
      runs.filter((run) => run[column]).length;
    expect(drawnBy('world_size_comparison')).toBe(34);
    expect(drawnBy('two_node_comparison')).toBe(30);
    // The one-rack job in one replica group is a world size and a connection at once.
    const inBoth = runs.filter((run) => run.world_size_comparison && run.two_node_comparison);
    expect(new Set(inBoth.map((run) => run.configuration))).toEqual(new Set(['2n_rack']));
    expect(inBoth).toHaveLength(8);
    // In neither: the SBUF sweeps, and all-to-all with one rank per node on four nodes.
    const inNeither = runs.filter((run) => !run.world_size_comparison && !run.two_node_comparison);
    expect(inNeither).toHaveLength(18);
    expect(
      inNeither.every(
        (run) => run.buffer === 'sbuf' || (run.configuration === '4n' && run.groups > 1),
      ),
    ).toBe(true);
    expect(inNeither.some((run) => run.configuration === 'lnc')).toBe(false);
  });

  it('knows the requested sizes a partial run left without a result', () => {
    const runs = collectiveRuns(COLLECTIVES_RESULT);
    const find = (collective: string, series: string) =>
      runs.find((run) => run.collective === collective && run.series === series)!;
    expect(
      sizesWithoutResult(COLLECTIVES_RESULT, find('all-to-all', 'trainium3_2n_efa_g2')),
    ).toEqual([4 * GIB]);
    expect(sizesWithoutResult(COLLECTIVES_RESULT, find('all-reduce', 'trainium3_chip'))).toEqual(
      [],
    );
    expect(
      sizesWithoutResult(COLLECTIVES_RESULT, find('all-gather', 'trainium3_lnc_sbuf')),
    ).toEqual([]);
    expect(sizesWithoutResult(COLLECTIVES_RESULT, find('all-to-all', 'trainium3_4n'))).toHaveLength(
      24,
    );
  });

  it('exports the drawn series to CSV, one line per point', () => {
    const table = collectivesCsvTable(COLLECTIVES_RESULT, DEFAULT);
    // Intra-LNC, chip, node, rack and server.
    expect(table.rows).toHaveLength(11 + 32 + 26 + 25 + 24);
    const column = (name: string) => table.headers.indexOf(name);
    for (const name of [
      'message_bytes',
      'bus_bandwidth_gbps',
      'algorithm_bandwidth_gbps',
      'time_us',
      'algorithm',
      'benchmark',
      'source_file',
      'run_date',
    ])
      expect(column(name)).toBeGreaterThanOrEqual(0);
    const peak = table.rows.find(
      (row) => row.includes('trainium3_lnc_sbuf') && row[column('message_bytes')] === 28 * MIB,
    )!;
    expect(peak[column('bus_bandwidth_gbps')]).toBe(572.400306160944);
    expect(peak[column('algorithm')]).toBe('sendrecv');
    expect(peak[column('benchmark')]).toBe('nki-sendrecv');
    const twoNodes = collectivesCsvTable(COLLECTIVES_RESULT, TWO_NODES);
    expect(twoNodes.rows).toHaveLength(25 * 3);
    // Both switch trays: node, rack and server of each, and nothing of the lines left out.
    const both = collectivesCsvTable(COLLECTIVES_RESULT, {
      ...DEFAULT,
      generations: COLLECTIVE_GENERATIONS,
    });
    expect(both.rows).toHaveLength(2 * (26 + 25 + 24));
    expect(both.rows.some((row) => row.includes('trainium3_chip'))).toBe(false);
  });
});
