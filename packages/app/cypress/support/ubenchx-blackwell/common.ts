/** Helpers shared by the Blackwell uBenchX suites; the chart helpers are the Trainium3 set's. */
import { chartPoints } from '../ubenchx-trainium3/common';

export {
  chartPoint,
  chartPoints,
  chooseOption,
  dismissStarModal,
  expectLegendSections,
  hideLegendSeries,
  type LegendSection,
} from '../ubenchx-trainium3/common';

export const blackwellPath = (slug: string, locale: 'en' | 'zh' = 'en') =>
  `${locale === 'zh' ? '/zh' : ''}/ubx/blackwell/${slug}`;

export const blackwellApi = (slug: string) =>
  `/api/v1/views/ubenchx?hardware=blackwell&test=${slug}`;

export const referenceLines = (chartId: string) => cy.get(`#${chartId} g.trn3-reference`);

/** The choices a select offers, in order; the list is closed again. */
export function expectOptions(testId: string, offered: readonly string[]) {
  cy.get(`[data-testid="${testId}"]`).click();
  cy.get('[role="option"]').should(($options) => {
    expect([...$options].map((option) => option.textContent?.trim())).to.deep.eq(offered);
  });
  cy.get('body').type('{esc}');
  cy.get('[role="option"]').should('not.exist');
}

/** The drawn markers of a series as `[x, y]`, by rising x. */
export function expectSeriesPoints(
  chartId: string,
  seriesKey: string,
  expected: readonly (readonly [number, number])[],
) {
  chartPoints(chartId, seriesKey).should(($points) => {
    const drawn = [...$points]
      .map((point) => (point as unknown as { __data__: { x: number; y: number } }).__data__)
      .toSorted((a, b) => a.x - b.x)
      .map(({ x, y }) => [x, y]);
    expect(drawn, seriesKey).to.deep.eq(expected);
  });
}

export type ApiRow = Record<string, number | string | boolean>;
export interface ApiChart {
  id: string;
  references: { key: string; value: number }[];
  series: { key: string; rows: ApiRow[] }[];
}

/**
 * The rows of one API series as `[bytes in flight, value]`, by rising bytes: every row, or only
 * the `best` ones for a series the page draws through its best configurations.
 */
export const seriesPoints = (chart: ApiChart, series: string, column: string, bestOnly = false) =>
  chart.series
    .find((entry) => entry.key === series)!
    .rows.filter((row) => !bestOnly || row.best === true)
    .map((row) => [row.bytes_in_flight as number, row[column] as number] as const)
    .toSorted((a, b) => a[0] - b[0]);

/** The charts the API serves for a Blackwell test, by chart id. */
export const withBlackwellCharts = (
  slug: string,
  callback: (charts: Record<string, ApiChart>) => void,
) =>
  cy.request(blackwellApi(slug)).then(({ body }) => {
    expect(body.params).to.deep.eq({ hardware: 'blackwell', test: slug });
    callback(Object.fromEntries((body.charts as ApiChart[]).map((chart) => [chart.id, chart])));
  });

/** The file names of the source links under a view's chart, in order. */
export function expectSources(slug: string, files: readonly string[]) {
  cy.get(`[data-testid="blackwell-${slug}-sources"] a`).should(($links) => {
    expect([...$links].map((link) => link.textContent)).to.deep.eq(files);
  });
}

/** The labels of the x ticks that are shown, in order. */
export function expectXTicks(chartId: string, labels: readonly string[]) {
  cy.get(`#${chartId} g.x-axis g.tick text`).should(($ticks) => {
    expect([...$ticks].map((tick) => tick.textContent)).to.deep.eq(labels);
  });
}
