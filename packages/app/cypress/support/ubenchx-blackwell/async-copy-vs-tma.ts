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
  referenceLines,
  seriesPoints,
  withBlackwellCharts,
} from './common';

const SLUG = 'async-copy-vs-tma';
const CHART = 'blackwell-async-copy-vs-tma';
const TOOLTIP = `[data-chart-tooltip="${CHART}"]`;
const METRIC = 'blackwell-async-copy-vs-tma-metric';
const KIB = 1024;
const LEGEND = [['Load instruction', ['Async copy (LDGSTS)', 'TMA']]] as const;

export function asyncCopyVsTmaTests() {
  describe('Async copy vs. TMA', () => {
    it('draws both instructions at their best configuration, as the API serves them', () => {
      cy.visit(blackwellPath(SLUG), dismissStarModal);
      cy.get('[data-testid="ubenchx-test-select"]').should('contain', 'Async Copy vs. TMA');
      cy.contains('h2', 'Async copy (LDGSTS) vs. TMA throughput')
        .should('be.visible')
        .and('contain', 'best configuration of each at each bytes in flight');
      expectOptions(METRIC, [
        'Throughput (TB/s)',
        'Memory bandwidth utilization (MBU)',
        'Latency (ns)',
      ]);
      expectLegendSections(LEGEND);
      // 16 bytes-in-flight values for async copy and 9 for TMA.
      chartPoints(CHART).should('have.length', 25);
      withBlackwellCharts(SLUG, (charts) => {
        for (const instruction of ['ldgsts', 'tma'])
          expectSeriesPoints(
            CHART,
            `throughput/${instruction}`,
            seriesPoints(charts.throughput, instruction, 'throughput_tbps'),
          );
      });
      referenceLines(CHART).should('have.length', 1).and('have.text', 'B200 HBM: 8 TB/s');
      expectSources(SLUG, [
        'ldgsts_tput.csv',
        'tma2d_tput_results.csv',
        'ldgsts_lat_results.csv',
        'tma2d_lat_results.csv',
      ]);

      chartPoint(CHART, 'throughput/tma', 64 * KIB).trigger('mouseenter', { force: true });
      cy.get(TOOLTIP)
        .should('be.visible')
        .and('contain', '64 KiB in flight per SM')
        .and('contain', '1 CTA per SM, 4 stages, 128 x 32 box')
        .and('contain', '7.22 TB/s')
        .and('contain', '90.3%')
        .and('contain', 'Configurations measured here');
    });

    it('compares the latency of one load, with no reference', () => {
      cy.visit(blackwellPath(SLUG), dismissStarModal);
      chooseOption(METRIC, 'Latency (ns)');
      cy.contains('h2', 'Async copy (LDGSTS) vs. TMA latency of one load').should('be.visible');
      expectLegendSections(LEGEND);
      chartPoints(CHART).should('have.length', 23);
      withBlackwellCharts(SLUG, (charts) => {
        for (const instruction of ['ldgsts', 'tma'])
          expectSeriesPoints(
            CHART,
            `latency/${instruction}`,
            seriesPoints(charts.latency, instruction, 'latency_ns'),
          );
      });
      referenceLines(CHART).should('have.length', 0);
      chartPoint(CHART, 'latency/ldgsts', 8 * KIB).trigger('mouseenter', { force: true });
      cy.get(TOOLTIP)
        .should('be.visible')
        .and('contain', '8 KiB in flight per SM')
        .and('contain', '2 CTAs per SM, 8 warps, 16 B loads')
        .and('contain', '625 ns (1,229 cycles)');

      chooseOption(METRIC, 'Memory bandwidth utilization (MBU)');
      cy.contains('h2', 'Async copy (LDGSTS) vs. TMA memory bandwidth utilization').should(
        'be.visible',
      );
      referenceLines(CHART).should('have.length', 1).and('have.text', '100% MBU: 8 TB/s');
    });
  });
}
