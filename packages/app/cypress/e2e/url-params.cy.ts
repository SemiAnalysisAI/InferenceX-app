import { CANVAS_POINT_SURFACE_CLASS } from '@/lib/d3-chart/layers/canvas-points';

import { expectObservedChartWidth } from '../support/chart-width';
import { selectXAxisMode } from '../support/e2e';
import { expandLegendAdvanced } from '../support/legend-advanced';
import { type ScatterPoint, triggerAtPoint, visiblePoints } from '../support/scatter-points';

const withFixtureModel = (path: string) => {
  const url = new URL(path, 'http://localhost');
  if (url.pathname === '/infx/inference' && !url.searchParams.has('g_model')) {
    url.searchParams.set('g_model', 'DeepSeek-V4-Pro');
  }
  return `${url.pathname}${url.search}${url.hash}`;
};

const inPlot = (points: ScatterPoint[]) =>
  visiblePoints(points).filter((point) => {
    const svg = point.hitArea.closest('svg')!;
    const plot = svg.parentElement!.querySelector<HTMLCanvasElement>(
      `.${CANVAS_POINT_SURFACE_CLASS}`,
    )!;
    return (
      point.interactive &&
      point.x >= 0 &&
      point.x <= plot.clientWidth &&
      point.y >= 0 &&
      point.y <= plot.clientHeight
    );
  });

const visitWithDismissedModal = (path: string) => {
  cy.visit(withFixtureModel(path), {
    onBeforeLoad(win) {
      win.localStorage.setItem('inferencex-star-modal-dismissed', String(Date.now()));
    },
  });
};

const visitWithErrorSpy = (path: string) => {
  cy.visit(withFixtureModel(path), {
    onBeforeLoad(win) {
      win.localStorage.setItem('inferencex-star-modal-dismissed', String(Date.now()));
      cy.stub(win.console, 'error').as('consoleError');
    },
  });
};

const assertNoHydrationMismatch = () => {
  cy.get('[data-testid="scenario-selector"]').should('be.visible');
  cy.get('@consoleError').then((spy) => {
    const calls = (spy as unknown as { args: unknown[][] }).args;
    const hydration = calls.filter((args) =>
      args.some((a) => typeof a === 'string' && /hydrat(?:ion|ed) (?:mismatch|failed)/iu.test(a)),
    );
    expect(hydration, JSON.stringify(hydration)).to.have.length(0);
  });
};

const exportPng = () => {
  cy.window().then((win) => {
    cy.stub(win.HTMLAnchorElement.prototype, 'click').as('png');
  });
  cy.get('#chart-0 .roofline-path').should('exist');
  cy.get('[data-testid="chart-figure"] [data-testid="export-button"]').first().click();
  cy.get('[data-testid="export-png-button"]').click();
  cy.get('@png', { timeout: 20000 }).should('have.been.calledOnce');
};

