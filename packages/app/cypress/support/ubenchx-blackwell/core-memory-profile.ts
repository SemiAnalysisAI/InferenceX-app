import { blackwellApi, blackwellPath, dismissStarModal } from './common';

const SLUG = 'core-memory-profile';
const HEATMAP = '[data-testid="sm-l2-heatmap"]';
const TOOLTIP = '[data-testid="sm-l2-tooltip"]';

export function coreMemoryProfileTests() {
  describe('Core memory-access profile', () => {
    it('shows the B200 SM matrix with the statistics the API serves, and no other device', () => {
      cy.visit(blackwellPath(SLUG), dismissStarModal);
      cy.contains('h1', 'uBenchX Microbenchmarks').should('be.visible');
      cy.get('[data-testid="ubenchx-set-blackwell"]').should('have.attr', 'aria-pressed', 'true');
      cy.get('[data-testid="ubenchx-test-select"]').should('contain', 'Core Memory-Access Profile');
      cy.get('meta[name="robots"]').should('have.attr', 'content').and('contain', 'noindex');
      cy.get('link[rel="alternate"][hreflang="zh-CN"]')
        .invoke('attr', 'href')
        .should('include', '/zh/ubx/blackwell/core-memory-profile');
      // One device per page: no hardware filter and no Ascend panels.
      cy.get('[data-testid="core-profile-hardware"]').should('not.exist');
      cy.get('[data-testid="ascend-core-profiles"]').should('not.exist');
      cy.contains('h2', 'B200 SXM: SM-SM L2 Latency Difference').should('be.visible');
      cy.get(HEATMAP).should('be.visible');
      cy.request(blackwellApi(SLUG)).then(({ body }) => {
        expect(body.params).to.deep.eq({ hardware: 'blackwell', test: SLUG });
        expect(body.charts).to.deep.eq([]);
        const { profile } = body.extras;
        expect(profile.gpu).to.eq('B200 SXM');
        expect(profile.unit).to.eq('clock64 cycles');
        expect(profile.matrix).to.have.length(profile.numSms);
        for (const mean of ['intraGpcMean', 'interGpcSameDieMean', 'crossDieMean'])
          cy.contains(`${profile.stats[mean].toFixed(1)} cycles`).should('be.visible');
        cy.get('[data-testid="sm-l2-device-specs"]')
          .should('contain', profile.metadata.gpu)
          .and('contain', profile.metadata.driver)
          .and('contain', profile.metadata.container);
        // The source is the pull request the API names.
        cy.contains('a', 'PR #3881').should('have.attr', 'href', body.metadata.run.source);
        // The cross-vendor read still serves the same object.
        cy.request('/api/v1/views/ubenchx?test=core-memory-profiles&gpu=B200%20SXM').then(
          (crossVendor) => {
            expect(crossVendor.body.gpus).to.deep.eq([profile]);
          },
        );
      });
    });

    it('keeps the methodology folded until asked', () => {
      cy.visit(blackwellPath(SLUG), dismissStarModal);
      const toggle = '[data-testid="sm-l2-methodology-toggle"]';
      cy.get(toggle).should('have.attr', 'aria-expanded', 'false').and('contain', 'Methodology');
      cy.get('[data-testid="sm-l2-methodology"]').find('p').should('not.exist');
      cy.get(toggle).click();
      cy.get(toggle).should('have.attr', 'aria-expanded', 'true');
      cy.get('[data-testid="sm-l2-methodology"]')
        .find('p')
        .should('be.visible')
        .and('contain', 'clock64()');
    });

    it('opens from the legacy sm-l2-distance URL and keeps a pinned tooltip on its cell', () => {
      cy.visit('/ubx/sm-l2-distance', dismissStarModal);
      cy.location('pathname').should('equal', blackwellPath(SLUG));
      cy.get(HEATMAP).should('be.visible');
      cy.get(`${HEATMAP} svg rect`).last().as('overlay');
      cy.get('@overlay').click(520, 120, { force: true });
      cy.get(TOOLTIP)
        .should('have.css', 'display', 'block')
        .invoke('text')
        .then((pinned) => {
          cy.get('@overlay').trigger('mousemove', 60, 60, { force: true });
          cy.get(TOOLTIP).should('have.css', 'display', 'block').and('have.text', pinned);
        });
    });

    it('keeps its Chinese copy on the /zh page, reached from the legacy URL too', () => {
      cy.visit('/zh/ubx/sm-l2-distance', dismissStarModal);
      cy.location('pathname').should('equal', blackwellPath(SLUG, 'zh'));
      cy.get('[data-testid="ubenchx-set-blackwell"]').should('have.attr', 'aria-pressed', 'true');
      cy.get('[data-testid="ubenchx-test-select"]').should('contain', '核心访存特征');
      cy.contains('h2', 'B200 SXM: SM 间 L2 延迟差异').should('exist');
      cy.get(HEATMAP).should('exist');
      cy.get('[data-testid="core-profile-hardware"]').should('not.exist');
      cy.get('[data-testid="ascend-core-profiles"]').should('not.exist');
    });
  });
}
