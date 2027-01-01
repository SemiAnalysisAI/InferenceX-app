import {
  capturingCsv,
  chartPoint,
  chartPoints,
  chooseOption,
  dismissStarModal,
  expectHuaweiPage,
  expectNoSidewaysScroll,
  expectOptions,
  expectSeriesPoints,
  exportFirstChart,
  huaweiApi,
  huaweiPath,
  readCapturedCsv,
  referenceLines,
  tooltipOf,
} from './common';

const SLUG = 'concurrent-pointer-chases';
const CHART = 'huawei-concurrent-pointer-chases';
const METRIC = 'huawei-concurrent-pointer-chases-metric';
const SERIES = 'whole-launch/ascend950pr';
const TIME = 'Whole-launch time (ns/step)';
const THROUGHPUT = 'Aggregate throughput (M loads/s)';

type ApiRow = Record<string, number>;

/** The rows of the API's one series as `[launched blocks, value]`, by rising blocks. */
const withRows = (callback: (rows: ApiRow[], body: any) => void) =>
  cy.request(huaweiApi(SLUG)).then(({ body }) => {
    expect(body.params).to.deep.eq({ hardware: 'huawei', test: SLUG });
    const [chart] = body.charts;
    expect(chart.id).to.eq('whole-launch');
    callback(chart.series[0].rows as ApiRow[], body);
  });

const points = (rows: ApiRow[], column: string) =>
  rows.map((row) => [row.launched_blocks, row[column]] as const).toSorted((a, b) => a[0] - b[0]);

