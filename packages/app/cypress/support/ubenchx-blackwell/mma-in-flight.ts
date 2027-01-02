import {
  blackwellApi,
  blackwellPath,
  chartPoint,
  chartPoints,
  chooseOption,
  dismissStarModal,
  expectLegendSections,
  expectOptions,
  expectSeriesPoints,
  expectSources,
  expectXTicks,
  hideLegendSeries,
  referenceLines,
  withBlackwellCharts,
  type ApiChart,
} from './common';

const SLUG = 'mma-in-flight';
const CHART = 'blackwell-mma-in-flight';
const TOOLTIP = `[data-chart-tooltip="${CHART}"]`;
const PRECISION = `${CHART}-precision`;
const MODE = `${CHART}-mode`;
const METRIC = `${CHART}-metric`;
const THROUGHPUT = 'Throughput';
const LATENCY = 'Latency';
const UTILIZATION = 'FLOP Utilization (%)';
const SIZES = [64, 80, 96, 112, 128, 256];
const DEPTHS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '10'];

/** The rows the page draws of one API series, as `[in-flight MMAs, value]` by rising count. */
const drawn = (chart: ApiChart, series: string, column: string) =>
  chart.series
    .find((entry) => entry.key === series)!
    .rows.filter((row) => row.best === true)
    .map((row) => [row.in_flight_mmas as number, row[column] as number] as const)
    .toSorted((a, b) => a[0] - b[0]);

/** Asserts every line of the chart on the page against a column of an API chart. */
function expectChart(chartId: string, column: string) {
  chartPoints(CHART).should('have.length', 60);
  withBlackwellCharts(SLUG, (charts) => {
    for (const n of SIZES)
      expectSeriesPoints(CHART, `${chartId}/n${n}`, drawn(charts[chartId], `n${n}`, column));
  });
}

/** The values drawn at one number of in-flight MMAs, per N, to one decimal. */
function expectValuesAt(chartId: string, depth: number, expected: readonly number[]) {
  chartPoints(CHART).should(($points) => {
    const points = [...$points].map(
      (point) =>
        (point as unknown as { __data__: { seriesKey: string; x: number; y: number } }).__data__,
    );
    expect(
      SIZES.map((n) =>
        Number(
          points
            .find((point) => point.seriesKey === `${chartId}/n${n}` && point.x === depth)!
            .y.toFixed(1),
        ),
      ),
    ).to.deep.eq(expected);
  });
}

const expectYTicks = (labels: readonly string[]) =>
  cy.get(`#${CHART} g.y-axis g.tick text`).should(($ticks) => {
    expect([...$ticks].map((tick) => tick.textContent)).to.deep.eq(labels);
  });

