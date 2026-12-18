import { BLACKWELL_TEST_SLUGS } from '@/components/ubenchx/blackwell/tests';

import {
  PLAIN_NVIDIA_LOGO,
  SELECTED_NVIDIA_LOGO,
  assertSelectedSet,
  assertSetLogo,
  assertTrainium3Logo,
  dismiss,
  setSegment,
  textLeft,
} from '../support/ubenchx-sets';
import { asyncCopyVsTmaTests } from '../support/ubenchx-blackwell/async-copy-vs-tma';
import { asyncCopyTests } from '../support/ubenchx-blackwell/async-copy';
import { mmaInFlightTests } from '../support/ubenchx-blackwell/mma-in-flight';
import { mmaTests } from '../support/ubenchx-blackwell/mma';
import { tmaMulticastTests } from '../support/ubenchx-blackwell/tma-multicast';
import { tmaTests } from '../support/ubenchx-blackwell/tma';
import { tpcSkylineTests } from '../support/ubenchx-blackwell/tpc-skyline';

describe('Blackwell microbenchmark set', () => {
  it('opens from the benchmark-set switcher with the NVIDIA mark and its own grouped menu', () => {
    cy.visit('/ubx/mem-bw', dismiss);
    assertSelectedSet('all');
    // Not selected, the Blackwell button carries the plain NVIDIA mark.
    assertSetLogo('blackwell', 'Blackwell', PLAIN_NVIDIA_LOGO);
    setSegment('blackwell').click();
    cy.location('pathname').should('equal', '/ubx/blackwell/async-copy-vs-tma');
    assertSelectedSet('blackwell');
    // Selected, the mark is in NVIDIA green, and the Trainium3 logo beside it stays plain.
    assertSetLogo('blackwell', 'Blackwell', SELECTED_NVIDIA_LOGO);
    assertTrainium3Logo(false);
    cy.get('[data-testid="nav-link-ubenchx"]').should('have.attr', 'aria-current', 'page');
    cy.get('[data-testid="ubenchx-test-select"]').should('contain', 'Async Copy vs. TMA').click();
    cy.get('[role="listbox"]').should('not.contain', 'HBM Bandwidth');
    cy.get('[role="listbox"] [role="group"]').should(($groups) => {
      const menu = [...$groups].map((group) =>
        [...group.querySelectorAll('[data-slot="select-label"], [role="option"]')].map((item) =>
          item.textContent?.trim(),
        ),
      );
      expect(menu).to.deep.eq([
        [
          'Memory Subsystem',
          'Async Copy vs. TMA',
          'Asynchronous Copy',
          'Tensor Memory Accelerator (TMA)',
          'TMA Multicast',
        ],
        [
          'Compute',
          'Tensor Core 5th Generation MMA',
          'Performance at Different In-Flight Instruction Count',
        ],
      ]);
      // A view stands a step in from the name of its section.
      for (const group of $groups) {
        const title = textLeft(group.querySelector('[data-slot="select-label"]')!);
        for (const option of group.querySelectorAll('[role="option"]'))
          expect(textLeft(option) - title, option.textContent ?? '').to.be.within(6, 12);
      }
    });
    // The standalone latency entry aligns with the section names.
    cy.get('[role="listbox"] [role="option"]')
      .last()
      .should(($own) => {
        expect($own.text().trim()).to.eq('SM-to-SM Latency');
        expect($own[0].closest('[role="group"]')).to.eq(null);
        const title = Cypress.$('[role="listbox"] [data-slot="select-label"]')[0];
        expect(textLeft($own[0]) - textLeft(title)).to.be.within(-0.5, 0.5);
      });
    cy.get('body').type('{esc}');
    // From one accelerator set straight to the other, and back to the cross-hardware one.
    setSegment('trainium3').click();
    cy.location('pathname').should('equal', '/ubx/trainium3/matmul-performance');
    assertSelectedSet('trainium3');
    setSegment('blackwell').click();
    cy.location('pathname').should('equal', '/ubx/blackwell/async-copy-vs-tma');
    setSegment('all').click();
    cy.location('pathname').should('equal', '/ubx/mem-bw');
    assertSelectedSet('all');
  });

  it('sends the bare Blackwell path to its first microbenchmark, in both locales', () => {
    cy.visit('/ubx/blackwell', dismiss);
    cy.location('pathname').should('equal', '/ubx/blackwell/async-copy-vs-tma');
    cy.visit('/zh/ubx/blackwell', dismiss);
    cy.location('pathname').should('equal', '/zh/ubx/blackwell/async-copy-vs-tma');
  });

  it('shows the attribution and the source links under a Blackwell view: no notes and no methodology fold', () => {
    // The latency heatmap links to its own measurement PR, tested separately.
    for (const slug of BLACKWELL_TEST_SLUGS.filter((view) => view !== 'tpc-skyline')) {
      cy.visit(`/ubx/blackwell/${slug}`, dismiss);
      cy.get(`[data-testid="blackwell-${slug}-sources"]`)
        .prev('[data-testid="result-context"]')
        .should('have.text', 'SourceSemiAnalysis InferenceX™');
      cy.get(`[data-testid="blackwell-${slug}-sources"]`)
        .should('contain', 'Source data: ')
        .find('a')
        .should('have.length.at.least', 1)
        .each(($link) => {
          expect($link.attr('href')).to.match(
            /^https:\/\/github\.com\/SemiAnalysisAI\/microbench-blackwell\/blob\/[0-9a-f]{40}\//u,
          );
        });
      cy.get('[data-testid$="-notes"]').should('not.exist');
      cy.get('[data-testid$="-methodology-toggle"]').should('not.exist');
      cy.get('[data-testid$="-methodology"]').should('not.exist');
    }
  });

  asyncCopyVsTmaTests();
  asyncCopyTests();
  tmaTests();
  tmaMulticastTests();
  mmaTests();
  mmaInFlightTests();
  tpcSkylineTests();
});
