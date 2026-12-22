import { rampColor } from '@/components/ubenchx/trainium3/topology/colors';

import { capturePngDownloads, downloadPng, inExport, type PngExport } from '../png-download';
import { chooseOption, dismissStarModal, trainium3Path } from './common';

const SLUG = 'heatmap';
const ID = 'trainium3-heatmap';
const MATRIX = `[data-testid="${ID}-matrix"]`;
const SVG = `[data-testid="${ID}-matrix-svg"]`;
const MARKS = `[data-testid="${ID}-matrix-marks"]`;
const TOOLTIP = `[data-testid="${ID}-matrix-tooltip"]`;
const SCALES = `[data-testid="${ID}-scales"]`;
const KEY = `[data-testid="${ID}-key"]`;
const API = '/api/v1/views/ubenchx?hardware=trainium3&test=heatmap';

type Kind = 'chip' | 'node' | 'ultraserver';
type Scale = 'core_latency_cycles' | 'chip_latency_cycles' | 'chip_bandwidth_gbps';

interface ApiCell {
  row: number;
  column: number;
  triangle: 'upper' | 'lower';
  class: string;
  cycles: number | null;
  gbps: number | null;
  scale: Scale;
  color_value: number;
  gpsimd: boolean;
  framed: boolean;
  efa: boolean;
}
interface ApiBody {
  params: Record<string, string>;
  charts: unknown[];
  tables: { id: Kind; rows: ApiCell[] }[];
  extras: { heatmap_scales: Record<Scale, [number, number]>; sizes: Record<Kind, number> };
}

const OPTIONS: Record<Kind, string> = {
  chip: 'Chip (8 × 8 NeuronCores)',
  node: 'Node (16 × 16 chips)',
  ultraserver: 'UltraServer (64 × 64 chips)',
};
const TITLES: Record<Kind, string> = {
  chip: 'Core to core inside one chip (nisa.sendrecv)',
  node: 'Chip to chip in one node (HBM all_gather)',
  ultraserver: 'Chip to chip across the UltraServer (HBM all_gather)',
};
/** The lines of the key beside each matrix: its two halves and the marks on its cells. */
const KEYS: Record<Kind, readonly string[]> = {
  chip: [
    'Above the diagonal: cycles per 512 B exchange',
    'Below the diagonal: cycles per 2 MiB exchange, with GB/s per direction',
    'Framed: no route on the stock runtime',
  ],
  node: [
    'Above the diagonal: cycles per 512 B all_gather',
    'Below the diagonal: GB/s per chip at 64 MiB per NeuronCore',
    'Framed: two hops',
  ],
  ultraserver: [
    'Above the diagonal: cycles per 512 B all_gather',
    'Below the diagonal: GB/s per chip at 64 MiB per NeuronCore',
    'Hatched: the runtime used EFA',
    'Framed: two hops',
  ],
};

const cell = (row: number, column: number) => `${MATRIX} [data-cell="${row}-${column}"]`;
/**
 * Moves the pointer onto a cell. A move that arrives before the page has hydrated is lost, so it
 * is sent again on every retry until the cell is the active one.
 */
const hover = (row: number, column: number) =>
  cy.get(MATRIX).should(($matrix) => {
    const target = $matrix[0].querySelector(`[data-cell="${row}-${column}"]`)!;
    const box = target.getBoundingClientRect();
    const view = target.ownerDocument.defaultView!;
    target.dispatchEvent(
      new view.PointerEvent('pointermove', {
        bubbles: true,
        clientX: box.left + box.width / 2,
        clientY: box.top + box.height / 2,
      }),
    );
    expect($matrix.attr('data-active')).to.eq(`${row}-${column}`);
  });
