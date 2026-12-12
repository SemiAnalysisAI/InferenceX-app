/** Helpers shared by the Trainium3 uBenchX suites. */
import {
  TRAINIUM3_PAGES,
  TRAINIUM3_TESTS,
  trainium3TestPath,
  type Trainium3TestSlug,
} from '@/components/ubenchx/trainium3/tests';

export const dismissStarModal = {
  onBeforeLoad(win: Cypress.AUTWindow) {
    win.localStorage.setItem('inferencex-star-modal-dismissed', String(Date.now()));
  },
};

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

/**
 * The address of a view: its section on the page of its group (`<page>#<view>`), or its own page
 * when it is on none. `search` (`?name=value`) goes before the anchor.
 */
export const trainium3Path = (slug: Trainium3TestSlug, locale: 'en' | 'zh' = 'en', search = '') => {
  const [path, anchor] = trainium3TestPath(slug).split('#');
  return `${locale === 'zh' ? '/zh' : ''}${path}${search}${anchor ? `#${anchor}` : ''}`;
};

/**
 * Opens a view on a page loaded afresh. The suites run without test isolation, and a visit that
 * changes only the anchor of the page the browser is on does not load the page again: the
 * selectors the last test left would stay as they were. Leaving the page first makes it load.
 */
export function visitView(
  slug: Trainium3TestSlug,
  locale: 'en' | 'zh' = 'en',
  options: Partial<Cypress.VisitOptions> = dismissStarModal,
  search = '',
) {
  cy.window({ log: false }).then((win) => {
    win.location.href = 'about:blank';
  });
  cy.visit(trainium3Path(slug, locale, search), options);
}

/** The menu's name of each page. */
const PAGE_TITLES = {
  'memory-bandwidth': 'Memory Bandwidth',
  'compute-throughput': 'Compute Throughput',
  'communication-bandwidth': 'Communication Bandwidth',
} as const;

/**
 * Asserts where a view is drawn: the menu names its page, the page links its Chinese sibling, and
 * the view is a section of the page, headed by its name and holding its own controls.
 */
export function expectView(
  slug: Trainium3TestSlug,
  title: string,
  controls: readonly string[] = [],
) {
  const test = TRAINIUM3_TESTS.find((candidate) => candidate.slug === slug)!;
  const [path] = trainium3TestPath(slug).split('#');
  cy.get('link[rel="alternate"][hreflang="zh-CN"]')
    .invoke('attr', 'href')
    .should('include', `/zh${path}`);
  if (!('unlisted' in test)) {
    const page = TRAINIUM3_PAGES.find((candidate) => candidate.group === test.group)!;
    cy.get('[data-testid="ubenchx-test-select"]').should('have.text', PAGE_TITLES[page.slug]);
  }
  const section = `section#${slug}[data-testid="trainium3-view-${slug}"]`;
  cy.get(`${section} h2`).should('have.length', 1).and('have.text', title);
  // The selectors of a view are in its own section, not in the hub.
  for (const control of controls) cy.get(`${section} [data-testid="${control}"]`).should('exist');
  cy.get(`${section} [data-testid="trainium3-view-${slug}-controls"]`).should(
    controls.length > 0 ? 'exist' : 'not.exist',
  );
}

/** Picks an option of a select by its visible label. */
export function chooseOption(testId: string, label: string) {
  cy.get(`[data-testid="${testId}"]`).click();
  cy.contains('[role="option"]', label).click();
  cy.get(`[data-testid="${testId}"]`).should('contain', label);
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

/** The sidebar legend of one chart of the page. */
export const chartLegend = (chartId: string) => `#${chartId} [data-testid="chart-legend"]`;

/** A group of a sidebar legend: its small heading and the entries listed under it. */
export type LegendSection = readonly [heading: string, entries: readonly string[]];

/**
 * Asserts the sidebar legend of a chart as it reads from top to bottom: every heading with the entries
 * under it, in order. Entries above the first heading would come under an empty heading.
 *
 * It also asserts how the entries read without the layout: an entry under a heading is named
 * "<entry>, <heading>" (English pages), an entry under none by its visible label, and no two
 * entries of the legend share a name.
 */
export function expectLegendSections(chartId: string, sections: readonly LegendSection[]) {
  cy.get(`${chartLegend(chartId)} li`).should(($items) => {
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

/** The label of one legend entry of a chart: a page draws several charts, so ids carry the chart's. */
export const legendLabel = (chartId: string, seriesKey: string) =>
  `${chartLegend(chartId)} label[for="checkbox-${chartId}-${seriesKey}"]`;
