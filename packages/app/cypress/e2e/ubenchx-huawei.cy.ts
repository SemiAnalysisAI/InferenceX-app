import { HUAWEI_DEFAULT_TEST, huaweiTestPath } from '@/components/ubenchx/huawei/tests';

import { assertSelectedSet, dismiss, setSegment, textLeft } from '../support/ubenchx-sets';
import { coreMemoryProfileTests as huaweiCoreMemoryProfileTests } from '../support/ubenchx-huawei/core-memory-profile';
import { concurrentPointerChasesTests } from '../support/ubenchx-huawei/concurrent-pointer-chases';
import { dieSharingGroupsTests } from '../support/ubenchx-huawei/die-sharing-groups';
import { gemmTests } from '../support/ubenchx-huawei/gemm';
import { aicpuOffloadTests } from '../support/ubenchx-huawei/aicpu-offload';

/**
 * The Ascend 950PR button shows one logo of the given form before its name: the plain mark (one
 * file for a light surface and one for a dark one) or Huawei's red mark. The set is named by the
 * product; the mark is decoration.
 */
const assertHuaweiLogo = (file: RegExp) =>
  setSegment('huawei')
    .should('have.text', 'Ascend 950PR')
    .find('img')
    .filter(':visible')
    .should('have.length', 1)
    .and('have.attr', 'aria-hidden', 'true')
    .should(($logo) => {
      const logo = $logo[0] as HTMLImageElement;
      expect(logo.getAttribute('src')).to.match(file);
      expect(logo.naturalWidth, 'the logo loaded').to.be.greaterThan(0);
      expect(logo.getBoundingClientRect().height, 'logo height').to.be.closeTo(16, 0.5);
      // It stands to the left of the name.
      const name = logo.ownerDocument.createRange();
      name.selectNode([...logo.closest('button')!.childNodes].find((node) => node.nodeType === 3)!);
      expect(logo.getBoundingClientRect().right).to.be.at.most(name.getBoundingClientRect().left);
    });
const PLAIN_HUAWEI_LOGO = /^\/logos\/huawei(?:-dark)?\.svg$/u;
const RED_HUAWEI_LOGO = /^\/logos\/huawei-color\.svg$/u;

describe('Ascend 950PR microbenchmark set', () => {
  /** The page the switcher opens: the first view of the set's menu. */
  const FIRST_PAGE = huaweiTestPath(HUAWEI_DEFAULT_TEST);

  it('opens from the benchmark-set switcher with the Huawei mark and its own grouped menu', () => {
    cy.visit('/ubx/mem-bw', dismiss);
    assertSelectedSet('all');
    // Plain while another set is the selected one, red once this one is.
    assertHuaweiLogo(PLAIN_HUAWEI_LOGO);
    setSegment('huawei').click();
    cy.location('pathname').should('equal', FIRST_PAGE);
    assertSelectedSet('huawei');
    assertHuaweiLogo(RED_HUAWEI_LOGO);
    cy.get('[data-testid="nav-link-ubenchx"]').should('have.attr', 'aria-current', 'page');
    cy.get('[data-testid="ubenchx-test-select"]').click();
    cy.get('[role="listbox"]').should('not.contain', 'TPC Skyline');
    cy.get('[role="listbox"] [role="group"]').should(($groups) => {
      const menu = [...$groups].map((group) =>
        [...group.querySelectorAll('[data-slot="select-label"], [role="option"]')].map((item) =>
          item.textContent?.trim(),
        ),
      );
      // Memory comes first and holds the core profile; a section without a view is not drawn.
      expect(menu[0][0]).to.eq('Memory');
      expect(menu[0]).to.include('Core Memory-Access Profile');
      // The views of each section, in the order of the menu.
      expect(menu).to.deep.eq([
        ['Memory', 'Concurrent Pointer Chases', 'Core Memory-Access Profile', 'Die Sharing Groups'],
        ['Compute', 'GEMM', 'AICPU vs Host CPU'],
      ]);
      for (const section of menu) expect(section).to.have.length.above(1);
      // A view stands a step in from the name of its section.
      for (const group of $groups) {
        const title = textLeft(group.querySelector('[data-slot="select-label"]')!);
        for (const option of group.querySelectorAll('[role="option"]'))
          expect(textLeft(option) - title, option.textContent ?? '').to.be.within(6, 12);
      }
    });
    cy.get('body').type('{esc}');
    // From one accelerator set straight to another, and back to the cross-hardware one.
    setSegment('blackwell').click();
    cy.location('pathname').should('equal', '/ubx/blackwell/async-copy-vs-tma');
    assertSelectedSet('blackwell');
    assertHuaweiLogo(PLAIN_HUAWEI_LOGO);
    setSegment('huawei').click();
    cy.location('pathname').should('equal', FIRST_PAGE);
    assertHuaweiLogo(RED_HUAWEI_LOGO);
    setSegment('all').click();
    cy.location('pathname').should('equal', '/ubx/mem-bw');
    assertSelectedSet('all');
  });

  it('sends the bare Huawei path to its first microbenchmark, in both locales', () => {
    cy.visit('/ubx/huawei', dismiss);
    cy.location('pathname').should('equal', FIRST_PAGE);
    cy.visit('/zh/ubx/huawei', dismiss);
    cy.location('pathname').should('equal', `/zh${FIRST_PAGE}`);
  });

  huaweiCoreMemoryProfileTests();
  concurrentPointerChasesTests();
  dieSharingGroupsTests();
  gemmTests();
  aicpuOffloadTests();
});
