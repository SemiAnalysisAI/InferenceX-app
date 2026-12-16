import {
  capturingCsv,
  dismissStarModal,
  expectHuaweiPage,
  expectNoSidewaysScroll,
  huaweiApi,
  huaweiPath,
  readCapturedCsv,
  styleOf,
} from './common';
import { capturePngDownloads, downloadPng, type PngExport } from '../png-download';

const SLUG = 'die-sharing-groups';
const ID = 'huawei-die-sharing-groups';
const CELLS = `[data-testid="${ID}-cell"]`;
const CARD = `[data-testid="${ID}-card"]`;
const DIES = `[data-testid="${ID}-dies"]`;
const group = (name: string) => cy.get(`[data-testid="${ID}-group-${name}"]`);
const cell = (die: number, subsystem: number) =>
  cy.get(`${CELLS}[data-die="${die}"][data-subsystem="${subsystem}"]`);

type ApiRow = Record<string, number | string | boolean | null>;

const withTables = (callback: (tables: Record<string, ApiRow[]>, body: any) => void) =>
  cy.request(huaweiApi(SLUG)).then(({ body }) => {
    expect(body.params).to.deep.eq({ hardware: 'huawei', test: SLUG });
    expect(body.charts).to.deep.eq([]);
    callback(
      Object.fromEntries(
        (body.tables as { id: string; rows: ApiRow[] }[]).map((table) => [table.id, table.rows]),
      ),
      body,
    );
  });

/** What a cell shows, as the API states it: its strip, then its cores or "Unobserved". */
const cellText = (row: ApiRow) =>
  `S${row.subsystem} / ${row.group}${
    row.observed ? `C${row.cube}V${row.vector_a}V${row.vector_b}` : 'Unobserved'
  }`;

/**
 * The copy of the figure that the PNG is taken of, with subsystem S0 of die 1 pressed. It holds
 * the title, the legend, both dies drawn at their size on screen, the card of the pressed cell, the
 * key and the source lines.
 */
function expectPressedCellExport({ clone, fileName }: PngExport) {
  expect(fileName).to.match(new RegExp(`^InferenceX_${ID}-\\d{13}\\.png$`, 'u'));
  expect(clone.querySelector('figcaption h2')?.textContent).to.contain(
    'Ascend 950PR die sharing groups',
  );
  expect(
    [...clone.querySelectorAll(`[data-testid^="${ID}-group-"]`)].map((button) =>
      button.textContent?.trim(),
    ),
  ).to.deep.eq(['A', 'B', 'C', 'D', 'E', 'F']);
  const cells = [...clone.querySelectorAll<HTMLElement>(CELLS)];
  expect(cells).to.have.length(36);
  expect(clone.querySelectorAll(`[data-testid="${ID}-cpu"]`)).to.have.length(4);
  // The live figure comes first in the page, before the copy in its export container.
  const live = [...clone.ownerDocument.querySelectorAll<HTMLElement>(CELLS)].slice(0, 36);
  cells.forEach((copy, index) => {
    expect(copy.textContent).to.eq(live[index].textContent);
    // The exporter sets every span to 14 px, and the cells still keep their size on screen.
    const [copyStrip, liveStrip] = [copy, live[index]].map((element) =>
      element.querySelector('span')!,
    );
    expect(styleOf(copyStrip).fontSize).to.eq(styleOf(liveStrip).fontSize);
    expect(copy.getBoundingClientRect().height).to.be.closeTo(
      live[index].getBoundingClientRect().height,
      1,
    );
  });
  expect(clone.querySelector(CARD)?.textContent)
    .to.contain('Subsystem S0 · AI die 1')
    .and.contain('C54')
    .and.contain('V72, V73');
  expect(clone.querySelector(`[data-testid="${ID}-key"]`)?.textContent).to.eq(
    'S subsystem · C Cube · V Vector · dashed: one observed subsystem · positions schematic',
  );
  expect(clone.textContent).to.contain('SemiAnalysis InferenceX™');
  expect(clone.querySelector(`[data-testid="huawei-${SLUG}-sources"] a`)?.textContent).to.eq(
    'ascend-inferred-resource-groups.png',
  );
  expect(clone.querySelector('[data-testid="export-button"]')).to.eq(null);
}

