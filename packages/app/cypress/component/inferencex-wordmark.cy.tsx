import { InferenceXWordmark } from '@/components/header/inferencex-wordmark';

describe('InferenceX wordmark', () => {
  afterEach(() => {
    if (Cypress.isBrowser({ family: 'chromium' })) {
      cy.then(() =>
        Cypress.automation('remote:debugger:protocol', {
          command: 'Emulation.setEmulatedMedia',
          params: { features: [] },
        }),
      );
    }
  });

  for (const [width, theme] of [
    [320, 'light'],
    [1440, 'dark'],
  ] as const) {
    it(`keeps the home link readable at ${width}px in ${theme} mode`, () => {
      cy.viewport(width, 800);
      cy.mount(
        <div className={theme}>
          <a href="#home" className="inline-flex h-14 items-center px-4">
            <InferenceXWordmark />
          </a>
        </div>,
      );

      cy.get('[data-testid="inferencex-wordmark"]')
        .should('have.text', 'InferenceX')
        .and('have.attr', 'aria-label', 'InferenceX')
        .and('have.attr', 'role', 'img')
        .then(($wordmark) => {
          const element = $wordmark[0];
          const bounds = element.getBoundingClientRect();
          expect(bounds.left).to.be.at.least(0);
          expect(bounds.right).to.be.at.most(width);
          expect(bounds.top).to.be.at.least(0);
          expect(element.getAnimations({ subtree: true })).to.have.length(0);
          const mark = element.querySelector('svg[aria-hidden="true"]')!;
          expect(mark.getBoundingClientRect().width).to.be.greaterThan(0);
          const paths = mark.querySelectorAll('path');
          expect(paths).to.have.length(2);
          const strokes = [...paths].map((path) => getComputedStyle(path).stroke);
          expect(strokes).not.to.include('none');
          expect(strokes[0]).not.to.equal(strokes[1]);
        });
      cy.get('a').should('contain.text', 'InferenceX').click();
      cy.location('hash').should('eq', '#home');
    });
  }

  for (const feature of [
    { name: 'prefers-reduced-motion', value: 'reduce' },
    { name: 'forced-colors', value: 'active' },
  ]) {
    it(`keeps a static, readable label with ${feature.name}`, function () {
      if (!Cypress.isBrowser({ family: 'chromium' })) this.skip();
      cy.then(() =>
        Cypress.automation('remote:debugger:protocol', {
          command: 'Emulation.setEmulatedMedia',
          params: { features: [feature] },
        }),
      );
      cy.mount(
        <a href="#home">
          <InferenceXWordmark />
        </a>,
      );
      cy.get('[data-testid="inferencex-wordmark"]')
        .should('have.text', 'InferenceX')
        .and('be.visible')
        .then(($wordmark) => {
          if (feature.name === 'forced-colors') {
            const style = getComputedStyle($wordmark[0]);
            expect(style.color).not.to.equal('rgba(0, 0, 0, 0)');
          }
        });
      cy.get('[data-testid="inferencex-wordmark"]').should('have.css', 'animation-name', 'none');
      cy.get('a').click();
      cy.location('hash').should('eq', '#home');
    });
  }
});
