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

const SLUG = 'tma-multicast';
const CHART = 'blackwell-tma-multicast';
const TOOLTIP = `[data-chart-tooltip="${CHART}"]`;
const METRIC = 'blackwell-tma-multicast-metric';
const KIB = 1024;
const FILL = 'Shared memory fill throughput (TB/s)';
const L2 = 'L2 bytes read per shared memory byte';
const SHARINGS = ['baseline', 'explicit', 'implicit'];

export function tmaMulticastTests() {
  describe('TMA multicast', () => {
    it('draws the fill throughput of the three ways of sharing on a linear axis, as the API serves it', () => {
      cy.visit(blackwellPath(SLUG), dismissStarModal);
      cy.get('[data-testid="ubenchx-test-select"]').should('contain', 'TMA Multicast');
      cy.contains('h2', 'TMA multicast: shared memory fill throughput')
        .should('be.visible')
        .and('contain', 'best box shape at each bytes in flight');
      cy.get(`[data-testid="${METRIC}"]`).should('contain', FILL);
      expectOptions(METRIC, [FILL, L2]);
      expectLegendSections([
        ['Cluster of 1 CTA', ['No sharing']],
        ['Cluster of 2 CTAs', ['Explicit multicast', 'Implicit multicast']],
      ]);
      // Twenty bytes-in-flight values per way of sharing, each at its best box shape.
      chartPoints(CHART).should('have.length', 60);
      withBlackwellCharts(SLUG, (charts) => {
        for (const sharing of SHARINGS)
          expectSeriesPoints(
            CHART,
            `multicast/${sharing}`,
            seriesPoints(charts.multicast, sharing, 'smem_fill_tbps', true),
          );
        expect(charts.multicast.references[0]).to.include({ key: 'hbm_peak', value: 8 });
      });
      referenceLines(CHART).should('have.length', 1).and('have.text', 'B200 HBM: 8 TB/s');
      expectXTicks(CHART, [
        '0 B',
        '32 KiB',
        '64 KiB',
        '96 KiB',
        '128 KiB',
        '160 KiB',
        '192 KiB',
        '224 KiB',
      ]);
      expectSources(SLUG, ['tma2dmcast_sweep_full.csv']);
    });

    it('redraws the same shapes as L2 bytes read per shared memory byte, without the HBM line', () => {
      cy.visit(blackwellPath(SLUG), dismissStarModal);
      chooseOption(METRIC, L2);
      cy.contains('h2', 'TMA multicast: L2 bytes read per shared memory byte').should('be.visible');
      chartPoints(CHART).should('have.length', 60);
      withBlackwellCharts(SLUG, (charts) => {
        for (const sharing of SHARINGS)
          expectSeriesPoints(
            CHART,
            `multicast/${sharing}`,
            seriesPoints(charts.multicast, sharing, 'l2_bytes_per_smem_byte', true),
          );
      });
      referenceLines(CHART).should('have.length', 0);
      cy.contains(`#${CHART} text`, L2).should('exist');
      chartPoint(CHART, 'multicast/implicit', 224 * KIB).trigger('mouseenter', { force: true });
      cy.get(TOOLTIP)
        .should('be.visible')
        .and('contain', '224 KiB in flight per SM')
        .and('contain', '64 × 224 box (56 KiB per load)')
        .and('contain', '13.30 TB/s')
        .and('contain', '0.63')
        .and('contain', 'Box shapes measured here');
    });
  });
}
