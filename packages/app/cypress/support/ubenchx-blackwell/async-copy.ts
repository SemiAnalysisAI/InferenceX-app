import {
  blackwellPath,
  chooseOption,
  dismissStarModal,
  expectLegendSections,
  expectOptions,
  expectSources,
  expectXTicks,
  legendLabel,
  referenceLines,
  withBlackwellCharts,
  type ApiChart,
  type ApiRow,
} from './common';

const SLUG = 'async-copy';
const CHART = 'blackwell-async-copy';
const TOOLTIP = `[data-chart-tooltip="${CHART}"]`;
const METRIC = 'blackwell-async-copy-metric';
const CONFIG = 'blackwell-async-copy-config';
const GROUPING = 'blackwell-async-copy-grouping';
const KEY = `[data-testid="${CHART}-key"]`;
const control = (testId: string) => cy.get(`[data-testid="${testId}"]`);
const KIB = 1024;

const MHA = 'FlashInfer MHA Kernels';
const MLA = 'FlashInfer MLA Kernels';
const LOAD_TYPES = ['float (4 B)', 'float2 (8 B)', 'float4 (16 B)'];
const WARPS = ['2 warps (64 threads)', '4 warps (128 threads)', '8 warps (256 threads)'];
const TITLES = {
  mhaThroughput: 'Asynchronous copy (LDGSTS) throughput, FlashInfer MHA kernel configurations',
  mlaThroughput: 'Asynchronous copy (LDGSTS) throughput, FlashInfer MLA kernel configurations',
  mhaLatency: 'Asynchronous copy (LDGSTS) latency, FlashInfer MHA kernel configurations',
  mlaLatency: 'Asynchronous copy (LDGSTS) latency, FlashInfer MLA kernel configurations',
};

interface Datum {
  seriesKey: string;
  x: number;
  y: number;
  /** Set on a faint dot, absent on a point of a line. */
  id?: string;
  row: ApiRow;
}
const datum = (element: Element) => (element as unknown as { __data__: Datum }).__data__;
type Pair = readonly [number, number];
const byPlace = (a: Pair, b: Pair) => a[0] - b[0] || a[1] - b[1];
const pairs = (rows: readonly ApiRow[], column: string) =>
  rows.map((row) => [row.bytes_in_flight as number, row[column] as number] as const);

/** The hover targets of a chart: the markers of the lines, or those over the faint dots. */
const targets = (kind: 'line' | 'dot', seriesKey?: string) =>
  cy
    .get(`#${CHART} circle.point`)
    .filter(
      (_, element) =>
        (datum(element).id === undefined) === (kind === 'line') &&
        (seriesKey === undefined || datum(element).seriesKey === seriesKey),
    );
/** How many points lie on lines and how many configurations are faint dots. */
const expectCounts = (line: number, dots: number) => {
  cy.get(`#${CHART} circle.point`).should(($points) => {
    const drawn = [...$points].map(datum);
    expect(drawn.filter((point) => point.id === undefined).length, 'points on lines').to.eq(line);
    expect(drawn.filter((point) => point.id !== undefined).length, 'dot hover targets').to.eq(dots);
  });
  // Every hover target of a dot lies over one painted faint dot.
  cy.get(`#${CHART}`).should(($chart) => {
    expect($chart.find('circle.trn3-scatter').length, 'faint dots').to.eq(dots);
  });
};

/** A series as drawn: its line through `line` and its faint dots at `dots`, as `[x, y]`. */
function expectSeries(seriesKey: string, line: readonly Pair[], dots: readonly Pair[]) {
  cy.get(`#${CHART} circle.point`).should(($points) => {
    const own = [...$points].map(datum).filter((point) => point.seriesKey === seriesKey);
    const read = (onLine: boolean) =>
      own
        .filter((point) => (point.id === undefined) === onLine)
        .map((point) => [point.x, point.y] as const)
        .toSorted(byPlace);
    expect(read(true), `${seriesKey} line`).to.deep.eq(line.toSorted(byPlace));
    expect(read(false), `${seriesKey} dots`).to.deep.eq(dots.toSorted(byPlace));
  });
  cy.get(`#${CHART}`).should(($chart) => {
    expect(
      $chart.find(`circle.trn3-scatter[data-series="${seriesKey}"]`).length,
      `${seriesKey} faint dots`,
    ).to.eq(dots.length);
  });
}

/** The title of the graph and, under it, the configuration its points have in common: only that. */
const expectTitle = (title: string, configuration: string) =>
  cy.contains('h2', title).should('be.visible').find('span').should('have.text', configuration);

const rowsOf = (chart: ApiChart, series: string) =>
  chart.series.find((entry) => entry.key === series)!.rows;
