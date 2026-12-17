import { keepLaunchModal } from '../support/e2e';

// Don't let the test harness replace a real dismissal between visits.
keepLaunchModal();

const key = 'inferencex-landing-news-modal-dismissed';
const dialog = '[data-testid="launch-modal"]';

describe('Shared news dialog', { testIsolation: true }, () => {
  for (const [first, next, title] of [
    ['/', '/infx/gpu-specs', 'Latest News'],
    ['/infx/gpu-specs', '/', 'Latest News'],
    ['/zh/infx/agentx/quickstart', '/zh/infx/gpu-specs', '最新动态'],
  ]) {
    it(`shares dismissal from ${first} to ${next} until the next day`, () => {
      cy.visit(first);
      cy.get(`${dialog} h2`).should('have.text', title);
      cy.get(`${dialog} li a`).should('have.length', 5);
      cy.press(Cypress.Keyboard.Keys.ESC);
      cy.get(dialog).should('not.exist');
      cy.window().then((win) => {
        expect(Number(win.localStorage.getItem(key))).to.be.greaterThan(1);
      });

      cy.visit(next, {
        onBeforeLoad(win) {
          cy.spy(win.Storage.prototype, 'getItem').as('readStorage');
        },
      });
      // Wait for the engine's eligibility check before asserting absence.
      cy.get('@readStorage').should('have.been.calledWith', key);
      cy.get(dialog).should('not.exist');
      cy.window().then((win) => {
        win.localStorage.setItem(key, String(Date.now() - 24 * 60 * 60 * 1000));
      });
      cy.reload();
      cy.get(`${dialog} h2`).should('have.text', title);
    });
  }
});
