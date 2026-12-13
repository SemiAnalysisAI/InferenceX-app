import { blackwellApi, blackwellPath, dismissStarModal } from './common';

const SLUG = 'tpc-skyline';
const SELECT = '[data-testid="ubenchx-test-select"]';
const HEADING = 'figcaption h2';
const TITLE = 'SM-to-SM Latency';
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

/** What the API serves for the page: the B200 skyline and its heatmap. */
const withResult = (callback: (skyline: Grouping, heatmap: Heatmap) => void) =>
  cy.request(blackwellApi(SLUG)).then(({ body }) => {
    expect(body.params).to.deep.eq({ hardware: 'blackwell', test: SLUG });
    expect(body.smL2Distance.gpus).to.have.length(1);
    expect(body.tpcSkyline.gpus).to.have.length(1);
    const [skyline] = body.tpcSkyline.gpus;
    expect(skyline).to.include({ gpu: 'B200 SXM', gpcCount: 11, smCount: 148 });
    expect(skyline.tpcsPerGpc).to.deep.eq([10, 10, 10, 9, 9, 9, 9, 5, 1, 1, 1]);
    callback(skyline, body.smL2Distance.gpus[0]);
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
  describe('SM-to-SM Latency', () => {
    it('shows the B200 skyline as the latency heatmap subtitle, matching the API', () => {
      cy.visit(blackwellPath(SLUG), dismissStarModal);
      cy.get('[data-testid="ubenchx-set-blackwell"]').should('have.attr', 'aria-pressed', 'true');
      cy.get(SELECT).should('contain', TITLE);
      cy.get('meta[name="robots"]').should('have.attr', 'content').and('contain', 'noindex');
      withResult((skyline, heatmap) => {
        expect(heatmap.gpu).to.eq(skyline.gpu);
        expect(heatmap.numSms).to.eq(skyline.smCount);
        cy.contains(HEADING, TITLE)
          .should('be.visible')
          .and(
            'contain',
            `${skyline.gpu} · TPC skyline: ${skyline.gpcCount} GPCs, ${skyline.smCount} SMs, TPCs per GPC [${skyline.tpcsPerGpc.join(', ')}]`,
          );
        cy.get(HEATMAP).should('have.length', 1);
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
      withResult((_skyline, heatmap) => {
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
        expect(own.textContent?.trim()).to.eq(TITLE);
        expect(own.getAttribute('role')).to.eq('option');
        expect(own.closest('[role="group"]'), 'in no section').to.eq(null);
        expect(rows.filter((row) => row.textContent?.trim() === TITLE)).to.have.length(1);
        // It starts where the section titles start; a view of a section stands a step in.
        for (const title of titles)
          expect(textLeft(own) - textLeft(title), title.textContent ?? '').to.be.within(-0.5, 0.5);
        for (const option of $menu[0].querySelectorAll('[role="group"] [role="option"]'))
          expect(textLeft(option) - textLeft(own), option.textContent ?? '').to.be.within(6, 12);
      });
      cy.contains('[role="option"]', TITLE).click();
      cy.location('pathname').should('equal', blackwellPath(SLUG));
      cy.get(SELECT).should('contain', TITLE);
      cy.contains(HEADING, TITLE).should('be.visible');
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
      // Only the B200 grouping is shared with the single-device page.
      withResult((skyline, heatmap) => {
        cy.request('/api/v1/views/ubenchx?test=tpc-skyline').then(({ body }) => {
          expect(body.gpus.length).to.be.greaterThan(1);
          expect(body.gpus).to.deep.include(skyline);
          cy.get(`${TABLE} tbody tr`).should('have.length', body.gpus.length);
          expect(body.skuConfigurations).to.have.length(9);
        });
        cy.request('/api/v1/views/ubenchx?test=sm-l2-distance').then(({ body }) => {
          expect(body.gpus).to.deep.eq([heatmap]);
        });
      });
    });

    it('keeps the source but omits comparison tables, methodology and device details', () => {
      cy.visit(blackwellPath(SLUG), dismissStarModal);
      cy.get(`${HEATMAP} svg image`).should('exist');
      cy.contains('a', 'PR #3881').should('be.visible');
      cy.get(TABLE).should('not.exist');
      cy.get(
        '[data-testid="tpc-groupings"], [data-testid="tpc-skyline-device-specs"], [data-testid="sm-l2-device-specs"]',
      ).should('not.exist');
      cy.get('[data-testid$="-methodology-toggle"], [data-testid$="-methodology"]').should(
        'not.exist',
      );
      cy.get('figure table').should('not.exist');
    });

    it('shows the localized menu label and B200 skyline in Chinese', () => {
      cy.visit(blackwellPath(SLUG, 'zh'), dismissStarModal);
      cy.get('html').should('have.attr', 'lang', 'zh-CN');
      cy.get(SELECT).should('contain', 'SM 间延迟');
      withResult((skyline) => {
        cy.contains(HEADING, 'SM 间延迟')
          .should('be.visible')
          .and(
            'contain',
            `${skyline.gpu} · TPC Skyline：${skyline.gpcCount} 个 GPC，${skyline.smCount} 个 SM，各 GPC 的 TPC 数 [${skyline.tpcsPerGpc.join(', ')}]`,
          );
      });
      cy.get(TABLE).should('not.exist');
      cy.get(`${HEATMAP} svg image`).should('exist');
      cy.get('link[rel="alternate"][hreflang="en"]')
        .invoke('attr', 'href')
        .should('include', blackwellPath(SLUG));
    });

    it('wraps the skyline and scrolls only the heatmap on a phone', () => {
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
      cy.contains(HEADING, TITLE).should(($heading) => {
        const box = $heading[0];
        expect(box.scrollWidth).to.be.at.most(box.clientWidth);
        expect(box.getBoundingClientRect().left).to.be.at.least(0);
        expect(box.getBoundingClientRect().right).to.be.at.most(390);
      });
      cy.viewport(1280, 720);
    });
  });
}
