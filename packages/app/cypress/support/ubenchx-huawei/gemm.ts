import {
  capturingCsv,
  chooseOption,
  dismissStarModal,
  expectHuaweiPage,
  expectLegendSections,
  expectNoSidewaysScroll,
  expectOptions,
  exportFirstChart,
  huaweiApi,
  huaweiPath,
  hideLegendSeries,
  readCapturedCsv,
  tooltipOf,
} from './common';
import {
  cssColor,
  expectFirstRow,
  expectLegendColors,
  expectLegendUnclipped,
  expectPngExport,
  expectTable,
  legendColors,
  setHighContrast,
  showChart,
  showTable,
  swatchColor,
} from '../ubenchx-chart-view';

const SLUG = 'gemm';
const CHART = 'huawei-gemm';
const METRIC = 'huawei-gemm-metric';
const UTILIZATION = 'FLOP Utilization (%)';
const THROUGHPUT = 'Throughput (TFLOPS)';
const ROWS = `#${CHART} g.huawei-gemm-row`;

type ApiRow = Record<string, number | string>;

const withAccelerators = (callback: (rows: ApiRow[], body: any) => void) =>
  cy.request(huaweiApi(SLUG)).then(({ body }) => {
    expect(body.params).to.deep.eq({ hardware: 'huawei', test: SLUG });
    expect(body.charts).to.deep.eq([]);
    const table = body.tables.find((entry: { id: string }) => entry.id === 'accelerators');
    callback(table.rows as ApiRow[], body);
  });

