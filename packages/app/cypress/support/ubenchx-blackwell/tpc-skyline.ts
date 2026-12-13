import { blackwellApi, blackwellPath, dismissStarModal } from './common';

const SLUG = 'tpc-skyline';
const SELECT = '[data-testid="ubenchx-test-select"]';
const GROUPINGS = '[data-testid="tpc-groupings"]';
const TABLE = '[data-testid="tpc-skyline-table"]';
const HEATMAP = '[data-testid="sm-l2-heatmap"]';
const TOOLTIP = '[data-testid="sm-l2-tooltip"]';
/** The transparent rect over the cells, which takes the pointer. */
const OVERLAY = `${HEATMAP} svg rect[fill="transparent"]`;

interface Grouping {
  gpu: string;
  tpcsPerGpc: number[];
  gpcCount: number;
  tpcCount: number;
  smCount: number;
  metadata: { sourceUrl: string; gpu: string; driver: string };
}
interface Heatmap {
  gpu: string;
  numSms: number;
  dieACount: number;
  smInfo: { sm: number; gpc: number; die: string }[];
  gpcBounds: { gpc: number; size: number }[];
  matrix: number[][];
  stats: { max: number; intraGpcMean: number; interGpcSameDieMean: number; crossDieMean: number };
  metadata: { sourceUrl: string };
}

/** What the API serves for the page: the groupings of the table and the one heatmap. */
const withResult = (callback: (groupings: Grouping[], heatmap: Heatmap) => void) =>
  cy.request(blackwellApi(SLUG)).then(({ body }) => {
    expect(body.params).to.deep.eq({ hardware: 'blackwell', test: SLUG });
    expect(body.smL2Distance.gpus).to.have.length(1);
    callback(body.tpcSkyline.gpus, body.smL2Distance.gpus[0]);
  });

/** Where the text of a menu row starts: the left edge of its box plus its left padding. */
const textLeft = (element: Element) =>
  element.getBoundingClientRect().left +
  Number.parseFloat(element.ownerDocument.defaultView!.getComputedStyle(element).paddingLeft);

/** The centre of the cell in row `i` and column `j`, in the overlay's own coordinates. */
const cellCentre = ($overlay: JQuery<HTMLElement>, numSms: number, i: number, j: number) => {
  const cell = Number($overlay.attr('width')) / numSms;
  return [(j + 0.5) * cell, (i + 0.5) * cell] as const;
};

/** What the tooltip says about the cell in row `i` and column `j`. */
const cellWords = (heatmap: Heatmap, i: number, j: number) => {
  const row = heatmap.smInfo[i];
  const column = heatmap.smInfo[j];
  return [
    `SM ${row.sm} × ${column.sm}`,
    `${heatmap.matrix[i][j].toFixed(1)}`,
    'cycles',
    `SM (row) GPC ${row.gpc} · Die ${row.die} · SM (column) GPC ${column.gpc} · Die ${column.die}`,
  ];
};

