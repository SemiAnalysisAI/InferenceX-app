import {
  expectSelected,
  openMultiSelect,
  toggleMultiSelectOption,
} from '../ubenchx-trainium3/common';
import {
  blackwellPath,
  chartPoint,
  chartPoints,
  chooseOption,
  dismissStarModal,
  expectLegendSections,
  expectOptions,
  expectSeriesPoints,
  expectSources,
  expectXTicks,
  referenceLines,
  withBlackwellCharts,
  type ApiChart,
} from './common';

const SLUG = 'mma';
const CHART = 'blackwell-mma';
const TOOLTIP = `[data-chart-tooltip="${CHART}"]`;
const METRIC = `${CHART}-metric`;
const MODE = `${CHART}-mode`;
const LAYOUT = `${CHART}-layout`;
const SIZE = `${CHART}-size`;
const THROUGHPUT = 'Throughput (FLOP/cycle)';
const UTILIZATION = 'FLOP Utilization (%)';
const LATENCY = 'Latency (cycles)';
const PRECISIONS = ['BF16', 'E4M3', 'S8', 'F4', 'MXF8', 'MXF4'];
// M = 64 was not measured for the MX block-scaled formats.
const HALF_PRECISIONS = PRECISIONS.slice(0, 4);
const SIZE_HINT = 'M = 64 was measured for 1SM only, M = 256 for 2SM only.';
const CLUSTER = 'Single cluster, 1 CTA per SM · 128 threads per CTA';

/** The API series keys of one combination of MMA mode, AB layout and M, in legend order. */
const seriesOf = (combination: string) =>
  (combination.endsWith('_m64') ? HALF_PRECISIONS : PRECISIONS).map(
    (precision) => `${precision.toLowerCase()}_${combination}`,
  );

/** The stroke-dasharray of a drawn line; `none` for a solid one. */
const dashOf = (series: string) =>
  cy
    .get(`#${CHART} path[data-line-key="n-sweep/${series}"]`)
    .then(($line) => $line.attr('stroke-dasharray') ?? 'none');

/** The M sizes the M Size control offers, as it stands. */
function expectSizesOffered(offered: readonly string[]) {
  openMultiSelect(SIZE);
  for (const size of ['64', '128', '256'])
    cy.get(`[data-testid="${SIZE}-${size}"]`).should(
      offered.includes(size) ? 'exist' : 'not.exist',
    );
  cy.get('body').type('{esc}');
}

/** The rows of an API series as the page places them: N at even steps, then the value. */
const placed = (chart: ApiChart, series: string, column: string) =>
  chart.series
    .find((entry) => entry.key === series)!
    .rows.toSorted((a, b) => (a.n as number) - (b.n as number))
    .map((row, place) => [place, row[column] as number] as const);

/** Asserts that every series of the given combinations is drawn from the API's column. */
function expectDrawn(combinations: readonly string[], column: string) {
  chartPoints(CHART).should('have.length', combinations.flatMap(seriesOf).length * 6);
  withBlackwellCharts(SLUG, (charts) => {
    for (const combination of combinations)
      for (const series of seriesOf(combination))
        expectSeriesPoints(CHART, `n-sweep/${series}`, placed(charts['n-sweep'], series, column));
  });
}

