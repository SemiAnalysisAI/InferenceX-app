/** Helpers shared by the Huawei uBenchX suites. */
import { captureCsvDownloads } from '../csv-download';

export { chooseOption, dismissStarModal } from '../ubenchx-trainium3/common';
export {
  chartPoint,
  chartPoints,
  expectLegendSections,
  hideLegendSeries,
  legendLabel,
} from '../ubenchx-trainium3/common';
export { expectOptions, expectSeriesPoints, referenceLines } from '../ubenchx-blackwell/common';
export { exportFirstChart, readCapturedCsv } from '../csv-download';

export const huaweiPath = (slug: string, locale: 'en' | 'zh' = 'en') =>
  `${locale === 'zh' ? '/zh' : ''}/ubx/huawei/${slug}`;

export const huaweiApi = (slug: string) => `/api/v1/views/ubenchx?hardware=huawei&test=${slug}`;

/** Visit options that dismiss the star modal and keep a CSV export in the page for reading. */
export const capturingCsv = {
  onBeforeLoad(win: Cypress.AUTWindow) {
    win.localStorage.setItem('inferencex-star-modal-dismissed', String(Date.now()));
    captureCsvDownloads(win);
  },
};

export const tooltipOf = (chartId: string) => `[data-chart-tooltip="${chartId}"]`;

/**
 * The computed style of an element of the page. The spec runs in its own frame, so the style
 * is asked of the window the element lives in.
 */
export const styleOf = (element: Element) =>
  element.ownerDocument.defaultView!.getComputedStyle(element);

/** The page is no wider than the viewport: nothing makes it scroll sideways. */
export function expectNoSidewaysScroll() {
  cy.document().should((document) => {
    const root = document.documentElement;
    expect(root.scrollWidth, 'page width').to.be.at.most(root.clientWidth);
  });
}

/** What every view of the set has: the hub on its set and view, and a page kept out of search. */
export function expectHuaweiPage(slug: string, title: string) {
  cy.contains('h1', 'uBenchX Microbenchmarks').should('be.visible');
  cy.get('[data-testid="ubenchx-set-huawei"]').should('have.attr', 'aria-pressed', 'true');
  cy.get('[data-testid="ubenchx-test-select"]').should('contain', title);
  cy.get('meta[name="robots"]').should('have.attr', 'content').and('contain', 'noindex');
  cy.get('link[rel="alternate"][hreflang="zh-CN"]')
    .invoke('attr', 'href')
    .should('include', `/zh/ubx/huawei/${slug}`);
}
