import { captureCsvDownloads, exportFirstChart, readCapturedCsv } from '../support/csv-download';
import { interceptProfitData } from '../support/profit-fixtures';
import { JOINED_POINT_LAYER, SCATTER_GRAPH, visiblePoints } from '../support/scatter-points';

interface ExportRoute {
  route: string;
  ready: string;
  headers: readonly string[];
  notes?: readonly string[];
}

const OWNED = 'Cost Tier: Owning at Large Hyperscaler Volume. $/chip/hr: ';

const routes: readonly ExportRoute[] = [
  {
    route: '/infx/inference?g_model=DeepSeek-V4-Pro&i_xmode=ttft',
    ready: `${SCATTER_GRAPH} ${JOINED_POINT_LAYER}`,
    headers: ['Hardware Key', 'Throughput/Chip (tok/s)', 'Mean TTFT (s)'],
    notes: [OWNED],
  },
  {
    route: '/infx/evaluation?g_model=DeepSeek-V4-Pro',
    ready: '[data-testid="evaluation-chart-display"]',
    headers: ['Benchmark', 'Mean Score', 'Hardware Key'],
  },
  {
    route: '/infx/calculator?g_model=DeepSeek-V4-Pro',
    ready: '[data-testid="calculator-bar-chart"] svg .bar',
    headers: ['Hardware Key', 'Total Throughput (tok/s/chip)', 'Target Interactivity (tok/s/user)'],
    notes: [' • ', OWNED],
  },
  {
    route: '/infx/historical?g_model=DeepSeek-V4-Pro',
    ready: '[data-testid="historical-trend-figure"] svg circle',
    headers: ['Hardware Key', 'Date', 'Synthetic', 'Target Interactivity (tok/s/user)'],
    notes: [' • Total Tokens per $1 TCO (tok/$)', OWNED],
  },
  {
    route: '/infx/profit-estimator?i_prec=fp4',
    ready: '[data-testid="profit-estimator-chart"] rect.bar-tco',
    headers: ['SKU', 'Precision', 'Run date'],
    notes: [
      ' tok/s/user interactivity · Measured runs only',
      'Selling Price per Million Tokens: Input: $',
      'Cost Tier: Rent – 3-Year Commit. $/chip/hr: ',
    ],
  },
];

describe('CSV download route contract', () => {
  it('exports nonempty data with route-specific headers on every chart surface', () => {
    for (const { route, ready, headers, notes = [] } of routes) {
      cy.log(`CSV contract: ${route}`);
      if (route.startsWith('/infx/profit-estimator')) interceptProfitData();
      cy.visit(route, {
        onBeforeLoad(win) {
          win.localStorage.setItem('inferencex-star-modal-dismissed', String(Date.now()));
          captureCsvDownloads(win);
        },
      });
      cy.get(ready).should('be.visible');
      if (route.startsWith('/infx/evaluation')) {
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
        for (const note of notes) expect(csv, `${route} conditions`).to.contain(note);
        expect(lines[1], `${route} precision`).to.match(/,fp\d/iu);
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