export function mmaInFlightTests() {
  describe('MMA in-flight instruction count', () => {
    it('opens on the first choice of each control and draws throughput per N as the API serves it', () => {
      cy.visit(blackwellPath(SLUG), dismissStarModal);
      cy.get('[data-testid="ubenchx-test-select"]').should(
        'contain',
        'Performance at Different In-Flight Instruction Count',
      );
      cy.get(`[data-testid="${PRECISION}"]`).should('contain', '4-bit');
      cy.get(`[data-testid="${MODE}"]`).should('contain', '1SM');
      cy.get(`[data-testid="${METRIC}"]`).should('contain', THROUGHPUT);
      expectOptions(PRECISION, ['4-bit', '8-bit', '16-bit']);
      expectOptions(MODE, ['1SM', '2SM']);
      expectOptions(METRIC, [THROUGHPUT, LATENCY, UTILIZATION]);
      // Under the title: the benchmark configuration every drawn point shares, which the API serves.
      cy.request(blackwellApi(SLUG)).then(({ body }) => {
        const shared = body.extras.configuration['4-bit-1sm'];
        expect(shared).to.include({
          ab_layout: 'TS',
          cluster_ctas: 1,
          threads_per_cta: 128,
          bursts_per_run: 1000,
          format: 'F4',
          m: 128,
          k: 64,
        });
        cy.contains('h2', 'Throughput vs. in-flight instructions: 4-bit formats, 1SM MMA')
          .should('be.visible')
          .and(
            'contain',
            `${shared.ab_layout} layout · 1 CTA · ${shared.threads_per_cta} threads per CTA · M=${shared.m} · K=${shared.k} · 1,000 bursts per run`,
          );
      });
      // One line per N, named as in the source figure, under no heading.
      expectLegendSections([['', SIZES.map((n) => `N=${n}`)]]);
      cy.get(`#${CHART} path[data-line-key]`).should('have.length', 6);
      expectChart('4-bit-1sm', 'throughput_flops_per_cycle');
      // The peak of the precision and mode is a dotted line, labelled as the figure labels it,
      // and the top tick of the axis.
      withBlackwellCharts(SLUG, (charts) => {
        expect(charts['4-bit-1sm'].references.map(({ key, value }) => [key, value])).to.deep.eq([
          ['peak', 32768],
        ]);
      });
      referenceLines(CHART)
        .should('have.length', 1)
        .and('have.attr', 'data-reference', 'peak')
        .find('text')
        .should('have.text', '4-bit peak: 32,768 FLOP/cycle');
      expectYTicks(['0', '8,192', '16,384', '24,576', '32,768']);
      cy.contains(`#${CHART} text`, 'Throughput (FLOP/cycle)').should('exist');
      cy.contains(`#${CHART} text`, 'Number of in-flight MMAs').should('exist');
      expectXTicks(CHART, DEPTHS);
      expectSources(SLUG, ['tput_ts_small_depth.csv']);
    });

    it('draws the panels of the source figure as FLOP Utilization (%), with its printed values', () => {
      cy.visit(blackwellPath(SLUG), dismissStarModal);
      chooseOption(PRECISION, '8-bit');
      chooseOption(METRIC, UTILIZATION);
      cy.contains(
        'h2',
        'FLOP utilization vs. in-flight instructions: 8-bit formats, 1SM MMA',
      ).should('contain', 'TS layout · 1 CTA · 128 threads per CTA · M=128 · K=32');
      expectChart('8-bit-1sm', 'flop_utilization_pct');
      // The labels depth_scaling_8bit.png prints on its 1SM panel at 4 in-flight MMAs.
      expectValuesAt('8-bit-1sm', 4, [52.7, 58.2, 62.6, 66.1, 69, 81.7]);
      // The figure's axis: 0 to 100% in steps of 10, the peak a dotted line at 100%.
      expectYTicks(['0', '10', '20', '30', '40', '50', '60', '70', '80', '90', '100']);
      cy.contains(`#${CHART} text`, 'FLOP Utilization (%)').should('exist');
      referenceLines(CHART)
        .should('have.length', 1)
        .and('have.attr', 'data-reference', 'full_utilization')
        .find('text')
        .should('have.text', '8-bit peak: 16,384 FLOP/cycle');

      chooseOption(MODE, '2SM');
      cy.contains(
        'h2',
        'FLOP utilization vs. in-flight instructions: 8-bit formats, 2SM MMA',
      ).should(
        'contain',
        'TS layout · 2 CTAs in one cluster · 128 threads per CTA · M=256 · K=32 · 1,000 bursts per run',
      );
      expectChart('8-bit-2sm', 'flop_utilization_pct');
      // The labels of the 2SM panel.
      expectValuesAt('8-bit-2sm', 4, [46.6, 52.2, 56.7, 60.4, 63.6, 77.7]);
      referenceLines(CHART).find('text').should('have.text', '8-bit peak: 32,768 FLOP/cycle');
      // A tooltip names the burst, the N with the drawn format and M, and the three measures,
      // the one on the Y-axis first.
      chartPoint(CHART, '8-bit-2sm/n128', 4).trigger('mouseenter', { force: true });
      cy.get(TOOLTIP)
        .should('be.visible')
        .and('contain', '4 in-flight MMAs')
        .and('contain', 'N=128 · S8 · M=256')
        .and('contain', '63.6%')
        .and('contain', '20,833 FLOP/cycle')
        .and('contain', '402.7 cycles')
        .and('contain', 'Cycles per MMA')
        .and('contain', '100.7')
        .and('contain', 'Configurations measured here');
      cy.get(TOOLTIP).should(($tooltip) => {
        const text = $tooltip.text();
        expect(text.indexOf(UTILIZATION)).to.be.lessThan(text.indexOf('FLOP/cycle'));
      });
    });

    it('draws the latency of a burst without a reference line, and hides a line from the legend', () => {
      cy.visit(blackwellPath(SLUG), dismissStarModal);
      chooseOption(METRIC, LATENCY);
      cy.contains('h2', 'Latency vs. in-flight instructions: 4-bit formats, 1SM MMA').should(
        'be.visible',
      );
      expectChart('4-bit-1sm', 'latency_cycles');
      referenceLines(CHART).should('have.length', 0);
      cy.contains(`#${CHART} text`, 'Latency of a burst (cycles)').should('exist');
      // One MMA in flight: the burst is the single instruction.
      chartPoint(CHART, '4-bit-1sm/n64', 1).trigger('mouseenter', { force: true });
      cy.get(TOOLTIP)
        .should('be.visible')
        .and('contain', '1 in-flight MMA')
        .and('not.contain', '1 in-flight MMAs')
        .and('contain', 'N=64 · F4 · M=128')
        .and('contain', '151.5 cycles');
      chartPoint(CHART, '4-bit-1sm/n64', 1).trigger('mouseleave', { force: true });
      // A line leaves with its legend entry; the others stay.
      hideLegendSeries('4-bit-1sm/n256');
      chartPoints(CHART).should('have.length', 50);
      chartPoints(CHART, '4-bit-1sm/n256').should('have.length', 0);
      cy.get(`[data-testid="${CHART}-reset-filter"]`).click();
      chartPoints(CHART).should('have.length', 60);
    });

    it('keeps every tick of the ten burst sizes on a phone, and serves the Chinese page', () => {
      cy.viewport(390, 844);
      cy.visit(blackwellPath(SLUG), dismissStarModal);
      chartPoints(CHART).should('have.length', 60);
      expectXTicks(CHART, DEPTHS);
      cy.visit(blackwellPath(SLUG, 'zh'), dismissStarModal);
      chartPoints(CHART).should('have.length', 60);
      cy.get('[data-testid="ubenchx-chart-controls"]').should('contain', THROUGHPUT).click();
      cy.get(`[data-testid="${METRIC}"]`).should('be.visible').and('contain', THROUGHPUT);
    });
  });
}
