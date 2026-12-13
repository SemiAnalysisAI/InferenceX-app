import {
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
  referenceLines,
  seriesPoints,
  withBlackwellCharts,
} from './common';

const SLUG = 'tma';
const CHART = 'blackwell-tma';
const TOOLTIP = `[data-chart-tooltip="${CHART}"]`;
const METRIC = 'blackwell-tma-metric';
const KIB = 1024;

const THROUGHPUT = 'Throughput (TB/s)';
const MBU = 'Memory bandwidth utilization (MBU)';
const LATENCY = 'Latency (ns)';

export function tmaTests() {
  describe('TMA', () => {
    it('draws every throughput row by pipeline stages against the 8 TB/s of HBM, as the API serves it', () => {
      cy.visit(blackwellPath(SLUG), dismissStarModal);
      cy.get('[data-testid="ubenchx-test-select"]').should('contain', 'TMA');
      cy.contains('h2', 'TMA throughput by pipeline stages')
        .should('be.visible')
        .and('contain', '1 CTA per SM, 2D boxes 128 float32 wide');
      cy.get(`[data-testid="${METRIC}"]`).should('contain', THROUGHPUT);
      expectOptions(METRIC, [THROUGHPUT, MBU, LATENCY]);

      expectLegendSections([['Pipeline stages', ['1 stage', '2 stages', '4 stages']]]);
      chartPoints(CHART).should('have.length', 24);
      withBlackwellCharts(SLUG, (charts) => {
        for (const stages of [1, 2, 4])
          expectSeriesPoints(
            CHART,
            `throughput/stages_${stages}`,
            seriesPoints(charts.throughput, `stages_${stages}`, 'throughput_tbps'),
          );
        expect(charts.throughput.references[0].value).to.eq(8);
      });
      referenceLines(CHART).should('have.length', 1).and('have.text', 'B200 HBM: 8 TB/s');
      expectXTicks(CHART, [
        '512 B',
        '1 KiB',
        '2 KiB',
        '4 KiB',
        '8 KiB',
        '16 KiB',
        '32 KiB',
        '64 KiB',
        '128 KiB',
      ]);
      expectSources(SLUG, ['tma2d_tput_results.csv', 'tma2d_lat_results.csv']);

      chartPoint(CHART, 'throughput/stages_1', 128 * KIB).trigger('mouseenter', { force: true });
      cy.get(TOOLTIP)
        .should('be.visible')
        .and('contain', '128 KiB in flight per SM')
        .and('contain', '128 × 256 box (128 KiB) · 1 stage')
        .and('contain', '7.26 TB/s')
        .and('contain', '90.7%')
        .and('contain', 'SM cycles per TMA load');
    });

    it('redraws the same rows as memory bandwidth utilization, with the reference at 100%', () => {
      cy.visit(blackwellPath(SLUG), dismissStarModal);
      chooseOption(METRIC, MBU);
      cy.contains('h2', 'TMA memory bandwidth utilization by pipeline stages').should('be.visible');
      chartPoints(CHART).should('have.length', 24);
      withBlackwellCharts(SLUG, (charts) =>
        expectSeriesPoints(
          CHART,
          'throughput/stages_4',
          seriesPoints(charts.throughput, 'stages_4', 'mbu_pct'),
        ),
      );
      referenceLines(CHART).should('have.length', 1).and('have.text', '100% MBU: 8 TB/s');
      cy.contains(`#${CHART} text`, 'Memory bandwidth utilization (MBU, %)').should('exist');
    });

    it('draws the latency of one load as one line, with no reference', () => {
      cy.visit(blackwellPath(SLUG), dismissStarModal);
      chooseOption(METRIC, LATENCY);
      cy.contains('h2', 'TMA latency of one load')
        .should('be.visible')
        .and('contain', 'one load per CTA, no pipeline');
      expectLegendSections([['', ['TMA']]]);
      chartPoints(CHART).should('have.length', 9);
      withBlackwellCharts(SLUG, (charts) =>
        expectSeriesPoints(CHART, 'latency/tma', seriesPoints(charts.latency, 'tma', 'latency_ns')),
      );
      referenceLines(CHART).should('have.length', 0);
      cy.contains(`#${CHART} text`, 'Latency of one load (ns)').should('exist');
      chartPoint(CHART, 'latency/tma', KIB).trigger('mouseenter', { force: true });
      cy.get(TOOLTIP)
        .should('be.visible')
        .and('contain', '1 KiB in flight per SM')
        .and('contain', '128 × 2 box (1 KiB)')
        .and('contain', '719 ns (1,413 cycles)')
        .and('contain', '1,521 to 3,466 cycles');
    });
  });
}
