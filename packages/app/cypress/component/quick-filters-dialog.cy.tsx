import { QuickFiltersDialog } from '@/components/inference/ui/QuickFiltersDialog';
import { PathnameContext } from 'next/dist/shared/lib/hooks-client-context.shared-runtime';
import type { QuickFilters } from '@/components/inference/types';
import { mountWithProviders } from '../support/test-utils';

const availableQuickFilters: QuickFilters = {
  vendors: ['NVIDIA', 'AMD', 'Google', 'AWS'],
  frameworks: ['vllm', 'sglang'],
  deployment: ['single-node', 'multi-node', 'disagg'],
  spec: ['mtp', 'stp'],
  power: ['certified', 'legacy'],
};

describe('QuickFiltersDialog', () => {
  const dialog = '[data-testid="quick-filters-dialog"]';
  const body = '[data-testid="quick-filters-body"]';
  const topology = '[data-testid="quick-filter-topology-options"]';
  const topologies = Array.from({ length: 20 }, (_, i) => `Single|GPU=${i + 1}|TP=1|EP=1`);

  function mountLongList(locale: 'en' | 'zh') {
    mountWithProviders(
      <PathnameContext.Provider value={locale === 'zh' ? '/zh/infx/inference' : '/infx/inference'}>
        <QuickFiltersDialog
          open
          onOpenChange={cy.stub().as('changeOpen')}
          bestPerSku={{ checked: false, onCheckedChange: cy.stub() }}
        />
      </PathnameContext.Provider>,
      {
        inference: {
          availableQuickFilters: { ...availableQuickFilters, topologies },
          quickFilters: { vendors: ['AMD'], frameworks: [], deployment: [], spec: [], power: [] },
        },
      },
    );
  }

  for (const [locale, width, height] of [
    ['en', 375, 812],
    ['zh', 430, 480],
  ] as const) {
    it(`keeps actions below one scrolling list (${locale}, ${width}×${height})`, () => {
      cy.viewport(width, height);
      mountLongList(locale);
      const clear = locale === 'zh' ? '清除筛选' : 'Clear filters';
      const done = locale === 'zh' ? '完成' : 'Done';
      function checkActions() {
        cy.get(dialog).should(([$dialog]) => {
          expect($dialog.scrollHeight).to.equal($dialog.clientHeight);
          const list = $dialog.querySelector(body)!;
          expect(list.scrollHeight).to.be.greaterThan(list.clientHeight);
          for (const label of [clear, done]) {
            const button = [...$dialog.querySelectorAll('button')].find(
              (item) => item.textContent === label,
            )!;
            const rect = button.getBoundingClientRect();
            expect(rect.top).to.be.at.least(list.getBoundingClientRect().bottom);
            expect(rect.bottom).to.be.at.most(height);
          }
        });
      }
      checkActions();
      cy.get(topology).should(([group]) => expect(group.scrollHeight).to.equal(group.clientHeight));
      cy.get(topology).find('button').last().focus();
      cy.focused().should(([button]) => {
        const list = button.closest(body)!;
        expect(list.scrollTop).to.be.greaterThan(0);
        const rect = button.getBoundingClientRect();
        expect(rect.top).to.be.at.least(list.getBoundingClientRect().top);
        expect(rect.bottom).to.be.at.most(list.getBoundingClientRect().bottom);
      });
      checkActions();
      cy.press(Cypress.Keyboard.Keys.SPACE);
      cy.get('@setQuickFilterTopologies').should('have.been.calledOnceWith', [topologies.at(-1)]);
      cy.contains('button', clear).click();
      cy.get('@setQuickFilterVendors').should('have.been.calledOnceWith', []);
      cy.get('@setQuickFilterTopologies').should('have.been.calledWith', []);
      cy.get('@changeOpen').should('not.have.been.called');
      cy.contains('button', done).click();
      cy.get('@changeOpen').should('have.been.calledOnceWith', false);
    });
  }

  it('lets the whole dialog scroll on very short screens', () => {
    cy.viewport(430, 280);
    mountLongList('en');
    cy.get(body).should(([list]) => expect(list.scrollHeight).to.equal(list.clientHeight));
    cy.get(dialog).scrollTo('bottom');
    cy.contains('button', 'Done').click({ scrollBehavior: false });
    cy.get('@changeOpen').should('have.been.calledOnceWith', false);
  });

  it('retains the bounded topology list on desktop', () => {
    cy.viewport(1280, 900);
    mountLongList('en');
    cy.get(body).should(([list]) => expect(list.scrollHeight).to.equal(list.clientHeight));
    cy.get(topology).should(([group]) =>
      expect(group.scrollHeight).to.be.greaterThan(group.clientHeight),
    );
  });

  for (const [locale, width] of [
    ['en', 390],
    ['zh', 1280],
  ] as const) {
    it(`explains every filter on hover without changing selections (${locale}, ${width}px)`, () => {
      cy.viewport(width, 900);
      mountWithProviders(
        <PathnameContext.Provider
          value={locale === 'zh' ? '/zh/infx/inference' : '/infx/inference'}
        >
          <QuickFiltersDialog
            open
            onOpenChange={cy.stub().as('changeOpen')}
            bestPerSku={{ checked: false, onCheckedChange: cy.stub().as('bestPerSku') }}
          />
        </PathnameContext.Provider>,
        { inference: { availableQuickFilters } },
      );
      const explanations = [
        [
          'best-per-sku',
          locale === 'zh'
            ? 'Pareto 前沿在图表中所覆盖的面积'
            : 'chart area its measured Pareto frontier dominates',
        ],
        ['vendor', locale === 'zh' ? '芯片制造商' : 'company that makes the chip'],
        ['framework', 'Dynamo vLLM'],
        ['deployment', locale === 'zh' ? '不同的 worker' : 'across workers'],
        ['spec', 'EAGLE'],
        ['power', locale === 'zh' ? '历史测量' : 'Historical Measurement'],
      ];
      for (const [key, explanation] of explanations) {
        const testId = key === 'power' ? 'measured-power-help' : `option-help-quick-filter-${key}`;
        cy.get(`[data-testid="${testId}"]`)
          .scrollIntoView()
          .should('have.attr', 'aria-label')
          .and('include', locale === 'zh' ? '说明' : 'Help:');
        cy.get(`[data-testid="${testId}"]`).trigger('pointerover', { pointerType: 'mouse' });
        cy.get(`[data-testid="option-help-content-quick-filter-${key}"]`)
          .should('be.visible')
          .and('contain.text', explanation)
          .should(($content) => {
            const bounds = $content[0].getBoundingClientRect();
            expect(bounds.left).to.be.at.least(0);
            expect(bounds.right).to.be.at.most(width);
          });
        cy.get('body').type('{esc}');
        cy.get(`[data-testid="option-help-content-quick-filter-${key}"]`).should('not.exist');
      }
      cy.get('@bestPerSku').should('not.have.been.called');
      cy.get('@changeOpen').should('not.have.been.called');
      for (const action of ['Vendors', 'Frameworks', 'Deployment', 'Spec', 'Power']) {
        cy.get(`@setQuickFilter${action}`).should('not.have.been.called');
      }
    });
  }
});