describe('URL Parameter Persistence', () => {
  describe('Inference legend', () => {
    it('exports PNG before offering Neon and remembers the offer across reloads', () => {
      cy.viewport(390, 844);
      cy.visit('/infx/inference/deepseek-r1', {
        onBeforeLoad(win) {
          win.localStorage.setItem('inferencex-reproducibility-nudge-dismissed', '1');
        },
      });
      const tip = '[data-testid="neon-export-tip"]';
      exportPng();
      cy.get(tip).should('be.visible');
      // The download also triggers the delayed GitHub prompt. It must remain eligible later.
      cy.clock(Date.now(), ['setTimeout', 'clearTimeout']);
      cy.window().then((win) => {
        win.dispatchEvent(new win.CustomEvent('inferencex:action'));
      });
      cy.tick(2000);
      cy.window().then((win) => {
        expect(win.sessionStorage.getItem('inferencex-star-nudge-shown')).to.eq(null);
      });
      cy.clock().then((clock) => clock.restore());
      cy.get(tip).should('be.visible').contains('button', 'Enable Neon').click();
      cy.get(tip).should('not.exist');
      expandLegendAdvanced();
      cy.get('#scatter-neon').should('have.attr', 'aria-checked', 'true');
      cy.get('#scatter-neon').click();
      cy.reload();
      exportPng();
      cy.get(tip).should('not.exist');
    });

    it('shares multiple Neon curves without changing which hardware is visible', () => {
      cy.viewport(1440, 1000);
      visitWithDismissedModal('/infx/inference/deepseek-r1');
      const selected = '.roofline-path[data-neon="true"]';
      const enabled = 'label[data-neon-selected="true"]';
      const names = 'label[data-neon-selected]';
      expandLegendAdvanced();
      cy.get('#scatter-neon').should('have.attr', 'aria-checked', 'false');
      cy.get('#scatter-neon').click();
      cy.get('.neon-hit').first().click({ force: true });
      cy.get(selected).should('have.css', 'stroke-width', '4px');
      cy.get(enabled).should('have.length', 1);
      cy.get('label[data-neon-selected="false"]').first().click();
      cy.get(enabled).should('have.length', 2);
      cy.get(names).then(($visible) => {
        cy.get('[data-testid="share-button"]').first().click();
        cy.get('[data-testid="share-url-input"]')
          .should(($input) => expect($input.val()).to.include('i_neon_keys='))
          .then(($input) => {
            const url = new URL(String($input.val()));
            expect(url.searchParams.get('i_neon')).to.equal('1');
            expect(url.searchParams.get('i_neon_keys')?.split(',')).to.have.length(2);
            visitWithDismissedModal(url.href);
          });
        cy.get(names).should('have.length', $visible.length);
        cy.get(enabled).should('have.length', 2).first().click();
        cy.get(enabled).should('have.length', 1);
        expandLegendAdvanced();
        cy.get('#scatter-neon').click();
        cy.get(`${selected}, .neon-hit, ${names}`).should('not.exist');
      });
    });

    it('keeps points and hide actions separate from the series label', () => {
      cy.viewport(1440, 1000);
      visitWithDismissedModal('/infx/inference/deepseek-r1');
      const legend = '[data-testid="chart-legend"]';
      cy.get(`${legend} button[data-legend-remove]`).should('exist');
      cy.get(`${legend} button[data-testid^="legend-points-"]`).should('exist');
      cy.get(
        `${legend} button[data-legend-remove], ${legend} button[data-testid^="legend-points-"]`,
      ).should(($buttons) => {
        for (const button of $buttons) {
          const rect = button.getBoundingClientRect();
          expect(rect.width).to.be.at.least(24);
          expect(rect.height).to.be.at.least(24);
          expect(button.closest('label')).to.equal(null);
          expect(button.getAttribute('aria-label')).to.have.length.greaterThan(0);
        }
      });
    });

    it('i_legend=0 hides the sidebar legend on load and the reopen button restores it', () => {
      visitWithDismissedModal('/infx/inference?i_legend=0');
      cy.get('[data-testid="legend-open-button"]').first().should('be.visible');
      cy.get('.sidebar-legend').should('not.exist');

      cy.get('[data-testid="legend-open-button"]').first().click();
      cy.get('.sidebar-legend').first().should('be.visible');
      cy.get('[data-testid="legend-open-button"]').should('not.exist');
    });

    it('preserves a legend subset when chart metrics change', () => {
      visitWithDismissedModal('/infx/inference');

      cy.get('[data-testid="chart-legend"] input[type="checkbox"]:checked').should(
        'have.length.greaterThan',
        1,
      );
      cy.get('[data-testid="chart-legend"] button[data-legend-remove][aria-label^="Hide "]')
        .first()
        .closest('li')
        .find('input[type="checkbox"]')
        .invoke('attr', 'id')
        .then((hiddenInputId) => {
          expect(hiddenInputId).to.be.a('string');
          expect(hiddenInputId).to.have.length.greaterThan(0);
          const selector = `#${CSS.escape(hiddenInputId!)}`;

          cy.get(selector).parent().find('button[data-legend-remove][aria-label^="Hide "]').click();
          cy.get(selector).should('not.be.checked');

          cy.get('[data-testid="yaxis-metric-selector"]').click('right', { force: true });
          cy.contains('[data-select-option]', 'All-in Provisioned Joules per Total Token').click({
            force: true,
          });
          cy.get(selector).should('not.be.checked');

          selectXAxisMode('ttft');
          cy.get(selector).should('not.be.checked');
        });
    });

    it('refreshes the automatic Best per SKU selection when the metric changes', () => {
      visitWithDismissedModal('/infx/inference');

      cy.get('[data-testid="scatter-quick-filters"]').click();
      cy.get('[data-testid="quick-filter-best-per-sku"]').should(
        'have.attr',
        'data-state',
        'checked',
      );
      cy.contains('button', 'Done').click();
      cy.get('[data-testid="quick-filters-dialog"]').should('not.exist');

      cy.get('[data-testid="chart-legend"] ul input[type="checkbox"]:checked')
        .then(($inputs) => [...$inputs].map((input) => input.id).toSorted())
        .then((before) => {
          cy.get('[data-testid="yaxis-metric-selector"]').click('right', { force: true });
          cy.contains('[data-select-option]', /^Cost per Million Total Tokens$/u).click({
            force: true,
          });

          cy.get('[data-testid="scatter-quick-filters"]').click();
          cy.get('[data-testid="quick-filter-best-per-sku"]').should(
            'have.attr',
            'data-state',
            'checked',
          );
          cy.contains('button', 'Done').click();
          cy.get('[data-testid="quick-filters-dialog"]').should('not.exist');
          selectXAxisMode('ttft');
          cy.get('[data-testid="chart-legend"] ul input[type="checkbox"]:checked').then(
            ($inputs) => {
              const after = [...$inputs].map((input) => input.id).toSorted();
              expect(after, 'metric-specific Best per SKU winners').not.to.deep.equal(before);
            },
          );
        });
    });
  });

  describe('Provider remount state', () => {
    it('preserves filters across a standalone dashboard route', () => {
      visitWithDismissedModal('/infx/inference');
      cy.get('[data-testid="model-selector"]').click();
      cy.contains('[role="option"]', 'Qwen3.5 397B').click();
      cy.get('[data-testid="model-selector"]').should('contain.text', 'Qwen3.5 397B');
      cy.get('[data-testid="footer-link-submissions"]').scrollIntoView().click();
      cy.url().should('include', '/infx/submissions');
      cy.get('[data-testid="tab-trigger-inference"]').click();

      cy.get('[data-testid="model-selector"]').should('contain.text', 'Qwen3.5 397B');
    });

    it('preserves the newest pending model across a retained-provider tab switch', () => {
      visitWithDismissedModal('/infx/inference');
      cy.get('[data-testid="model-selector"]').click();
      cy.contains('[role="option"]', 'MiniMax M3 428B').click();
      cy.get('[data-testid="model-selector"]').should('contain.text', 'MiniMax M3 428B');
      cy.wait(200);

      cy.get('[data-testid="model-selector"]').click();
      cy.contains('[role="option"]', 'Qwen3.5 397B').click();
      cy.get('[data-testid="footer-link-evaluation"]').scrollIntoView().click();
      cy.location('pathname').should('eq', '/infx/evaluation');
      cy.get('[data-testid="tab-trigger-inference"]').click();
      cy.location('pathname').should('eq', '/infx/inference');
      cy.get('[data-testid="model-selector"]').should('contain.text', 'Qwen3.5 397B');
    });
  });

  describe('Inference Y-axis metric', () => {
    it('i_metric URL param pre-selects the metric and updates SVG axis label', () => {
      visitWithDismissedModal('/infx/inference?i_metric=y_costh');

      cy.get('[data-testid="yaxis-metric-selector"]').should(
        'contain.text',
        'Cost per Million Total Tokens',
      );
      cy.get('[data-testid="cost-tier-selector"]').should(
        'contain.text',
        'Owning at Large Hyperscaler Volume',
      );

      cy.get('[data-testid="scatter-graph"]')
        .first()
        .find('svg text[transform="rotate(-90)"]')
        .should('have.text', 'Cost per Million Total Tokens ($)');
    });

    it('changing Y-axis metric via dropdown updates SVG axis label', () => {
      visitWithDismissedModal('/infx/inference');

      cy.get('[data-testid="scatter-graph"]')
        .first()
        .find('svg text[transform="rotate(-90)"]')
        .should('contain.text', 'Total Tokens per $1 TCO');

      cy.get('[data-testid="yaxis-metric-selector"]').click('right', { force: true });
      cy.contains('[data-select-option]', /^Cost per Million Total Tokens$/u).click({
        force: true,
      });

      cy.get('[data-testid="scatter-graph"]')
        .first()
        .find('svg text[transform="rotate(-90)"]')
        .should('have.text', 'Cost per Million Total Tokens ($)');
    });

    it('keeps tooltip rulers aligned after a zoomed metric switch', () => {
      visitWithDismissedModal('/infx/inference?i_metric=y_tpPerGpu');
      expandLegendAdvanced();
      cy.get('#scatter-log-scale').first().click();

      const chart = '#chart-0';
      const yAxis = `${chart} svg text[transform="rotate(-90)"]`;
      cy.get(yAxis).should('have.text', 'Token Throughput per Chip (tok/s/chip)');
      expectObservedChartWidth('chart-0');
      cy.get(`${chart} [data-testid="d3-chart-svg"]`).then(($svg) => {
        const svg = $svg[0] as unknown as SVGSVGElement & { __zoom?: { k: number } };
        const bounds = svg.getBoundingClientRect();
        for (let i = 0; i < 2; i += 1) {
          svg.dispatchEvent(
            new WheelEvent('wheel', {
              deltaY: -240,
              clientX: bounds.x + bounds.width / 2,
              clientY: bounds.y + bounds.height / 2,
              shiftKey: true,
              bubbles: true,
              cancelable: true,
            }),
          );
        }
        expect(svg.__zoom?.k, 'active zoom scale').to.be.greaterThan(1);
      });

      cy.get('[data-testid="yaxis-metric-selector"]').click('right');
      cy.contains('[data-select-option]', 'Input Token Throughput per Chip').click({
        scrollBehavior: 'center',
      });
      cy.get('[data-testid="yaxis-metric-selector"]').should(
        'contain.text',
        'Input Token Throughput per Chip',
      );

      // The selector updates before the plot commits its new axes. A hover on the
      // previous canvas can otherwise target a point that has already been replaced.
      cy.get(yAxis).should('contain.text', 'Input Token Throughput per Chip (tok/s/chip)');
      expectObservedChartWidth('chart-0');
      cy.scatterPoints(chart)
        .should((points) => expect(inPlot(points)).to.not.be.empty)
        .then((points) => {
          const point = inPlot(points)[0];
          triggerAtPoint(point, 'mousemove');
          cy.get(`${chart} .vertical-ruler`)
            .invoke('attr', 'x1')
            .then((x) => expect(Number(x)).to.be.closeTo(point.x, 1));
          cy.get(`${chart} .horizontal-ruler`)
            .invoke('attr', 'y1')
            .then((y) => expect(Number(y)).to.be.closeTo(point.y, 1));
        });
    });
  });

  describe('Hydration on shared-link entry', () => {
    it('/compare/[slug] with ?i_seq=1k/1k seeds the sequence without a hydration error', () => {
      visitWithErrorSpy('/compare/deepseek-r1-h100-vs-h200?i_seq=1k/1k');
      cy.get('[data-testid="scenario-selector"]').should('contain.text', '1K / 1K');
      assertNoHydrationMismatch();
    });

    it('/compare/[slug] with invalid ?i_seq=junk falls back to the seeded default', () => {
      visitWithErrorSpy('/compare/deepseek-r1-h100-vs-h200?i_seq=junk');
      cy.get('[data-testid="scenario-selector"]')
        .invoke('text')
        .should('not.contain', 'junk')
        .and('match', /[18]K . [18]K/u);
      assertNoHydrationMismatch();
    });

    it('/infx/inference?g_model=gpt-oss-120b seeds the model without a hydration error', () => {
      visitWithErrorSpy('/infx/inference?g_model=gpt-oss-120b');
      cy.get('[data-testid="model-selector"]').should('contain.text', 'gpt-oss 120B');
      assertNoHydrationMismatch();
    });

    it('/infx/inference with invalid ?g_model=junk falls back to the default', () => {
      visitWithErrorSpy('/infx/inference?g_model=junk');
      cy.get('[data-testid="model-selector"]').invoke('text').should('not.contain', 'junk');
      assertNoHydrationMismatch();
    });

    it('/infx/inference with invalid ?i_prec=junk falls back to the default', () => {
      visitWithErrorSpy('/infx/inference?g_model=DeepSeek-R1-0528&i_prec=junk');
      cy.get('[data-testid="precision-multiselect"]').invoke('text').should('not.contain', 'junk');
      assertNoHydrationMismatch();
    });
  });

  describe('High contrast mode', () => {
    it('e_hc=1 applies to evaluation chart', () => {
      visitWithDismissedModal('/infx/evaluation?g_model=DeepSeek-V4-Pro&e_hc=1');
      cy.get('[data-testid="evaluation-chart-display"]').should('exist');
      cy.get('[data-testid="evaluation-view-toggle"]').contains('Chart').click();
      cy.get('#eval-high-contrast').first().should('have.attr', 'data-state', 'checked');
    });

    it('historical trends tab shares the inference high-contrast default (off)', () => {
      visitWithDismissedModal('/infx/historical?g_model=DeepSeek-V4-Pro');
      cy.get('[data-testid="historical-trends-display"]').should('exist');
      cy.get('#historical-high-contrast').first().should('have.attr', 'data-state', 'unchecked');
    });

    it('i_hc=1 enables historical trends high contrast', () => {
      visitWithDismissedModal('/infx/historical?g_model=DeepSeek-V4-Pro&i_hc=1');
      cy.get('[data-testid="historical-trends-display"]').should('exist');
      cy.get('#historical-high-contrast').first().should('have.attr', 'data-state', 'checked');
    });
  });

  describe('Default toggle states (share-link correctness)', () => {
    it('an /infx/inference link with neither toggle param renders high contrast AND parallelism labels off', () => {
      visitWithDismissedModal('/infx/inference');
      cy.get('[data-testid="scatter-graph"]').should('exist');
      expandLegendAdvanced();
      cy.get('#scatter-high-contrast').first().should('have.attr', 'data-state', 'unchecked');
      cy.get('#scatter-parallelism-labels').should('have.attr', 'data-state', 'unchecked');
    });

    it('i_hc=1&i_advlabel=1 enables both high contrast and parallelism labels on load', () => {
      visitWithDismissedModal('/infx/inference?i_hc=1&i_advlabel=1');
      cy.get('[data-testid="scatter-graph"]').should('exist');
      expandLegendAdvanced();
      cy.get('#scatter-high-contrast').first().should('have.attr', 'data-state', 'checked');
      cy.get('#scatter-parallelism-labels').should('have.attr', 'data-state', 'checked');
    });
  });
});
