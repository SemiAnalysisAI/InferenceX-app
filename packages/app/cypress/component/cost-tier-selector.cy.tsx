import { PathnameContext } from 'next/dist/shared/lib/hooks-client-context.shared-runtime';

import { CostTierSelector } from '@/components/inference/ui/CostTierSelector';
import { checkA11y } from '../support/axe';
import { mountWithProviders } from '../support/test-utils';

// The selector's behaviour is covered in src/components/inference/ui/CostTierSelector.test.tsx.
// The axe audit stays in a browser, where color contrast can be computed.
describe('CostTierSelector', () => {
  for (const [width, height, zh] of [
    [375, 667, false],
    [812, 375, true],
  ] as const) {
    it(`keeps the locked tier dialog reachable at ${width}×${height}`, () => {
      cy.viewport(width, height);
      mountWithProviders(
        <PathnameContext.Provider value={zh ? '/zh/infx/inference' : '/infx/inference'}>
          <CostTierSelector />
        </PathnameContext.Provider>,
        { inference: { selectedYAxisMetric: 'y_costh' }, globalFilters: {} },
      );
      const trigger = '[data-testid="cost-tier-selector"]';
      const dialog = '[data-testid="tco-model-dialog"]';
      const body = '[data-slot="tco-model-body"]';
      cy.get(trigger).invoke('text').as('tier');
      cy.get(trigger).click();
      cy.get('[data-testid="cost-tier-locked-rent_on_demand"]').click();
      cy.get(dialog).should(($dialog) => {
        const bounds = $dialog[0].getBoundingClientRect();
        expect(bounds.top).to.be.at.least(0);
        expect(bounds.bottom).to.be.at.most(height);
        expect($dialog[0].scrollWidth).to.be.at.most($dialog[0].clientWidth);
        const content = $dialog.find(body)[0];
        expect(content.getAttribute('aria-label')).to.equal(
          zh ? '价格档位与 TCO 模型说明' : 'Pricing tiers and TCO model details',
        );
        if (width < 768) {
          const title = $dialog.find('h2')[0].getBoundingClientRect();
          const close = $dialog.children('button')[0].getBoundingClientRect();
          expect(title.right).to.be.at.most(close.left);
        }
        expect(content.clientHeight).to.be.greaterThan(0);
        expect(content.scrollHeight).to.be.greaterThan(content.clientHeight);
      });
      cy.get(body).scrollTo('bottom');
      cy.get(`${body} p`).last().should('be.visible');
      cy.get(`${dialog} > button`).should('be.visible');
      cy.get('[data-testid="tco-model-dialog-link"]')
        .should('be.visible')
        .and('have.attr', 'href', 'https://semianalysis.com/ai-cloud-tco-model/');
      cy.contains('button', zh ? '暂不需要' : 'Not now').click({ scrollBehavior: false });
      cy.get(dialog).should('not.exist');
      cy.get<string>('@tier').then((tier) => cy.get(trigger).should('have.text', tier));
    });
  }

  describe('on a hyperscaler-tier cost metric', () => {
    beforeEach(() => {
      mountWithProviders(<CostTierSelector />, {
        inference: { selectedYAxisMetric: 'y_costh' },
        globalFilters: {},
      });
    });

    it('has no detectable a11y violations', () => {
      checkA11y('[data-testid="cost-tier-selector"]');
    });
  });
});
