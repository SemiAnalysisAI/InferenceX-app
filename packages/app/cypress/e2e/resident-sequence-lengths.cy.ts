import { buildTokenLengthSketch } from '@semianalysisai/inferencex-constants';

import { availabilityBody, unlockAgenticGate } from '../support/e2e';
import {
  availability,
  b300Rows,
  interceptOverlayRun,
  OVERLAY_RUN_ID,
} from '../support/overlay-fixtures';

function visitAgenticChart(extraQuery = '') {
  cy.visit(`/infx/inference?g_model=DeepSeek-V4-Pro&i_seq=agentic-traces&i_prec=fp4${extraQuery}`, {
    onBeforeLoad(win) {
      win.localStorage.setItem('inferencex-star-modal-dismissed', String(Date.now()));
      unlockAgenticGate(win);
    },
  });
}

describe('resident sequence-length footer summary', () => {
  it('summarizes every resident official point without following legend selection', () => {
    const rows = [...b300Rows(null), ...b300Rows(null, 'b200')];
    cy.intercept('GET', '/api/v1/availability/compact', {
      body: availabilityBody([...availability, { ...availability[0]!, hardware: 'b200' }]),
    });
    cy.intercept('GET', '/api/v1/benchmarks*', { body: rows });
    cy.intercept('GET', '/api/v1/resident-sequence-lengths*', (request) => {
      const ids = new URL(request.url).searchParams.get('ids')?.split(',').filter(Boolean) ?? [];
      expect(ids).to.have.members(rows.map((row) => String(row.id)));
      request.reply({
        body: {
          isl: buildTokenLengthSketch(Array.from({ length: 12_345 }, () => 8_192)),
          osl: buildTokenLengthSketch(Array.from({ length: 12_345 }, () => 1_024)),
          coveredPoints: ids.length,
          requestedPoints: ids.length,
        },
      });
    }).as('residentSequenceLengths');

    visitAgenticChart();
    cy.wait('@residentSequenceLengths');
    cy.get('[data-testid="resident-sequence-lengths"]')
      .should('be.visible')
      .and('contain.text', 'Completed requests across all resident points (n=12,345)')
      .and('contain.text', 'ISL p50 8.2k')
      .and('contain.text', 'p95 8.2k')
      .and('contain.text', 'OSL p50 1k');

    cy.get('#checkbox-b200_sglang').should('be.checked');
    cy.get('#checkbox-b300_sglang').should('be.checked');
    cy.get('[data-testid="chart-legend"] label[for="checkbox-b300_sglang"]').click();
    cy.get('#checkbox-b200_sglang').should('not.be.checked');
    cy.get('#checkbox-b300_sglang').should('be.checked');
    cy.get('[data-testid="resident-sequence-lengths"]')
      .should('be.visible')
      .and('contain.text', 'Completed requests across all resident points (n=12,345)');
    cy.get('@residentSequenceLengths.all').should('have.length', 1);
  });

  it('does not label official-only stats as covering an unofficial overlay', () => {
    let requestCount = 0;
    interceptOverlayRun();
    cy.intercept('GET', '/api/v1/resident-sequence-lengths*', (request) => {
      requestCount += 1;
      request.reply({ body: {} });
    });
    // Hold the overlay run until the official chart has rendered. This is the window in which
    // the page used to ask for official-only stats. The stub above answers once released.
    const overlayGate = Promise.withResolvers<void>();
    cy.intercept('GET', '/api/unofficial-run*', () => overlayGate.promise);

    visitAgenticChart(`&unofficialrun=${OVERLAY_RUN_ID}`);
    cy.get('[data-testid="chart-figure"]').should('have.length.at.least', 1);
    cy.get('[data-testid="resident-sequence-lengths"]').should('not.exist');
    cy.then(() => {
      expect(requestCount).to.equal(0);
      overlayGate.resolve();
    });
    cy.wait('@unofficialRun');
    cy.get('[data-testid="resident-sequence-lengths"]').should('not.exist');
    cy.then(() => expect(requestCount).to.equal(0));
  });
});
