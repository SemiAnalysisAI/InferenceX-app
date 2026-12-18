import { TRAINIUM3_TEST_SLUGS } from '@/components/ubenchx/trainium3/tests';

import {
  SET_TOGGLE,
  assertSelectedSet,
  assertTrainium3Logo,
  brightnessOver,
  dismiss,
  setSegment,
  textLeft,
  topOf,
} from '../support/ubenchx-sets';
import { hbmBandwidthTests } from '../support/ubenchx-trainium3/hbm-bandwidth';
import { psumSbufBandwidthTests } from '../support/ubenchx-trainium3/psum-sbuf-bandwidth';
import { systolicArrayTests } from '../support/ubenchx-trainium3/systolic-array';
import { matmulPerformanceTests } from '../support/ubenchx-trainium3/matmul-performance';
import { transcendentalFunctionsTests } from '../support/ubenchx-trainium3/transcendental-functions';

describe('Trainium3 microbenchmark set', () => {
  it('opens from the benchmark-set switcher with its own grouped test menu and returns to cross-hardware', () => {
    cy.visit('/ubx/mem-bw', dismiss);
    cy.get('[data-testid="ubenchx-hardware-select"]').should('not.exist');
    cy.contains('label', 'Benchmark set').should('be.visible');
    cy.get(SET_TOGGLE).should('be.visible').and('have.attr', 'aria-label', 'Benchmark set');
    assertSelectedSet('all');
    assertTrainium3Logo(false);
    // The switcher sits between the page header and the control panels.
    cy.get(SET_TOGGLE).should(($toggle) => {
      expect($toggle[0].getBoundingClientRect().top).to.be.within(
        topOf('h1'),
        topOf('[data-slot="control-panel"]'),
      );
    });
    // The selected segment does nothing: only the Trainium3 click pushes a history entry.
    cy.window().then((win) => cy.spy(win.history, 'pushState').as('pushState'));
    setSegment('all').click();
    setSegment('trainium3').click();
    cy.location('pathname').should('equal', '/ubx/trainium3/matmul-performance');
    cy.get('@pushState').should('have.been.calledOnce');
    assertSelectedSet('trainium3');
    // Selected, the logo is in Amazon colors: the orange smile. The cross-hardware button has
    // no logo.
    assertTrainium3Logo(true);
    setSegment('all').find('img').should('not.exist');
    cy.get('[data-testid="nav-link-ubenchx"]').should('have.attr', 'aria-current', 'page');
    cy.get('[data-testid="ubenchx-test-select"]').should('contain', 'Matmul Performance').click();
    cy.get('[role="listbox"]').should('not.contain', 'TPC Skyline');
    // Collectives includes the unlisted intra-LNC measurement as a world size.
    cy.get('[role="listbox"] [role="group"]').should(($groups) => {
      const menu = [...$groups].map((group) =>
        [...group.querySelectorAll('[data-slot="select-label"], [role="option"]')].map((item) =>
          item.textContent?.trim(),
        ),
      );
      expect(menu).to.deep.eq([
        [
          'Compute',
          'Matmul Performance',
          'Systolic Array Model',
          'Power Throttling',
          'Transcendental Functions',
        ],
        ['Memory', 'HBM Bandwidth', 'PSUM and SBUF Bandwidth'],
        ['Communication', 'Collectives', 'UltraServer Topology', 'Heatmap'],
      ]);
      // A view stands a step in from the name of its section.
      for (const group of $groups) {
        const title = textLeft(group.querySelector('[data-slot="select-label"]')!);
        for (const option of group.querySelectorAll('[role="option"]'))
          expect(textLeft(option) - title, option.textContent ?? '').to.be.within(6, 12);
      }
    });
    cy.get('body').type('{esc}');
    setSegment('all').click();
    cy.location('pathname').should('equal', '/ubx/mem-bw');
    assertSelectedSet('all');
    assertTrainium3Logo(false);
    cy.get('[data-testid="ubenchx-test-select"]').should('contain', 'HBM Bandwidth').click();
    cy.contains('[role="option"]', 'TPC Skyline').should('be.visible');
    cy.get('body').type('{esc}');
  });

  it('gives the selected set a lighter shade than the usual pressed segment, in the light and the dark theme', () => {
    // Light last, so the tests after this one run in the default theme again.
    for (const theme of ['dark', 'light'] as const) {
      cy.visit('/ubx/trainium3/hbm-bandwidth', {
        onBeforeLoad(win) {
          win.localStorage.setItem('inferencex-star-modal-dismissed', String(Date.now()));
          win.localStorage.setItem('theme', theme);
        },
      });
      cy.get('html').should('have.class', theme);
      assertTrainium3Logo(true);
      setSegment('trainium3')
        .should('have.attr', 'aria-pressed', 'true')
        .should(($pressed) => {
          const doc = $pressed[0].ownerDocument;
          const view = doc.defaultView!;
          const token = (name: string) =>
            view.getComputedStyle(doc.documentElement).getPropertyValue(name).trim();
          const card = token('--card');
          const surface = brightnessOver(doc, card, 'transparent');
          const selected = brightnessOver(
            doc,
            card,
            view.getComputedStyle($pressed[0]).backgroundColor,
          );
          // The shade of every other pressed segment of the app in this theme.
          const usual = brightnessOver(doc, card, token(theme === 'light' ? '--muted' : '--input'));
          expect(selected, 'lighter than the usual pressed segment').to.be.greaterThan(usual + 10);
          // Still a shade of its own, apart from the card the unpressed segment shows.
          expect(Math.abs(selected - surface), 'apart from the card').to.be.greaterThan(20);
          const idle = doc.querySelector('[data-testid="ubenchx-set-all"]')!;
          expect(
            brightnessOver(doc, card, view.getComputedStyle(idle).backgroundColor),
            'the unpressed segment has no shade',
          ).to.equal(surface);
        });
    }
    cy.window().then((win) => win.localStorage.removeItem('theme'));
  });

  it('keeps the /zh prefix in the switcher', () => {
    cy.visit('/zh/ubx/tpc-skyline', dismiss);
    cy.get(`${SET_TOGGLE} button`).should('have.length', 4);
    setSegment('trainium3').click();
    cy.location('pathname').should('equal', '/zh/ubx/trainium3/matmul-performance');
    cy.get('[data-testid="ubenchx-test-select"]').should('contain', 'Matmul 性能');
    setSegment('trainium3').should('have.attr', 'aria-pressed', 'true');
    setSegment('all').click();
    cy.location('pathname').should('equal', '/zh/ubx/mem-bw');
    setSegment('all').should('have.attr', 'aria-pressed', 'true');
  });

  it('switches sets from the keyboard and fits a phone screen', () => {
    cy.viewport(390, 844);
    cy.visit('/ubx/tpc-skyline', dismiss);
    assertSelectedSet('all');
    // Every segment is on the first screen, inside its width, as a 44 px touch target.
    cy.get(`${SET_TOGGLE} button`).each(($segment) => {
      const box = $segment[0].getBoundingClientRect();
      expect(box.left).to.be.at.least(0);
      expect(box.right).to.be.at.most(390);
      expect(box.bottom).to.be.at.most(844);
      expect(box.height).to.be.at.least(44);
    });
    // Real key presses: Tab moves from one segment to the next, Space activates the focused one.
    setSegment('all').focus();
    cy.press(Cypress.Keyboard.Keys.TAB);
    cy.focused().should('have.attr', 'data-testid', 'ubenchx-set-trainium3');
    cy.press(Cypress.Keyboard.Keys.SPACE);
    cy.location('pathname').should('equal', '/ubx/trainium3/matmul-performance');
    assertSelectedSet('trainium3');
    setSegment('all').focus();
    cy.press(Cypress.Keyboard.Keys.SPACE);
    cy.location('pathname').should('equal', '/ubx/mem-bw');
    assertSelectedSet('all');
    cy.viewport(1280, 720);
  });

  it('opens Matmul Performance from both bare Trainium3 paths', () => {
    for (const prefix of ['', '/zh']) {
      cy.visit(`${prefix}/ubx/trainium3`, dismiss);
      cy.location('pathname').should('equal', `${prefix}/ubx/trainium3/matmul-performance`);
    }
  });

  it('shows the attribution and the source links under a Trainium3 view: no notes and no methodology fold', () => {
    for (const slug of TRAINIUM3_TEST_SLUGS) {
      cy.visit(`/ubx/trainium3/${slug}`, dismiss);
      const sources = `[data-testid="trainium3-${slug}-sources"]`;
      if (slug === 'systolic-array') {
        // A model has no source files, so nothing follows its diagram.
        cy.get('[data-testid="systolic-cycle"]').should('be.visible');
        cy.get(sources).should('not.exist');
      } else {
        cy.get(sources)
          .prev('[data-testid="result-context"]')
          .should('have.text', 'SourceSemiAnalysis InferenceX™');
        cy.get(sources)
          .should('contain', 'Source data: ')
          .find('a')
          .should('have.length.at.least', 1)
          .each(($link) => {
            expect($link.attr('href')).to.match(
              /^https:\/\/github\.com\/SemiAnalysisAI\/InferenceX\/blob\/[0-9a-f]{40}\/ubenchX\//u,
            );
          });
      }
      cy.get('[data-testid$="-notes"]').should('not.exist');
      cy.get('[data-testid$="-methodology-toggle"]').should('not.exist');
      cy.get('[data-testid$="-methodology"]').should('not.exist');
    }
  });

  hbmBandwidthTests();
  psumSbufBandwidthTests();
  systolicArrayTests();
  matmulPerformanceTests();
  transcendentalFunctionsTests();
});
