import { assertSelectedSet } from '../support/ubenchx-sets';
import { chooseOption } from '../support/ubenchx-trainium3/common';

const SWEEP = 'rubin-latency-sweep';
const MMA = 'rubin-mma-shapes';
const BEST_K = 'rubin-mma-best-k';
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

  it('draws the latency sweep: a line per placement, the remote-L2 mark and both cross-die gaps', () => {
    cy.visit('/ubx/rubin/latency-sweep');
    assertSelectedSet('rubin');
    cy.get(`#${SWEEP}`).should('be.visible');
    for (const key of ['own', 'other', 'default', 'remote-l2', 'gap-hbm', 'gap-l2'])
      cy.get(legendLabel(key)).should('exist');
    // Both cross-die marks span the same +402 cycles, one in HBM and one in L2, and each
    // carries the gap beside the mark itself, not in the legend alone.
    cy.get(legendLabel('gap-hbm')).should('contain', '+402.3');
    cy.get(legendLabel('gap-l2')).should('contain', '+402.1');
    cy.get(`#${SWEEP} [data-annotation="gap-hbm"]`).should('have.text', '+402.3 cycles');
    cy.get(`#${SWEEP} [data-annotation="gap-l2"]`).should('have.text', '+402.1 cycles');
    // The hops are drawn as lines, with no p25 to p75 band around them.
    cy.get(`#${SWEEP} [data-band]`).should('not.exist');
    // The three cache marks stand on the x axis.
    cy.get(`#${SWEEP}`)
      .should('contain', 'L1, 256 KiB')
      .and('contain', 'One die’s L2, 64 MiB')
      .and('contain', 'L2, 128 MiB');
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

  it('draws every MMA shape against what the marketed rate would need', () => {
    cy.visit('/ubx/rubin/mma-shapes');
    assertSelectedSet('rubin');
    cy.get(`#${MMA}`).should('be.visible');
    // NVFP4 dense opens the page: 14 shapes, three ISA peaks and the 35 PFLOP/s line.
    cy.get(`#${MMA} [data-reference="marketed"]`).should(
      'contain',
      'the marketed 35 PFLOP/s: 68,108',
    );
    cy.get(`#${MMA} [data-reference="peak-128"]`).should('contain', 'ISA peak, K 128: 65,536');
    cy.get(`#${MMA} [data-reference="peak-64"]`).should('exist');
    cy.get(`#${MMA} [data-reference="peak-96"]`).should('exist');
    // A SOL line for each shape shared memory binds: A from SMEM, never A from TMEM here.
    cy.get(legendLabel('128-1-128-smem-sol')).should('exist');
    cy.get(legendLabel('128-1-128-tmem-sol')).should('not.exist');
    // The sparse instruction is the one format that clears its line, and it says it is preliminary.
    chooseOption('rubin-mma-shapes-format', 'NVFP4 sparse (tcgen05.mma.sp)');
    cy.get(`#${MMA} [data-reference="marketed"]`).should(
      'contain',
      'the marketed 50 PFLOP/s: 97,297',
    );
    cy.contains('preliminary: one tray, one night, no second run').should('be.visible');
    // Sparse K 192 on one SM reads more B than the math hides, even with A in TMEM.
    cy.get(legendLabel('192-1-128-tmem-sol')).should('exist');
  });

  it('serves the MMA shapes through the read-only API', () => {
    cy.request('/api/v1/views/ubenchx?hardware=rubin&test=mma-shapes').then(({ body }) => {
      expect(body.params).to.deep.equal({ hardware: 'rubin', test: 'mma-shapes' });
      expect(body.mmaShapes.series).to.have.length(52);
      expect(body.marketedPflops).to.deep.equal({
        bf16: 4,
        fp8: 17.5,
        mxfp8: 17.5,
        nvfp4: 35,
        'nvfp4-sparse': 50,
      });
      const sparse = body.mmaShapes.series.find(
        (entry: { format: string; k: number; ctaGroup: number; source: string }) =>
          entry.format === 'nvfp4-sparse' &&
          entry.k === 192 &&
          entry.ctaGroup === 2 &&
          entry.source === 'tmem',
      );
      expect(sparse.points.at(-1).flopPerCycleSm).to.equal(98109.9);
      expect(body.charts).to.equal(undefined);
    });
  });

  it('draws the best rate of each format at each K as bars, under each marketed line', () => {
    cy.visit('/ubx/rubin/mma-best-k');
    assertSelectedSet('rubin');
    cy.get(`#${BEST_K}`).should('be.visible');
    cy.get(`#${BEST_K} .rubin-mma-bar`).should('have.length', 10);
    cy.get(`#${BEST_K} .rubin-mma-marketed[data-format="nvfp4"]`).should(
      'contain',
      'Marketed 65,536',
    );
    cy.get(`#${BEST_K} .rubin-mma-marketed[data-format="fp8"]`).should(
      'contain',
      'Marketed 32,768',
    );
    cy.get(`#${BEST_K} .rubin-mma-marketed[data-format="mxfp8"]`).should(
      'contain',
      'Marketed 32,768',
    );
    // Selecting a K in the legend isolates its bars: K 64 is in FP8, MXFP8 and dense NVFP4.
    cy.get(legendLabel('k-64')).click();
    cy.get(`#${BEST_K} .rubin-mma-bar`).should('have.length', 3);
    cy.request('/api/v1/views/ubenchx?hardware=rubin&test=mma-best-k').then(({ body }) => {
      expect(body.mmaBestPerK).to.have.length(10);
      expect(body.marketedFlopPerCycleSm).to.deep.equal({
        bf16: 8192,
        fp8: 32768,
        mxfp8: 32768,
        nvfp4: 65536,
        'nvfp4-sparse': 98304,
      });
    });
  });

  it('draws the sweep on /zh', () => {
    cy.visit('/zh/ubx/rubin/latency-sweep');
    cy.get(`#${SWEEP}`).should('be.visible');
    cy.get(legendLabel('own')).should('contain', '链表位于该 SM 所属的局部性域');
    cy.get(`#${SWEEP}`).should('contain', '单个 die 的 L2，64 MiB');
  });
});