export function mmaTests() {
  describe('Tensor core MMA', () => {
    it('draws the throughput of the six precisions for 1SM with both AB layouts, as the API serves it', () => {
      cy.visit(blackwellPath(SLUG), dismissStarModal);
      cy.get('[data-testid="ubenchx-test-select"]').should(
        'contain',
        'Tensor Core 5th Generation MMA',
      );
      cy.contains('h2', 'Tensor core MMA throughput by N')
        .should('be.visible')
        .and('contain', `${CLUSTER} · 1,000 bursts of 256 to 1,024 pipelined MMAs`);
      cy.get(`[data-testid="${METRIC}"]`).should('contain', THROUGHPUT);
      expectOptions(METRIC, [THROUGHPUT, UTILIZATION, LATENCY]);
      expectSelected(MODE, ['1SM']);
      expectSelected(LAYOUT, ['SS', 'TS']);
      expectSelected(SIZE, ['128']);
      expectLegendSections([
        ['1SM · SS · M=128', PRECISIONS],
        ['1SM · TS · M=128', PRECISIONS],
      ]);
      expectDrawn(['1sm_ss_m128', '1sm_ts_m128'], 'throughput_flops_per_cycle');
      // The six N values at even steps, as the repository's figures space them.
      expectXTicks(CHART, ['64', '80', '96', '112', '128', '256']);
      cy.contains(`#${CHART} text`, THROUGHPUT).should('exist');
      // The hardware peak of each bit width, as the article's "SS vs TS Throughput" marks them.
      referenceLines(CHART).should(($lines) => {
        expect([...$lines].map((line) => line.textContent)).to.deep.eq([
          'Peak 8,192',
          'Peak 16,384',
          'Peak 32,768',
        ]);
      });
      // As in that figure, TS is solid and SS dashed; a precision keeps its colour.
      cy.get(`#${CHART} path[data-line-key="n-sweep/e4m3_1sm_ts_m128"]`).then(($solid) => {
        expect($solid.attr('stroke-dasharray') ?? 'none').to.eq('none');
        cy.get(`#${CHART} path[data-line-key="n-sweep/e4m3_1sm_ss_m128"]`).should(($dashed) => {
          expect($dashed.attr('stroke-dasharray')).to.eq('7 4');
          expect($dashed.attr('stroke')).to.eq($solid.attr('stroke'));
        });
      });
      // The MX block-scaled formats are rings: two formats x two combinations x six N values.
      cy.get(`#${CHART} circle.trn3-open-marker`).should('have.length', 24);
      cy.get(`[data-testid="${CHART}-key"]`).should('contain', 'Ring: MX block-scaled format');
      expectSources(SLUG, ['tput_results_max.csv', 'lat_results_full.csv']);
    });

    it('redraws the same series as FLOP utilization under the peak line, and as latency', () => {
      cy.visit(blackwellPath(SLUG), dismissStarModal);
      chooseOption(METRIC, UTILIZATION);
      cy.contains('h2', 'Tensor core MMA FLOP utilization by N')
        .should('be.visible')
        .and('contain', '1,000 bursts of 256 to 1,024 pipelined MMAs');
      expectDrawn(['1sm_ss_m128', '1sm_ts_m128'], 'flop_utilization_pct');
      referenceLines(CHART).should('have.length', 1).and('have.text', 'Peak');
      cy.get(`#${CHART} g.y-axis g.tick text`).should(($ticks) => {
        expect([...$ticks].map((tick) => tick.textContent)).to.deep.eq([
          '0',
          '10',
          '20',
          '30',
          '40',
          '50',
          '60',
          '70',
          '80',
          '90',
          '100',
        ]);
      });
      chooseOption(METRIC, LATENCY);
      cy.contains('h2', 'Tensor core MMA latency by N')
        .should('be.visible')
        .and('contain', `${CLUSTER} · one MMA at a time, median of 100 samples`);
      expectDrawn(['1sm_ss_m128', '1sm_ts_m128'], 'latency_cycles');
      referenceLines(CHART).should('have.length', 0);
      cy.contains(`#${CHART} text`, LATENCY).should('exist');
    });

    it('draws every measured combination of MMA mode, AB layout and M size that is selected', () => {
      cy.visit(blackwellPath(SLUG), dismissStarModal);
      cy.get(`[data-testid="${SIZE}-hint"]`).should('have.text', SIZE_HINT);
      // With 1SM alone, M = 256 is not offered.
      expectSizesOffered(['64', '128']);
      toggleMultiSelectOption(MODE, '2SM');
      expectSizesOffered(['64', '128', '256']);
      expectSelected(MODE, ['1SM', '2SM']);
      expectLegendSections([
        ['1SM · SS · M=128', PRECISIONS],
        ['1SM · TS · M=128', PRECISIONS],
        ['2SM · SS · M=128', PRECISIONS],
        ['2SM · TS · M=128', PRECISIONS],
      ]);
      toggleMultiSelectOption(SIZE, '256');
      expectSelected(SIZE, ['128', '256']);
      expectLegendSections([
        ['1SM · SS · M=128', PRECISIONS],
        ['1SM · TS · M=128', PRECISIONS],
        ['2SM · SS · M=128', PRECISIONS],
        ['2SM · SS · M=256', PRECISIONS],
        ['2SM · TS · M=128', PRECISIONS],
        ['2SM · TS · M=256', PRECISIONS],
      ]);
      expectDrawn(
        ['1sm_ss_m128', '1sm_ts_m128', '2sm_ss_m128', '2sm_ss_m256', '2sm_ts_m128', '2sm_ts_m256'],
        'throughput_flops_per_cycle',
      );
      // One AB layout and one M size: 1SM has no M = 256, so only the 2SM lines remain.
      toggleMultiSelectOption(LAYOUT, 'SS');
      toggleMultiSelectOption(SIZE, '128');
      expectSelected(SIZE, ['256']);
      expectLegendSections([['2SM · TS · M=256', PRECISIONS]]);
      expectDrawn(['2sm_ts_m256'], 'throughput_flops_per_cycle');
      // With 2SM alone, M = 64 is not offered.
      toggleMultiSelectOption(MODE, '1SM');
      expectSizesOffered(['128', '256']);
      toggleMultiSelectOption(MODE, '1SM');
      // One combination alone is drawn solid.
      dashOf('bf16_2sm_ts_m256').should('eq', 'none');
      // Without 2SM the size falls back to the one 1SM was measured at, and comes back with it.
      toggleMultiSelectOption(MODE, '2SM');
      expectSelected(MODE, ['1SM']);
      expectSelected(SIZE, ['128']);
      expectLegendSections([['1SM · TS · M=128', PRECISIONS]]);
      toggleMultiSelectOption(MODE, '2SM');
      expectSelected(SIZE, ['256']);
      expectLegendSections([['2SM · TS · M=256', PRECISIONS]]);
      // A size the modes hide survives an edit of the sizes shown: without 2SM, M = 256 is not
      // offered, and choosing M = 64 there does not drop it.
      toggleMultiSelectOption(MODE, '2SM');
      toggleMultiSelectOption(SIZE, '64');
      expectSelected(SIZE, ['64', '128']);
      toggleMultiSelectOption(MODE, '2SM');
      expectSelected(SIZE, ['64', '128', '256']);
    });

    it('explains the rings only while an MX format is drawn', () => {
      cy.visit(blackwellPath(SLUG), dismissStarModal);
      cy.get(`[data-testid="${CHART}-key"]`).should('contain', 'Ring: MX block-scaled format');
      // M = 64 was not measured for the MX formats: alone, it draws no ring and needs no key.
      toggleMultiSelectOption(SIZE, '64');
      toggleMultiSelectOption(SIZE, '128');
      expectSelected(SIZE, ['64']);
      expectLegendSections([
        ['1SM · SS · M=64', HALF_PRECISIONS],
        ['1SM · TS · M=64', HALF_PRECISIONS],
      ]);
      cy.get(`[data-testid="${CHART}-key"]`).should('not.exist');
      toggleMultiSelectOption(SIZE, '128');
      cy.get(`[data-testid="${CHART}-key"]`).should('be.visible');
    });

    it('can be set as the figures of the article', () => {
      cy.visit(blackwellPath(SLUG), dismissStarModal);
      chartPoints(CHART).should('have.length', 2 * PRECISIONS.length * 6);
      // "MMA Efficiency vs N", 1SM: TS (the better layout of every configuration), M = 64 and 128.
      chooseOption(METRIC, UTILIZATION);
      toggleMultiSelectOption(LAYOUT, 'SS');
      toggleMultiSelectOption(SIZE, '64');
      expectSelected(SIZE, ['64', '128']);
      expectLegendSections([
        ['1SM · TS · M=64', HALF_PRECISIONS],
        ['1SM · TS · M=128', PRECISIONS],
      ]);
      expectDrawn(['1sm_ts_m64', '1sm_ts_m128'], 'flop_utilization_pct');
      referenceLines(CHART).should('have.length', 1).and('have.text', 'Peak');
      // M = 64 uses half of the tensor core: every point is just under 50%.
      withBlackwellCharts(SLUG, (charts) => {
        for (const [, share] of placed(charts['n-sweep'], 'f4_1sm_ts_m64', 'flop_utilization_pct'))
          expect(share).to.be.within(49, 50);
      });
      // The larger M is the solid line, the smaller the dashed one.
      dashOf('s8_1sm_ts_m128').should('eq', 'none');
      dashOf('s8_1sm_ts_m64').should('eq', '7 4');
      // "MMA Latency vs N", 2SM: M = 128 and 256.
      chooseOption(METRIC, LATENCY);
      toggleMultiSelectOption(MODE, '2SM');
      toggleMultiSelectOption(MODE, '1SM');
      // 2SM has no M = 64: of the two chosen sizes 128 remains.
      expectSelected(SIZE, ['128']);
      toggleMultiSelectOption(SIZE, '256');
      expectLegendSections([
        ['2SM · TS · M=128', PRECISIONS],
        ['2SM · TS · M=256', PRECISIONS],
      ]);
      expectDrawn(['2sm_ts_m128', '2sm_ts_m256'], 'latency_cycles');
      dashOf('s8_2sm_ts_m256').should('eq', 'none');
      dashOf('s8_2sm_ts_m128').should('eq', '7 4');
      // "1SM vs 2SM Scaling (TS Mode)": 1SM M = 128 beside 2SM M = 128 and M = 256.
      chooseOption(METRIC, THROUGHPUT);
      toggleMultiSelectOption(MODE, '1SM');
      // M = 64, chosen for the first figure, returns with 1SM; this figure does not draw it.
      expectSelected(SIZE, ['64', '128', '256']);
      toggleMultiSelectOption(SIZE, '64');
      expectLegendSections([
        ['1SM · TS · M=128', PRECISIONS],
        ['2SM · TS · M=128', PRECISIONS],
        ['2SM · TS · M=256', PRECISIONS],
      ]);
      expectDrawn(['1sm_ts_m128', '2sm_ts_m128', '2sm_ts_m256'], 'throughput_flops_per_cycle');
      referenceLines(CHART).should(($lines) => {
        expect([...$lines].map((line) => line.textContent)).to.deep.eq([
          'Peak 8,192',
          'Peak 16,384',
          'Peak 32,768',
          'Peak 65,536',
        ]);
      });
      dashOf('f4_2sm_ts_m256').should('eq', 'none');
      dashOf('f4_2sm_ts_m128').should('eq', '7 4');
      dashOf('f4_1sm_ts_m128').should('eq', '2 3');
    });

    it('names the configuration and every measure of a point, and the points under it', () => {
      cy.visit(blackwellPath(SLUG), dismissStarModal);
      chartPoint(CHART, 'n-sweep/e4m3_1sm_ss_m128', 0).trigger('mouseenter', { force: true });
      cy.get(TOOLTIP)
        .should('be.visible')
        .and('contain', 'E4M3 · N = 64')
        .and('contain', '1SM · SS · M=128 · K = 32')
        .and('contain', '10,860 FLOP/cycle')
        .and('contain', '66.3%')
        .and('contain', '168 cycles')
        .and('contain', '16,384 FLOP/cycle')
        .and('contain', '512 MMAs')
        .and('contain', '48.28');
      // The other 8-bit formats run at the same rate: their points lie under this one.
      cy.get(`${TOOLTIP} [data-coincident="n-sweep/s8_1sm_ss_m128"]`).should(
        'contain',
        'S8 · N = 64',
      );
      cy.get(`${TOOLTIP} [data-coincident="n-sweep/mxf8_1sm_ss_m128"]`).should(
        'contain',
        'MXF8 · N = 64',
      );
      cy.get(`${TOOLTIP} [data-coincident="n-sweep/bf16_1sm_ss_m128"]`).should('not.exist');
    });
  });
}
