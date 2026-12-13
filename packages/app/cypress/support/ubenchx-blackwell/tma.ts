import {
  blackwellPath,
  chartPoints,
  chooseOption,
  dismissStarModal,
  expectLegendSections,
  expectOptions,
  expectSources,
  expectXTicks,
  referenceLines,
  seriesPoints,
  withBlackwellCharts,
  type ApiChart,
} from './common';

const SLUG = 'tma';
const CHART = 'blackwell-tma';
const TOOLTIP = `[data-chart-tooltip="${CHART}"]`;
const METRIC = 'blackwell-tma-metric';
const CONNECT = 'blackwell-tma-grouping';
const KEY = `[data-testid="${CHART}-key"]`;
const KIB = 1024;

const THROUGHPUT = 'Throughput';
const LATENCY = 'Latency';
const ENVELOPE = 'Max envelope';
const STAGES = 'Pipeline stages';
const CONFIGURATION = '1 CTA per SM · 32 threads per CTA · tiles 128 float32 wide';
const SIZES = ['0.5', '1', '2', '4', '8', '16', '32', '64', '128'];

interface Datum {
  x: number;
  y: number;
  seriesKey: string;
  id?: string;
  spread?: [number, number];
}
const datum = (element: Element) => (element as unknown as { __data__: Datum }).__data__;
const pairs = (points: readonly Datum[]) =>
  points.map(({ x, y }) => [x, y] as const).toSorted((a, b) => a[0] - b[0] || a[1] - b[1]);

/** The markers a line joins (`line`), or the hover targets of the dots off it (`dots`). */
const drawn = (seriesKey: string, kind: 'line' | 'dots') =>
  chartPoints(CHART, seriesKey).filter(
    (_, element) => (datum(element).id === undefined) === (kind === 'line'),
  );

/** Every API row of the throughput chart as `[bytes in flight, TB/s]`, best or not. */
const throughputRows = (chart: ApiChart, best: boolean) =>
  chart.series
    .flatMap((entry) => entry.rows)
    .filter((row) => (row.best === true) === best)
    .map((row) => [row.bytes_in_flight as number, row.throughput_tbps as number] as const)
    .toSorted((a, b) => a[0] - b[0] || a[1] - b[1]);

