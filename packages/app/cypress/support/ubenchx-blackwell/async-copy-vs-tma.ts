import {
  blackwellPath,
  chartPoints,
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
} from './common';

const SLUG = 'async-copy-vs-tma';
const CHART = 'blackwell-async-copy-vs-tma';
const TOOLTIP = `[data-chart-tooltip="${CHART}"]`;
const METRIC = 'blackwell-async-copy-vs-tma-metric';
const KIB = 1024;
// The legend names the two instructions, under no heading.
const LEGEND = [['', ['LDGSTS', 'TMA2D']]] as const;
const INSTRUCTIONS = ['ldgsts', 'tma'] as const;
const THROUGHPUT_CONFIGURATION =
  'LDGSTS: 1 to 4 CTAs per SM, 64 to 256 threads per CTA, 1 to 16 pipeline stages, 4 to 16 B loads · TMA2D: 1 CTA per SM, 32 threads per CTA, 1 to 4 pipeline stages, boxes of 128 × 1 to 256 float32';
const LATENCY_CONFIGURATION =
  'LDGSTS: 1 to 4 CTAs per SM, 32 to 256 threads per CTA, 4 to 16 B loads · TMA2D: 1 CTA per SM, 32 threads per CTA, boxes of 128 × 1 to 256 float32 · one load at a time, no pipeline';

interface Datum {
  x: number;
  y: number;
  seriesKey: string;
  id?: string;
}
const datum = (element: Element) => (element as unknown as { __data__: Datum }).__data__;
const pairs = (points: readonly Pick<Datum, 'x' | 'y'>[]) =>
  points.map(({ x, y }) => [x, y] as const).toSorted((a, b) => a[0] - b[0] || a[1] - b[1]);

/** The markers a line joins (`line`), or the hover targets of the dots off it (`dots`). */
const drawn = (seriesKey: string, kind: 'line' | 'dots') =>
  chartPoints(CHART, seriesKey).filter(
    (_, element) => (datum(element).id === undefined) === (kind === 'line'),
  );

/** The faint dots that are painted for a series. */
const dots = (seriesKey: string) =>
  cy.get(`#${CHART}`).find(`circle.trn3-scatter[data-series="${seriesKey}"]`);

/** The API rows of a series as `[bytes in flight, value]`: the envelope, or the rows off it. */
const apiPairs = (chart: ApiChart, series: string, column: string, best: boolean) =>
  pairs(
    chart.series
      .find((entry) => entry.key === series)!
      .rows.filter((row) => row.best === best)
      .map((row) => ({ x: row.bytes_in_flight as number, y: row[column] as number })),
  );

/** Asserts that the page draws a chart of the API: its envelopes as lines, its other rows as dots. */
function expectDrawn(chart: ApiChart, column: string, off: Record<string, number>) {
  for (const instruction of INSTRUCTIONS) {
    const key = `${chart.id}/${instruction}`;
    drawn(key, 'line').should(($points) => {
      expect(pairs([...$points].map(datum)), `${key} line`).to.deep.eq(
        apiPairs(chart, instruction, column, true),
      );
    });
    if (off[instruction] === 0) {
      dots(key).should('not.exist');
      continue;
    }
    drawn(key, 'dots').should(($points) => {
      expect(pairs([...$points].map(datum)), `${key} dots`).to.deep.eq(
        apiPairs(chart, instruction, column, false),
      );
    });
    // One painted dot per hover target, fainter than a marker of the line.
    dots(key)
      .should('have.length', off[instruction])
      .each(($dot) => expect(Number($dot.attr('fill-opacity'))).to.be.lessThan(1));
  }
  // A line joins its envelope with straight segments, as the figures do.
  cy.get(`#${CHART} path[data-line-key]`)
    .should('have.length', 2)
    .each(($path) => expect($path.attr('d')).to.match(/^M[^A-Za-z]+(?:L[^A-Za-z]+)+$/u));
}

