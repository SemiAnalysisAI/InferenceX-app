const selectCustomPowerMetric = () => {
  cy.get('[data-testid="yaxis-metric-selector"]').click('right', { scrollBehavior: 'center' });
  cy.get('[data-slot="select-item"]')
    .contains('Token Throughput per All in Utility MW (Custom User Values)')
    .click({ force: true });
};

describe('Custom User Values', () => {
  beforeEach(() => {
    cy.window().then((win) => {
      win.localStorage.setItem('inferencex-star-modal-dismissed', String(Date.now()));
    });
    cy.visit('/infx/inference?g_model=DeepSeek-V4-Pro');
    cy.get('[data-testid="model-selector"]').should('be.visible');
  });

  describe('Custom Chip Costs', () => {
    it('re-prices the chart as a badge is edited', () => {
      cy.get('[data-testid="cost-tier-selector"]').first().click();
      cy.get('[data-testid="cost-tier-custom"]').click();
      cy.scatterPoints()
        .should('have.length.greaterThan', 0)
        .then((points) => {
          const initialY = points[0].datum.y;
          cy.get('[data-testid="inference-tco-badge"] input[id^="cost-input-"]').each(($input) => {
            cy.wrap($input).clear().type('9999');
          });
          cy.scatterPoints().should((next) => {
            expect(next[0].datum.y).to.not.equal(initialY);
          });
        });
    });

    it('opens a link to a custom cost chart with the published prices', () => {
      cy.visit('/infx/inference?g_model=DeepSeek-V4-Pro&i_metric=y_costUser');
      cy.scatterPoints().should('have.length.greaterThan', 0);
      cy.get('[data-testid="cost-tier-selector"]')
        .first()
        .should('contain.text', 'Custom User Values');
      cy.get('[data-testid="inference-tco-badge"] input[id^="cost-input-"]')
        .first()
        .should('not.have.value', '');
    });

    it('editing a badge on a published tier switches to the custom tier', () => {
      cy.get('[data-testid="cost-tier-selector"]').first().click();
      cy.get('[data-testid="cost-tier-hyperscaler"]').click();
      cy.get('[data-testid="cost-tier-selector"]')
        .first()
        .should('contain.text', 'Owning at Large Hyperscaler Volume');
      cy.get('[data-testid="inference-tco-badge"] input[id^="cost-input-"]')
        .first()
        .should('be.enabled')
        .then(([input]) => {
          cy.get(`[id="${input.id}"]`).type('{selectall}7');
          cy.get(`[id="${input.id}"]`).should('have.value', '7');
        });
      cy.get('[data-testid="cost-tier-selector"]')
        .first()
        .should('contain.text', 'Custom User Values');
    });
  });

  describe('Custom Chip Powers', () => {
    it('Calculate button applies the newly entered power values (regression: stale closure)', () => {
      selectCustomPowerMetric();
      cy.get('[data-testid="custom-powers-section"]').scrollIntoView().should('be.visible');

      cy.get('[data-testid="custom-powers-calculate"]').click();
      cy.scatterPoints()
        .should('have.length.greaterThan', 0)
        .then((points) => {
          const initialY = points[0].datum.y;
          cy.get('[data-testid="custom-powers-section"] input[id^="cost-input-"]').each(
            ($input) => {
              cy.wrap($input).clear().type('99999');
            },
          );

          cy.get('[data-testid="custom-powers-calculate"]').click();

          cy.scatterPoints().should((next) => {
            expect(next[0].datum.y).to.not.equal(initialY);
          });
        });
    });
  });
});