export function tmaTests() {
  describe('TMA', () => {
    it('draws every configuration as a dot and joins the highest at each bytes in flight, as the API marks it', () => {
      cy.visit(blackwellPath(SLUG), dismissStarModal);
      cy.get('[data-testid="ubenchx-test-select"]').should(
        'contain',
        'Tensor Memory Accelerator (TMA)',
      );
      // Under the title: the configuration every point shares, and nothing else.
      cy.contains('h2', 'TMA throughput by bytes in flight')
        .should('be.visible')
        .should(($title) => {
          expect($title.text()).to.eq(`TMA throughput by bytes in flight ${CONFIGURATION}`);
        });
      cy.get(`[data-testid="${METRIC}"]`).should('contain', THROUGHPUT);
      expectOptions(METRIC, [THROUGHPUT, LATENCY]);
      cy.get(`[data-testid="${CONNECT}"]`).should('contain', ENVELOPE);
      expectOptions(CONNECT, [ENVELOPE, STAGES]);

      expectLegendSections([['', ['Max throughput']]]);
      cy.get(KEY).should('have.text', 'Other configurations');
      cy.get(`#${CHART} path[data-line-key]`).should('have.length', 1);
      withBlackwellCharts(SLUG, (charts) => {
        // The line joins the nine best rows; the other fifteen are faint dots of the same series.
        drawn('throughput/envelope', 'line').should(($points) => {
          expect(pairs([...$points].map(datum))).to.deep.eq(
            throughputRows(charts.throughput, true),
          );
          expect($points).to.have.length(9);
        });
        drawn('throughput/envelope', 'dots').should(($points) => {
          expect(pairs([...$points].map(datum))).to.deep.eq(
            throughputRows(charts.throughput, false),
          );
          expect($points).to.have.length(15);
        });
        expect(charts.throughput.references[0].value).to.eq(8);
      });
      cy.get(`#${CHART} circle.trn3-scatter[data-series="throughput/envelope"]`)
        .should('have.length', 15)
        .first()
        .should('have.attr', 'fill-opacity', '0.4');
      // Each point is a configuration of its own: straight segments, no smoothing between them.
      cy.get(`#${CHART} path[data-line-key]`)
        .invoke('attr', 'd')
        .should('match', /^M[^C]*$/u);
      referenceLines(CHART).should('have.length', 1).and('have.text', 'Theoretical max (8 TB/s)');
      cy.contains(`#${CHART} text`, 'Throughput (TB/s)').should('exist');
      expectXTicks(CHART, SIZES);
      expectSources(SLUG, ['tma2d_tput_results.csv', 'tma2d_lat_results.csv']);

      // The peak of the envelope, and a dot off it: both name their configuration.
      drawn('throughput/envelope', 'line')
        .filter((_, element) => datum(element).x === 128 * KIB)
        .trigger('mouseenter', { force: true });
      cy.get(TOOLTIP)
        .should('be.visible')
        .and('contain', '128 KiB in flight per SM')
        .and('contain', '128 × 256 tile (128 KiB) · 1 stage')
        .and('contain', '7.26 TB/s')
        .and('contain', 'SM cycles per TMA load');
      drawn('throughput/envelope', 'line')
        .filter((_, element) => datum(element).x === 128 * KIB)
        .trigger('mouseleave', { force: true });
      drawn('throughput/envelope', 'dots')
        .filter((_, element) => datum(element).id === 'stages_4/131072')
        .should('have.length', 1)
        .trigger('mouseenter', { force: true });
      cy.get(TOOLTIP)
        .should('be.visible')
        .and('contain', '128 KiB in flight per SM')
        .and('contain', '128 × 64 tile (32 KiB) · 4 stages')
        .and('contain', '6.98 TB/s');
    });

    it('joins the same configurations by number of pipeline stages, with no dot off a line', () => {
      cy.visit(blackwellPath(SLUG), dismissStarModal);
      chooseOption(CONNECT, STAGES);
      cy.contains('h2', 'TMA throughput by pipeline stages')
        .should('be.visible')
        .and('contain', CONFIGURATION);
      expectLegendSections([['Pipeline stages', ['1 stage', '2 stages', '4 stages']]]);
      cy.get(KEY).should('not.exist');
      cy.get(`#${CHART} path[data-line-key]`).should('have.length', 3);
      cy.get(`#${CHART} circle.trn3-scatter`).should('not.exist');
      chartPoints(CHART).should('have.length', 24);
      withBlackwellCharts(SLUG, (charts) => {
        for (const stages of [1, 2, 4])
          drawn(`throughput/stages_${stages}`, 'line').should(($points) => {
            expect(pairs([...$points].map(datum))).to.deep.eq(
              seriesPoints(charts.throughput, `stages_${stages}`, 'throughput_tbps'),
            );
          });
      });
      referenceLines(CHART).should('have.length', 1).and('have.text', 'Theoretical max (8 TB/s)');
      expectXTicks(CHART, SIZES);
    });

    it('draws the median latency of one load with its fastest and slowest CTA, and no reference', () => {
      cy.visit(blackwellPath(SLUG), dismissStarModal);
      chooseOption(METRIC, LATENCY);
      cy.contains('h2', 'TMA latency by bytes in flight')
        .should('be.visible')
        .should(($title) => {
          expect($title.text()).to.eq(
            `TMA latency by bytes in flight ${CONFIGURATION} · one load per CTA, no pipeline`,
          );
        });
      // One load per CTA and no pipeline: nothing to join in another way.
      cy.get(`[data-testid="${CONNECT}"]`).should('not.exist');
      expectLegendSections([['', ['Median latency']]]);
      cy.get(KEY).should('have.text', 'Fastest to slowest CTA');
      chartPoints(CHART).should('have.length', 9);
      withBlackwellCharts(SLUG, (charts) => {
        const rows = charts.latency.series[0].rows;
        drawn('latency/tma', 'line').should(($points) => {
          const points = [...$points].map(datum).toSorted((a, b) => a.x - b.x);
          expect(pairs(points)).to.deep.eq(seriesPoints(charts.latency, 'tma', 'latency_ns'));
          // A whisker runs from the fastest to the slowest CTA, and never ends inside the median.
          expect(points.map((point) => point.spread)).to.deep.eq(
            rows.map((row) => [
              Math.min(row.latency_min_ns as number, row.latency_ns as number),
              row.latency_max_ns,
            ]),
          );
        });
      });
      cy.get(`#${CHART} path.trn3-spread[data-series="latency/tma"]`).should('have.length', 9);
      referenceLines(CHART).should('have.length', 0);
      cy.contains(`#${CHART} text`, 'Latency (ns)').should('exist');
      expectXTicks(CHART, SIZES);
      drawn('latency/tma', 'line')
        .filter((_, element) => datum(element).x === KIB)
        .trigger('mouseenter', { force: true });
      cy.get(TOOLTIP)
        .should('be.visible')
        .and('contain', '1 KiB in flight per SM')
        .and('contain', '128 × 2 tile (1 KiB)')
        .and('contain', '719 ns (1,413 cycles)')
        .and('contain', '1,521 to 3,466 cycles');
    });

    it('thins the tick labels on a phone and keeps every point', () => {
      cy.viewport(390, 844);
      cy.visit(blackwellPath(SLUG), dismissStarModal);
      chartPoints(CHART).should('have.length', 24);
      cy.get(`#${CHART} g.x-axis g.tick text`).should(($ticks) => {
        // The chart hides a label that would run into the last one, which is kept inside the plot.
        const shown = [...$ticks].filter((tick) => tick.getAttribute('visibility') !== 'hidden');
        const labels = shown.map((tick) => tick.textContent);
        expect($ticks.length).to.be.lessThan(SIZES.length);
        expect(SIZES).to.include.members(labels);
        expect(labels[0]).to.eq('0.5');
        expect(labels.at(-1)).to.eq('128');
        const boxes = shown.map((tick) => tick.getBoundingClientRect());
        for (const [index, box] of boxes.entries())
          if (index > 0) expect(box.left, labels[index]!).to.be.greaterThan(boxes[index - 1].right);
      });
    });
  });
}