export function asyncCopyVsTmaTests() {
  describe('Async copy vs. TMA', () => {
    it('draws every configuration as a dot and joins the highest throughput of each', () => {
      cy.visit(blackwellPath(SLUG), dismissStarModal);
      cy.get('[data-testid="ubenchx-test-select"]').should('contain', 'Async Copy vs. TMA');
      // Under the title, only the benchmark configuration.
      cy.contains('h2', 'Async copy vs. TMA: throughput by bytes in flight')
        .should('be.visible')
        .should(($heading) => {
          expect($heading.text()).to.eq(
            `Async copy vs. TMA: throughput by bytes in flight ${THROUGHPUT_CONFIGURATION}`,
          );
        });
      expectOptions(METRIC, ['Throughput', 'Latency']);
      expectLegendSections(LEGEND);
      withBlackwellCharts(SLUG, (charts) => {
        // 16 envelope points and 100 other configurations for async copy; 9 and 15 for TMA.
        expectDrawn(charts.throughput, 'throughput_tbps', { ldgsts: 100, tma: 15 });
      });
      drawn('throughput/ldgsts', 'line').should('have.length', 16);
      drawn('throughput/tma', 'line').should('have.length', 9);
      referenceLines(CHART).should('have.length', 1).and('have.text', 'Theoretical max (8 TB/s)');
      // A tick at every measured size, in KiB.
      cy.get(`#${CHART}`).should('contain', 'Bytes in flight per SM (KiB)');
      expectXTicks(CHART, [
        '0.25',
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
        '24',
        '32',
        '48',
        '64',
        '128',
      ]);
      expectSources(SLUG, [
        'ldgsts_tput.csv',
        'tma2d_tput_results.csv',
        'ldgsts_lat_results.csv',
        'tma2d_lat_results.csv',
      ]);

      // A point of the envelope names its configuration.
      drawn('throughput/tma', 'line')
        .filter((_, element) => datum(element).x === 64 * KIB)
        .should('have.length', 1)
        .trigger('mouseenter', { force: true });
      cy.get(TOOLTIP)
        .should('be.visible')
        .and('contain', '64 KiB in flight per SM')
        .and(
          'contain',
          'TMA2D: 1 CTA per SM, 32 threads per CTA, 4 pipeline stages, 128 × 32 float32 box',
        )
        .and('contain', '7.22 TB/s')
        .and('contain', 'Configurations measured here');
      // So does a dot off it: the MLA-like sweep's 12 stages at 48 KiB in flight.
      drawn('throughput/ldgsts', 'dots')
        .filter((_, element) => datum(element).x === 48 * KIB)
        .should('have.length', 1)
        .trigger('mouseenter', { force: true });
      cy.get(TOOLTIP)
        .should('be.visible')
        .and('contain', '48 KiB in flight per SM')
        .and('contain', 'LDGSTS: 1 CTA per SM, 256 threads per CTA, 12 pipeline stages, 16 B loads')
        .and('contain', '5.38 TB/s');
      cy.get(`${TOOLTIP} [data-coincident]`).should('not.exist');
      // A dot of the other instruction that lies under the pointed dot is named with it. At
      // 8 KiB, 4 TMA2D stages of a 128 × 4 box (2.11 TB/s) cover 8 LDGSTS stages (2.12 TB/s).
      drawn('throughput/tma', 'dots')
        .filter((_, element) => {
          const { x, y } = datum(element);
          return x === 8 * KIB && y.toFixed(2) === '2.11';
        })
        .should('have.length', 1)
        .trigger('mouseenter', { force: true });
      cy.get(TOOLTIP)
        .should('be.visible')
        .and('contain', 'TMA2D: 1 CTA per SM, 32 threads per CTA, 4 pipeline stages')
        .and('contain', '2.11 TB/s');
      cy.get(`${TOOLTIP} [data-coincident]`).should('have.length', 1);
      cy.get(`${TOOLTIP} [data-coincident="throughput/ldgsts"]`)
        .should(
          'contain',
          'LDGSTS: 1 CTA per SM, 64 threads per CTA, 8 pipeline stages, 16 B loads',
        )
        .and('contain', '2.12 TB/s');
    });

    it('joins the lowest latency of each, with no reference, and hides a series with its dots', () => {
      cy.visit(blackwellPath(SLUG), dismissStarModal);
      chooseOption(METRIC, 'Latency');
      cy.contains('h2', 'Async copy vs. TMA: latency by bytes in flight')
        .should('be.visible')
        .and('contain', LATENCY_CONFIGURATION);
      expectLegendSections(LEGEND);
      withBlackwellCharts(SLUG, (charts) => {
        // TMA was measured in one configuration per bytes in flight: its line is all of it.
        expectDrawn(charts.latency, 'latency_ns', { ldgsts: 34, tma: 0 });
      });
      drawn('latency/ldgsts', 'line').should('have.length', 14);
      drawn('latency/tma', 'line').should('have.length', 9);
      referenceLines(CHART).should('have.length', 0);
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
        '32',
        '64',
        '128',
      ]);

      drawn('latency/ldgsts', 'line')
        .filter((_, element) => datum(element).x === 8 * KIB)
        .should('have.length', 1)
        .trigger('mouseenter', { force: true });
      cy.get(TOOLTIP)
        .should('be.visible')
        .and('contain', '8 KiB in flight per SM')
        .and('contain', 'LDGSTS: 2 CTAs per SM, 256 threads per CTA, 16 B loads')
        .and('contain', '625 ns (1,229 cycles)')
        .and('contain', 'Fastest to slowest')
        .and('contain', '361 to 3,154 cycles');
      // The two slower configurations at 3 KiB are dots above the line (1,154 cycles there).
      drawn('latency/ldgsts', 'dots')
        .filter((_, element) => datum(element).x === 3 * KIB)
        .should('have.length', 2)
        .first()
        .trigger('mouseenter', { force: true });
      cy.get(TOOLTIP)
        .should('be.visible')
        .and('contain', '3 KiB in flight per SM')
        .and('contain', 'LDGSTS: 3 CTAs per SM, 64 threads per CTA, 16 B loads')
        .and('contain', '964 ns (1,895 cycles)');

      // A legend entry stands for the line and the dots of its instruction.
      cy.get(legendLabel('latency/ldgsts')).click();
      chartPoints(CHART, 'latency/ldgsts').should('not.exist');
      dots('latency/ldgsts').should('not.exist');
      cy.get(`#${CHART} path[data-line-key]`).should('have.length', 1);
      drawn('latency/tma', 'line').should('have.length', 9);
      cy.get(`[data-testid="${CHART}-reset-filter"]`).click();
      dots('latency/ldgsts').should('have.length', 34);
    });

    it('keeps the graph on the Chinese page and thins the ticks on a phone', () => {
      cy.visit(blackwellPath(SLUG, 'zh'), dismissStarModal);
      cy.get(`#${CHART} path[data-line-key]`).should('have.length', 2);
      dots('throughput/ldgsts').should('have.length', 100);
      expectLegendSections(LEGEND);

      cy.viewport(390, 844);
      cy.visit(blackwellPath(SLUG), dismissStarModal);
      cy.get(`#${CHART} path[data-line-key]`).should('have.length', 2);
      // Every fourth of the 17 sizes fits side by side.
      expectXTicks(CHART, ['0.25', '1.5', '6', '24', '128']);
      cy.get(`#${CHART} g.x-axis g.tick text`).should(($labels) => {
        const boxes = [...$labels]
          .filter((label) => label.getBoundingClientRect().width > 0)
          .map((label) => label.getBoundingClientRect());
        for (const [index, box] of boxes.entries())
          if (index > 0)
            expect(box.left, 'tick labels do not overlap').to.be.at.least(boxes[index - 1].right);
      });
    });
  });
}