const withCharts = (callback: (charts: Record<string, ApiChart>) => void) =>
  withBlackwellCharts(SLUG, callback);

export function asyncCopyTests() {
  describe('Asynchronous copy (LDGSTS)', () => {
    it('draws the MHA sweep as its figure: an envelope per load type over faint dots, under 8 TB/s', () => {
      cy.visit(blackwellPath(SLUG), dismissStarModal);
      cy.contains('h1', 'uBenchX Microbenchmarks').should('be.visible');
      cy.get('[data-testid="ubenchx-test-select"]').should('contain', 'Asynchronous Copy');
      expectTitle(
        TITLES.mhaThroughput,
        '1 to 4 CTAs per SM · 64, 128 or 256 threads per CTA · 1, 2 or 4 pipeline stages · 4, 8 or 16 B loads',
      );

      control(CONFIG).should('contain', MHA);
      control(METRIC).should('contain', 'Throughput');
      control(GROUPING).should('not.exist');
      expectOptions(CONFIG, [MHA, MLA]);
      expectOptions(METRIC, ['Throughput', 'Latency']);
      // The chart option comes first: the Y-axis is chosen within it.
      control(CONFIG).then(($config) =>
        control(METRIC).should(($metric) => {
          const [first, second] = [$config[0], $metric[0]].map((el) => el.getBoundingClientRect());
          expect(first.top < second.top || first.left < second.left, 'Chart before Y-axis').to.eq(
            true,
          );
        }),
      );

      expectLegendSections([['Load type', LOAD_TYPES]]);
      cy.get(KEY).should('be.visible').and('have.text', 'Other configurations');
      // Twelve bytes-in-flight values per load type on the lines; the other 72 configurations as dots.
      expectCounts(36, 72);
      withCharts((charts) => {
        const chart = charts['mha-throughput'];
        expect(chart.references[0].value).to.eq(8);
        for (const size of [4, 8, 16]) {
          const rows = rowsOf(chart, `load_${size}b`);
          expectSeries(
            `mha-throughput/load_bytes_${size}`,
            pairs(
              rows.filter((row) => row.best === true),
              'throughput_tbps',
            ),
            pairs(
              rows.filter((row) => row.best !== true),
              'throughput_tbps',
            ),
          );
        }
      });
      referenceLines(CHART).should('have.length', 1).and('have.text', 'Theoretical max (8 TB/s)');
      cy.contains(`#${CHART} text`, 'Bytes in flight per SM (KiB)').should('exist');
      cy.contains(`#${CHART} text`, 'Throughput (TB/s)').should('exist');
      // A linear axis of bytes with the figure's own ticks.
      expectXTicks(CHART, ['1', '4', '8', '12', '16', '24', '32', '48', '64']);
      cy.get(`#${CHART} circle.trn3-flag`).should('have.length', 0);
      // Straight segments between configurations, not a smoothed curve.
      cy.get(`#${CHART} path[data-line-key="mha-throughput/load_bytes_16"]`)
        .invoke('attr', 'd')
        .should('not.contain', 'C');

      expectSources(SLUG, [
        'ldgsts_tput_mha_results.csv',
        'ldgsts_tput_mla_results.csv',
        'ldgsts_lat_results.csv',
      ]);
    });

    it('names the configuration behind a point of a line and behind a faint dot', () => {
      cy.visit(blackwellPath(SLUG), dismissStarModal);
      expectCounts(36, 72);
      targets('line', 'mha-throughput/load_bytes_16')
        .filter((_, element) => datum(element).x === 32 * KIB)
        .should('have.length', 1)
        .trigger('mouseenter', { force: true });
      cy.get(TOOLTIP)
        .should('be.visible')
        .and('contain', '32 KiB in flight per SM')
        .and('contain', '4 CTAs per SM · 2 stages · 8 warps (256 threads) · 16 B loads')
        .and('contain', '6.55 TB/s')
        .and('contain', 'Configurations measured here')
        .and('not.contain', 'MBU');
      // One of the two slower configurations at the same 32 KiB.
      targets('dot', 'mha-throughput/load_bytes_16')
        .filter(
          (_, element) => datum(element).x === 32 * KIB && datum(element).row.ctas_per_sm === 2,
        )
        .should('have.length', 1)
        .trigger('mouseenter', { force: true });
      cy.get(TOOLTIP)
        .should('be.visible')
        .and('contain', '32 KiB in flight per SM')
        .and('contain', '2 CTAs per SM · 4 stages · 8 warps (256 threads) · 16 B loads')
        .and('contain', 'TB/s');
    });

    it('joins the MLA sweep by stages, by load warps or along its envelope, and rings the kernel’s own configuration', () => {
      cy.visit(blackwellPath(SLUG), dismissStarModal);
      chooseOption(CONFIG, MLA);
      expectTitle(
        TITLES.mlaThroughput,
        '1 CTA per SM · 64, 128 or 256 threads per CTA · 4, 8, 12 or 16 pipeline stages · 16 B loads',
      );
      control(GROUPING).should('contain', 'Pipeline stages');
      expectOptions(GROUPING, ['Pipeline stages', 'Load warps', 'Max envelope']);
      expectLegendSections([
        ['Pipeline stages', ['4 stages', '8 stages', '12 stages', '16 stages']],
      ]);
      // Every configuration is on a line: no dots, so no key for them.
      expectCounts(11, 0);
      cy.get(KEY).should('not.exist');
      withCharts((charts) => {
        const rows = rowsOf(charts['mla-throughput'], 'ldgsts');
        expect(rows).to.have.length(11);
        for (const stages of [4, 8, 12, 16])
          expectSeries(
            `mla-throughput/stages_${stages}`,
            pairs(
              rows.filter((row) => row.stages === stages),
              'throughput_tbps',
            ),
            [],
          );
      });
      expectXTicks(CHART, ['4', '8', '12', '16', '24', '32', '48']);
      // 12 stages and 2 load warps is what the FlashInfer MLA kernel runs.
      cy.get(`#${CHART} circle.trn3-flag`).should('have.length', 1);
      targets('line', 'mla-throughput/stages_12')
        .filter((_, element) => datum(element).x === 12 * KIB)
        .trigger('mouseenter', { force: true });
      cy.get(TOOLTIP)
        .should('be.visible')
        .and('contain', '1 CTA per SM · 12 stages · 2 warps (64 threads) · 16 B loads')
        .and('contain', '2.26 TB/s')
        .and('contain', 'The configuration of the FlashInfer MLA kernel');

      chooseOption(GROUPING, 'Load warps');
      expectLegendSections([['Load warps', WARPS]]);
      expectCounts(11, 0);
      withCharts((charts) => {
        const rows = rowsOf(charts['mla-throughput'], 'ldgsts');
        for (const warps of [2, 4, 8])
          expectSeries(
            `mla-throughput/load_warps_${warps}`,
            pairs(
              rows.filter((row) => row.load_warps === warps),
              'throughput_tbps',
            ),
            [],
          );
      });
      cy.get(`#${CHART} circle.trn3-flag`).should('have.length', 1);

      // One line along the highest throughput at each size; the four configurations under it are dots.
      chooseOption(GROUPING, 'Max envelope');
      expectLegendSections([['', ['Max envelope']]]);
      expectCounts(7, 4);
      cy.get(KEY).should('be.visible').and('have.text', 'Other configurations');
      withCharts((charts) => {
        const rows = rowsOf(charts['mla-throughput'], 'ldgsts');
        expectSeries(
          'mla-throughput/ldgsts',
          pairs(
            rows.filter((row) => row.best === true),
            'throughput_tbps',
          ),
          pairs(
            rows.filter((row) => row.best !== true),
            'throughput_tbps',
          ),
        );
      });
      cy.get(`#${CHART} circle.trn3-flag`).should('have.length', 1);
      referenceLines(CHART).should('have.length', 1).and('have.text', 'Theoretical max (8 TB/s)');

      // Back on MHA there is nothing to join, and the choice comes back with MLA as it was left.
      chooseOption(CONFIG, MHA);
      control(GROUPING).should('not.exist');
      expectCounts(36, 72);
      chooseOption(CONFIG, MLA);
      control(GROUPING).should('contain', 'Max envelope');
      expectCounts(7, 4);
    });

    it('draws latency as its figure: the lowest-median envelope over the dots of every other configuration', () => {
      cy.visit(blackwellPath(SLUG), dismissStarModal);
      chooseOption(METRIC, 'Latency');
      expectTitle(
        TITLES.mhaLatency,
        '1 to 4 CTAs per SM · 32, 64, 128 or 256 threads per CTA · one load per thread, no pipeline · 4, 8 or 16 B loads',
      );
      control(CONFIG).should('contain', MHA);
      control(GROUPING).should('not.exist');
      expectLegendSections([['', ['Min median envelope']]]);
      cy.get(KEY).should('be.visible').and('have.text', 'Other configurations');
      // Fourteen sizes on the line; the other 34 configurations of the sweep as dots.
      expectCounts(14, 34);
      withCharts((charts) => {
        const rows = rowsOf(charts['mha-latency'], 'ldgsts');
        expect(rows).to.have.length(48);
        expectSeries(
          'mha-latency/ldgsts',
          pairs(
            rows.filter((row) => row.best === true),
            'latency_ns',
          ),
          pairs(
            rows.filter((row) => row.best !== true),
            'latency_ns',
          ),
        );
      });
      referenceLines(CHART).should('have.length', 0);
      cy.get(`#${CHART} circle.trn3-flag`).should('have.length', 0);
      cy.contains(`#${CHART} text`, 'Latency (ns)').should('exist');
      // One tick per measured size, as the figure's categories.
      expectXTicks(CHART, [
        '0.125',
        '0.25',
        '0.375',
        '0.5',
        '0.75',
        '1',
        '1.5',
        '2',
        '3',
        '4',
        '6',
        '8',
        '12',
        '16',
      ]);
      targets('line', 'mha-latency/ldgsts')
        .filter((_, element) => datum(element).x === 128)
        .trigger('mouseenter', { force: true });
      cy.get(TOOLTIP)
        .should('be.visible')
        .and('contain', '128 B in flight per SM')
        .and('contain', '1 CTA per SM · 1 warp (32 threads) · 4 B loads')
        .and('contain', '611 ns (1,200 cycles)')
        .and('contain', '658 to 2,162 cycles');

      // The MLA option: the four rows of the sweep at 1 CTA per SM and 16 B loads, one line.
      chooseOption(CONFIG, MLA);
      expectTitle(
        TITLES.mlaLatency,
        '1 CTA per SM · 32, 64, 128 or 256 threads per CTA · one load per thread, no pipeline · 16 B loads',
      );
      // No stages to join by, and one configuration at each size.
      control(GROUPING).should('not.exist');
      expectLegendSections([['', ['Median latency']]]);
      cy.get(KEY).should('not.exist');
      expectCounts(4, 0);
      withCharts((charts) => {
        const rows = rowsOf(charts['mla-latency'], 'ldgsts');
        expect(rows.map((row) => row.load_warps)).to.deep.eq([1, 2, 4, 8]);
        expectSeries('mla-latency/ldgsts', pairs(rows, 'latency_ns'), []);
      });
      expectXTicks(CHART, ['0.5', '1', '2', '4']);
      cy.get(`#${CHART} circle.trn3-flag`).should('have.length', 0);

      // Connect points by comes back with the throughput of the MLA sweep.
      chooseOption(METRIC, 'Throughput');
      control(GROUPING).should('contain', 'Pipeline stages');
      expectCounts(11, 0);
    });

    it('hides a load type from the legend with its dots, and keeps the other two', () => {
      cy.visit(blackwellPath(SLUG), dismissStarModal);
      expectCounts(36, 72);
      cy.get(`[data-testid="${CHART}-reset-filter"]`).should('be.disabled');
      cy.get(legendLabel('mha-throughput/load_bytes_4')).click();
      expectCounts(24, 48);
      cy.get(`#${CHART}`).should(($chart) => {
        expect(
          $chart.find('circle.trn3-scatter[data-series="mha-throughput/load_bytes_4"]').length,
        ).to.eq(0);
      });
      cy.get(`[data-testid="${CHART}-reset-filter"]`).should('be.enabled').click();
      expectCounts(36, 72);
      cy.get(`[data-testid="${CHART}-reset-filter"]`).should('be.disabled');
    });

    it('keeps the byte ticks apart on a phone by leaving out the ones that would collide', () => {
      cy.viewport(390, 844);
      cy.visit(blackwellPath(SLUG), dismissStarModal);
      expectCounts(36, 72);
      cy.get(`#${CHART} g.x-axis g.tick text`).should(($ticks) => {
        const labels = [...$ticks].map((tick) => tick.textContent);
        // Counted from the first tick, so the axis still starts at 1 KiB; the crowded low end thins.
        expect(labels[0]).to.eq('1');
        expect(labels.at(-1)).to.eq('64');
        expect(labels.length).to.be.within(4, 8);
        expect(labels).not.to.include('4');
        const boxes = [...$ticks].map((tick) => tick.getBoundingClientRect());
        for (const [index, box] of boxes.entries())
          if (index > 0) expect(box.left, labels[index]!).to.be.greaterThan(boxes[index - 1].right);
      });
    });

    it('serves the same graph under /zh and keeps the prefix in the menu', () => {
      cy.visit(blackwellPath(SLUG, 'zh'), dismissStarModal);
      cy.get('html').should('have.attr', 'lang', 'zh-CN');
      expectCounts(36, 72);
      cy.get('[data-testid="ubenchx-set-blackwell"]').should('have.attr', 'aria-pressed', 'true');
      cy.get('[data-testid="ubenchx-set-all"]').click();
      cy.location('pathname').should('equal', '/zh/ubx/mem-bw');
    });
  });
}