export function concurrentPointerChasesTests() {
  describe('Concurrent pointer chases', () => {
    it('draws the whole-launch time of every launch as the API serves it, and says it is digitized', () => {
      cy.visit(huaweiPath(SLUG), dismissStarModal);
      expectHuaweiPage(SLUG, 'Concurrent Pointer Chases');
      cy.contains('h2', 'Concurrent pointer chases: whole-launch completion')
        .should('be.visible')
        .and('contain', '16 KiB of integer payload read per launch')
        // The values are read from a figure, and the caption says so on the page.
        .and('contain', 'digitized from the article’s figure');

      cy.get(`[data-testid="${METRIC}"]`).should('contain', TIME);
      expectOptions(METRIC, [TIME, THROUGHPUT]);

      // One series, named by the caption: no legend.
      cy.get(`#${CHART} [data-testid="chart-legend"]`).should('not.exist');
      chartPoints(CHART).should('have.length', 24);
      withRows((rows, body) => {
        expectSeriesPoints(CHART, SERIES, points(rows, 'whole_launch_ns_per_step'));
        expect(body.extras.provenance.kind).to.eq('digitized');
        expect(body.extras.vector_cores.value).to.eq(56);
        // A launch size is a whole number of blocks, and a time is stored to a tenth.
        for (const row of rows) {
          expect(Number.isInteger(row.launched_blocks)).to.eq(true);
          expect(Number(row.whole_launch_ns_per_step.toFixed(1))).to.eq(
            row.whole_launch_ns_per_step,
          );
        }
      });
      referenceLines(CHART).should('have.length', 1).and('have.text', '56 Vector cores');
      // The reference is a vertical line at the marker of the 56-block launch.
      chartPoint(CHART, SERIES, 56).then(($point) => {
        const marker = $point[0].getBoundingClientRect();
        cy.get(`#${CHART} g.trn3-reference line`).should(($line) => {
          const line = $line[0].getBoundingClientRect();
          expect(line.width, 'a vertical line').to.be.lessThan(3);
          expect(Math.abs(line.left - (marker.left + marker.width / 2))).to.be.lessThan(2);
        });
      });
      cy.contains(`#${CHART} text`, 'Launched blocks').should('exist');
      cy.contains(`#${CHART} text`, 'Whole-launch time (ns per step)').should('exist');
      cy.get(`#${CHART} g.x-axis g.tick text`).should(($ticks) => {
        expect([...$ticks].map((tick) => tick.textContent)).to.deep.eq([
          '0',
          '10',
          '20',
          '30',
          '40',
          '50',
          '60',
        ]);
      });
      // The time lies between 133 and 391 ns, so its axis starts above zero, as the figure's does.
      cy.get(`#${CHART} g.y-axis g.tick text`).should(($ticks) => {
        expect([...$ticks].map((tick) => tick.textContent)).to.deep.eq([
          '150',
          '200',
          '250',
          '300',
          '350',
          '400',
        ]);
      });
      cy.get('[data-testid="huawei-concurrent-pointer-chases-sources"] a').should(($links) => {
        expect([...$links].map((link) => link.textContent)).to.deep.eq([
          'ascend-vector-pointer-chase.png',
        ]);
      });
    });

    it('gives the time, the derived throughput and the precision of the reading in a tooltip', () => {
      cy.visit(huaweiPath(SLUG), dismissStarModal);
      chartPoints(CHART).should('have.length', 24);
      chartPoint(CHART, SERIES, 56).trigger('mouseenter', { force: true });
      cy.get(tooltipOf(CHART))
        .should('be.visible')
        .and('contain', '56 launched blocks')
        .and('contain', 'Ascend 950PR')
        .and('contain', '181.6 ns/step')
        .and('contain', '308.4 M loads/s')
        .and('contain', 'read from the marks of the published figure')
        .and('contain', 'good to about 0.6 ns per step');
    });

    it('redraws the same launches as aggregate throughput, computed from the time', () => {
      cy.visit(huaweiPath(SLUG), dismissStarModal);
      chooseOption(METRIC, THROUGHPUT);
      cy.contains('h2', 'Concurrent pointer chases: aggregate throughput')
        .should('be.visible')
        .and('contain', 'digitized from the article’s figure');
      chartPoints(CHART).should('have.length', 24);
      withRows((rows) => {
        expectSeriesPoints(CHART, SERIES, points(rows, 'aggregate_mloads_per_s'));
        for (const row of rows)
          expect(row.aggregate_mloads_per_s).to.eq(
            (row.launched_blocks / row.whole_launch_ns_per_step) * 1000,
          );
      });
      referenceLines(CHART).should('have.length', 1).and('have.text', '56 Vector cores');
      cy.contains(`#${CHART} text`, 'Aggregate throughput (million loads/s)').should('exist');
      // Throughput starts at zero.
      cy.get(`#${CHART} g.y-axis g.tick text`).first().should('have.text', '0');
    });

    it('exports every launch with both columns and says where the values come from', () => {
      cy.visit(huaweiPath(SLUG), capturingCsv);
      chartPoints(CHART).should('have.length', 24);
      exportFirstChart();
      readCapturedCsv().should((csv) => {
        const lines = csv.split('\n');
        expect(csv).to.contain('# Time is read from the marks of the published figure');
        expect(csv).to.contain('ascend-vector-pointer-chase.png');
        const header = lines.findIndex((line) => !line.startsWith('#'));
        expect(lines[header]).to.contain('launched_blocks');
        expect(lines[header]).to.contain('whole_launch_ns_per_step');
        expect(lines[header]).to.contain('aggregate_mloads_per_s');
        expect(lines.length - header - 1, 'data rows').to.eq(24);
      });
    });

    it('fits a phone and is served under /zh', () => {
      cy.viewport(390, 844);
      cy.visit(huaweiPath(SLUG, 'zh'), dismissStarModal);
      cy.get('html').should('have.attr', 'lang', 'zh-CN');
      cy.get('[data-testid="ubenchx-set-toggle"]').should('have.attr', 'data-hardware', 'huawei');
      chartPoints(CHART).should('have.length', 24);
      referenceLines(CHART).should('have.length', 1);
      expectNoSidewaysScroll();
    });
  });
}
