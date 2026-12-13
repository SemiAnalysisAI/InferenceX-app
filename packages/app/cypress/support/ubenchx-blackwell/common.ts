/** Helpers shared by the Blackwell uBenchX suites; the chart helpers are the Trainium3 set's. */
import { chartPoints } from '../ubenchx-trainium3/common';

export {
  chartPoint,
  chartPoints,
  chooseOption,
  dismissStarModal,
  expectLegendSections,
  legendLabel,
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
