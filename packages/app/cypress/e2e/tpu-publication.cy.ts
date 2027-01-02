import { compactTrendHistory } from '@/components/inference/hooks/trend-history-rows';

import { availabilityBody, expectNoPageOverflow } from '../support/e2e';
import preview from '../fixtures/tpu-preview.json';
import { previewAvailability, previewRows } from '../support/preview-snapshot-fixtures';
import type { InferenceData } from '../../src/components/inference/types';

const query =
  'unofficialrun=30864013158&g_model=Qwen-3.5-397B-A17B&i_seq=8k%2F1k&i_prec=fp8&i_metric=y_tokensPerDollarH&i_advlabel=1';
const overlayPoints = '[data-testid="inference-chart-display"] svg .unofficial-overlay-pt';

const tpuSnapshotRows = previewRows.filter((row) => row.hardware === 'tpuv7');

function interceptTpuPreview() {
  const gpuRows = preview.benchmarks.map((row) => ({ ...row, hardware: 'b200', run_url: null }));
  cy.intercept('GET', '/api/v1/availability/compact', {
    body: availabilityBody([
      {
        model: 'qwen3.5',
        isl: 8192,
        osl: 1024,
        precision: 'fp8',
        hardware: 'b200',
        framework: 'vllm',
        spec_method: 'none',
        disagg: false,
        benchmark_type: 'single_turn',
        date: '2026-08-03',
      },
      ...previewAvailability.filter((row) => row.hardware === 'tpuv7'),
    ]),
  });
  cy.intercept('GET', '/api/v1/benchmarks*', { body: [...gpuRows, ...tpuSnapshotRows] });
  cy.intercept('GET', '/api/unofficial-run*', { body: preview }).as('tpuPreview');
}

function openChartControls() {
  cy.get('[data-testid="inference-secondary-controls"] > button').then(($button) => {
    if ($button.is(':visible') && $button.attr('aria-expanded') !== 'true')
      cy.wrap($button).click();
  });
}

