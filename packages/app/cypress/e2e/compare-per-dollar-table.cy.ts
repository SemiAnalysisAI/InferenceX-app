describe('Compare-per-dollar slug page — slimmed table + cross-link', () => {
  before(() => {
    cy.window().then((win) => {
      win.localStorage.setItem('inferencex-star-modal-dismissed', String(Date.now()));
    });
    cy.visit('/compare-per-dollar/deepseek-r1-gb200-vs-h100');
    cy.get('[data-testid="compare-interpolated-table"]').should('exist');
  });

  beforeEach(() => {
    cy.document().then((doc) => {
      delete doc.body.dataset.scrollLocked;
      doc.body.style.removeProperty('pointer-events');
    });
  });

  it('shows only the dollars-per-Million-Tokens and Concurrency metric rows', () => {
    cy.get('[data-testid="compare-interpolated-table"] tbody').should(
      'contain.text',
      'Dollars per Million Tokens',
    );
    cy.get('[data-testid="compare-interpolated-table"] tbody').should(
      'contain.text',
      'Concurrency',
    );
    cy.get('[data-testid="compare-interpolated-table"] tbody').should(
      'not.contain.text',
      'Cost ($/M tok)',
    );
    cy.get('[data-testid="compare-interpolated-table"] tbody').should(
      'not.contain.text',
      'Throughput (tok/s/gpu)',
    );
    cy.get('[data-testid="compare-interpolated-table"] tbody').should(
      'not.contain.text',
      'tok/s/MW',
    );
  });

  it('exposes a "View full latency and throughput comparison" cross-link to /compare/', () => {
    cy.contains('a', 'View full latency and throughput comparison').should(
      'have.attr',
      'href',
      '/compare/deepseek-r1-gb200-vs-h100',
    );
  });

  it('renders an indexable comparison PNG with descriptive alt text', () => {
    cy.get('[data-testid="compare-per-dollar-indexed-image"] img')
      .should('be.visible')
      .and('have.attr', 'src')
      .and(
        'match',
        /\/compare-per-dollar\/deepseek-r1-gb200-vs-h100\/performance-per-dollar\.png$/u,
      );
    cy.get('[data-testid="compare-per-dollar-indexed-image"] img')
      .should('have.attr', 'alt')
      .and('contain', 'cost per million tokens at matched interactivity levels');
  });
});

describe('Compare slug page — cross-link to per-dollar view', () => {
  before(() => {
    cy.window().then((win) => {
      win.localStorage.setItem('inferencex-star-modal-dismissed', String(Date.now()));
    });
    cy.visit('/compare/deepseek-r1-gb200-vs-h100');
  });

  it('renders a cross-link to /compare-per-dollar/<same-slug>', () => {
    cy.contains('a', 'View performance per dollar').should(
      'have.attr',
      'href',
      '/compare-per-dollar/deepseek-r1-gb200-vs-h100',
    );
  });

  it('opens the chart of the compared model from "the main inference chart"', () => {
    cy.contains('a', 'the main inference chart').click();
    cy.location('pathname').should('eq', '/infx/inference/deepseek-r1');
    cy.get('[data-testid="model-selector"]').should('contain.text', 'DeepSeek R1');
  });
});
