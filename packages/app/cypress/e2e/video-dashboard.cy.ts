import { videoPoints } from '../../src/components/video-benchmark/points';
import { parseResultsState, resultProjection } from '../../src/components/video-benchmark/results';
import {
  RESULTS_Y_METRICS,
  resultsPointKey,
} from '../../src/components/video-benchmark/results-chart';
import { readOnlyVideoRequests, resultHistory } from '../support/video-results';

const hardwarePoints = (hardware: string) =>
  cy.get(`[data-testid="video-results-chart"] .dot-group[data-hardware="${hardware}"]`);
const tab = (metric: string) => cy.get(`[data-testid="results-race-tab-${metric}"]`);

describe('VideoGenX results routes', () => {
  beforeEach(() => {
    readOnlyVideoRequests();
    resultHistory().then((page) => {
      cy.intercept('GET', '/api/video-runs?format=history&page=1*', {
        body: page,
        headers: { 'X-VideoGenX-Replay': '1' },
      }).as('history');
    });
  });

  it('moves old /video links to /vgx with the query intact', () => {
    cy.visit('/zh/video?r_y=kjPerVideoSecond');
    cy.location().should((location) => {
      expect(location.pathname).to.eq('/zh/vgx');
      expect(location.search).to.eq('?r_y=kjPerVideoSecond');
    });
    tab('kjPerVideoSecond').should('have.attr', 'aria-selected', 'true');
  });

  it('keeps the shared fixture projection across reload, language changes and detail history', () => {
    // Old links: r_hidden is ignored, and the old Y metric opens its board twin.
    const search =
      'r_hidden=b200&r_tier=r&r_y=videosPerGpuHour&r_gpus=999&r_x=p90&r_basis=allocated';
    resultHistory().then((page) => {
      const projection = resultProjection(videoPoints([page]), parseResultsState(search));
      cy.visit(`/vgx?${search}`);
      cy.wait('@history');
      hardwarePoints('h200').then(($points) => {
        const point = ($points[0] as unknown as { __data__: { key: string; x: number; y: number } })
          .__data__;
        const cell = projection.cells.find((c) => resultsPointKey(c) === point.key)!;
        const context = { basis: 'participating', tier: 'r' } as const;
        expect(point.y, 'UI matches the shared projection for the intercepted fixture').to.equal(
          RESULTS_Y_METRICS.videoSecondsPerGpuHour.value(cell, context),
        );
        expect(point.x, 'the GPU axis is the default').to.equal(cell.point.participating);
      });
      for (const id of ['results-table', 'results-gpus', 'results-cost-basis'])
        cy.get(`[data-testid="${id}"]`).should('not.exist');
    });
    cy.reload();
    cy.location('search').then((sharedSearch) => cy.visit(`/zh/vgx${sharedSearch}`));
    cy.get('#video-results-chart-title').should('contain', '吞吐量');
    hardwarePoints('h200').should('exist');
    hardwarePoints('b200').should('exist');
    tab('kjPerVideoSecond').click();
    cy.location('search').should('not.contain', 'r_hidden=');
    hardwarePoints('h200').find('.visible-shape').click({ force: true });
    cy.get('[data-testid="point-details-panel"] [data-action="view-telemetry"]').click();
    cy.get('[data-testid="video-results-detail"] h1').should('contain', 'H200');
    cy.location('search').should('contain', 'r_point=');
    cy.go('back');
    cy.get('[data-testid="video-results-detail"]').should('not.exist');
    cy.location('search').should('not.contain', 'r_point=');
    hardwarePoints('h200').should('be.visible');
    cy.go('forward');
    cy.get('[data-testid="video-results-detail"] h1').should('contain', 'H200');
    cy.reload();
    cy.get('[data-testid="video-results-detail"] h1').should('contain', 'H200');
    cy.get('[data-testid="results-detail-back"]')
      .should(([button]) => {
        const hydrated = Object.keys(button).some((key) => key.startsWith('__reactProps'));
        expect(hydrated, 'detail Back is hydrated').to.equal(true);
      })
      .click();
    cy.location('search').should('not.contain', 'r_point=');
    hardwarePoints('h200')
      .scrollIntoView({ offset: { top: -200, left: 0 } })
      .should('be.visible');
    cy.go('forward');
    cy.get('[data-testid="video-results-detail"] h1').should('contain', 'H200');
  });

  it('keeps the selected published overlay through board changes and dismisses it explicitly', () => {
    cy.visit('/vgx?unofficialrun=34342452354&other=1&r_y=videosPerGpuHour');
    cy.get('[data-testid="results-overlay"]').should('contain', '34342452354');
    cy.get('[data-testid="results-overlay-dismiss"]').should('be.visible');
    hardwarePoints('h200').should('exist');
    tab('kjPerVideoSecond').click();
    cy.location('search').should((search) => {
      const params = new URLSearchParams(search);
      expect(params.get('unofficialruns')).to.equal('34342452354');
      expect(params.has('unofficialrun')).to.equal(false);
    });
    // Streaming SSR can keep a hidden copy of the banner in a <div hidden> segment for about a second.
    cy.get('[data-testid="results-overlay-dismiss"]')
      .filter(':visible')
      .should('have.length', 1)
      .click();
    cy.location('search').should((search) => {
      const params = new URLSearchParams(search);
      expect(params.get('r_y')).to.equal('kjPerVideoSecond');
      expect(params.get('other')).to.equal('1');
      expect(params.has('unofficialrun')).to.equal(false);
      expect(params.has('unofficialruns')).to.equal(false);
    });
    hardwarePoints('h200').should('have.attr', 'data-overlay', 'false');
  });
});