describe('TPU publication preview', () => {
  beforeEach(interceptTpuPreview);

  it('recalculates overlay prices, preserves chips/DP, and hides the control after all TPU data is hidden', () => {
    cy.visit(`/infx/inference?${query}&g_tco=external`);
    cy.wait('@tpuPreview');
    openChartControls();
    cy.get(overlayPoints).should('have.length', 6);
    cy.get('[data-testid="tco-basis-toggle"]').should('have.length', 1).and('be.visible');
    cy.get('[data-testid="tco-basis-external"]')
      .first()
      .should('have.attr', 'aria-pressed', 'true');
    cy.get('[data-testid="tco-basis-internal"]').first().click();
    cy.get(overlayPoints).should(($points) => {
      const dp8 = [...$points]
        .map((node) => (node as unknown as { __data__: InferenceData }).__data__)
        .find((row) => row.dp === 8)!;
      expect(dp8.physicalChips).to.equal(4);
      expect(dp8.decode_tp).to.equal(1);
      expect(dp8.y).to.be.closeTo((3674.8418266267754 * 3600) / 1.03, 0.001);
    });
    cy.get('[data-testid="yaxis-metric-selector"]').click('right');
    cy.get('[data-slot="select-item"][data-value="y_tpPerGpu"]').click();
    cy.get('[data-testid="yaxis-metric-selector"]').should('have.attr', 'data-value', 'y_tpPerGpu');
    cy.get(overlayPoints).should('have.length', 6);
    cy.get('[data-testid="tco-basis-toggle"]').should('not.exist');
    cy.get('[data-testid="yaxis-metric-selector"]').click('right');
    cy.get('[data-slot="select-item"][data-value="y_tokensPerDollarH"]').click();
    cy.get('[data-testid="tco-basis-internal"]').should('have.attr', 'aria-pressed', 'true');
    cy.get('#scatter-hide-non-optimal').click();
    cy.contains('TP1/DP8').should('exist');
    cy.get('[aria-label="Dismiss tpuv7_updates"]').click();
    cy.get(overlayPoints).should('not.exist');
    cy.get('[data-testid="tco-basis-toggle"]').should('have.length', 1);
    cy.get('[aria-label="Hide TPU7x (vLLM)"]').click();
    cy.get('[data-testid="tco-basis-toggle"]').should('not.exist');
  });

  it('places the historical TCO selector beside Cost Tier and updates its export value', () => {
    cy.intercept('GET', '/api/v1/benchmarks/history/trends*', {
      body: compactTrendHistory([...preview.benchmarks, ...tpuSnapshotRows]),
    });
    cy.visit(
      '/infx/historical?g_model=Qwen-3.5-397B-A17B&i_seq=8k%2F1k&i_prec=fp8&i_metric=y_tokensPerDollarH&g_tco=external',
    );
    cy.get('[data-testid="historical-trend-figure"] [data-testid="result-context"]').within(() => {
      cy.get('[data-testid="cost-tier-selector"]').should('be.visible');
      cy.get('[data-testid="tco-basis-internal"]').click();
      cy.get('[data-testid="tco-basis-internal"]').should('have.attr', 'aria-pressed', 'true');
      cy.get('[data-testid="result-context-tco-basis"] .export-only').should(
        'have.text',
        'Internal',
      );
    });
    cy.get('[data-testid="inference-chart-configuration"] [data-testid="tco-basis-toggle"]').should(
      'not.exist',
    );
  });
  for (const width of [375, 768, 1440]) {
    it(`keeps TCO basis above the tier's price table below the plot without clipping at ${width}px`, () => {
      cy.viewport(width, 900);
      cy.visit(`/infx/inference?${query}`);
      cy.wait('@tpuPreview');
      openChartControls();
      cy.contains('legend', 'Benchmark Config').should('exist');
      cy.contains('legend', 'Chart Config').should('exist');
      cy.get('[data-testid="inference-workload"]').should('be.visible');
      cy.get('[data-testid="fixed-sequence-statistic-selector"]')
        .should('be.visible')
        .then(($statistic) => {
          cy.get('[data-testid="x-axis-mode-selector"]')
            .should('be.visible')
            .and(($axis) => {
              expect($axis[0].getBoundingClientRect().width).to.be.closeTo(
                $statistic[0].getBoundingClientRect().width,
                1,
              );
            });
        });
      cy.get('[data-testid="inference-chart-configuration"]').within(() => {
        cy.get('[data-testid="tco-basis-toggle"]').should('not.exist');
      });
      cy.get('[data-testid="chart-figure"] [data-testid="result-context"]').within(() => {
        cy.get('[data-testid="cost-tier-selector"]').should('be.visible');
        cy.get('[data-testid="tco-basis-toggle"]')
          .should('be.visible')
          .should(($toggle) => {
            const bounds = $toggle[0].getBoundingClientRect();
            expect(bounds.width).to.be.at.most(192);
            expect(bounds.left).to.be.at.least(0);
            expect(bounds.right).to.be.at.most(width);
            for (const button of $toggle[0].querySelectorAll('button')) {
              expect(button.scrollWidth).to.be.at.most(button.clientWidth);
              expect(button.getBoundingClientRect().top).to.be.at.least(bounds.top);
              expect(button.getBoundingClientRect().bottom).to.be.at.most(bounds.bottom);
            }
          });
        cy.get('[data-testid="inference-tco-badges"] tbody th').then(($rowHeader) => {
          expect($rowHeader.find('[data-testid="cost-tier-selector"]')).to.have.length(1);
          cy.get('[data-testid="result-context-tco-basis"]').should(($basis) => {
            expect($basis[0].getBoundingClientRect().bottom).to.be.at.most(
              $rowHeader[0].closest('table')!.getBoundingClientRect().top,
            );
          });
        });
        cy.get('[data-testid="result-context-tco-basis"] .export-only')
          .should('have.text', 'External')
          .and('not.be.visible');
      });
      cy.get('[data-testid="chart-figure"] svg[data-testid="d3-chart-svg"]')
        .first()
        .then(($plot) => {
          cy.get('[data-testid="tco-basis-toggle"]').should(($toggle) => {
            expect($toggle[0].getBoundingClientRect().top).to.be.greaterThan(
              $plot[0].getBoundingClientRect().bottom,
            );
          });
        });
      expectNoPageOverflow();
    });
  }
});
