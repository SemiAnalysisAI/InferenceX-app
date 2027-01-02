export function assertLightSite(saved: string | null): void {
  cy.get('html').should('have.class', 'light').and('not.have.class', 'dark');
  cy.get('html[data-inferencex-embed], html[data-inferencex-skin]').should('not.exist');
  cy.get('html')
    .should('have.css', 'color-scheme')
    .and('match', /^(?:only )?light$/);
  cy.get('[data-testid="theme-toggle"], [data-testid="theme-menu"]').should('not.exist');
  cy.window().should((win) => expect(win.localStorage.getItem('theme')).to.equal(saved));
}

/** Simulate a second tab running an older release or displaying an embedded chart. */
export function changeSavedTheme(theme: string): void {
  cy.window().then((win) => {
    const oldValue = win.localStorage.getItem('theme');
    win.localStorage.setItem('theme', theme);
    win.dispatchEvent(new win.StorageEvent('storage', { key: 'theme', oldValue, newValue: theme }));
  });
}