/** Takes the pointer off the matrix. React hears a pointer leave as a `pointerout`. */
const leave = () => {
  cy.get(SVG).trigger('pointerout', { force: true, scrollBehavior: false });
  cy.get(MATRIX).should('have.attr', 'data-active', 'none');
};
const visit = (locale: 'en' | 'zh' = 'en') => {
  cy.visit(trainium3Path(SLUG, locale), dismissStarModal);
  cy.get(`${MATRIX} rect.trn3-heat-cell`).should('have.length', 56);
};

/** Every drawn cell of the shown matrix is a row of the API's table, with that row's colour. */
function expectMatrix(kind: Kind, body: ApiBody) {
  const { rows } = body.tables.find((table) => table.id === kind)!;
  const scales = body.extras.heatmap_scales;
  cy.contains('h2', TITLES[kind]).should('be.visible');
  cy.get(MATRIX).should('have.attr', 'data-kind', kind);
  cy.get(`${MATRIX} rect.trn3-heat-cell`).should(($cells) => {
    expect($cells).to.have.length(rows.length);
    const drawn = new Map([...$cells].map((element) => [element.dataset.cell, element]));
    for (const row of rows) {
      const element = drawn.get(`${row.row}-${row.column}`)!;
      if (
        element.dataset.class !== row.class ||
        element.getAttribute('fill') !== rampColor(row.scale, row.color_value, scales[row.scale])
      )
        throw new Error(`${kind} cell ${row.row}-${row.column} differs from the API row`);
    }
  });
  cy.get(`${KEY} li`).should(($lines) => {
    expect([...$lines].map((line) => line.textContent?.trim())).to.deep.eq(KEYS[kind]);
  });
}

/**
 * The copy of the figure that the PNG is taken of. It holds the title, the chip matrix with the
 * pinned pair NC0 ↔ NC6 and its values, the colour scale, the key and the source lines, and leaves
 * out the instruction line and the hint to unpin.
 */
function expectPinnedChipExport({ root, clone, fileName }: PngExport) {
  expect(fileName).to.match(new RegExp(`^InferenceX_${ID}_chip-\\d{13}\\.png$`, 'u'));
  expect(clone.querySelector('figcaption h2')?.textContent).to.contain(TITLES.chip);
  expect(clone.querySelectorAll('rect.trn3-heat-cell')).to.have.length(56);
  expect(clone.querySelector<HTMLElement>(MATRIX)?.dataset.pinned).to.eq('0-6');
  const outlines = [...clone.querySelectorAll(`${MARKS} rect`)];
  expect(outlines).to.have.length(2);
  // Theme colours are written out, since a `var(--…)` on an SVG attribute would draw nothing.
  for (const outline of outlines) expect(outline.getAttribute('stroke')).not.to.contain('var(');
  const tooltip = clone.querySelector(TOOLTIP)!;
  expect(tooltip.textContent)
    .to.contain('NC0 ↔ NC6')
    .and.contain('512 B exchange: 3,142 cycles')
    .and.contain('2 MiB exchange: 8,956 cycles, 281 GB/s per direction');
  expect(inExport(tooltip, root), 'values of the pinned pair').to.eq(true);
  const hint = [...tooltip.querySelectorAll('p')].find(
    (line) => line.textContent === 'Click to unpin',
  );
  expect(inExport(hint ?? null, root), 'hint to unpin').to.eq(false);
  expect(clone.querySelector<HTMLElement>(`${SCALES} [data-scale]`)?.dataset.scale).to.eq(
    'core_latency_cycles',
  );
  expect(
    [...clone.querySelectorAll(`${KEY} li`)].map((line) => line.textContent?.trim()),
  ).to.deep.eq(KEYS.chip);
  expect(
    inExport(clone.querySelector(`[data-testid="${ID}-instructions"]`), root),
    'instructions',
  ).to.eq(false);
  expect(clone.textContent).to.contain('SemiAnalysis InferenceX™');
  expect(
    [...clone.querySelectorAll(`[data-testid="trainium3-${SLUG}-sources"] a`)].map(
      (link) => link.textContent,
    ),
  ).to.deep.eq(['core-sendrecv-xseng.json', 'core-nccom.json', 'chain-steady.json']);
  expect(clone.querySelector('[data-testid="export-button"]')).to.eq(null);
}