/** The drawn rows from the top down, as `[accelerator, median, best]`. */
const drawnRows = ($rows: JQuery<HTMLElement>) =>
  [...$rows]
    .toSorted((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top)
    .map((row) => [row.dataset.accelerator, Number(row.dataset.median), Number(row.dataset.best)]);

/** The API's rows in the order of a figure, as `[accelerator, median, best]`. */
const servedRows = (rows: ApiRow[], metric: string, rank: string) =>
  rows
    .toSorted((a, b) => (a[rank] as number) - (b[rank] as number))
    .map((row) => [row.accelerator, row[`median_${metric}`], row[`best_${metric}`]]);

/** Every drawn median label lies inside its fill, with room at both ends. */
const expectMedianLabelsInsideFills = () =>
  cy.get(ROWS).should(($rows) => {
    for (const row of $rows) {
      const label = row.querySelector<SVGTextElement>('text.huawei-gemm-median-label')!;
      if (label.getAttribute('display') === 'none') continue;
      const fill = row.querySelector('rect.huawei-gemm-median')!.getBoundingClientRect();
      const text = label.getBoundingClientRect();
      const name = row.dataset.accelerator!;
      expect(text.left, `${name} label starts inside its fill`).to.be.at.least(fill.left + 3);
      expect(text.right, `${name} label ends inside its fill`).to.be.at.most(fill.right - 3);
    }
  });

const medianLabel = (accelerator: string) =>
  cy.get(`${ROWS}[data-accelerator="${accelerator}"] text.huawei-gemm-median-label`);

const ACCELERATORS = ['ascend950pr', 'h100', 'h200', 'b300', 'b200', 'mi355x', 'mi325x', 'mi300x'];
const HIGH_CONTRAST = 'huawei-gemm-high-contrast';

/** Every bar's fill and outline take its legend swatch's colour. */
const expectBarsLikeSwatches = () =>
  cy.get(ROWS).should(($rows) => {
    expect($rows).to.have.length(8);
    const document = $rows[0].ownerDocument;
    for (const row of $rows) {
      const key = row.dataset.accelerator!;
      const swatch = swatchColor(document.querySelector(`label[for="checkbox-${key}"]`)!);
      const fill = row.querySelector('rect.huawei-gemm-median')!.getAttribute('fill')!;
      const outline = row.querySelector('path.huawei-gemm-best')!.getAttribute('stroke')!;
      expect(cssColor(document, fill), `${key} fill`).to.eq(swatch);
      expect(cssColor(document, outline), `${key} outline`).to.eq(swatch);
    }
  });

export function gemmTests() {
  describe('GEMM', () => {
    it('draws the median and best FLOP utilization of eight accelerators as the API serves them', () => {
      cy.visit(huaweiPath(SLUG), dismissStarModal);
      expectHuaweiPage(SLUG, 'GEMM');
      cy.contains('h2', 'BF16 GEMM FLOP utilization across eight accelerators')
        .should('be.visible')
        .and('contain', '1,055 BF16 GEMM shapes')
        // Printed values, copied exactly: no "digitized" tag.
        .and('not.contain', 'digitized');

      cy.get(`[data-testid="${METRIC}"]`).should('contain', UTILIZATION);
      expectOptions(METRIC, [UTILIZATION, THROUGHPUT]);

      cy.get(ROWS).should('have.length', 8);
      withAccelerators((rows, body) => {
        expect(body.extras.provenance.kind).to.eq('transcribed');
        cy.get(ROWS).should(($rows) => {
          expect(drawnRows($rows)).to.deep.eq(
            servedRows(rows, 'flop_utilization_pct', 'utilization_rank'),
          );
        });
      });
      // The values on a bar, as the article prints them: the median in the fill, the best after
      // the outline.
      medianLabel('ascend950pr').should('have.text', '86.0%').and('be.visible');
      cy.get(`${ROWS}[data-accelerator="ascend950pr"] text.huawei-gemm-best-label`).should(
        'have.text',
        '99.7%',
      );
      medianLabel('mi300x').should('have.text', '39.7%');
      expectMedianLabelsInsideFills();
      // The outline starts where the fill ends and runs on to the best value.
      cy.get(`${ROWS}[data-accelerator="h100"]`).should(($row) => {
        const box = (selector: string) =>
          $row[0].querySelector<SVGGraphicsElement>(selector)!.getBBox();
        const fill = box('rect.huawei-gemm-median');
        const outline = box('path.huawei-gemm-best');
        const fillEnd = fill.x + fill.width;
        expect(Math.abs(outline.x - fillEnd)).to.be.lessThan(2);
        expect(outline.x + outline.width).to.be.greaterThan(fillEnd + 10);
      });
      cy.get(`#${CHART} g.y-axis g.tick text`).should(($ticks) => {
        const labels = [...$ticks]
          .toSorted((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top)
          .map((tick) => tick.textContent);
        expect(labels).to.deep.eq([
          'Ascend 950PR',
          'H100',
          'H200',
          'B300',
          'B200',
          'MI355X',
          'MI325X',
          'MI300X',
        ]);
      });
      cy.contains(`#${CHART} text`, 'FLOP utilization (% of dense BF16 peak)').should('exist');

      // The legend names the accelerators under their vendors and carries no value.
      expectLegendSections([
        ['Huawei', ['Ascend 950PR']],
        ['NVIDIA', ['H100', 'H200', 'B300', 'B200']],
        ['AMD', ['MI355X', 'MI325X', 'MI300X']],
      ]);
      cy.get('[data-testid="huawei-gemm-key"]')
        .should('contain', 'Fill: median')
        .and('contain', 'Outline: best');
      // The hint stands small above the plot, at its right end; the rows do not zoom.
      cy.get(`#${CHART} [data-testid="huawei-band-hint"]`)
        .should('be.visible')
        .and('contain', 'Hover or tap a bar for its values');
      cy.get(`#${CHART} [data-testid="chart-instructions"]`).should('not.exist');
      cy.get('[data-testid="zoom-reset-button"]').should('not.exist');

      cy.get('[data-testid="huawei-gemm-sources"] a').should(($links) => {
        expect([...$links].map((link) => link.textContent)).to.deep.eq([
          'ascend-gemm-utilization.png',
          'ascend-gemm-absolute-performance.png',
        ]);
      });
    });

    it('orders the bars as the throughput figure does when the metric is throughput', () => {
      cy.visit(huaweiPath(SLUG), dismissStarModal);
      cy.get(ROWS).should('have.length', 8);
      chooseOption(METRIC, THROUGHPUT);
      cy.contains('h2', 'BF16 GEMM throughput across eight accelerators').should('be.visible');
      withAccelerators((rows) => {
        cy.get(ROWS).should(($rows) => {
          expect(drawnRows($rows)).to.deep.eq(servedRows(rows, 'tflops', 'throughput_rank'));
          expect($rows.length).to.eq(8);
        });
      });
      cy.get(ROWS).should(($rows) => {
        const order = drawnRows($rows).map(([accelerator]) => accelerator);
        expect(order[0]).to.eq('b300');
        expect(order.at(-1)).to.eq('ascend950pr');
      });
      medianLabel('b300').should('have.text', '1,539');
      cy.get(`${ROWS}[data-accelerator="b300"] text.huawei-gemm-best-label`).should(
        'have.text',
        '1,876',
      );
      medianLabel('ascend950pr').should('have.text', '325');
      expectMedianLabelsInsideFills();
      cy.contains(`#${CHART} text`, 'Achieved throughput (TFLOPS)').should('exist');
    });

    it('gives the four printed values of an accelerator in its tooltip', () => {
      cy.visit(huaweiPath(SLUG), dismissStarModal);
      cy.get(ROWS).should('have.length', 8);
      cy.get(`${ROWS}[data-accelerator="ascend950pr"] rect.huawei-gemm-hit`).trigger('mouseenter', {
        force: true,
      });
      cy.get(tooltipOf(CHART))
        .should('be.visible')
        .and('contain', 'Ascend 950PR')
        .and('contain', '86.0%')
        .and('contain', '99.7%')
        .and('contain', '325 TFLOPS')
        .and('contain', '377 TFLOPS')
        .and('contain', 'As printed on the bars of the published figures.');
      cy.get(`${ROWS}[data-accelerator="ascend950pr"]`).should(
        'have.attr',
        'aria-label',
        'Ascend 950PR: median 86.0%, best 99.7%',
      );
    });

    it('hides an accelerator from the legend without moving the axis', () => {
      cy.visit(huaweiPath(SLUG), dismissStarModal);
      cy.get(ROWS).should('have.length', 8);
      cy.get(`[data-testid="${CHART}-reset-filter"]`).should('be.disabled');
      cy.get(`#${CHART} g.x-axis g.tick text`).then(($ticks) => {
        const before = [...$ticks].map((tick) => tick.textContent);
        hideLegendSeries('h100');
        cy.get(ROWS).should('have.length', 7);
        cy.get(`${ROWS}[data-accelerator="h100"]`).should('not.exist');
        cy.get(`#${CHART} g.x-axis g.tick text`).should(($after) => {
          expect([...$after].map((tick) => tick.textContent)).to.deep.eq(before);
        });
      });
      cy.get(`[data-testid="${CHART}-reset-filter"]`).should('be.enabled').click();
      cy.get(ROWS).should('have.length', 8);
    });

    it('exports the whole table as printed', () => {
      cy.visit(huaweiPath(SLUG), capturingCsv);
      cy.get(ROWS).should('have.length', 8);
      exportFirstChart();
      readCapturedCsv().should((csv) => {
        const lines = csv.split('\n');
        expect(csv).to.contain('# As printed on the bars of the published figures.');
        expect(csv).to.contain('ascend-gemm-utilization.png');
        const header = lines.findIndex((line) => !line.startsWith('#'));
        expect(lines[header]).to.contain('median_flop_utilization_pct');
        expect(lines[header]).to.contain('best_tflops');
        expect(lines.length - header - 1, 'data rows').to.eq(8);
        expect(lines.find((line) => line.startsWith('ascend950pr,'))).to.contain('86,99.7,325,377');
      });
    });

    it('shows the eight accelerators as the CSV table, and the chart again', () => {
      cy.visit(huaweiPath(SLUG), capturingCsv);
      cy.get(ROWS).should('have.length', 8);
      showTable(CHART);
      expectTable(
        CHART,
        [
          'accelerator',
          'label',
          'vendor',
          'median_flop_utilization_pct',
          'best_flop_utilization_pct',
          'median_tflops',
          'best_tflops',
          'utilization_rank',
          'throughput_rank',
        ],
        8,
      );
      expectFirstRow(CHART, ['ascend950pr', 'Ascend 950PR', 'huawei', '86', '99.7', '325', '377']);
      cy.contains('h2', 'BF16 GEMM FLOP utilization across eight accelerators').should(
        'be.visible',
      );
      cy.get('[data-testid="huawei-gemm-sources"]').should('be.visible');
      expectPngExport(false);
      exportFirstChart();
      readCapturedCsv().should((csv) => {
        const lines = csv.split('\n');
        const header = lines.findIndex((line) => !line.startsWith('#'));
        expect(lines[header]).to.match(/^accelerator,label,vendor,/u);
        expect(lines.length - header - 1, 'data rows').to.eq(8);
      });
      showChart(CHART);
      cy.get(ROWS).should('have.length', 8);
      expectPngExport(true);
    });

    it('recolours the bars with High Contrast, kept in the URL across a reload', () => {
      cy.visit(huaweiPath(SLUG), dismissStarModal);
      cy.get(ROWS).should('have.length', 8);
      cy.location('search').should('not.contain', 'u_hc');
      expectBarsLikeSwatches();
      legendColors(ACCELERATORS).then((vendor) => {
        setHighContrast(HIGH_CONTRAST, true);
        expectLegendColors(ACCELERATORS, (contrast) => {
          for (const key of ['h100', 'h200', 'b300', 'b200'])
            expect(contrast[key], `${key} recoloured`).not.to.eq(vendor[key]);
          expect(new Set(Object.values(contrast)).size, 'distinct colours').to.eq(8);
        });
        expectBarsLikeSwatches();
        // The switch does not push an accelerator out of the legend's view.
        expectLegendUnclipped();
        for (const key of ACCELERATORS) cy.get(`label[for="checkbox-${key}"]`).should('be.visible');

        legendColors(ACCELERATORS).then((contrast) => {
          cy.reload();
          cy.get(`[data-testid="${HIGH_CONTRAST}"]`).should('have.attr', 'aria-checked', 'true');
          expectLegendColors(ACCELERATORS, (colors) => expect(colors).to.deep.eq(contrast));
          expectBarsLikeSwatches();
        });
        setHighContrast(HIGH_CONTRAST, false);
        expectLegendColors(ACCELERATORS, (colors) => expect(colors).to.deep.eq(vendor));
        expectBarsLikeSwatches();
      });
    });

    it('keeps every median label inside its fill on a phone, or leaves it out', () => {
      cy.viewport(390, 844);
      cy.visit(huaweiPath(SLUG, 'zh'), dismissStarModal);
      cy.get('html').should('have.attr', 'lang', 'zh-CN');
      cy.get(ROWS).should('have.length', 8);
      expectMedianLabelsInsideFills();
      medianLabel('h100').should('be.visible');
      // The hint does not fit above a plot this narrow, so it stands under it.
      cy.get(`#${CHART} [data-testid="chart-instructions"]`).should('be.visible');
      cy.get(`#${CHART} [data-testid="huawei-band-hint"]`).should('not.be.visible');
      expectNoSidewaysScroll();

      // The shortest fill is Ascend 950PR's 325 TFLOPS of 2,000: its label does not fit there.
      chooseOption(METRIC, THROUGHPUT);
      cy.get(ROWS).should('have.length', 8);
      expectMedianLabelsInsideFills();
      medianLabel('ascend950pr').should('have.attr', 'display', 'none');
      medianLabel('b300').should('be.visible');
      cy.get(`${ROWS}[data-accelerator="ascend950pr"] text.huawei-gemm-best-label`)
        .should('be.visible')
        .and('have.text', '377');
      expectNoSidewaysScroll();
    });
  });
}
