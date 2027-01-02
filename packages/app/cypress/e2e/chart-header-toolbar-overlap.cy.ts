import { selectXAxisMode } from '../support/e2e';

interface Box {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

const boxOf = ($el: JQuery): Box => {
  const r = $el[0].getBoundingClientRect();
  return { left: r.left, right: r.right, top: r.top, bottom: r.bottom };
};

const intersects = (a: Box, b: Box): boolean =>
  a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;

const OVERLAY_WIDTHS = [768, 880, 1024, 1280] as const;
const FLOW_WIDTH = 500;

function assertToolbarClearance(width: number, view: 'chart' | 'table') {
  cy.viewport(width, 900);
  // In chart mode the axes carry the title. The h2 remains for assistive technology.
  const content = view === 'chart' ? 'svg[data-testid="d3-chart-svg"]' : 'h2';
  cy.get('[data-testid="chart-figure"]')
    .first()
    .within(() => {
      cy.get('.export-buttons').should('be.visible');
      cy.get('h2').should('not.be.empty');
      cy.get(content)
        .first()
        .should('be.visible')
        .and(($content) => {
          const target = boxOf($content);
          const toolbar = boxOf(
            $content.closest('[data-testid="chart-figure"]').find('.export-buttons'),
          );
          expect(
            intersects(target, toolbar),
            `${content} ${JSON.stringify(target)} must not intersect toolbar ${JSON.stringify(
              toolbar,
            )} at ${width}px`,
          ).to.eq(false);
        });
    });
}

describe('chart header toolbar overlap', () => {
  before(() => {
    cy.viewport(1280, 900);
    cy.window().then((win) => {
      win.localStorage.setItem('inferencex-star-modal-dismissed', String(Date.now()));
    });
    cy.visit('/infx/inference?g_model=DeepSeek-V4-Pro');
    selectXAxisMode('interactivity');
    cy.get('[data-testid="chart-figure"]').first().find('h2').should('not.be.empty');
  });

  for (const width of OVERLAY_WIDTHS) {
    it(`chart view: plot and toolbar do not overlap at ${width}px`, () => {
      assertToolbarClearance(width, 'chart');
    });
  }

  it(`chart view: plot and toolbar do not overlap at ${FLOW_WIDTH}px (normal-flow toolbar)`, () => {
    assertToolbarClearance(FLOW_WIDTH, 'chart');
  });

  it('table view: title and toolbar do not overlap across widths', () => {
    cy.viewport(1280, 900);
    cy.get('[data-testid="chart-figure"]')
      .first()
      .find('[data-testid="inference-table-view-btn"]')
      .click();
    cy.get('[data-testid="chart-figure"]').first().find('table').should('be.visible');
    for (const width of [...OVERLAY_WIDTHS, FLOW_WIDTH]) {
      assertToolbarClearance(width, 'table');
    }
    cy.get('[data-testid="chart-figure"]')
      .first()
      .find('[data-testid="inference-chart-view-btn"]')
      .click();
  });
});