export function tpcSkylineTests() {
  describe('TPC Skyline', () => {
    it('shows the measured TPC groupings first and the B200 SM-to-SM heatmap below, as the API serves them', () => {
      cy.visit(blackwellPath(SLUG), dismissStarModal);
      cy.get('[data-testid="ubenchx-set-blackwell"]').should('have.attr', 'aria-pressed', 'true');
      cy.get(SELECT).should('contain', 'TPC Skyline');
      cy.get('meta[name="robots"]').should('have.attr', 'content').and('contain', 'noindex');
      cy.contains(`${GROUPINGS} h2`, 'NVIDIA Measured TPC Groupings').should('be.visible');
      cy.get(`${TABLE} thead th`).should(($headers) => {
        expect([...$headers].map((header) => header.textContent)).to.deep.eq([
          'Product',
          'Measured # of GPCs',
          'Measured # of SMs',
          'Measured TPC Groupings',
        ]);
      });
      withResult((groupings, heatmap) => {
        expect(groupings.map((grouping) => grouping.gpu)).to.include('B200 SXM');
        cy.get(`${TABLE} tbody tr`).should(($rows) => {
          const drawn = [...$rows].map((row) =>
            [...row.querySelectorAll('td')].map((cell) => cell.textContent),
          );
          expect(drawn).to.deep.eq(
            groupings.map((grouping) => [
              grouping.gpu,
              String(grouping.gpcCount),
              String(grouping.smCount),
              `[${grouping.tpcsPerGpc.join(', ')}]`,
            ]),
          );
        });
        // The environment of the runs is in the Methodology fold, closed until asked; the source
        // of the measurement is under the table.
        cy.get('[data-testid="tpc-skyline-device-specs"]').should('not.exist');
        cy.contains(`${GROUPINGS} a`, 'gpc_query').should(
          'have.attr',
          'href',
          groupings[0].metadata.sourceUrl,
        );

        // One heatmap, of the B200, under the table.
        expect(heatmap.gpu).to.eq('B200 SXM');
        cy.contains('h2', 'SM-SM L2 Latency Difference').should('exist');
        cy.get(HEATMAP)
          .should('have.length', 1)
          .should(($heatmap) => {
            expect($heatmap[0].getBoundingClientRect().top).to.be.greaterThan(
              Cypress.$(GROUPINGS)[0].getBoundingClientRect().bottom,
            );
          });
        cy.get(`${HEATMAP} svg image`)
          .should('have.attr', 'href')
          .and('match', /^data:image\//u);
        cy.get(OVERLAY).should(($overlay) => {
          expect(Number($overlay.attr('width')) % heatmap.numSms, 'whole cells').to.eq(0);
        });
        // As in the repository's figure: both dies named, every GPC labelled (a GPC of one TPC
        // with an asterisk), and round values along the colour bar up to the largest cell.
        cy.get(`${HEATMAP} svg text`).should(($texts) => {
          const texts = [...$texts].map((text) => text.textContent ?? '');
          expect(texts).to.include.members(['Die A', 'Die B']);
          expect(texts.filter((text) => text.startsWith('GPC'))).to.deep.eq(
            heatmap.gpcBounds.map((bound) => `GPC${bound.gpc}${bound.size <= 4 ? '*' : ''}`),
          );
          const ticks = texts.filter((text) => /^\d+$/u.test(text)).map(Number);
          expect(ticks).to.deep.eq([0, 50, 100, 150, 200, 250]);
          expect(heatmap.stats.max).to.be.within(ticks.at(-1)!, ticks.at(-1)! + 50);
          expect(texts).to.include('mean |diff| per address (clock64 cycles)');
        });
        for (const [label, value] of [
          ['Intra-GPC mean', heatmap.stats.intraGpcMean],
          ['Inter-GPC (same die) mean', heatmap.stats.interGpcSameDieMean],
          ['Cross-die mean', heatmap.stats.crossDieMean],
        ] as const)
          cy.contains('[data-slot="stat"]', label).should('contain', `${value.toFixed(1)} cycles`);
        cy.contains('a', 'PR #3881').should('have.attr', 'href', heatmap.metadata.sourceUrl);
      });
      // Nothing of the cross-hardware pages came along: no Huawei table, no Ascend panels, no
      // hardware filter.
      cy.get('[data-testid="huawei-sku-configurations"]').should('not.exist');
      cy.get('[data-testid="ascend-core-profiles"]').should('not.exist');
      cy.get('[data-testid="core-profile-hardware"]').should('not.exist');
    });

    it('names the two SMs of a hovered cell with their GPCs, dies and value, and pins the cell on click', () => {
      cy.visit(blackwellPath(SLUG), dismissStarModal);
      cy.get(`${HEATMAP} svg image`).should('exist');
      cy.get(TOOLTIP).should('have.css', 'display', 'none');
      withResult((_groupings, heatmap) => {
        // A pair on different dies, then a pair inside one GPC.
        const crossDie = [10, heatmap.dieACount + 30] as const;
        const sameGpc = [2, 5] as const;
        expect(heatmap.smInfo[crossDie[0]].die).not.to.eq(heatmap.smInfo[crossDie[1]].die);
        expect(heatmap.smInfo[sameGpc[0]].gpc).to.eq(heatmap.smInfo[sameGpc[1]].gpc);
        expect(heatmap.matrix[crossDie[0]][crossDie[1]]).to.be.greaterThan(
          2 * heatmap.matrix[sameGpc[0]][sameGpc[1]],
        );

        cy.get(OVERLAY).then(($overlay) => {
          const [x, y] = cellCentre($overlay, heatmap.numSms, ...crossDie);
          cy.wrap($overlay).trigger('mousemove', x, y, { force: true });
        });
        cy.get(TOOLTIP).should('have.css', 'display', 'block');
        for (const words of cellWords(heatmap, ...crossDie))
          cy.get(TOOLTIP).should('contain', words);
        // A crosshair marks the row and the column of the cell.
        cy.get(`${HEATMAP} svg g.crosshair rect`).should('have.length', 2);

        cy.get(OVERLAY).then(($overlay) => {
          const [x, y] = cellCentre($overlay, heatmap.numSms, ...sameGpc);
          cy.wrap($overlay).trigger('mousemove', x, y, { force: true });
        });
        for (const words of cellWords(heatmap, ...sameGpc))
          cy.get(TOOLTIP).should('contain', words);

        // Leaving the cells hides it.
        cy.get(OVERLAY).trigger('mouseleave', { force: true });
        cy.get(TOOLTIP).should('have.css', 'display', 'none');
        cy.get(`${HEATMAP} svg g.crosshair rect`).should('not.exist');

        // A click pins the cell: the tooltip stays on it while the pointer moves on.
        cy.get(OVERLAY).then(($overlay) => {
          const [x, y] = cellCentre($overlay, heatmap.numSms, ...crossDie);
          cy.wrap($overlay).click(x, y, { force: true });
        });
        cy.get(TOOLTIP).should('have.css', 'display', 'block');
        cy.get(OVERLAY).then(($overlay) => {
          const [x, y] = cellCentre($overlay, heatmap.numSms, ...sameGpc);
          cy.wrap($overlay).trigger('mousemove', x, y, { force: true });
        });
        for (const words of cellWords(heatmap, ...crossDie))
          cy.get(TOOLTIP).should('contain', words);
        cy.get(`${HEATMAP} svg g.crosshair rect`).should('have.length', 2);
        // A click outside the heatmap releases it.
        cy.get('h1').first().click({ force: true });
        cy.get(TOOLTIP).should('have.css', 'display', 'none');
      });
    });

    it('stands on its own in the Microbenchmark menu, where the section titles start', () => {
      cy.visit(blackwellPath('async-copy'), dismissStarModal);
      cy.get(SELECT).click();
      cy.get('[role="listbox"]').should(($menu) => {
        const rows = [...$menu[0].querySelectorAll('[data-slot="select-label"], [role="option"]')];
        const titles = rows.filter((row) => row.matches('[data-slot="select-label"]'));
        expect(titles.map((title) => title.textContent?.trim())).to.deep.eq([
          'Memory Subsystem',
          'Compute',
        ]);
        // The last row of the menu, after both sections and outside them.
        const own = rows.at(-1)!;
        expect(own.textContent?.trim()).to.eq('TPC Skyline');
        expect(own.getAttribute('role')).to.eq('option');
        expect(own.closest('[role="group"]'), 'in no section').to.eq(null);
        expect(rows.filter((row) => row.textContent?.trim() === 'TPC Skyline')).to.have.length(1);
        // It starts where the section titles start; a view of a section stands a step in.
        for (const title of titles)
          expect(textLeft(own) - textLeft(title), title.textContent ?? '').to.be.within(-0.5, 0.5);
        for (const option of $menu[0].querySelectorAll('[role="group"] [role="option"]'))
          expect(textLeft(option) - textLeft(own), option.textContent ?? '').to.be.within(6, 12);
      });
      cy.contains('[role="option"]', 'TPC Skyline').click();
      cy.location('pathname').should('equal', blackwellPath(SLUG));
      cy.get(SELECT).should('contain', 'TPC Skyline');
      cy.get(TABLE).should('be.visible');
      // And back to a view of a section.
      cy.get(SELECT).click();
      cy.contains('[role="option"]', 'TMA Multicast').click();
      cy.location('pathname').should('equal', blackwellPath('tma-multicast'));
    });

    it('stands beside the cross-hardware TPC Skyline page, which keeps its own table and requests', () => {
      // The cross-hardware page is still a page of its own, with the Huawei table this one leaves out.
      cy.visit('/ubx/tpc-skyline', dismissStarModal);
      cy.location('pathname').should('equal', '/ubx/tpc-skyline');
      cy.get('[data-testid="ubenchx-set-all"]').should('have.attr', 'aria-pressed', 'true');
      cy.get('[data-testid="huawei-sku-configurations"]').should('exist');
      cy.get(HEATMAP).should('not.exist');
      // Both pages draw the same groupings, and the cross-hardware requests return the same entries.
      withResult((groupings, heatmap) => {
        cy.get(`${TABLE} tbody tr`).should('have.length', groupings.length);
        cy.request('/api/v1/views/ubenchx?test=tpc-skyline').then(({ body }) => {
          expect(body.gpus).to.deep.eq(groupings);
          expect(body.skuConfigurations).to.have.length(9);
        });
        cy.request('/api/v1/views/ubenchx?test=sm-l2-distance').then(({ body }) => {
          expect(body.gpus).to.deep.eq([heatmap]);
        });
      });
    });

    it('folds the method of the table and of the heatmap until asked', () => {
      cy.visit(blackwellPath(SLUG), dismissStarModal);
      for (const [testId, words] of [
        ['tpc-skyline', 'gpc_query groups SMs that share a thread-block cluster'],
        ['sm-l2', 'Each SM walks a linked list through L2 cache lines'],
      ]) {
        const toggle = `[data-testid="${testId}-methodology-toggle"]`;
        cy.get(toggle).should('have.attr', 'aria-expanded', 'false').and('contain', 'Methodology');
        cy.contains(words).should('not.exist');
        cy.get(toggle).click();
        cy.get(toggle).should('have.attr', 'aria-expanded', 'true');
        cy.contains(`[data-testid="${testId}-methodology"] p`, words).should('be.visible');
      }
      // The table's fold also holds the environment of the runs: what every run shares on one
      // line, then the hardware and driver of each device.
      cy.get('[data-testid="tpc-skyline-shared-specs"]')
        .should('contain', 'All devices: ')
        .and('contain', 'CUDA');
      cy.get('[data-testid="tpc-skyline-device-specs"] thead th').should(($headers) => {
        expect([...$headers].map((header) => header.textContent)).to.deep.eq([
          'Device',
          'Hardware',
          'Driver',
        ]);
      });
      withResult((groupings) => {
        cy.get('[data-testid="tpc-skyline-device-specs"] tbody tr').should(($rows) => {
          expect(
            [...$rows].map((row) => [...row.children].map((cell) => cell.textContent)),
          ).to.deep.eq(
            groupings.map((grouping) => [
              grouping.gpu,
              grouping.metadata.gpu,
              grouping.metadata.driver,
            ]),
          );
        });
      });
    });

    it('has a Chinese page with the same table and heatmap', () => {
      cy.visit(blackwellPath(SLUG, 'zh'), dismissStarModal);
      cy.get('html').should('have.attr', 'lang', 'zh-CN');
      cy.get(SELECT).should('contain', 'TPC Skyline');
      cy.contains(`${GROUPINGS} h2`, 'NVIDIA 实测 TPC 分组').should('be.visible');
      cy.contains('h2', 'SM 间 L2 延迟差异').should('exist');
      withResult((groupings) => {
        cy.get(`${TABLE} tbody tr`).should('have.length', groupings.length);
      });
      cy.get(`${HEATMAP} svg image`).should('exist');
      cy.get('link[rel="alternate"][hreflang="en"]')
        .invoke('attr', 'href')
        .should('include', blackwellPath(SLUG));
    });

    it('keeps the wide table and the heatmap inside their cards on a phone', () => {
      cy.viewport(390, 844);
      cy.visit(blackwellPath(SLUG), dismissStarModal);
      cy.get(`${HEATMAP} svg image`).should('exist');
      cy.document().should((doc) => {
        expect(doc.documentElement.scrollWidth, 'no sideways page scroll').to.be.at.most(390);
      });
      // The heatmap keeps whole cells of at least 3 px and scrolls inside its own box.
      cy.get(HEATMAP).should(($heatmap) => {
        expect($heatmap[0].scrollWidth).to.be.greaterThan($heatmap[0].clientWidth);
        expect($heatmap[0].getBoundingClientRect().right).to.be.at.most(390);
      });
      cy.get(TABLE).should(($table) => {
        const box = $table[0].parentElement!;
        expect(box.getBoundingClientRect().right).to.be.at.most(390);
      });
      cy.viewport(1280, 720);
    });
  });
}
