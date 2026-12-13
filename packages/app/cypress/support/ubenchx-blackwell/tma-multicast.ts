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
  referenceLines,
  seriesPoints,
  withBlackwellCharts,
} from './common';

const SLUG = 'tma-multicast';
const CHART = 'blackwell-tma-multicast';
const TOOLTIP = `[data-chart-tooltip="${CHART}"]`;
const METRIC = 'blackwell-tma-multicast-metric';
const KIB = 1024;
const TITLE = 'TMA multicast: explicit vs. implicit';
const FILL = 'SMEM fill throughput';
const L2 = 'L2 bytes per SMEM byte';
const SHARINGS = ['baseline', 'explicit', 'implicit'];
/** The measured sizes in KiB. At desktop width only 8 has no tick: it stands too close after 4. */
const SIZES = [
  4, 8, 16, 24, 32, 40, 48, 56, 64, 80, 88, 96, 104, 112, 120, 128, 144, 160, 192, 224,
];
const DESKTOP_TICKS = SIZES.filter((size) => size !== 8).map(String);

const line = (sharing: string) => `#${CHART} path[data-line-key="multicast/${sharing}"]`;

export function tmaMulticastTests() {
  describe('TMA multicast', () => {
    it('draws the fill throughput of the three ways of sharing as the source figure does, as the API serves it', () => {
      cy.visit(blackwellPath(SLUG), dismissStarModal);
      cy.get('[data-testid="ubenchx-test-select"]').should('contain', 'TMA Multicast');
      // Under the title: the benchmark configuration every point shares, which the API serves.
      cy.request(blackwellApi(SLUG)).then(({ body }) => {
        const shared = body.extras.configuration.multicast;
        expect(shared).to.include({
          ctas_per_sm: 1,
          threads_per_cta: 128,
          load_warps_per_cta: 4,
          tiles_in_flight_per_warp: 1,
        });
        cy.contains('h2', TITLE)
          .should('be.visible')
          .and(
            'contain',
            `${shared.ctas_per_sm} CTA per SM · ${shared.threads_per_cta} threads per CTA · ${shared.load_warps_per_cta} load warps per CTA · ${shared.tiles_in_flight_per_warp} tile in flight per warp`,
          );
      });
      cy.get(`[data-testid="${METRIC}"]`).should('contain', FILL);
      expectOptions(METRIC, [FILL, L2]);
      expectLegendSections([
        ['Cluster of 1 CTA', ['Baseline']],
        ['Cluster of 2 CTAs', ['Explicit', 'Implicit']],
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
        // As the figure, the chart has no reference line.
        expect(charts.multicast.references).to.deep.eq([]);
      });
      referenceLines(CHART).should('have.length', 0);
      cy.contains(`#${CHART} text`, 'SMEM fill throughput (TB/s)').should('exist');
      cy.contains(`#${CHART} text`, 'Bytes in flight per SM (KiB)').should('exist');
      // A linear axis with a tick at each measured size, in bare KiB.
      expectXTicks(CHART, DESKTOP_TICKS);
      // The two lines of the cluster of 2 share a colour and differ in the dash; implicit has
      // rings, so it shows where it lies on explicit. The baseline has its own colour.
      cy.get(line('explicit')).then(($explicit) => {
        const colour = $explicit.attr('stroke');
        expect($explicit.attr('stroke-dasharray') ?? 'none').to.eq('none');
        cy.get(line('implicit'))
          .should('have.attr', 'stroke', colour)
          .and('have.attr', 'stroke-dasharray', '6 4');
        cy.get(line('baseline')).should('not.have.attr', 'stroke', colour);
      });
      cy.get(`#${CHART} circle.trn3-open-marker`).should('have.length', 20);
      expectSources(SLUG, ['tma2dmcast_sweep_full.csv']);
    });

    it('redraws the same shapes as L2 bytes per SMEM byte on the range of the figure', () => {
      cy.visit(blackwellPath(SLUG), dismissStarModal);
      chooseOption(METRIC, L2);
      cy.contains('h2', TITLE).should('be.visible');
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
      // From 0.5 (a cluster of 2 sharing every read) to 1 (no sharing), not from zero.
      cy.get(`#${CHART} g.y-axis g.tick text`).should(($ticks) => {
        expect([...$ticks].map((tick) => tick.textContent)).to.deep.eq([
          '0.5',
          '0.6',
          '0.7',
          '0.8',
          '0.9',
          '1.0',
        ]);
      });
      expectXTicks(CHART, DESKTOP_TICKS);
      // A tooltip names the series and the box of its point, the value on the Y-axis first.
      chartPoint(CHART, 'multicast/implicit', 224 * KIB).trigger('mouseenter', { force: true });
      cy.get(TOOLTIP)
        .should('be.visible')
        .and('contain', '224 KiB in flight per SM')
        .and('contain', 'Cluster of 2 CTAs: Implicit')
        .and('contain', '64 × 224 box, 56 KiB per tile')
        .and('contain', '0.628')
        .and('contain', '13.30 TB/s')
        .and('contain', 'Box shapes measured here');
      cy.get(`${TOOLTIP} [data-coincident]`).should('not.exist');
      chartPoint(CHART, 'multicast/implicit', 224 * KIB).trigger('mouseleave', { force: true });
      // Where implicit lies on explicit, the point under the pointer lists the other one.
      chartPoint(CHART, 'multicast/implicit', 4 * KIB).trigger('mouseenter', { force: true });
      cy.get(TOOLTIP).should('be.visible').and('contain', 'Cluster of 2 CTAs: Implicit');
      cy.get(`${TOOLTIP} [data-coincident="multicast/explicit"]`)
        .should('contain', 'Cluster of 2 CTAs: Explicit')
        .and('contain', '0.500');
    });

    it('leaves out only the ticks that would collide on a phone, through the last size', () => {
      cy.viewport(390, 844);
      cy.visit(blackwellPath(SLUG), dismissStarModal);
      chartPoints(CHART).should('have.length', 60);
      cy.get(`#${CHART} g.x-axis g.tick text`).should(($ticks) => {
        const shown = [...$ticks].map((tick) => Number(tick.textContent));
        // Fewer ticks than sizes, each a measured size, from the first to the last.
        expect(shown.length).to.be.within(4, 10);
        for (const tick of shown) expect(SIZES).to.include(tick);
        expect(shown[0]).to.eq(4);
        expect(shown.at(-1)).to.eq(224);
        // Thinned by distance: no two neighbouring tick marks closer than a label needs.
        const places = [...$ticks].map(
          (tick) => tick.parentElement!.querySelector('line')!.getBoundingClientRect().left,
        );
        for (let index = 1; index < places.length; index += 1)
          expect(places[index] - places[index - 1]).to.be.at.least(25);
      });
    });
  });
}
