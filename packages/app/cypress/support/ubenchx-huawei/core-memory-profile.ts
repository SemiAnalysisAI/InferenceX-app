import {
  capturePngDownloads,
  downloadPng,
  expectDownloadTopRight,
  inExport,
} from '../png-download';
import {
  capturingCsv,
  dismissStarModal,
  exportFirstChart,
  huaweiApi,
  huaweiPath,
  readCapturedCsv,
} from './common';

const SLUG = 'core-memory-profile';
const CARD = '[data-testid="ascend-core-profiles"]';
const PANEL = '[data-testid="profile-scalar_128MiB_cube_isolated"]';
const VALUE = '[data-testid="profile-scalar_128MiB_cube_isolated-value"]';
/** The DOM id of the card's figure, which names its downloads. */
const CHART = 'huawei-core-memory-profile';

interface ApiPanel {
  condition: string;
  coreIds: number[];
  dieGroups: string[];
  matrix: number[][];
  stats: { withinDieGroupMean: number; betweenDieGroupMean: number };
}

/**
 * The cells of a panel are one image, so a cell is clicked by its spot in the 420-unit viewBox:
 * the matrix starts at x 54 / y 22 and spans 320 units across the 28 Cube cores.
 */
const clickCell = (i: number, j: number) =>
  cy.get(`${PANEL} svg`).then(($svg) => {
    const scale = $svg[0].getBoundingClientRect().width / 420;
    const step = 320 / 28;
    cy.wrap($svg).click((54 + (j + 0.5) * step) * scale, (22 + (i + 0.5) * step) * scale);
  });

