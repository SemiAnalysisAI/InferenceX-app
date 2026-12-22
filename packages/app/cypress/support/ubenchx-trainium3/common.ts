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
  cy.contains('[data-slot="select-content"][data-state="open"] [role="option"]', label).click();
  cy.get(`[data-testid="${testId}"]`).should('contain', label);
  cy.get('[data-slot="select-content"][data-state="closed"]').should('not.exist');
}

/** Asserts the selected options of a multi-select: one chip each, by label, in option order. */
export function expectSelected(testId: string, labels: readonly string[]) {
  cy.get(`[data-testid="${testId}"] [data-slot="select-chip"]`).should(($chips) => {
    expect([...$chips].map((chip) => chip.textContent?.trim())).to.deep.eq(labels);
  });
}

/** Opens a multi-select at its chevron, away from the remove buttons of its chips. */
export function openMultiSelect(testId: string) {
  cy.get(`[data-testid="${testId}"]`).click('right');
  cy.get(`[data-testid="${testId}"]`).should('have.attr', 'aria-expanded', 'true');
}

/** Opens a multi-select and picks one option, which adds or removes it; the list then closes. */
export function toggleMultiSelectOption(testId: string, value: string) {
  openMultiSelect(testId);
  cy.get(`[data-testid="${testId}-${value}"]`).click();
  cy.get(`[data-testid="${testId}"]`).should('have.attr', 'aria-expanded', 'false');
  cy.get(`[data-testid="${testId}-${value}"]`).should('not.exist');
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

/** A group of a sidebar legend: its small heading and the entries listed under it. */
export type LegendSection = readonly [heading: string, entries: readonly string[]];

/**
 * Asserts the sidebar legend as it reads from top to bottom: every heading with the entries
 * under it, in order. Entries above the first heading would come under an empty heading.
 *
 * It also asserts how the entries read without the layout: an entry under a heading is named
 * "<entry>, <heading>" (English pages), an entry under none by its visible label, and no two
 * entries of the legend share a name.
 */
export function expectLegendSections(sections: readonly LegendSection[]) {
  cy.get('[data-testid="chart-legend"] li').should(($items) => {
    const read: [string, string[]][] = [];
    const names: string[] = [];
    for (const item of $items) {
      if (item.dataset.testid === 'legend-section-heading') {
        read.push([item.textContent!.trim(), []]);
        continue;
      }
      const label = item.querySelector('label');
      if (!label) continue;
      if (read.length === 0) read.push(['', []]);
      const [heading, entries] = read.at(-1)!;
      const text = label.textContent!.trim();
      entries.push(text);
      const given = item.querySelector('input')!.getAttribute('aria-label');
      expect(given, `accessible name of "${text}"`).to.eq(heading ? `${text}, ${heading}` : null);
      names.push(given ?? text);
    }
    expect(read).to.deep.eq(sections);
    expect(new Set(names).size, 'distinct accessible names').to.eq(names.length);
  });
}

export const legendLabel = (seriesKey: string) =>
  `[data-testid="chart-legend"] label[for="checkbox-${seriesKey}"]`;

/** The Hide button is revealed by CSS hover on fine pointers. */
export const hideLegendSeries = (seriesKey: string) =>
  cy.get(`${legendLabel(seriesKey)} ~ button[data-legend-remove]`).click({ force: true });

/**
 * Overrides the reduced-motion setting of the test browser through the DevTools protocol; an
 * empty value gives the browser's own setting back. Chromium only.
 */
export const emulateReducedMotion = (value: string) =>
  cy.wrap(null).then(() =>
    Cypress.automation('remote:debugger:protocol', {
      command: 'Emulation.setEmulatedMedia',
      params: { features: [{ name: 'prefers-reduced-motion', value }] },
    }),
  );
