import { systolicOutputTimeline } from '@/components/ubenchx/trainium3/systolic-array/model';
import {
  SYSTOLIC_ARRAY_MODELS,
  type SystolicColumns,
} from '@/components/ubenchx/trainium3/systolic-array/result';
import { TRAINIUM3_TESTS } from '@/components/ubenchx/trainium3/tests';

import { chooseOption, dismissStarModal, trainium3Path } from './common';

const id = (name: string) => `[data-testid="${name}"]`;
/** The notes link to the measured values once the matmul performance view is in the menu. */
const HAS_MATMUL_VIEW = (TRAINIUM3_TESTS as readonly { slug: string }[]).some(
  (test) => test.slug === 'matmul-performance',
);
const diagram = () => cy.get(id('systolic-array'));
const pe = (row: number, column: number) => cy.get(id(`systolic-pe-${row}-${column}`));
const output = (i: number, j: number) => cy.get(id(`systolic-z-${i}-${j}`));
const press = (name: string, times = 1) => {
  for (let count = 0; count < times; count++) cy.get(id(`systolic-${name}`)).click();
};

/**
 * Every mark of one frame against the schedule the read-only API returns for it. With an output
 * isolated, only its own wire lights up when it is written.
 */
function assertFrame(n: SystolicColumns, step: number, isolated?: { i: number; j: number }) {
  const model = SYSTOLIC_ARRAY_MODELS[n];
  const frame = model.schedule[step];
  const litWires = isolated
    ? frame.written.filter((cell) => cell.i === isolated.i && cell.j === isolated.j).length
    : frame.written.length;
  diagram()
    .should('have.attr', 'data-step', String(step))
    .and('have.attr', 'data-phase', frame.phase)
    .and('have.attr', 'data-cycle', frame.cycle === null ? '' : String(frame.cycle))
    .and('have.attr', 'data-columns', String(n));

  cy.get('[data-testid^="systolic-pe-"]').should('have.length', model.k * model.m);
  cy.get('[data-testid^="systolic-pe-"][data-state="empty"]').should(
    'have.length',
    frame.loaded ? 0 : model.k * model.m,
  );
  cy.get('[data-testid^="systolic-pe-"][data-state="active"]').should(
    'have.length',
    frame.products.length,
  );
  for (const product of frame.products)
    pe(product.k, product.i)
      .should('have.attr', 'data-x', `${product.i},${product.k}`)
      .and('have.attr', 'data-y', `${product.k},${product.j}`)
      .and('have.attr', 'data-z', `${product.i},${product.j}`)
      .and('have.attr', 'data-terms', String(product.terms));

  cy.get('[data-testid^="systolic-queue-"]').should('have.length', frame.waiting.length);
  for (const value of frame.waiting)
    cy.get(id(`systolic-queue-${value.k}-${value.j}`)).should(
      'have.attr',
      'data-state',
      String(value.slot),
    );
  cy.get('[data-testid^="systolic-y-"]').should('have.length', model.k * model.n);
  cy.get('[data-testid^="systolic-y-"][data-state="entering"]').should(
    'have.length',
    frame.entering.length,
  );

  cy.get('[data-testid^="systolic-z-"]').should('have.length', model.m * model.n);
  for (const [i, row] of frame.accumulated.entries())
    for (const [j, terms] of row.entries())
      output(i, j).should('have.attr', 'data-terms', String(terms));
  cy.get('[data-testid^="systolic-z-"][data-state="written"]').should(
    'have.length',
    frame.accumulated.flat().filter((terms) => terms === model.k).length,
  );
  cy.get('[data-testid^="systolic-z-"][data-fresh="true"]').should(
    'have.length',
    frame.written.length,
  );
  cy.get('[data-testid^="systolic-wire-"]').should('have.length', model.m);
  cy.get('[data-testid^="systolic-wire-"][data-active="true"]').should('have.length', litWires);
}