export function heatmapTests() {
  describe('Trainium3 heatmap', () => {
    it('is its own view under Communication, and the topology page no longer draws it', () => {
      visit();
      cy.get('[data-testid="ubenchx-test-select"]').should('contain', 'Heatmap').click();
      cy.get('[role="listbox"] [role="group"]')
        .last()
        .find('[data-slot="select-label"], [role="option"]')
        .should(($items) => {
          expect([...$items].map((item) => item.textContent?.trim())).to.deep.eq([
            'Communication',
            'Collectives',
            'UltraServer Topology',
            'Heatmap',
          ]);
        });
      // The menu leads to the topology, which is now the scene alone.
      cy.contains('[role="option"]', 'UltraServer Topology').click();
      cy.location('pathname').should('equal', trainium3Path('topology'));
      cy.get('[data-testid="trainium3-topology-scene"]').should('exist');
      cy.get('[data-testid$="-heatmap-figure"]').should('not.exist');
      cy.get('rect.trn3-heat-cell').should('not.exist');
    });

    it('draws the three matrices as the read-only API serves them', () => {
      visit();
      cy.request(API).then(({ body }: { body: ApiBody }) => {
        expect(body.params).to.deep.eq({ hardware: 'trainium3', test: 'heatmap' });
        expect(body.charts).to.deep.eq([]);
        expect(body.tables.map((table) => [table.id, table.rows.length])).to.deep.eq([
          ['chip', 56],
          ['node', 240],
          ['ultraserver', 4032],
        ]);

        // One selector, Scope, in the chart config; one chip is shown first.
        cy.get(`[data-testid="${ID}-scope"]`).should('contain', OPTIONS.chip).click();
        cy.get('[role="listbox"] [role="option"]').should(($options) => {
          expect([...$options].map((option) => option.textContent?.trim())).to.deep.eq(
            Object.values(OPTIONS),
          );
        });
        cy.get('body').type('{esc}');
        expectMatrix('chip', body);
        // The cells of one chip print their values: GPSIMD inside an SEngine, GB/s below.
        cy.get(SVG).should('contain', '858').and('contain', 'GPSIMD').and('contain', '405 GB/s');
        cy.get(`${SCALES} [data-scale]`)
          .should('have.length', 1)
          .and('have.attr', 'data-scale', 'core_latency_cycles')
          .and('contain', 'cycles per exchange (1.2 GHz NeuronCore clock)')
          .and('contain', '500')
          .and('contain', '9,500');

        chooseOption(`${ID}-scope`, OPTIONS.node);
        expectMatrix('node', body);
        cy.get(`${SCALES} [data-scale]`).should(($scales) => {
          expect([...$scales].map((scale) => scale.dataset.scale)).to.deep.eq([
            'chip_latency_cycles',
            'chip_bandwidth_gbps',
          ]);
        });
        cy.get(SCALES).should('not.contain', 'EFA pairs');

        chooseOption(`${ID}-scope`, OPTIONS.ultraserver);
        expectMatrix('ultraserver', body);
        cy.get(SCALES).should('contain', 'EFA pairs (35,990–38,321 cycles) are beyond this scale.');
        // Hatched: the 64 MiB cells that the stock runtime carried over EFA.
        const efa = body.tables
          .find((table) => table.id === 'ultraserver')!
          .rows.filter((row) => row.efa);
        expect(efa).to.have.length(39 * 32);
        cy.get(`${SVG} rect[fill^="url(#"]`).should('have.length', efa.length);
      });
      // Only the source links follow the figure.
      cy.get(`[data-testid="trainium3-${SLUG}-sources"] a`).should(($links) => {
        expect([...$links].map((link) => link.textContent)).to.deep.eq([
          'core-sendrecv-xseng.json',
          'core-nccom.json',
          'chain-steady.json',
        ]);
      });
    });

    it('shows a cell’s values on hover and pins a pair on a click', () => {
      visit();
      cy.get(TOOLTIP).should('not.exist');
      cy.get(MATRIX).should('have.attr', 'data-pinned', 'none');

      // Hover: the values of the cell under the pointer, here the GPSIMD exchange.
      hover(0, 1);
      cy.get(TOOLTIP)
        .should('contain', 'NC0 ↔ NC1')
        .and('contain', 'Same SEngine (shared HBM stack)')
        .and(
          'contain',
          '512 B exchange: 858 cycles with the GPSIMD engine (2,254 with the default DMA engine)',
        )
        .and('contain', 'Click to pin');
      cy.get(`${MARKS} rect`).should('have.length', 1);
      leave();
      cy.get(TOOLTIP).should('not.exist');

      // A click pins the pair: both of its cells are marked and both halves stay on show.
      cy.get(cell(0, 6)).click({ force: true });
      cy.get(MATRIX).should('have.attr', 'data-pinned', '0-6');
      leave();
      cy.get(`${MARKS} rect`).should('have.length', 2);
      cy.get(TOOLTIP)
        .should('contain', 'NC0 ↔ NC6')
        .and('contain', 'No direct link: 2 hops inside the chip')
        .and('contain', '512 B exchange: 3,142 cycles')
        .and('contain', '2 MiB exchange: 8,956 cycles, 281 GB/s per direction')
        .and('contain', 'no route on the stock runtime')
        .and('contain', 'Click to unpin');
      // Another cell under the pointer shows its own values; the pin comes back after it.
      hover(2, 3);
      cy.get(TOOLTIP).should('contain', 'NC2 ↔ NC3').and('contain', 'Click to pin');
      cy.get(`${MARKS} rect`).should('have.length', 3);
      leave();
      cy.get(TOOLTIP).should('contain', 'NC0 ↔ NC6');
      // A cell on the diagonal has no values: with the keys on it, the pinned pair stays on show.
      cy.get(SVG).focus();
      cy.get(SVG).trigger('keydown', { key: 'ArrowDown' });
      cy.get(SVG).trigger('keydown', { key: 'ArrowRight' });
      cy.get(MATRIX).should('have.attr', 'data-active', '1-1');
      cy.get(TOOLTIP).should('contain', 'NC0 ↔ NC6').and('contain', 'Click to unpin');
      cy.get(`[data-testid="${ID}-matrix-readout"]`).should('have.text', '');
      cy.get(SVG).blur();
      cy.get(MATRIX).should('have.attr', 'data-active', 'none');
      // A click on the pinned cell lets it go.
      cy.get(cell(0, 6)).click({ force: true });
      cy.get(MATRIX).should('have.attr', 'data-pinned', 'none');
      leave();
      cy.get(TOOLTIP).should('not.exist');
      cy.get(`${MARKS} rect`).should('have.length', 0);

      // The keyboard does the same: arrows move, Enter pins, Escape leaves and then unpins.
      cy.get(SVG).focus();
      cy.get(SVG).trigger('keydown', { key: 'ArrowRight' });
      cy.get(`[data-testid="${ID}-matrix-readout"]`).should('contain', 'NC0 ↔ NC1');
      cy.get(SVG).trigger('keydown', { key: 'Enter' });
      cy.get(MATRIX).should('have.attr', 'data-pinned', '0-1');
      cy.get(SVG).trigger('keydown', { key: 'Escape' });
      cy.get(MATRIX).should('have.attr', 'data-pinned', '0-1');
      cy.get(SVG).trigger('keydown', { key: 'Escape' });
      cy.get(MATRIX).should('have.attr', 'data-pinned', 'none');

      // A pin belongs to its matrix: another scope starts without one.
      cy.get(cell(0, 6)).click({ force: true });
      cy.get(MATRIX).should('have.attr', 'data-pinned', '0-6');
      chooseOption(`${ID}-scope`, OPTIONS.node);
      cy.get(MATRIX)
        .should('have.attr', 'data-kind', 'node')
        .and('have.attr', 'data-pinned', 'none');
      // The chips of a node are named by their place in it: every node has the same matrix.
      cy.get(cell(1, 0)).click({ force: true });
      leave();
      cy.get(TOOLTIP)
        .should('contain', 'chip 1 ↔ chip 0')
        .and('contain', 'Tray link')
        .and('contain', '64 MiB per NeuronCore: 385 GB/s per chip')
        .and('contain', '512 B all_gather: 5,167 cycles');
    });

    it('names the chips of the UltraServer and leaves its 4,032 cells alone while a cell is marked', () => {
      visit();
      chooseOption(`${ID}-scope`, OPTIONS.ultraserver);
      cy.get(`${MATRIX} rect.trn3-heat-cell`).should('have.length', 4032);
      // Chip 0 of node 0 with chip 0 of node 3: the rack-to-rack cable.
      cy.get(cell(0, 48)).click({ force: true });
      leave();
      cy.get(TOOLTIP)
        .should('contain', 'node 0 · chip 0 ↔ node 3 · chip 0')
        .and('contain', 'Rack-to-rack cable')
        .and('contain', '512 B all_gather: 5,497 cycles')
        .and('contain', '64 MiB per NeuronCore: 100 GB/s per chip');
      // The outlines of the pinned and the active cells are a second drawing over the matrix, on
      // its own compositor layer: moving from cell to cell leaves the 4,032 cells as they are.
      cy.get(SVG).then(($matrix) => {
        const changes: MutationRecord[] = [];
        const observer = new MutationObserver((records) => changes.push(...records));
        observer.observe($matrix[0], { subtree: true, childList: true, attributes: true });
        cy.wrap($matrix).focus();
        cy.wrap($matrix).trigger('keydown', { key: 'ArrowRight' });
        cy.get(MARKS)
          .should('have.css', 'will-change', 'transform')
          .find('rect')
          .should('have.length', 3)
          .then(() => {
            expect([...changes, ...observer.takeRecords()]).to.have.length(0);
            observer.disconnect();
          });
        cy.wrap($matrix).blur();
      });
    });

    it('downloads the matrix as a PNG with its title, key, sources and pinned pair', () => {
      cy.visit(trainium3Path(SLUG), {
        onBeforeLoad(win) {
          dismissStarModal.onBeforeLoad(win);
          capturePngDownloads(win);
        },
      });
      cy.get(`${MATRIX} rect.trn3-heat-cell`).should('have.length', 56);
      cy.get(cell(0, 6)).click({ force: true });
      cy.get(MATRIX).should('have.attr', 'data-pinned', '0-6');
      leave();
      cy.get(TOOLTIP).should('contain', 'NC0 ↔ NC6').and('contain', 'Click to unpin');
      downloadPng(ID, expectPinnedChipExport);
    });

    it('fits a phone screen and draws on /zh', () => {
      cy.viewport(390, 844);
      visit();
      for (const kind of ['chip', 'ultraserver'] as const) {
        chooseOption(`${ID}-scope`, OPTIONS[kind]);
        cy.get(MATRIX).should('have.attr', 'data-kind', kind);
        cy.get(SVG).should(($svg) => {
          const box = $svg[0].getBoundingClientRect();
          expect(box.left).to.be.at.least(0);
          expect(box.right).to.be.at.most(390);
        });
        cy.document().should((doc) => {
          expect(doc.documentElement.scrollWidth).to.be.at.most(390);
        });
      }
      cy.viewport(1280, 720);
      // Chinese copy is pending the translation pass: check only that the page draws.
      visit('zh');
      cy.get(`${KEY} li`).should('have.length', 3);
      cy.get(`${SCALES} [data-scale]`).should('have.length', 1);
    });
  });
}
