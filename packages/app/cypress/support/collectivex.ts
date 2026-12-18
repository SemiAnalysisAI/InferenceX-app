import { buildRunSummary } from '@semianalysisai/inferencex-db/collectivex/reader';
import { makeCollectiveXDataset } from '@/components/collectivex/test-fixture';
import type { CollectiveXDataset } from '@/components/collectivex/types';

export const dataset = makeCollectiveXDataset();

export function installRuns(bodies: CollectiveXDataset[] = [dataset]) {
  cy.intercept('GET', '/api/v1/collectivex/runs?*', {
    body: { version: 1, runs: bodies.map(buildRunSummary), discovery_complete: true },
  }).as('runs');
}

export function installRun(body: CollectiveXDataset = dataset, alias = 'run') {
  cy.intercept('GET', `/api/v1/collectivex/runs/${body.run.run_id}*`, { body }).as(alias);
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
  cy.wait('@runs');
  cy.wait('@run');
  cy.get('[data-testid="collectivex-display"]').should('be.visible');
}
