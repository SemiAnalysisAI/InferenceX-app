/** Helpers shared by the Trainium3 uBenchX suites. */

export const dismissStarModal = {
  onBeforeLoad(win: Cypress.AUTWindow) {
    win.localStorage.setItem('inferencex-star-modal-dismissed', String(Date.now()));
  },
};

export const trainium3Path = (slug: string, locale: 'en' | 'zh' = 'en') =>
  `${locale === 'zh' ? '/zh' : ''}/ubx/trainium3/${slug}`;

/** Picks an option of a select by its visible label. */
export function chooseOption(testId: string, label: string) {
  cy.get(`[data-testid="${testId}"]`).click();
  cy.contains('[role="option"]', label).click();
  cy.get(`[data-testid="${testId}"]`).should('contain', label);
}

interface PointDatum {
  seriesKey: string;
  x: number;
  y: number;
}

const datum = (element: Element) => (element as unknown as { __data__: PointDatum }).__data__;

/** The drawn markers of one chart, optionally of one series. */
export function chartPoints(chartId: string, seriesKey?: string) {
  const points = cy.get(`#${chartId} circle.point`);
  return seriesKey === undefined
    ? points
    : points.filter((_, element) => datum(element).seriesKey === seriesKey);
}

/** The one marker of a series at an x value. */
export function chartPoint(chartId: string, seriesKey: string, x: number) {
  return cy
    .get(`#${chartId} circle.point`)
    .filter((_, element) => datum(element).seriesKey === seriesKey && datum(element).x === x)
    .should('have.length', 1);
}

export const legendLabel = (seriesKey: string) =>
  `[data-testid="chart-legend"] label[for="checkbox-${seriesKey}"]`;
