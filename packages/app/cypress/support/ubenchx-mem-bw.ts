import { readCapturedCsv, exportFirstChart } from './csv-download';
import { assertShareLinkParams } from './share-link';
import {
  cssColor,
  expectFirstRow,
  expectLegendColors,
  expectPngExport,
  expectTable,
  searchTable,
  setHighContrast,
  showChart,
  showTable,
  sortTableBy,
  swatchColor,
} from './ubenchx-chart-view';
import { capturingCsv } from './ubenchx-huawei/common';
import { dismissStarModal, legendLabel } from './ubenchx-trainium3/common';

const PATH = '/ubx/mem-bw';
const API = '/api/v1/views/ubenchx?test=mem-bw&gpu=all';
const CHART = 'ubenchx-mbu';
const POINTS = `#${CHART} circle.point`;
const HIGH_CONTRAST = 'ubenchx-high-contrast';
const HEADERS = [
  'device',
  'bytes',
  'size',
  'time_ms',
  'bandwidth_gbps',
  'mbu_pct',
  'peak_bandwidth_gbps',
];
const NVIDIA = ['B300 SXM', 'GB200 NVL72', 'B200 SXM', 'H200 SXM', 'H100 SXM'];
const DEVICES = [
  ...NVIDIA,
  'MI355X',
  'MI325X',
  'MI300X',
  'Huawei 950PR',
  'Trainium3 (1 chip)',
  'Trainium3 (1 NeuronCore)',
];

interface ApiRun {
  gpu: string;
  rows: { bytes: number; mbuPercent: number }[];
}

const pointKey = (element: Element) =>
  (element as unknown as { __data__: { gpuKey: string } }).__data__.gpuKey;

/** The colour of every drawn line, by device, as the page computes it. */
const lineColors = () =>
  cy
    .get(`#${CHART} path.line-path`)
    .then(($lines) =>
      Object.fromEntries(
        [...$lines].map((line) => [
          line.dataset.lineKey!,
          cssColor(line.ownerDocument, line.getAttribute('stroke')!),
        ]),
      ),
    );

/**
 * Every device's line, markers and legend swatch take one colour, and the colours are the
 * expected ones when given.
 */
const expectOneColorPerDevice = (expected?: Record<string, string>) =>
  cy.get(`#${CHART} path.line-path`).should(($lines) => {
    const document = $lines[0].ownerDocument;
    expect($lines).to.have.length(DEVICES.length);
    for (const line of $lines) {
      const key = line.dataset.lineKey!;
      const color = cssColor(document, line.getAttribute('stroke')!);
      if (expected) expect(color, `${key} line`).to.eq(expected[key]);
      const label = document.querySelector(legendLabel(key));
      expect(swatchColor(label!), `${key} swatch`).to.eq(color);
      const fills = new Set(
        [...document.querySelectorAll(POINTS)]
          .filter((point) => pointKey(point) === key)
          .map((point) => cssColor(document, point.getAttribute('fill')!)),
      );
      expect([...fills], `${key} markers`).to.deep.eq([color]);
    }
  });

export function memBwChartTests() {
  describe('Memory bandwidth chart', () => {
    it('shows the drawn points as the CSV table, and the table follows the legend', () => {
      cy.visit(PATH, capturingCsv);
      cy.request(API).then(({ body }) => {
        const runs = body.gpus as ApiRun[];
        const total = runs.reduce((sum, run) => sum + run.rows.length, 0);
        cy.get(POINTS).should('have.length', total);
        expectPngExport(true);

        showTable(CHART);
        expectTable(CHART, HEADERS, total);
        // The card keeps its title and its whole footer.
        cy.contains('h2', 'Memory Bandwidth Utilization (MBU) vs Message Size').should(
          'be.visible',
        );
        cy.get('[data-testid="ubenchx-methodology-toggle"]').should('be.visible');
        cy.contains('[data-slot="chart-footer"]', 'SemiAnalysis InferenceX™').should('be.visible');
        cy.get('[data-slot="chart-footer"] [data-testid="ubenchx-device-specs"]').should('exist');
        expectPngExport(false);

        // The largest H100 copy, as the API serves it; a cell shows five significant figures.
        const h100 = runs.find((run) => run.gpu === 'H100 SXM')!;
        const largest = h100.rows.at(-1)!;
        expect(largest.bytes).to.eq(17_179_869_184);
        expect(largest.mbuPercent).to.be.closeTo(91.1385, 1e-4);
        searchTable(CHART, 'H100 SXM');
        cy.get(
          `[data-testid="${CHART}-table"] [data-testid="data-table-pagination-summary"]`,
        ).should('contain', `of ${h100.rows.length}`);
        sortTableBy(CHART, 'bytes');
        expectFirstRow(CHART, [
          'H100 SXM',
          '17,179,869,184',
          '16 GiB',
          '11.254',
          '3,053.1',
          '91.139',
        ]);

        showChart(CHART);
        cy.get(POINTS).should('have.length', total);

        // Isolating one device in the legend leaves only its rows, in the table and the CSV.
        cy.get(legendLabel('H100 SXM')).click();
        cy.get(POINTS).should('have.length', h100.rows.length);
        showTable(CHART);
        expectTable(CHART, HEADERS, h100.rows.length);
        exportFirstChart();
        readCapturedCsv().should((csv) => {
          const [header, ...rows] = csv.split('\n').filter((line) => !line.startsWith('#'));
          expect(header).to.eq(HEADERS.join(','));
          expect(rows).to.have.length(h100.rows.length);
          for (const row of rows) expect(row).to.match(/^H100 SXM,/u);
        });
      });
    });

    it('keeps High Contrast in the URL and colours every mark of a device alike', () => {
      cy.visit(PATH, dismissStarModal);
      cy.get(POINTS).should('have.length.greaterThan', 0);
      cy.location('search').should('not.contain', 'u_hc');
      cy.get(`[data-testid="${HIGH_CONTRAST}"]`).should('have.attr', 'aria-checked', 'false');
      expectOneColorPerDevice();
      lineColors().then((vendor) => {
        setHighContrast(HIGH_CONTRAST, true);
        cy.get(`#${CHART} path.line-path`).should(($lines) => {
          const changed = [...$lines].filter(
            (line) =>
              NVIDIA.includes(line.dataset.lineKey!) &&
              cssColor(line.ownerDocument, line.getAttribute('stroke')!) !==
                vendor[line.dataset.lineKey!],
          );
          expect(changed, 'NVIDIA lines recoloured').to.have.length(NVIDIA.length);
        });
        expectOneColorPerDevice();
        expectLegendColors(NVIDIA, (colors) => {
          expect(new Set(Object.values(colors)).size, 'distinct NVIDIA colours').to.eq(
            NVIDIA.length,
          );
        });

        lineColors().then((contrast) => {
          cy.reload();
          cy.get(`[data-testid="${HIGH_CONTRAST}"]`).should('have.attr', 'aria-checked', 'true');
          expectOneColorPerDevice(contrast);
        });
        assertShareLinkParams({ u_hc: '1' });

        setHighContrast(HIGH_CONTRAST, false);
        expectOneColorPerDevice(vendor);
      });
    });
  });
}
