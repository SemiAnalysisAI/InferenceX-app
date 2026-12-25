import { assertSelectedSet } from '../support/ubenchx-sets';

describe('uBenchX Rubin set', () => {
  for (const prefix of ['', '/zh'])
    it(`draws the SM-to-SM heatmap with its block means${prefix && ' in Chinese'}`, () => {
      cy.visit(`${prefix}/ubx/rubin/sm-l2-latency`);
      if (!prefix) assertSelectedSet('rubin');
      cy.get('[data-testid="sm-l2-heatmap"] svg image').should('have.attr', 'href');
      cy.get('[data-testid="sm-l2-block-mean"]').should('have.length', 4);
      cy.get('[data-testid="sm-l2-block-mean"]').first().should('contain', '29.3');
    });
});