export function dieSharingGroupsTests() {
  describe('Die sharing groups', () => {
    it('draws every subsystem of both dies where and as the API states it', () => {
      cy.visit(huaweiPath(SLUG), dismissStarModal);
      expectHuaweiPage(SLUG, 'Die Sharing Groups');
      cy.contains('h2', 'Ascend 950PR die sharing groups')
        .should('be.visible')
        .and('not.contain', 'digitized');
      cy.contains('legend', 'Chart config').should('not.exist');

      cy.get(CELLS).should('have.length', 36);
      cy.get(`[data-testid="${ID}-cpu"]`).should('have.length', 4);
      withTables((tables, body) => {
        expect(body.extras.provenance.kind).to.eq('transcribed');
        expect(tables.subsystems).to.have.length(36);
        cy.get(CELLS).should(($cells) => {
          for (const row of tables.subsystems) {
            const drawn = [...$cells].find(
              (element) =>
                element.dataset.die === String(row.die) &&
                element.dataset.subsystem === String(row.subsystem),
            )!;
            expect(drawn.dataset.group).to.eq(row.group);
            expect(drawn.dataset.observed).to.eq(String(row.observed));
            expect(drawn.textContent, `die ${row.die} S${row.subsystem}`).to.eq(cellText(row));
            // The cell stands in the row and column of the figure.
            expect(drawn.style.gridRow).to.eq(String((row.row as number) + 1));
            expect(drawn.style.gridColumn).to.eq(String((row.column as number) + 1));
          }
        });
        // A group with one observed subsystem has a dashed outline: E on die 0, F on die 1.
        cy.get(`[data-testid="${ID}-outline"]`).should(($outlines) => {
          expect($outlines).to.have.length(12);
          const dashed = [...$outlines]
            .filter((outline) => outline.dataset.dashed === 'true')
            .map((outline) => [
              outline.closest('section')!.dataset.testid,
              outline.dataset.group,
              styleOf(outline).borderTopStyle,
            ]);
          expect(dashed).to.deep.eq([
            [`${ID}-die-0`, 'E', 'dashed'],
            [`${ID}-die-1`, 'F', 'dashed'],
          ]);
          expect(
            tables.groups.filter((row) => row.dashed).map((row) => [row.die, row.group]),
          ).to.deep.eq([
            [0, 'E'],
            [1, 'F'],
          ]);
        });
      });

      // Die 1 is the mirror of die 0, as the figure draws it: its first row reads the other way.
      const firstRow = (die: number) =>
        cy.get(`[data-testid="${ID}-die-${die}"] ${CELLS}`).then(($cells) =>
          [...$cells]
            .filter((element) => element.style.gridRow === '1')
            .toSorted((a, b) => a.getBoundingClientRect().left - b.getBoundingClientRect().left)
            .map((element) => element.dataset.subsystem),
        );
      firstRow(0).should('deep.eq', ['0', '2', '4']);
      firstRow(1).should('deep.eq', ['4', '2', '0']);
      for (const die of [0, 1])
        cy.get(`[data-testid="${ID}-die-${die}"]`)
          .should('contain', `AI die ${die}`)
          .and('contain', '14 Cube / 28 Vector observed');

      // The two dies stand side by side on a wide page.
      cy.get(`[data-testid="${ID}-die-0"]`).then(($first) => {
        cy.get(`[data-testid="${ID}-die-1"]`).should(($second) => {
          const first = $first[0].getBoundingClientRect();
          const second = $second[0].getBoundingClientRect();
          expect(second.left).to.be.greaterThan(first.right);
          expect(Math.abs(second.top - first.top)).to.be.lessThan(2);
        });
      });

      // Six groups in six different colours, and a neutral tone for what is not a subsystem.
      cy.get(`[data-testid="${ID}-legend"] button`).should(($buttons) => {
        expect([...$buttons].map((button) => button.textContent)).to.deep.eq([
          'A',
          'B',
          'C',
          'D',
          'E',
          'F',
        ]);
        const colours = [...$buttons].map(
          (button) => styleOf(button.querySelector('span')!).backgroundColor,
        );
        expect(new Set(colours).size).to.eq(6);
      });
      // The one reading key, with the words that keep this from reading as a floorplan.
      cy.get(`[data-testid="${ID}-key"]`)
        .should('be.visible')
        .and(
          'have.text',
          'S subsystem · C Cube · V Vector · dashed: one observed subsystem · positions schematic',
        );
      cy.get('[data-testid="huawei-die-sharing-groups-sources"] a').should(($links) => {
        expect([...$links].map((link) => link.textContent)).to.deep.eq([
          'ascend-inferred-resource-groups.png',
        ]);
      });
    });

    it('highlights a group from its legend button on both dies, and keeps it once pressed', () => {
      cy.visit(huaweiPath(SLUG), dismissStarModal);
      cy.get(CELLS).should('have.length', 36);
      cy.get(DIES).should('have.attr', 'data-highlight', 'none');
      group('A').should('have.attr', 'aria-label', 'Highlight sharing group A: subsystems 0, 2, 4');

      // Hydration may come after the first event, so the hover is tried until it takes.
      cy.get(DIES).should(($dies) => {
        // The spec runs in its own frame: the button is looked up in the page's document.
        const button = $dies[0].ownerDocument.querySelector(`[data-testid="${ID}-group-C"]`)!;
        button.dispatchEvent(new PointerEvent('pointerover', { bubbles: true }));
        expect($dies.attr('data-highlight')).to.eq('C');
      });
      cy.get(CELLS).should(($cells) => {
        for (const element of $cells) {
          const dimmed = styleOf(element).opacity !== '1';
          expect(dimmed, `S${element.dataset.subsystem}`).to.eq(element.dataset.group !== 'C');
        }
      });
      // React hears the pointer leaving as a native pointerout.
      group('C').trigger('pointerout', { force: true });
      cy.get(DIES).should('have.attr', 'data-highlight', 'none');

      group('E').click();
      group('E').should('have.attr', 'aria-pressed', 'true');
      group('E').trigger('pointerout', { force: true });
      cy.get(DIES).should('have.attr', 'data-highlight', 'E');
      cy.get('body').type('{esc}');
      cy.get(DIES).should('have.attr', 'data-highlight', 'none');
      group('E').should('have.attr', 'aria-pressed', 'false');

      // The keyboard reaches every button, and focus highlights as the pointer does.
      group('B').focus();
      cy.get(DIES).should('have.attr', 'data-highlight', 'B');
      group('B').blur();
      cy.get(DIES).should('have.attr', 'data-highlight', 'none');
    });

    it('shows the subsystem, group and core IDs of a cell on focus, and keeps them once pressed', () => {
      cy.visit(huaweiPath(SLUG), dismissStarModal);
      cy.get(CELLS).should('have.length', 36);
      cy.get(CARD).should('not.exist');
      cell(0, 0)
        .should(
          'have.attr',
          'aria-label',
          'Subsystem S0 of AI die 0, sharing group A: Cube core C0, Vector cores V18 and V19',
        )
        .focus();
      cy.get(CARD)
        .should('be.visible')
        .and('contain', 'Subsystem S0 · AI die 0')
        .and('contain', 'Sharing group')
        .and('contain', 'C0')
        .and('contain', 'V18, V19');
      cell(0, 0).blur();
      cy.get(CARD).should('not.exist');

      // Die 1 has its own core IDs for the same subsystem.
      cell(1, 0).click();
      cell(1, 0).should('have.attr', 'aria-pressed', 'true');
      cell(1, 0).blur();
      cy.get(CARD)
        .should('be.visible')
        .and('contain', 'Subsystem S0 · AI die 1')
        .and('contain', 'C54')
        .and('contain', 'V72, V73');
      cy.get('body').type('{esc}');
      cy.get(CARD).should('not.exist');

      // An unobserved subsystem has no core IDs, and says so.
      cell(0, 5)
        .should(
          'have.attr',
          'aria-label',
          'Subsystem S5 of AI die 0, sharing group B: not observed',
        )
        .focus();
      cy.get(CARD).should('contain', 'Not observed on this SKU').and('not.contain', 'Cube core');
      cell(0, 5).blur();
      // The only observed subsystem of a dashed group says that too.
      cell(0, 14).focus();
      cy.get(CARD).should('contain', 'The only observed subsystem of its group on this die.');
    });

    it('exports one line per subsystem and says that positions are schematic', () => {
      cy.visit(huaweiPath(SLUG), capturingCsv);
      cy.get(CELLS).should('have.length', 36);
      cy.get('[data-testid="export-button"]').first().click();
      cy.get('[data-testid="export-csv-button"]').should('be.visible').click();
      readCapturedCsv().should((csv) => {
        const lines = csv.split('\n');
        expect(csv).to.contain('positions are schematic, not a floorplan');
        expect(csv).to.contain('# As printed in the published figure.');
        expect(csv).to.contain('ascend-inferred-resource-groups.png');
        const header = lines.findIndex((line) => !line.startsWith('#'));
        expect(lines[header]).to.eq(
          'die,subsystem,group,row,column,observed,cube,vector_a,vector_b',
        );
        expect(lines.length - header - 1, 'data rows').to.eq(36);
        expect(lines).to.include('0,0,A,0,0,true,0,18,19');
        expect(lines).to.include('1,17,F,4,0,false,,,');
      });
    });

    it('downloads both dies as a PNG at their size on screen, with the pressed cell’s card', () => {
      cy.visit(huaweiPath(SLUG), {
        onBeforeLoad(win) {
          dismissStarModal.onBeforeLoad(win);
          capturePngDownloads(win);
        },
      });
      cy.get(CELLS).should('have.length', 36);
      cell(1, 0).click();
      cell(1, 0).should('have.attr', 'aria-pressed', 'true');
      cell(1, 0).blur();
      cy.get(CARD).should('contain', 'Subsystem S0 · AI die 1');
      downloadPng(ID, expectPressedCellExport);
    });

    it('stacks the two dies on a phone, with room round every label', () => {
      cy.viewport(390, 844);
      cy.visit(huaweiPath(SLUG, 'zh'), dismissStarModal);
      cy.get('html').should('have.attr', 'lang', 'zh-CN');
      cy.get(CELLS).should('have.length', 36);
      cy.get(`[data-testid="${ID}-die-0"]`).then(($first) => {
        cy.get(`[data-testid="${ID}-die-1"]`).should(($second) => {
          const first = $first[0].getBoundingClientRect();
          const second = $second[0].getBoundingClientRect();
          expect(second.top).to.be.at.least(first.bottom);
          expect(Math.abs(second.left - first.left)).to.be.lessThan(2);
        });
      });
      // "Unobserved" keeps clear of the edges of its cell.
      cy.get(`${CELLS}[data-observed="false"]`).should(($cells) => {
        expect($cells).to.have.length(8);
        for (const element of $cells) {
          const body = element.querySelector('span:last-child')!;
          const range = element.ownerDocument.createRange();
          range.selectNodeContents(body);
          const text = range.getBoundingClientRect();
          const box = element.getBoundingClientRect();
          expect(text.left - box.left, 'room on the left').to.be.at.least(4);
          expect(box.right - text.right, 'room on the right').to.be.at.least(4);
        }
      });
      cy.get(`[data-testid="${ID}-key"]`).should('contain', 'positions schematic');
      expectNoSidewaysScroll();
    });
  });
}
