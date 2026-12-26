import { assertSelectedSet } from '../support/ubenchx-sets';

const SWEEP = 'rubin-latency-sweep';
const legendLabel = (seriesKey: string) =>
  `[data-testid="chart-legend"] label[for="checkbox-${seriesKey}"]`;

describe('uBenchX Rubin set', () => {
  for (const prefix of ['', '/zh'])
    it(`draws the SM-to-SM heatmap with its block means${prefix && ' in Chinese'}`, () => {
      cy.visit(`${prefix}/ubx/rubin/sm-l2-latency`);
      if (!prefix) assertSelectedSet('rubin');
      cy.get('[data-testid="sm-l2-heatmap"] svg image').should('have.attr', 'href');
      cy.get('[data-testid="sm-l2-block-mean"]').should('have.length', 4);
      cy.get('[data-testid="sm-l2-block-mean"]').first().should('contain', '29.3');
      // The measured TPC skyline of the same run is the second half of the subtitle, per die.
      cy.contains(prefix ? 'TPC Skyline：22 个 GPC，106 个 TPC' : 'TPC skyline: 22 GPCs, 106 TPCs')
        .should('contain', 'die 0 [14, 12, 12, 8, 1, 1, 1, 1, 1]')
        .and('contain', 'die 1 [14, 12, 12, 8, 1, 1, 1, 1, 1, 1, 1, 1, 1]');
    });

  it('draws the latency sweep: one line per placement, the two bands and the remote-L2 mark', () => {
    cy.visit('/ubx/rubin/latency-sweep');
    assertSelectedSet('rubin');
    cy.get(`#${SWEEP}`).should('be.visible');
    for (const key of ['own', 'other', 'default', 'remote-l2'])
      cy.get(legendLabel(key)).should('exist');
    // The default list is a 50/50 mix, so its hops are bimodal and it has no band.
    cy.get(`#${SWEEP} [data-band="own-band"]`).should('exist');
    cy.get(`#${SWEEP} [data-band="other-band"]`).should('exist');
    cy.get(`#${SWEEP} [data-band="default-band"]`).should('not.exist');
    // Both cache marks stand on the x axis, and the inferred one says so.
    cy.get(`#${SWEEP}`)
      .should('contain', 'L2, 126 MiB')
      .and('contain', 'One die’s L2 share, 63 MiB (inferred, not measured)');
  });

  it('serves the sweep the page draws through the read-only API', () => {
    cy.request('/api/v1/views/ubenchx?hardware=rubin&test=latency-sweep').then(({ body }) => {
      expect(body.params).to.deep.equal({ hardware: 'rubin', test: 'latency-sweep' });
      const placements = body.latencySweep.series.map(
        (entry: { placement: string }) => entry.placement,
      );
      expect(placements).to.deep.equal(['own', 'other', 'default']);
      for (const entry of body.latencySweep.series) expect(entry.points).to.have.length(97);
      expect(body.latencySweep.remoteL2.cycles).to.equal(715);
      // The plateaus the figure labels: the cross-die penalty is the +402 cycles of exp 042.
      const plateau = (placement: string) =>
        body.latencySweep.series
          .find((entry: { placement: string }) => entry.placement === placement)
          .points.at(-1).mean;
      expect(plateau('own')).to.be.closeTo(720, 0.5);
      expect(plateau('other')).to.be.closeTo(1123, 0.5);
      expect(plateau('other') - plateau('own')).to.be.closeTo(402, 0.5);
      expect(body.charts).to.equal(undefined);
    });
  });

  it('draws the sweep on /zh', () => {
    cy.visit('/zh/ubx/rubin/latency-sweep');
    cy.get(`#${SWEEP}`).should('be.visible');
    cy.get(legendLabel('own')).should('contain', '链表位于该 SM 所属的局部性域');
    cy.get(`#${SWEEP}`).should('contain', '单个 die 的 L2 份额，63 MiB（推断值，未实测）');
  });
});
