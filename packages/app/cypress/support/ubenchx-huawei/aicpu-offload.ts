import {
  capturingCsv,
  dismissStarModal,
  expectHuaweiPage,
  expectLegendSections,
  expectNoSidewaysScroll,
  exportFirstChart,
  huaweiApi,
  huaweiPath,
  hideLegendSeries,
  legendLabel,
  readCapturedCsv,
  tooltipOf,
} from './common';
import {
  expectFirstRow,
  expectPngExport,
  expectTable,
  showChart,
  showTable,
} from '../ubenchx-chart-view';

const SLUG = 'aicpu-offload';
const CHART = 'huawei-aicpu-offload';
const POINTS = `#${CHART} g.huawei-aicpu-point`;
const CONFIGURATIONS = [
  'B1 | 4K capacity',
  'B1 | 32K capacity',
  'B1 | 128K capacity',
  'B4 | 4K capacity',
  'B4 | 32K capacity',
  'B4 | 128K capacity',
];

type ApiRow = Record<string, number | string | null>;
interface ApiSeries {
  key: string;
  rows: ApiRow[];
}

const withSeries = (callback: (series: ApiSeries[], body: any) => void) =>
  cy.request(huaweiApi(SLUG)).then(({ body }) => {
    expect(body.params).to.deep.eq({ hardware: 'huawei', test: SLUG });
    const [chart] = body.charts;
    expect(chart.id).to.eq('pipeline-time-difference');
    callback(chart.series as ApiSeries[], body);
  });

const point = (origin: string, configuration: string) =>
  cy.get(`${POINTS}[data-origin="${origin}"][data-configuration="${configuration}"]`);