export function systolicArrayTests() {
  describe('Trainium3 systolic array model', () => {
    it('steps forward and back through LoadStationary, the first products and the first write', () => {
      cy.visit(trainium3Path('systolic-array'), {
        onBeforeLoad(win) {
          dismissStarModal.onBeforeLoad(win);
          win.localStorage.setItem('theme', 'light');
        },
      });
      cy.get('html').should('not.have.class', 'dark');
      cy.get('meta[name="robots"]').should('have.attr', 'content').and('contain', 'noindex');
      cy.get('link[rel="alternate"][hreflang="zh-CN"]')
        .invoke('attr', 'href')
        .should('include', '/zh/ubx/trainium3/systolic-array');
      cy.get(id('ubenchx-test-select')).should('contain', 'Systolic Array Model');
      cy.contains('h2', 'Systolic array model of the Tensor Engine: z = xT @ y, step by step')
        .should('be.visible')
        .and('contain', 'K = 4, M = 4, N = 5 · 11 MultiplyMoving cycles')
        .and('contain', 'an explanatory model, not a measurement');

      // The empty array: 16 dashed slots, the whole queue waiting, nothing in PSUM.
      assertFrame(5, 0);
      cy.get(id('systolic-cycle')).should('have.text', 'Cycle: –/10');
      cy.get(id('systolic-readout')).should('contain', 'The array is empty');
      cy.get(id('systolic-show-all')).should('be.disabled');
      cy.get(id('systolic-x-2-1'))
        .should('have.attr', 'data-state', 'stored')
        .and('contain', '1,2');
      // The role colours of the light theme: x green, y orange, z purple.
      cy.get(id('systolic-x-2-1')).find('rect').should('have.css', 'fill', 'rgb(225, 245, 238)');
      cy.get(id('systolic-queue-0-0'))
        .find('rect')
        .should('have.css', 'stroke', 'rgb(216, 90, 48)');
      output(0, 0).find('text').first().should('have.css', 'fill', 'rgb(60, 52, 137)');
      cy.get(id('systolic-queue-3-4')).should('have.attr', 'data-state', '8');
      cy.get(id('systolic-instruction')).should('not.exist');

      // LoadStationary: the PE at row 2, column 1 now holds x transposed [1][2].
      press('next');
      assertFrame(5, 1);
      pe(2, 1).should('have.attr', 'data-state', 'idle').and('have.attr', 'data-x', '1,2');
      cy.get(id('systolic-instruction'))
        .should('have.length', 1)
        .and('have.text', 'LoadStationary');
      cy.get(id('systolic-load-arrow')).should('have.attr', 'data-active', 'true');
      cy.get(id('systolic-readout')).should(
        'contain',
        'drops into the PE at array row k, column i',
      );
      cy.get(id('systolic-cycle')).should('have.text', 'Cycle: –/10');

      // Cycle 0: y[0][0] enters and the top-left PE starts z[0][0].
      press('next');
      assertFrame(5, 2);
      pe(0, 0).should('have.attr', 'data-state', 'active').and('have.attr', 'data-terms', '1');
      pe(0, 1).should('have.attr', 'data-state', 'idle');
      cy.get(id('systolic-y-0-0')).should('have.attr', 'data-state', 'entering');
      cy.get(id('systolic-queue-0-0')).should('not.exist');
      cy.get(id('systolic-queue-0-1')).should('have.attr', 'data-state', '1');
      output(0, 0).should('have.attr', 'data-state', 'partial');
      cy.get(id('systolic-instruction')).should('have.text', 'MultiplyMoving');
      cy.get(id('systolic-multiply-arrow')).should('have.attr', 'data-active', 'true');
      cy.get(id('systolic-cycle')).should('have.text', 'Cycle: 0/10');
      cy.get(id('systolic-readout'))
        .should('contain', 'Entered this cycle: y00.')
        .and('contain', 'Nothing reaches PSUM yet');

      // Cycle 3: z[0][0] gets its fourth product in the bottom-left PE and is written.
      press('next', 3);
      assertFrame(5, 5);
      pe(3, 0).should('have.attr', 'data-z', '0,0').and('have.attr', 'data-terms', '4');
      output(0, 0)
        .should('have.attr', 'data-state', 'written')
        .and('have.attr', 'data-fresh', 'true');
      output(0, 1).should('have.attr', 'data-state', 'partial').and('have.attr', 'data-terms', '3');
      cy.get(id('systolic-wire-0')).should('have.attr', 'data-active', 'true');
      cy.get(id('systolic-written-0-0')).should(
        'have.text',
        'z00 = xT00·y00 + xT01·y10 + xT02·y20 + xT03·y30',
      );

      // Back one step: the write is undone.
      press('back');
      assertFrame(5, 4);
      output(0, 0).should('have.attr', 'data-state', 'partial').and('have.attr', 'data-terms', '3');
      pe(3, 0).should('have.attr', 'data-state', 'idle');
      cy.get(id('systolic-cycle')).should('have.text', 'Cycle: 2/10');

      // Cycle 6 writes one output per array column; Reset returns to the empty array.
      press('next', 4);
      assertFrame(5, 8);
      cy.get('[data-testid^="systolic-written-"]').should('have.length', 4);
      press('reset');
      assertFrame(5, 0);
    });

    it('isolates one output, jumps to its cycles, shows all again and plays', () => {
      cy.visit(trainium3Path('systolic-array'), dismissStarModal);
      assertFrame(5, 0);
      const timeline = systolicOutputTimeline(SYSTOLIC_ARRAY_MODELS[5], 1, 2);

      output(1, 2).should('have.attr', 'aria-pressed', 'false').click();
      output(1, 2).should('have.attr', 'aria-pressed', 'true');
      cy.get(id('systolic-selected-outline')).should('have.length', 1);
      cy.get(id('systolic-show-all')).should('be.enabled');
      cy.get(id('systolic-readout'))
        .should('contain', 'Isolating z12 = row 1 of xT · column 2 of y')
        .and('contain', 'Written to PSUM row 1, column 2 at the end of cycle 6.')
        .and('not.contain', '(written)');
      cy.get('[data-testid^="systolic-jump-"]').should(($buttons) => {
        expect([...$buttons].map((button) => button.textContent)).to.deep.eq(
          timeline.products.map((product) => `cycle ${product.cycle}`),
        );
      });
      cy.get('[data-testid^="systolic-term-"][data-status="upcoming"]').should('have.length', 4);

      // Jump to the third product of z[1][2]: cycle 5, in the PE at row 2, column 1.
      cy.get(id('systolic-jump-2')).should('have.text', 'cycle 5').click();
      assertFrame(5, timeline.products[2].step, { i: 1, j: 2 });
      diagram().should('have.attr', 'data-cycle', '5');
      pe(2, 1).should('have.attr', 'data-z', '1,2').and('have.attr', 'data-terms', '3');
      cy.get(id('systolic-term-0')).should('have.attr', 'data-status', 'done');
      cy.get(id('systolic-term-2'))
        .should('have.attr', 'data-status', 'now')
        .and('contain', 'row 2: + xT12·y22 (now)');
      cy.get(id('systolic-term-3')).should('have.attr', 'data-status', 'upcoming');
      // Everything outside array column 1 is faded.
      pe(2, 1).find('rect').first().should('have.attr', 'opacity', '1');
      pe(2, 0).find('rect').first().should('have.attr', 'opacity', '0.1');

      // The last jump is the cycle that writes it.
      cy.get(id('systolic-jump-3')).click();
      // Four outputs are written in this cycle, but only the isolated one's wire stays lit.
      assertFrame(5, timeline.written.step, { i: 1, j: 2 });
      output(1, 2).should('have.attr', 'data-state', 'written');
      cy.get(id('systolic-readout')).should('contain', 'at the end of cycle 6. (written)');
      cy.get(id('systolic-wire-1')).should('have.attr', 'data-active', 'true');
      cy.get(id('systolic-wire-0')).should('have.attr', 'data-active', 'false');

      press('show-all');
      assertFrame(5, timeline.written.step);
      output(1, 2).should('have.attr', 'aria-pressed', 'false');
      cy.get(id('systolic-show-all')).should('be.disabled');
      cy.get(id('systolic-readout')).should('contain', 'Written to PSUM this cycle:');
      pe(2, 0).find('rect').first().should('have.attr', 'opacity', '1');

      // Clicking the isolated output again, or Esc, also shows everything.
      output(3, 4).click();
      output(3, 4).should('have.attr', 'aria-pressed', 'true').click();
      output(3, 4).should('have.attr', 'aria-pressed', 'false');
      output(0, 0).click();
      cy.get(id('systolic-show-all')).should('be.enabled');
      cy.get('body').type('{esc}');
      cy.get(id('systolic-show-all')).should('be.disabled');

      // Play advances one step every 1.7 s, pauses, and restarts from the end.
      cy.clock(Date.now(), ['setInterval', 'clearInterval']);
      press('reset');
      cy.get(id('systolic-play'))
        .should('have.attr', 'aria-pressed', 'false')
        .and('contain', 'Play');
      press('play');
      cy.get(id('systolic-play'))
        .should('have.attr', 'aria-pressed', 'true')
        .and('contain', 'Pause');
      assertFrame(5, 0);
      cy.tick(1700);
      assertFrame(5, 1);
      cy.tick(1699);
      assertFrame(5, 1);
      cy.tick(1);
      assertFrame(5, 2);
      press('play');
      cy.get(id('systolic-play')).should('contain', 'Play');
      cy.tick(5000);
      assertFrame(5, 2);
      press('next', 10);
      assertFrame(5, 12);
      press('play');
      assertFrame(5, 0);
      cy.get(id('systolic-play')).should('contain', 'Pause');
      cy.tick(1700 * 12);
      assertFrame(5, 12);
      cy.get(id('systolic-play'))
        .should('have.attr', 'aria-pressed', 'false')
        .and('contain', 'Play');
    });

    it('steps with the arrow keys and redraws for another N, in the dark theme', () => {
      cy.visit(trainium3Path('systolic-array'), {
        onBeforeLoad(win) {
          dismissStarModal.onBeforeLoad(win);
          win.localStorage.setItem('theme', 'dark');
        },
      });
      assertFrame(5, 0);
      // The same roles in the dark theme's colours.
      cy.get('html').should('have.class', 'dark');
      cy.get(id('systolic-x-2-1')).find('rect').should('have.css', 'fill', 'rgb(4, 52, 44)');
      cy.get(id('systolic-queue-0-0'))
        .find('rect')
        .should('have.css', 'stroke', 'rgb(240, 153, 123)');
      output(0, 0).find('text').first().should('have.css', 'fill', 'rgb(206, 203, 246)');
      cy.get('body').type('{rightarrow}{rightarrow}{rightarrow}');
      assertFrame(5, 3);
      cy.get('body').type('{leftarrow}');
      assertFrame(5, 2);
      // The keys stay with a control that uses them itself: the open list of the select.
      cy.get(id('trainium3-systolic-columns')).click();
      cy.get('[role="listbox"] [role="option"]').should(($options) => {
        expect([...$options].map((option) => option.textContent?.trim())).to.deep.eq([
          'N = 3 (9 cycles)',
          'N = 5 (11 cycles)',
          'N = 8 (14 cycles)',
        ]);
      });
      cy.focused().should('have.attr', 'role', 'option').type('{rightarrow}{leftarrow}{leftarrow}');
      assertFrame(5, 2);
      cy.focused().type('{esc}');
      cy.get('[role="listbox"]').should('not.exist');
      // The closed select does not use them, so they step again while it keeps the focus.
      cy.get(id('trainium3-systolic-columns')).should('have.focus').type('{leftarrow}');
      assertFrame(5, 1);
      cy.get('body').type('{rightarrow}');
      assertFrame(5, 2);
      // A focused output keeps the keys working, and Enter isolates it.
      output(2, 3).focus().type('{rightarrow}');
      assertFrame(5, 3);
      output(2, 3).should('have.focus').type('{enter}');
      output(2, 3).should('have.attr', 'aria-pressed', 'true');
      cy.get('body').type('{esc}');
      output(2, 3).should('have.attr', 'aria-pressed', 'false');

      chooseOption('trainium3-systolic-columns', 'N = 8 (14 cycles)');
      assertFrame(8, 0);
      cy.contains('h2', 'K = 4, M = 4, N = 8 · 14 MultiplyMoving cycles').should('be.visible');
      // The list keeps the focus, and with it the keys, until it has closed.
      cy.get('[role="listbox"]').should('not.exist');
      cy.get(id('trainium3-systolic-columns')).should('have.focus');
      cy.get(id('systolic-cycle')).should('have.text', 'Cycle: –/13');
      cy.get(id('systolic-queue-3-7')).should('have.attr', 'data-state', '11');
      // Cycle 7 of N = 8 is the one cycle in which all 16 PEs multiply.
      cy.get('body').type('{rightarrow}'.repeat(9));
      assertFrame(8, 9);
      cy.get('[data-testid^="systolic-pe-"][data-state="active"]').should('have.length', 16);
      cy.get('body').type('{rightarrow}'.repeat(8));
      assertFrame(8, 15);
      cy.get(id('systolic-cycle')).should('have.text', 'Cycle: 13/13');
      cy.get('[data-testid^="systolic-z-"][data-state="written"]').should('have.length', 32);

      chooseOption('trainium3-systolic-columns', 'N = 3 (9 cycles)');
      assertFrame(3, 0);
      cy.get('[role="listbox"]').should('not.exist');
      cy.get('body').type('{rightarrow}'.repeat(10));
      assertFrame(3, 10);
      cy.get(id('systolic-cycle')).should('have.text', 'Cycle: 8/8');

      cy.get(id('trainium3-systolic-array-notes'))
        .should('contain', 'not a measurement')
        .and('contain', 'N + K + M − 2 cycles')
        .and('contain', 'N + 254 cycles')
        .and('contain', 'leaves out the engine’s pipelining');
      if (HAS_MATMUL_VIEW)
        cy.contains(`${id('trainium3-systolic-array-notes')} a`, 'Matmul Performance').should(
          'have.attr',
          'href',
          '/ubx/trainium3/matmul-performance',
        );
      else cy.get(`${id('trainium3-systolic-array-notes')} a`).should('not.exist');
      // A model has no source files to link.
      cy.get(id('trainium3-systolic-array-sources')).should('not.exist');
    });

    it('scrolls the drawing sideways on a narrow screen and says so', () => {
      cy.visit(trainium3Path('systolic-array'), dismissStarModal);
      assertFrame(5, 0);
      // The default window fits the whole drawing, at N = 5 and at the widest N.
      cy.get(id('systolic-scroll-hint')).should('not.exist');
      chooseOption('trainium3-systolic-columns', 'N = 8 (14 cycles)');
      assertFrame(8, 0);
      cy.get(id('systolic-scroll-hint')).should('not.exist');

      cy.viewport(390, 844);
      cy.get(id('systolic-scroll-hint'))
        .should('be.visible')
        .and('have.text', 'Scroll the drawing sideways to see the whole array.');
      cy.get(id('systolic-stage')).should(($stage) => {
        expect($stage[0].scrollWidth).to.be.greaterThan($stage[0].clientWidth);
      });
      // Only the drawing scrolls: the page itself is no wider than the screen.
      cy.document().should((doc) => {
        expect(doc.documentElement.scrollWidth).to.be.at.most(doc.documentElement.clientWidth);
      });
      // PSUM is off screen to the right; focusing one of its cells brings it into view.
      output(0, 0).focus();
      cy.get(id('systolic-stage')).should(($stage) => {
        expect($stage[0].scrollLeft).to.be.greaterThan(0);
      });
      cy.get(id('systolic-next')).click();
      assertFrame(8, 1);

      cy.viewport(1280, 720);
      cy.get(id('systolic-scroll-hint')).should('not.exist');
    });

    // Chinese copy is pending the translation pass: check only that the page draws the model.
    it('draws the model on /zh and steps it', () => {
      cy.visit(trainium3Path('systolic-array', 'zh'), dismissStarModal);
      assertFrame(5, 0);
      press('next', 2);
      assertFrame(5, 2);
      cy.get(id('systolic-instruction')).should('have.text', 'MultiplyMoving');
      output(0, 0).click();
      cy.get(id('systolic-jump-3')).click();
      assertFrame(5, 5, { i: 0, j: 0 });
    });
  });
}
