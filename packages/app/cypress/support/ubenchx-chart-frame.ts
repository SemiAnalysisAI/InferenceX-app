/**
 * What every uBenchX chart shares with the charts of the other dashboards: settings kept in the
 * URL, the zoom hint, the Chart / Table switch and the attribution under the plot.
 */
import { captureCsvDownloads, exportFirstChart, readCapturedCsv } from './csv-download';
import { assertShareLinkParams } from './share-link';
import {
  chartPoints,
  chooseOption,
  dismissStarModal,
  expectSelected,
  toggleMultiSelectOption,
  trainium3Path,
} from './ubenchx-trainium3/common';

const HBM = 'trainium3-hbm-bandwidth';
const POWER_METRIC = 'trainium3-power-metric';
const MMA_METRIC = 'blackwell-mma-metric';
const MMA_MODE = 'blackwell-mma-mode';

const capturingCsv = {
  onBeforeLoad(win: Cypress.AUTWindow) {
    dismissStarModal.onBeforeLoad(win);
    captureCsvDownloads(win);
  },
};

const HBM_X_TICKS = ['64 KiB', '128 KiB', '256 KiB', '512 KiB', '1 MiB', '2 MiB', '4 MiB'];

const expectXTicks = (labels: readonly string[]) =>
  cy.get(`#${HBM} .x-axis .tick text`).should(($ticks) => {
    expect([...$ticks].map((tick) => tick.textContent)).to.deep.eq(labels);
  });

export function chartFrameTests() {
  describe('uBenchX chart frame', () => {
    it('keeps a chart setting in the URL through a reload and in the Share link, and the default out of it', () => {
      cy.visit(trainium3Path('power-throttling'), dismissStarModal);
      cy.get(`[data-testid="${POWER_METRIC}"]`).should('contain', 'Throughput');
      cy.location('search').should('eq', '');

      chooseOption(POWER_METRIC, 'Normalized FLOP Utilization (%)');
      cy.location('search').should('eq', '?u_metric=normalized-flop-utilization');
      cy.reload();
      cy.get(`[data-testid="${POWER_METRIC}"]`).should(
        'contain',
        'Normalized FLOP Utilization (%)',
      );
      assertShareLinkParams({ u_metric: 'normalized-flop-utilization' });

      chooseOption(POWER_METRIC, 'Throughput');
      cy.location('search').should('eq', '');

      // A value the view does not offer falls back to the default.
      cy.visit(`${trainium3Path('power-throttling')}?u_metric=watts`, dismissStarModal);
      cy.get(`[data-testid="${POWER_METRIC}"]`).should('contain', 'Throughput');
    });

    it('opens a view on the settings its link names, multi-selects included, and shares only those', () => {
      cy.visit(
        '/ubx/blackwell/mma?u_metric=latency_cycles&u_modes=1SM.2SM&utm_source=newsletter',
        dismissStarModal,
      );
      cy.get(`[data-testid="${MMA_METRIC}"]`).should('contain', 'Latency (cycles)');
      expectSelected(MMA_MODE, ['1SM', '2SM']);
      cy.contains('#blackwell-mma text', 'Latency (cycles)').should('exist');
      assertShareLinkParams({
        u_metric: 'latency_cycles',
        u_modes: '1SM.2SM',
        utm_source: null,
      });

      // Back on the default modes the parameter leaves the URL; the other setting stays.
      toggleMultiSelectOption(MMA_MODE, '2SM');
      expectSelected(MMA_MODE, ['1SM']);
      cy.location('search').should('eq', '?u_metric=latency_cycles&utm_source=newsletter');
    });

    it('shows the site’s zoom hint, and zooms on Shift+scroll only', () => {
      cy.visit(trainium3Path('hbm-bandwidth'), dismissStarModal);
      chartPoints(HBM).should('have.length', 21);
      cy.get(`#${HBM} [data-testid="chart-instructions"]`).should(
        'have.text',
        'Shift+Scroll to zoom · Drag to pan · Double-click to reset',
      );
      cy.get('[data-testid="zoom-reset-button"]').should('be.disabled');

      expectXTicks(HBM_X_TICKS);
      const wheel = { deltaY: -400, clientX: 500, clientY: 400, bubbles: true };
      cy.get(`#${HBM} svg[data-testid="d3-chart-svg"]`).trigger('wheel', wheel);
      expectXTicks(HBM_X_TICKS);
      cy.get('[data-testid="zoom-reset-button"]').should('be.disabled');

      cy.get(`#${HBM} svg[data-testid="d3-chart-svg"]`).trigger('wheel', {
        ...wheel,
        shiftKey: true,
      });
      cy.get(`#${HBM} .x-axis .tick text`).should('have.length.below', HBM_X_TICKS.length);
      cy.get('[data-testid="zoom-reset-button"]').should('be.enabled').click();
      // The reset brings back every tick, the last one included.
      expectXTicks(HBM_X_TICKS);
    });

    it('switches a line chart to the table its CSV writes, and back', () => {
      cy.visit(trainium3Path('hbm-bandwidth'), capturingCsv);
      chartPoints(HBM).should('have.length', 21);
      const title = 'HBM bandwidth by DMA descriptor mode: load (HBM → SBUF), 1 NeuronCore';

      cy.get(`[data-testid="${HBM}-table-view-btn"]`).click();
      cy.get('svg[data-testid="d3-chart-svg"]').should('not.exist');
      cy.contains('h2', title).should('be.visible');
      cy.get(`[data-testid="${HBM}-table"]`).within(() => {
        cy.get('[data-testid="data-table-pagination-summary"]').should('contain', '21');
        cy.get('tbody tr').should('have.length', 10);
        cy.get('tbody tr')
          .first()
          .should('contain', 'load_static')
          .and('contain', '65,536')
          .and('contain', '492.22');
      });
      cy.get('[data-testid="result-context"]').should('contain', 'SemiAnalysis InferenceX™');
      cy.get('[data-testid="trainium3-hbm-bandwidth-sources"] a').should('have.length', 2);

      // The picture of a chart is not offered for a table; its CSV is, with the same columns.
      exportFirstChart();
      readCapturedCsv().then((csv) => {
        const lines = csv.split('\n').filter((line) => line && !line.startsWith('#'));
        expect(lines.length - 1, 'CSV data rows').to.eq(21);
        cy.get(`[data-testid="${HBM}-table"] thead th`).should(($headers) => {
          expect([...$headers].map((header) => header.textContent?.trim())).to.deep.eq(
            lines[0].split(','),
          );
        });
      });
      cy.get('[data-testid="export-button"]').first().click();
      cy.get('[data-testid="export-png-button"]').should('have.attr', 'aria-disabled', 'true');
      cy.get('body').type('{esc}');

      cy.get(`[data-testid="${HBM}-chart-view-btn"]`).click();
      chartPoints(HBM).should('have.length', 21);
      cy.get(`[data-testid="${HBM}-table"]`).should('not.exist');
    });
  });
}
