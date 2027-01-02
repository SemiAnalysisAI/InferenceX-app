import { TRAINIUM3_TEST_SLUGS } from '@/components/ubenchx/trainium3/tests';

import { assertLightSite } from '../support/theme';
import {
  SET_LABELS,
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

  it('marks the selected set with an underline, heavier text and the same accent for both saved themes', () => {
    for (const theme of ['dark', 'light'] as const) {
      cy.visit('/ubx/trainium3/hbm-bandwidth', {
        onBeforeLoad(win) {
          win.localStorage.setItem('inferencex-star-modal-dismissed', String(Date.now()));
          win.localStorage.setItem('theme', theme);
        },
      });
      assertLightSite(theme);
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
          const idle = doc.querySelector('[data-testid="ubenchx-set-all"]')!;
          const activeStyle = view.getComputedStyle($pressed[0]);
          const idleStyle = view.getComputedStyle(idle);
          expect(selected, 'accent fill').to.equal(brightnessOver(doc, card, token('--accent')));
          expect(selected, 'distinct from the card surface').to.be.lessThan(surface);
          expect(activeStyle.textDecorationLine).to.equal('underline');
          expect(idleStyle.textDecorationLine).to.equal('none');
          expect(Number(activeStyle.fontWeight)).to.be.greaterThan(Number(idleStyle.fontWeight));
          expect(
            brightnessOver(doc, card, idleStyle.backgroundColor),
            'the unpressed segment has no shade',
          ).to.equal(surface);
        });
    }
    cy.window().then((win) => win.localStorage.removeItem('theme'));
  });

  it('keeps the /zh prefix in the switcher', () => {
    cy.visit('/zh/ubx/tpc-skyline', dismiss);
    cy.get(`${SET_TOGGLE} button`).should('have.length', SET_LABELS.length);
    setSegment('trainium3').click();
    cy.location('pathname').should('equal', '/zh/ubx/trainium3/matmul-performance');
    cy.get('[data-testid="ubenchx-test-select"]').should('contain', 'Matmul 性能');
    setSegment('trainium3').should('have.attr', 'aria-pressed', 'true');
    setSegment('all').click();
    cy.location('pathname').should('equal', '/zh/ubx/mem-bw');
    setSegment('all').should('have.attr', 'aria-pressed', 'true');
  });

  it('switches sets from the desktop keyboard', () => {
    cy.visit('/ubx/tpc-skyline', dismiss);
    setSegment('rubin').focus();
    cy.press(Cypress.Keyboard.Keys.TAB);
    cy.focused().should('have.attr', 'data-testid', 'ubenchx-set-trainium3');
    cy.press(Cypress.Keyboard.Keys.SPACE);
    cy.location('pathname').should('equal', '/ubx/trainium3/matmul-performance');
    assertSelectedSet('trainium3');
    setSegment('all').focus();
    cy.press(Cypress.Keyboard.Keys.SPACE);
    cy.location('pathname').should('equal', '/ubx/mem-bw');
    assertSelectedSet('all');
  });

  it('shows the current set in a compact phone menu and supports keyboard and touch', () => {
    cy.viewport(390, 844);
    cy.visit('/ubx/tpc-skyline', dismiss);
    cy.get(SET_TOGGLE)
      .should('have.attr', 'role', 'combobox')
      .and('have.attr', 'data-hardware', 'all')
      .and('contain', 'Cross-hardware');
    cy.get(SET_TOGGLE).focus();
    cy.press(Cypress.Keyboard.Keys.ENTER);
    cy.get('[role="listbox"] [role="option"]').should(($options) => {
      expect([...$options].map((option) => option.textContent?.trim())).to.deep.equal([
        ...SET_LABELS,
      ]);
      for (const option of $options) {
        const box = option.getBoundingClientRect();
        expect(box.left).to.be.at.least(0);
        expect(box.right).to.be.at.most(390);
        expect(box.bottom).to.be.at.most(844);
        expect(box.height).to.be.at.least(44);
      }
    });
    setSegment('all').should('have.attr', 'data-state', 'checked');
    cy.press(Cypress.Keyboard.Keys.HOME);
    setSegment('rubin').should('be.focused');
    cy.press(Cypress.Keyboard.Keys.DOWN);
    setSegment('trainium3').should('be.focused');
    cy.press(Cypress.Keyboard.Keys.ENTER);
    cy.location('pathname').should('equal', '/ubx/trainium3/matmul-performance');
    cy.get(SET_TOGGLE).should('contain', 'Trainium3').find('img').should('be.visible');
    cy.get(SET_TOGGLE).click();
    setSegment('all').click();
    cy.location('pathname').should('equal', '/ubx/mem-bw');
    cy.get(SET_TOGGLE).should('contain', 'Cross-hardware');
    cy.viewport(1280, 720);
    assertSelectedSet('all');
  });

  it('opens Matmul Performance from both bare Trainium3 paths', () => {
    for (const prefix of ['', '/zh']) {
      cy.visit(`${prefix}/ubx/trainium3`, dismiss);
      cy.location('pathname').should('equal', `${prefix}/ubx/trainium3/matmul-performance`);
    }
  });

  it('shows Trainium3 sources below each measured chart and puts run details on Collectives only', () => {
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
      if (slug === 'collectives') {
        cy.get('[data-testid$="-methodology"]')
          .should('have.length', 1)
          .and('have.attr', 'data-testid', 'trainium3-collectives-methodology');
        cy.get('[data-testid$="-methodology-toggle"]')
          .should('have.length', 1)
          .and('contain', 'Run details')
          .and('have.attr', 'aria-expanded', 'false');
        cy.get('[data-testid="trainium3-collectives-methodology-toggle"]').click({
          scrollBehavior: 'center',
        });
        cy.contains('[data-testid="trainium3-collectives-methodology"] li', 'nccom-test').should(
          'be.visible',
        );
      } else {
        cy.get('[data-testid$="-methodology-toggle"]').should('not.exist');
        cy.get('[data-testid$="-methodology"]').should('not.exist');
      }
    }
  });

  hbmBandwidthTests();
  psumSbufBandwidthTests();
  transcendentalFunctionsTests();
});
