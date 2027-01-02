export const expandLegendAdvanced = (): void => {
  cy.get('[data-testid="legend-display-controls"]')
    .first()
    .then(($controls) => {
      const toggle = $controls.find('[data-testid="legend-display-toggle"][aria-expanded="false"]');
      if (toggle.length > 0) cy.wrap(toggle).click();
    });
  cy.get('[data-testid="legend-advanced-toggle"]')
    .first()
    .then(($btn) => {
      if ($btn.attr('aria-expanded') !== 'true') {
        cy.wrap($btn).click();
      }
    });
};