export function coreMemoryProfileTests() {
  describe('Core memory-access profile', () => {
    it('shows the four Ascend 950PR panels the API serves, and no other device', () => {
      cy.visit(huaweiPath(SLUG), dismissStarModal);
      cy.contains('h1', 'uBenchX Microbenchmarks').should('be.visible');
      cy.get('[data-testid="ubenchx-set-huawei"]').should('have.attr', 'aria-pressed', 'true');
      cy.get('[data-testid="ubenchx-test-select"]').should('contain', 'Core Memory-Access Profile');
      cy.get('meta[name="robots"]').should('have.attr', 'content').and('contain', 'noindex');
      cy.get('link[rel="alternate"][hreflang="zh-CN"]')
        .invoke('attr', 'href')
        .should('include', '/zh/ubx/huawei/core-memory-profile');
      // One device per page: no hardware filter, no cross-device sentence and no B200 matrix.
      cy.get('[data-testid="core-profile-hardware"]').should('not.exist');
      cy.get('[data-testid="sm-l2-heatmap"]').should('not.exist');
      cy.contains('Compare memory-access grouping patterns').should('not.exist');
      cy.get(`${CARD} h2`).should(
        'have.text',
        'Huawei 950PR Ascend 950PR_9579 · 128 MiB · Cube and Vector scalar controllers',
      );
      cy.contains('SYS_CNT ticks are not clock64 cycles').should('be.visible');
      cy.request(huaweiApi(SLUG)).then(({ body }) => {
        expect(body.params).to.deep.eq({ hardware: 'huawei', test: SLUG });
        expect(body.charts).to.deep.eq([]);
        const { profile } = body.extras;
        expect(profile.gpu).to.eq('Ascend 950PR_9579');
        const panels = profile.panels as ApiPanel[];
        cy.get(`${CARD} section[data-testid^="profile-"]`).should(($sections) => {
          expect([...$sections].map((section) => section.dataset.testid)).to.deep.eq(
            panels.map((panel) => `profile-${panel.condition}`),
          );
        });
        for (const panel of panels)
          cy.get(`[data-testid="profile-${panel.condition}"]`)
            .should(
              'contain',
              `Within decoded die group: ${panel.stats.withinDieGroupMean.toFixed(2)}`,
            )
            .and(
              'contain',
              `Between decoded die groups: ${panel.stats.betweenDieGroupMean.toFixed(2)} SYS_CNT ticks`,
            );
        // All four panels share one colour range, whose upper end is printed under the scale.
        cy.get(CARD).should('contain', profile.colorLimits[1].toFixed(2));
        // The keyboard reaches every cell, labelled with the actual core ids.
        const [cube] = panels;
        cy.get(`${PANEL} svg`).focus();
        cy.get(VALUE).should(
          'have.text',
          `Core pair: ${cube.coreIds[0]} ↔ ${cube.coreIds[1]}: ${cube.matrix[0][1].toFixed(2)} SYS_CNT ticks`,
        );
        cy.get(`${PANEL} svg`).trigger('keydown', { key: 'ArrowRight' });
        cy.get(VALUE).should(
          'have.text',
          `Core pair: ${cube.coreIds[0]} ↔ ${cube.coreIds[2]}: ${cube.matrix[0][2].toFixed(2)} SYS_CNT ticks`,
        );
        cy.get(VALUE).should('contain', '0 ↔ 2: 15.30 SYS_CNT ticks');
        // The source link is the file the API names.
        cy.contains(`${CARD} a`, 'Source data').should(
          'have.attr',
          'href',
          body.metadata.sources[0].url,
        );
      });
      cy.get('[data-testid="profile-scalar_128MiB_vector_concurrent"] svg').should('exist');
    });

    it('omits idle selection controls and keeps the methodology folded until asked', () => {
      cy.visit(huaweiPath(SLUG), dismissStarModal);
      cy.get(`${CARD} output`)
        .should('have.length', 4)
        .each(($output) => {
          cy.wrap($output).should('be.empty').and('not.be.visible');
        });
      cy.get(`${CARD} button`)
        .not('[data-testid="core-profile-methodology-toggle"], [data-testid="export-button"]')
        .should('not.exist');
      cy.contains('Hover or focus a heatmap').should('not.exist');
      const toggle = '[data-testid="core-profile-methodology-toggle"]';
      cy.get(toggle).should('have.attr', 'aria-expanded', 'false').and('contain', 'Methodology');
      cy.get('[data-testid="core-profile-methodology"]').find('p').should('not.exist');
      cy.contains('Six passes are averaged').should('not.exist');
      cy.get(toggle).click();
      cy.get(toggle).should('have.attr', 'aria-expanded', 'true');
      cy.contains('Six passes are averaged').should('be.visible');
      cy.get('[data-testid="core-profile-device-specs"]')
        .should('contain', 'Ascend950PR_9579')
        .and('contain', 'CANN 9.1.0');
    });

    it('unpins a cell by a repeated click or Enter and clears it outside or with Escape', () => {
      cy.visit(huaweiPath(SLUG), dismissStarModal);
      clickCell(0, 1);
      cy.get(VALUE).should('contain', 'Pinned core pair: 0 ↔ 1: 19.03');
      clickCell(0, 2);
      cy.get(VALUE).should('contain', 'Pinned core pair: 0 ↔ 2: 15.30');
      clickCell(0, 2);
      cy.get(VALUE).should('be.empty').and('not.be.visible');
      cy.get(`${PANEL} svg`)
        .trigger('keydown', { key: 'ArrowRight' })
        .trigger('keydown', { key: 'Enter' });
      cy.get(VALUE).should('contain', 'Pinned core pair:');
      cy.get(`${PANEL} svg`).trigger('keydown', { key: 'Enter' });
      cy.get(VALUE).should('be.empty').and('not.be.visible');
      clickCell(0, 1);
      cy.contains('h1', 'uBenchX Microbenchmarks').click();
      cy.get(VALUE).should('be.empty').and('not.be.visible');
      clickCell(0, 1);
      cy.get(`${PANEL} svg`).trigger('keydown', { key: 'Escape' });
      cy.get(VALUE).should('be.empty').and('not.be.visible');
    });

    it('downloads the card as a PNG with the shared scale, the four panels and the source', () => {
      cy.visit(huaweiPath(SLUG), {
        onBeforeLoad(win) {
          dismissStarModal.onBeforeLoad(win);
          capturePngDownloads(win);
        },
      });
      cy.get(`${PANEL} svg image`).should('exist');
      expectDownloadTopRight(CHART);
      cy.request(huaweiApi(SLUG)).then(({ body }) => {
        const { profile } = body.extras;
        const panels = profile.panels as ApiPanel[];
        downloadPng(CHART, ({ root, clone, fileName }) => {
          expect(fileName).to.match(/^InferenceX_huawei-core-memory-profile-\d+\.png$/u);
          const heading = clone.querySelector('figcaption h2')!;
          expect(inExport(heading, root)).to.eq(true);
          expect(heading.textContent).to.eq(
            'Huawei 950PR Ascend 950PR_9579 · 128 MiB · Cube and Vector scalar controllers',
          );
          // The one colour scale of the four panels, with its upper end.
          const scale = [...clone.querySelectorAll('p')].find(
            (p) => p.textContent === 'All four panels use the same color scale',
          )!;
          expect(inExport(scale, root)).to.eq(true);
          expect(scale.parentElement!.textContent).to.contain(profile.colorLimits[1].toFixed(2));

          const sections = [
            ...clone.querySelectorAll<HTMLElement>('section[data-testid^="profile-"]'),
          ];
          expect(sections.map((section) => section.dataset.testid)).to.deep.eq(
            panels.map((panel) => `profile-${panel.condition}`),
          );
          for (const [index, section] of sections.entries()) {
            expect(inExport(section, root)).to.eq(true);
            expect(section.querySelector('svg image')!.getAttribute('href')).to.match(
              /^data:image\//u,
            );
            // The export copies no stylesheet into a drawing, so the axis labels carry their
            // size themselves rather than through a class.
            for (const ticks of section.querySelectorAll<SVGGElement>('svg g'))
              expect(ticks.style.fontSize, 'axis label size').to.eq('0.75rem');
            expect(section.textContent).to.contain(
              `Between decoded die groups: ${panels[index].stats.betweenDieGroupMean.toFixed(2)} SYS_CNT ticks`,
            );
          }

          const attribution = [...clone.querySelectorAll('p, span, dd, div')].find(
            (element) => element.textContent?.trim() === 'SemiAnalysis InferenceX™',
          )!;
          expect(inExport(attribution, root), 'attribution').to.eq(true);
          const source = clone.querySelector(`a[href="${body.metadata.sources[0].url}"]`)!;
          expect(inExport(source, root)).to.eq(true);
          expect(source.textContent).to.eq('Source data');
          // The Methodology fold and the device table stay on the page only.
          for (const testId of ['core-profile-methodology-toggle', 'core-profile-device-specs'])
            expect(inExport(clone.querySelector(`[data-testid="${testId}"]`), root), testId).to.eq(
              false,
            );
        });
      });
    });

    it('downloads every cell of the four panels as one CSV, named by panel and core ids', () => {
      cy.visit(huaweiPath(SLUG), capturingCsv);
      cy.get(`${PANEL} svg image`).should('exist');
      exportFirstChart();
      cy.request(huaweiApi(SLUG)).then(({ body }) => {
        const panels = body.extras.profile.panels as ApiPanel[];
        readCapturedCsv().should((csv) => {
          const lines = csv.split('\n');
          expect(lines.filter((line) => line.startsWith('#'))).to.include.members([
            '# Ascend 950PR core memory-access profiles, one row per ordered pair of cores in each of the four panels',
            `# ${body.metadata.sources[0].url}`,
          ]);
          const [header, ...rows] = lines.filter((line) => !line.startsWith('#'));
          expect(header).to.eq(
            'panel,core_type,launch_mode,row_core_id,row_die_group,column_core_id,column_die_group,mean_abs_diff_sys_cnt_ticks',
          );
          expect(rows).to.have.length(2 * 28 * 28 + 2 * 56 * 56);
          const cells = rows.map((row) => row.split(','));
          expect([...new Set(cells.map(([panel]) => panel))]).to.deep.eq([
            'scalar_128MiB_cube_isolated',
            'scalar_128MiB_cube_concurrent',
            'scalar_128MiB_vector_isolated',
            'scalar_128MiB_vector_concurrent',
          ]);
          // Cores 0 and 2 of the Cube panel with one active core: the pair the keyboard reaches.
          const [cube] = panels;
          const cell = cells[2];
          expect(cell.slice(0, 7)).to.deep.eq([
            'scalar_128MiB_cube_isolated',
            'cube',
            'isolated',
            String(cube.coreIds[0]),
            cube.dieGroups[0],
            String(cube.coreIds[2]),
            cube.dieGroups[2],
          ]);
          expect(Number(cell[7])).to.be.closeTo(cube.matrix[0][2], 1e-9);
          expect(Number(cell[7]).toFixed(2)).to.eq('15.30');
        });
      });
    });

    it('keeps its Chinese copy on the /zh page and fits a phone screen', () => {
      cy.viewport(390, 844);
      cy.visit(huaweiPath(SLUG, 'zh'), dismissStarModal);
      cy.get('[data-testid="ubenchx-set-toggle"]')
        .should('have.attr', 'data-hardware', 'huawei')
        .and('contain', 'Ascend 950PR');
      cy.get('[data-testid="ubenchx-test-select"]').should('contain', '核心访存特征');
      cy.get('[data-testid="core-profile-hardware"]').should('not.exist');
      cy.get('[data-testid="sm-l2-heatmap"]').should('not.exist');
      cy.get(`${CARD} h2`).should(
        'have.text',
        'Huawei 950PR Ascend 950PR_9579 · 128 MiB · Cube 与 Vector 标量控制器',
      );
      cy.get(`${CARD} section[data-testid^="profile-"]`).should('have.length', 4);
      // Nothing is wider than the screen.
      cy.document().then((doc) => {
        expect(doc.documentElement.scrollWidth).to.be.at.most(390);
      });
      cy.get(`${PANEL} svg`).focus();
      cy.get(VALUE).should('contain', '核心对: 0 ↔ 1: 19.03 SYS_CNT ticks');
      cy.viewport(1280, 720);
    });
  });
}
