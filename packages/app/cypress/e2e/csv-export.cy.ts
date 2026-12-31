import { captureCsvDownloads, exportFirstChart, readCapturedCsv } from '../support/csv-download';
import { JOINED_POINT_LAYER, SCATTER_GRAPH, visiblePoints } from '../support/scatter-points';

interface ExportRoute {
  route: string;
  ready: string;
  headers: readonly string[];
}

const routes: readonly ExportRoute[] = [
  {
    route: '/infx/inference?g_model=DeepSeek-V4-Pro&i_xmode=ttft',
    ready: `${SCATTER_GRAPH} ${JOINED_POINT_LAYER}`,
    headers: ['Hardware Key', 'Throughput/Chip (tok/s)', 'Mean TTFT (s)'],
  },
  {
    route: '/infx/evaluation',
    ready: '[data-testid="evaluation-chart-display"]',
    headers: ['Benchmark', 'Mean Score', 'Hardware Key'],
  },
  {
    route: '/infx/calculator',
    ready: '[data-testid="calculator-bar-chart"] svg .bar',
    headers: ['Hardware Key', 'Total Throughput (tok/s/chip)', 'Target Interactivity (tok/s/user)'],
  },
  {
    route: '/infx/historical',
    ready: '[data-testid="historical-trend-figure"] svg circle',
    headers: ['Hardware Key', 'Date', 'Synthetic', 'Target Interactivity (tok/s/user)'],
  },
];

describe('CSV download route contract', () => {
  it('exports nonempty data with route-specific headers on every chart surface', () => {
    for (const { route, ready, headers } of routes) {
      cy.log(`CSV contract: ${route}`);
      cy.visit(route, {
        onBeforeLoad(win) {
          win.localStorage.setItem('inferencex-star-modal-dismissed', String(Date.now()));
          captureCsvDownloads(win);
        },
      });
      cy.get(ready).should('be.visible');
      if (route === '/infx/evaluation') {
        cy.get('[data-testid="evaluation-chart-view-btn"]').click();
        cy.get('#evaluation-chart svg circle').should('have.length.greaterThan', 0);
      }
      exportFirstChart();
      readCapturedCsv().then((csv) => {
        const lines = csv
          .trim()
          .split(/\r?\n/u)
          .filter((line) => !line.startsWith('#'));
        expect(lines.length, `${route} header and data rows`).to.be.greaterThan(1);
        for (const header of headers) expect(lines[0], route).to.contain(header);
        expect(lines.slice(1).join('\n'), `${route} numeric fixture data`).to.match(/\d/u);
        expect(csv, `${route} finite values`).not.to.match(/\b(?:NaN|Infinity|undefined)\b/u);
        if (!route.startsWith('/infx/inference')) return;
        const optimal = lines.filter((line) => line.endsWith(',true'));
        expect(optimal.length, 'optimal rows').to.be.within(1, lines.length - 2);
        cy.scatterPoints().then((points) => {
          expect(visiblePoints(points), 'points drawn with Optimal Only on').to.have.length(
            optimal.length,
          );
        });
      });
    }
  });
});
