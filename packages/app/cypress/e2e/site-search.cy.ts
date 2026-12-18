const LLMS_TXT = `# InferenceX by SemiAnalysis

## Chip Pages

- [NVIDIA B200](https://inferencex.semianalysis.com/chips/b200): specs, pricing and benchmarks
- [AMD Instinct MI355X](https://inferencex.semianalysis.com/chips/mi355x): specs, pricing and benchmarks
`;

function stubPage(title: string, main: string): string {
  return `<!doctype html><html><head><title>${title} | InferenceX</title></head><body><main>${main}</main></body></html>`;
}

function stubSite() {
  // Production builds ship /site-search/<locale>.json; hide it so these tests cover the
  // page-by-page fallback that `next dev` uses.
  cy.intercept('GET', '/site-search/*.json', { statusCode: 404, body: '' }).as('index');
  cy.intercept(
    { method: 'GET', headers: { accept: 'text/html' } },
    {
      body: stubPage('Other page', '<p>Unrelated content.</p>'),
      headers: { 'content-type': 'text/html' },
    },
  );
  cy.intercept('GET', '/llms.txt', {
    body: LLMS_TXT,
    headers: { 'content-type': 'text/plain' },
  }).as('llms');
  cy.intercept('GET', '/chips/b200', {
    body: stubPage('NVIDIA B200', '<h2 id="power">Power</h2><p>The B200 draws 1000 W at TDP.</p>'),
    headers: { 'content-type': 'text/html' },
  }).as('b200');
  cy.intercept('GET', '/chips/mi355x', {
    body: stubPage('AMD Instinct MI355X', '<h2 id="memory">Memory</h2><p>288 GB of HBM3E.</p>'),
    headers: { 'content-type': 'text/html' },
  });
}

