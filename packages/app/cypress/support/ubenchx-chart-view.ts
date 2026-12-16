/** The Chart / Table switch of a uBenchX chart card, the table it shows and its legend colours. */
import { legendLabel } from './ubenchx-trainium3/common';

const tableOf = (chartId: string) => `[data-testid="${chartId}-table"]`;

export function showTable(chartId: string) {
  cy.get(`[data-testid="${chartId}-table-view-btn"]`).click();
  cy.get(`[data-testid="${chartId}-table-view-btn"]`).should('have.attr', 'aria-selected', 'true');
  cy.get(tableOf(chartId)).should('be.visible');
  cy.get(`#${chartId} svg[data-testid="d3-chart-svg"]`).should('not.exist');
}

export function showChart(chartId: string) {
  cy.get(`[data-testid="${chartId}-chart-view-btn"]`).click();
  cy.get(tableOf(chartId)).should('not.exist');
  cy.get(`#${chartId} svg[data-testid="d3-chart-svg"]`).should('be.visible');
}

/** Asserts the column headers in order and the number of rows over every page of the table. */
export function expectTable(chartId: string, headers: readonly string[], rows: number) {
  cy.get(`${tableOf(chartId)} thead th`).should(($cells) => {
    expect([...$cells].map((cell) => cell.textContent!.trim())).to.deep.eq(headers);
  });
  // A table of more than ten rows is paged, ten at a time.
  if (rows > 10)
    cy.get(`${tableOf(chartId)} [data-testid="data-table-pagination-summary"]`).should(
      'have.text',
      `1–10 of ${rows}`,
    );
  else cy.get(`${tableOf(chartId)} tbody tr`).should('have.length', rows);
}

/** Asserts the leading cells of the first row the table shows. */
export function expectFirstRow(chartId: string, cells: readonly string[]) {
  cy.get(`${tableOf(chartId)} tbody tr`)
    .first()
    .should(($row) => {
      const shown = [...$row.find('td')].map((cell) => cell.textContent!.trim());
      expect(shown.slice(0, cells.length)).to.deep.eq(cells);
    });
}

export const searchTable = (chartId: string, text: string) =>
  cy.get(`${tableOf(chartId)} input[aria-label="Search table"]`).type(text);

export const sortTableBy = (chartId: string, header: string) =>
  cy.contains(`${tableOf(chartId)} thead th`, header).click();

/** Opens the download menu, checks whether Download PNG can be used, and closes the menu. */
export function expectPngExport(enabled: boolean) {
  cy.get('[data-testid="export-button"]').first().click();
  cy.get('[data-testid="export-png-button"]').should(
    enabled ? 'not.have.attr' : 'have.attr',
    'aria-disabled',
    'true',
  );
  cy.get('body').type('{esc}');
  cy.get('[data-testid="export-png-button"]').should('not.exist');
}

/** A CSS colour as the page computes it, so a hex attribute and an rgb() style compare equal. */
export function cssColor(document: Document, color: string) {
  const probe = document.createElement('span');
  probe.style.color = color;
  document.body.append(probe);
  const computed = document.defaultView!.getComputedStyle(probe).color;
  probe.remove();
  return computed;
}

/** The colour of a legend entry's swatch: its line, or else its dot. */
export function swatchColor(label: Element) {
  const line = label.querySelector('[data-testid="legend-line-swatch"] line');
  const color = line
    ? line.getAttribute('stroke')!
    : label.querySelector<HTMLElement>('span.rounded-full')!.style.backgroundColor;
  return cssColor(label.ownerDocument, color);
}

const colorsIn = (document: Document, keys: readonly string[]): Record<string, string> =>
  Object.fromEntries(
    keys.map((key) => [key, swatchColor(document.querySelector(legendLabel(key))!)]),
  );

/** The legend swatch colours of some series, by key, once the legend lists them all. */
export const legendColors = (keys: readonly string[]) =>
  cy
    .get(keys.map((key) => legendLabel(key)).join(', '))
    .should('have.length', keys.length)
    .then(($labels) => colorsIn($labels[0].ownerDocument, keys));

/** Retries a check of the legend swatch colours of some series until it holds. */
export const expectLegendColors = (
  keys: readonly string[],
  check: (colors: Record<string, string>) => void,
) => cy.document().should((document) => check(colorsIn(document, keys)));

/** The sidebar legend lists every entry without a scrollbar or an overflow strip. */
export function expectLegendUnclipped() {
  cy.get('[data-testid="chart-legend"]').should(($legend) => {
    const window = $legend[0].ownerDocument.defaultView!;
    const clipped = [...$legend[0].querySelectorAll('*')].filter(
      (element) =>
        /auto|scroll/u.test(window.getComputedStyle(element).overflowY) &&
        element.scrollHeight > element.clientHeight + 1,
    );
    expect(clipped, 'scrolled legend parts').to.have.length(0);
  });
  cy.get('[data-testid="legend-overflow-strip"]').should('not.exist');
}

/** Turns the legend's High Contrast switch on or off and waits for the URL to follow. */
export function setHighContrast(id: string, on: boolean) {
  cy.get(`[data-testid="${id}"]`).click();
  cy.get(`[data-testid="${id}"]`).should('have.attr', 'aria-checked', String(on));
  cy.location('search').should(on ? 'contain' : 'not.contain', 'u_hc=1');
}
