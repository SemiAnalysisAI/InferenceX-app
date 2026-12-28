import { compactDataset } from '@semianalysisai/inferencex-db/collectivex/compact';
import { makeCollectiveXDataset } from '@/components/collectivex/test-fixture';
import type { CollectiveXDataset } from '@/components/collectivex/types';

export const dataset = makeCollectiveXDataset();

export const LATEST_RUN = '/api/v1/collectivex/latest?*';

export function installRun(body: CollectiveXDataset = dataset) {
  cy.intercept('GET', LATEST_RUN, { body: compactDataset(body) }).as('run');
}

export function installNoRun() {
  cy.intercept('GET', LATEST_RUN, { statusCode: 404, body: { error: 'Not found' } }).as('run');
}

export function showView(label: string) {
  cy.get('[data-testid="collectivex-view-select"]').click();
  cy.contains('[role="option"]', label).click();
  // Radix Select refocuses its trigger after closing; opening the next menu before that lets the
  // returning focus land outside it and dismiss it.
  cy.get('[data-testid="collectivex-view-select"]').should('have.text', label).and('have.focus');
  // Wait for the SVG to match the available plot width before interacting with points.
  cy.get('[data-testid="collectivex-explorer-chart"] [data-testid="d3-chart-svg"]').should(
    ($svg) => {
      expect(Number($svg.attr('width'))).to.be.closeTo(
        $svg[0].parentElement!.getBoundingClientRect().width,
        1,
      );
    },
  );
}

export function checkCoverage(measured: string, terminal: string, series: number) {
  cy.contains('dl dt', 'Measured cases').next('dd').should('have.text', measured);
  cy.contains('dl dt', 'Terminal cases').next('dd').should('have.text', terminal);
  cy.contains('dl dt', 'Series').next('dd').should('have.text', String(series));
}

export function openCollectiveX() {
  cy.visit('/colx');
  cy.wait('@run');
  cy.get('[data-testid="collectivex-display"]').should('be.visible');
}