describe('Site search', () => {
  beforeEach(() => {
    stubSite();
  });

  it('does not load the search chunk or fetch pages until opened', () => {
    cy.visit('/about');
    cy.get('[data-testid="site-search-toggle"]').should(
      'have.attr',
      'aria-label',
      'Search InferenceX',
    );
    cy.get('[data-testid="site-search-dialog"]').should('not.exist');
    cy.get('@llms.all').should('have.length', 0);
    cy.get('@index.all').should('have.length', 0);
  });

  it('indexes the current page immediately and crawled pages as they load', () => {
    cy.visit('/about');
    cy.get('[data-testid="site-search-toggle"]').click();
    cy.get('[data-testid="site-search-input"]').should('be.focused').type('watts');
    cy.wait('@b200');
    cy.get('[data-testid="site-search-result"]')
      .first()
      .should('have.attr', 'href', '/chips/b200#power')
      .and('contain.text', 'NVIDIA B200')
      .and('contain.text', 'Power');
  });

  it('keeps results out of Tab order and returns focus to the search button on Escape', () => {
    cy.visit('/about');
    cy.get('[data-testid="site-search-toggle"]').click();
    const input = '[data-testid="site-search-input"]';
    cy.get(input).should('be.focused').and('have.attr', 'aria-label', 'Search InferenceX');
    cy.get(input).should('not.have.attr', 'aria-controls');
    cy.get(input).type('b200');
    cy.get('[data-testid="site-search-results"]').should('be.visible');
    cy.get('[data-testid="site-search-result"]').each(($result) => {
      expect($result).to.match('a[href][role="option"][tabindex="-1"]');
    });
    cy.get(input).type('{downarrow}').should('be.focused');
    cy.get('[data-testid="site-search-results"] [role="option"][aria-selected="true"]').should(
      ($active) => {
        const field = $active[0].ownerDocument.querySelector(input);
        expect(field?.getAttribute('aria-activedescendant')).to.equal($active[0].id);
      },
    );
    cy.press(Cypress.Keyboard.Keys.TAB);
    cy.focused().should('match', '[data-testid="site-search-dialog"] button');
    cy.press(Cypress.Keyboard.Keys.ESC);
    cy.get('[data-testid="site-search-toggle"]').should('be.focused');
  });

  it('returns focus when the chosen result is the current page', () => {
    cy.visit('/about');
    cy.get('[data-testid="site-search-toggle"]').click();
    cy.get('[data-testid="site-search-input"]').type('about');
    cy.get('[data-testid="site-search-result"]').first().should('have.attr', 'href', '/about');
    cy.get('[data-testid="site-search-input"]').type('{enter}');
    cy.get('[data-testid="site-search-dialog"]').should('not.exist');
    cy.get('[data-testid="site-search-toggle"]').should('be.focused');
  });

  it('opens with Ctrl+K, navigates results with the keyboard and closes on selection', () => {
    cy.visit('/about');
    // A document shortcut cannot be replayed if it fires before the header hydrates.
    cy.get('[data-testid="site-search-toggle"]').should(($toggle) => {
      expect(Object.keys($toggle[0]).some((key) => key.startsWith('__reactProps'))).to.equal(true);
    });
    cy.get('body').type('{ctrl}k');
    cy.get('[data-testid="site-search-input"]').type('mi355x memory');
    cy.get('[data-testid="site-search-result"]')
      .first()
      .should('have.attr', 'href', '/chips/mi355x#memory');
    cy.get('[data-testid="site-search-input"]').type('{enter}');
    cy.location('pathname').should('eq', '/chips/mi355x');
    cy.get('[data-testid="site-search-dialog"]').should('not.exist');
  });

  it('serves Chinese UI and crawls /zh siblings on Chinese pages', () => {
    cy.intercept('GET', '/zh/chips/b200', {
      body: stubPage('NVIDIA B200', '<h2 id="power">功耗</h2><p>B200 的功耗为 1000 W。</p>'),
      headers: { 'content-type': 'text/html' },
    }).as('zhB200');
    cy.visit('/zh/about');
    cy.get('[data-testid="site-search-toggle"]')
      .should('have.attr', 'aria-label', '搜索 InferenceX')
      .click();
    cy.get('[data-testid="site-search-input"]').should(
      'have.attr',
      'aria-label',
      '搜索 InferenceX',
    );
    cy.get('[data-testid="site-search-input"]').type('能耗');
    cy.wait('@zhB200');
    cy.get('[data-testid="site-search-result"]')
      .first()
      .should('have.attr', 'href', '/zh/chips/b200#power');
  });
});

describe('Site search with the build-time index', () => {
  const INDEX = {
    version: 1,
    locale: 'en',
    paths: ['/about', '/chips/b200'],
    docs: [
      {
        url: '/chips/b200#power',
        pageTitle: 'NVIDIA B200',
        section: 'Power',
        text: 'The B200 draws 1000 W at TDP.',
        source: 'page',
      },
    ],
  };

  beforeEach(() => {
    cy.intercept('GET', '/site-search/en.json', { body: INDEX }).as('index');
    cy.intercept('GET', '/llms.txt', { body: '' }).as('llms');
    cy.intercept('GET', '/chips/b200', { statusCode: 500, body: '' }).as('b200');
  });

  it('fetches the index on hover and answers without fetching any page', () => {
    cy.visit('/about');
    cy.get('[data-testid="site-search-toggle"]').should(($toggle) => {
      expect(Object.keys($toggle[0]).some((key) => key.startsWith('__reactProps'))).to.equal(true);
    });
    cy.get('@index.all').should('have.length', 0);
    cy.get('[data-testid="site-search-toggle"]').trigger('pointerover');
    cy.wait('@index');
    cy.get('[data-testid="site-search-toggle"]').click();
    cy.get('[data-testid="site-search-input"]').type('watts');
    cy.get('[data-testid="site-search-result"]')
      .first()
      .should('have.attr', 'href', '/chips/b200#power');
    cy.get('[data-testid="site-search-status"]').should('contain.text', '2 pages indexed');
    cy.get('@index.all').should('have.length', 1);
    cy.get('@llms.all').should('have.length', 0);
    cy.get('@b200.all').should('have.length', 0);
  });
});