/** Checks the row labels of the chart, handed over from the top down. */
const expectRowLabels = (check: (ticks: Element[]) => void) =>
  cy.get(`#${CHART} g.y-axis g.tick text`).should(($ticks) => {
    check(
      [...$ticks].toSorted((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top),
    );
  });

/** The horizontal centre of the marker of a point. */
const markerCentre = (element: Element) => {
  const shown = [...element.querySelectorAll('.huawei-aicpu-marker')].find(
    (marker) => marker.getAttribute('display') !== 'none',
  )!;
  const bounds = shown.getBoundingClientRect();
  return bounds.left + bounds.width / 2;
};

/** How many strokes a whisker path draws: its line and one per cap. */
const strokes = (path: Element) => path.getAttribute('d')!.split('M').length - 1;

export function aicpuOffloadTests() {
  describe('AICPU vs host CPU', () => {
    it('draws both series of every configuration round the zero line as the API serves them', () => {
      cy.visit(huaweiPath(SLUG), dismissStarModal);
      expectHuaweiPage(SLUG, 'AICPU vs Host CPU');
      cy.contains('h2', 'Sparse index selection and gather: AICPU vs host CPU')
        .should('be.visible')
        // The values are read from a figure, and the caption says so on the page.
        .and('contain', 'digitized from the article’s figure');
      // One graph, no selector.
      cy.contains('legend', 'Chart config').should('not.exist');

      cy.get(POINTS).should('have.length', 12);
      withSeries((series, body) => {
        expect(body.extras.provenance.kind).to.eq('digitized');
        expect(series.map((entry) => entry.key)).to.deep.eq(['npu', 'host']);
        cy.get(POINTS).should(($points) => {
          const drawn = Object.fromEntries(
            [...$points].map((element) => [
              `${element.dataset.origin}/${element.dataset.configuration}`,
              Number(element.dataset.value),
            ]),
          );
          const served = Object.fromEntries(
            series.flatMap((entry) =>
              entry.rows.map((row) => [
                `${entry.key}/${row.configuration}`,
                row.host_minus_aicpu_us,
              ]),
            ),
          );
          expect(drawn).to.deep.eq(served);
        });
      });
      expectRowLabels((ticks) => {
        expect(ticks.map((tick) => tick.textContent)).to.deep.eq(CONFIGURATIONS);
      });

      // Zero is a solid line; a marker right of it means the AICPU pipeline is faster.
      cy.get(`#${CHART} line.huawei-aicpu-zero`).should(($zero) => {
        const zero = $zero[0].getBoundingClientRect();
        // The spec runs in its own frame: the points are looked up in the page's document.
        const drawn = [...$zero[0].ownerDocument.querySelectorAll<HTMLElement>(POINTS)];
        expect(drawn).to.have.length(12);
        const right = drawn.filter((element) => Number(element.dataset.value) > 0);
        expect(right, 'markers right of zero').to.have.length(5);
        for (const element of drawn) {
          if (right.includes(element)) expect(markerCentre(element)).to.be.greaterThan(zero.right);
          else expect(markerCentre(element)).to.be.lessThan(zero.left);
        }
      });
      cy.get(`#${CHART} text.huawei-aicpu-cue[data-cue="host"]`)
        .should('be.visible')
        .and('contain', 'Host CPU faster');
      cy.get(`#${CHART} text.huawei-aicpu-cue[data-cue="aicpu"]`)
        .should('be.visible')
        .and('contain', 'AICPU faster');
      // The cue of each side stands on its side of zero.
      cy.get(`#${CHART} line.huawei-aicpu-zero`).then(($zero) => {
        const zero = $zero[0].getBoundingClientRect().left;
        cy.get(`#${CHART} text.huawei-aicpu-cue[data-cue="host"]`).should(($cue) => {
          expect($cue[0].getBoundingClientRect().right).to.be.lessThan(zero);
        });
        cy.get(`#${CHART} text.huawei-aicpu-cue[data-cue="aicpu"]`).should(($cue) => {
          expect($cue[0].getBoundingClientRect().left).to.be.greaterThan(zero);
        });
      });
      cy.contains(`#${CHART} text`, 'Pipeline time: host metadata − AICPU metadata (µs)').should(
        'exist',
      );

      expectLegendSections([['Sequence lengths', ['Originate on NPU', 'Originate on host']]]);
      cy.get('[data-testid="huawei-aicpu-offload-key"]').should(
        'contain',
        'Whisker: as drawn, interval not stated',
      );
      // The cues take the room above the plot, so the hint stands under it.
      cy.get(`#${CHART} [data-testid="chart-instructions"]`)
        .should('be.visible')
        .and('contain', 'Hover or tap a marker for its values');
      cy.get(`#${CHART} [data-testid="huawei-band-hint"]`).should('not.exist');
      cy.get('[data-testid="zoom-reset-button"]').should('not.exist');
      cy.get('[data-testid="huawei-aicpu-offload-sources"] a').should(($links) => {
        expect([...$links].map((link) => link.textContent)).to.deep.eq([
          'aicpu-host-comparison.png',
        ]);
      });
    });

    it('draws a whisker end only where the figure shows one', () => {
      cy.visit(huaweiPath(SLUG), dismissStarModal);
      cy.get(POINTS).should('have.length', 12);
      // A whisker is its line and a cap at each end: three strokes. The upper end of one
      // whisker lies under its marker in the figure, so that one has its line and one cap.
      cy.get(`${POINTS} path.huawei-aicpu-whisker`).should(($whiskers) => {
        const short = [...$whiskers].filter((path) => strokes(path) !== 3);
        expect(short).to.have.length(1);
        expect(strokes(short[0])).to.eq(2);
        const owner = short[0].parentElement!.dataset;
        expect([owner.origin, owner.configuration]).to.deep.eq(['host', 'B4 | 32K capacity']);
      });
      withSeries((series) => {
        const host = series.find((entry) => entry.key === 'host')!;
        expect(host.rows[4].whisker_high_us).to.eq(null);
      });
    });

    it('gives the difference, the whisker as drawn and the faster pipeline in a tooltip', () => {
      cy.visit(huaweiPath(SLUG), dismissStarModal);
      cy.get(POINTS).should('have.length', 12);
      point('npu', 'B1 | 4K capacity')
        .should('have.attr', 'aria-label', 'B1 | 4K capacity, Lengths originate on NPU: +7.94 µs')
        .find('rect.huawei-aicpu-hit')
        .trigger('mouseenter', { force: true });
      cy.get(tooltipOf(CHART))
        .should('be.visible')
        .and('contain', 'B1 | 4K capacity')
        .and('contain', 'Lengths originate on NPU')
        .and('contain', '+7.94 µs')
        .and('contain', '+6.61 to +8.68 µs')
        .and('contain', 'AICPU')
        .and('contain', 'Read from the marks of the published figure')
        .and('contain', 'good to about 0.03 µs');
      point('npu', 'B1 | 4K capacity')
        .find('rect.huawei-aicpu-hit')
        .trigger('mouseleave', { force: true });
      point('host', 'B4 | 32K capacity')
        .find('rect.huawei-aicpu-hit')
        .trigger('mouseenter', { force: true });
      cy.get(tooltipOf(CHART))
        .should('be.visible')
        .and('contain', 'Lengths originate on host')
        .and('contain', '−21.08 µs')
        .and('contain', 'upper end hidden under the marker')
        .and('contain', 'Host CPU');
    });

    it('hides a series from the legend, keeps every row and never hides both', () => {
      cy.visit(huaweiPath(SLUG), dismissStarModal);
      cy.get(POINTS).should('have.length', 12);
      hideLegendSeries('npu');
      cy.get(POINTS).should('have.length', 6);
      cy.get(`${POINTS}[data-origin="npu"]`).should('not.exist');
      expectRowLabels((ticks) => expect(ticks).to.have.length(6));
      // The last series stays on the chart.
      cy.get(`${legendLabel('host')} ~ button[data-legend-remove]`).should('not.exist');
      cy.get(POINTS).should('have.length', 6);
      cy.get(`[data-testid="${CHART}-reset-filter"]`).should('be.enabled').click();
      cy.get(POINTS).should('have.length', 12);
    });

    it('exports both series with batch, capacity and the whisker ends', () => {
      cy.visit(huaweiPath(SLUG), capturingCsv);
      cy.get(POINTS).should('have.length', 12);
      exportFirstChart();
      readCapturedCsv().should((csv) => {
        const lines = csv.split('\n');
        expect(csv).to.contain('# Read from the marks of the published figure');
        expect(csv).to.contain('aicpu-host-comparison.png');
        const header = lines.findIndex((line) => !line.startsWith('#'));
        for (const column of [
          'configuration',
          'batch',
          'capacity',
          'host_minus_aicpu_us',
          'whisker_low_us',
          'whisker_high_us',
        ])
          expect(lines[header]).to.contain(column);
        expect(lines.length - header - 1, 'data rows').to.eq(12);
      });
    });

    it('shows both series as the CSV table, without PNG export, and the chart again', () => {
      cy.visit(huaweiPath(SLUG), dismissStarModal);
      cy.get(POINTS).should('have.length', 12);
      withSeries((series) => {
        showTable(CHART);
        expectTable(
          CHART,
          [
            'series',
            'lengths_origin',
            'configuration_index',
            'configuration',
            'batch',
            'capacity',
            'host_minus_aicpu_us',
            'whisker_low_us',
            'whisker_high_us',
          ],
          series.reduce((total, entry) => total + entry.rows.length, 0),
        );
      });
      expectFirstRow(CHART, [
        'npu',
        'npu',
        '0',
        'B1 | 4K capacity',
        '1',
        '4K',
        '7.94',
        '6.61',
        '8.68',
      ]);
      cy.contains('h2', 'Sparse index selection and gather: AICPU vs host CPU').should(
        'be.visible',
      );
      cy.get('[data-testid="huawei-aicpu-offload-sources"]').should('be.visible');
      expectPngExport(false);
      showChart(CHART);
      cy.get(POINTS).should('have.length', 12);
      expectPngExport(true);
    });

    it('labels the rows "B1 | 4K" on a phone, keeps their full names and fits the page', () => {
      cy.viewport(390, 844);
      cy.visit(huaweiPath(SLUG, 'zh'), dismissStarModal);
      cy.get('html').should('have.attr', 'lang', 'zh-CN');
      cy.get(POINTS).should('have.length', 12);
      expectRowLabels((ticks) => {
        expect(ticks.map((tick) => tick.textContent)).to.deep.eq([
          'B1 | 4K',
          'B1 | 32K',
          'B1 | 128K',
          'B4 | 4K',
          'B4 | 32K',
          'B4 | 128K',
        ]);
        // A row keeps the label of the figure as its accessible name.
        expect(ticks.map((tick) => tick.getAttribute('aria-label'))).to.deep.eq(CONFIGURATIONS);
      });
      // The plot keeps most of the drawing, and the axis title stays inside it.
      cy.get(`#${CHART} svg[data-testid="d3-chart-svg"]`).then(($svg) => {
        const svg = $svg[0].getBoundingClientRect();
        cy.get(`#${CHART} g.x-axis path.domain`).should(($axis) => {
          expect($axis[0].getBoundingClientRect().width).to.be.greaterThan(svg.width * 0.6);
        });
        cy.get(`#${CHART} text.x-axis-label`).should(($label) => {
          const label = $label[0].getBoundingClientRect();
          expect(label.left).to.be.at.least(svg.left);
          expect(label.right).to.be.at.most(svg.right);
        });
      });
      // The two cues do not run into each other.
      cy.get(`#${CHART} text.huawei-aicpu-cue`).should(($cues) => {
        const [host, aicpu] = [...$cues].map((cue) => cue.getBoundingClientRect());
        const apart = host.right < aicpu.left || host.bottom <= aicpu.top;
        expect(apart, 'cues apart').to.eq(true);
      });
      expectNoSidewaysScroll();
    });
  });
}
