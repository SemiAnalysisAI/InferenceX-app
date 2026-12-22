import {
  MATMUL_PERFORMANCE_RESULT,
  matmulPageChart,
} from '@/components/ubenchx/trainium3/matmul-performance/result';
import { trainium3ChartTable } from '@/components/ubenchx/trainium3/dataset';

import {
  expectFirstRow,
  expectPngExport,
  expectTable,
  showChart,
  showTable,
} from '../ubenchx-chart-view';

import {
  chartPoint,
  chartPoints,
  chooseOption,
  dismissStarModal,
  expectLegendSections,
  hideLegendSeries,
  legendLabel,
  trainium3Path,
} from './common';

const SLUG = 'matmul-performance';
const ALTERNATING = 'trainium3-matmul-n-sweep-alternating';
const BACK_TO_BACK = 'trainium3-matmul-n-sweep-back-to-back';

// The charts as the page draws them: without the untiled Kp = 64 and Kp = 32 kernels.
const chartOf = (id: string) =>
  matmulPageChart(MATMUL_PERFORMANCE_RESULT.charts.find((chart) => chart.id === id)!);
const alternating = chartOf('n-sweep-alternating');
const backToBack = chartOf('n-sweep-back-to-back');
const UNTILED = ['mxfp8_kp64_untiled', 'mxfp8_kp32_untiled'];

const pointCount = (chart: typeof alternating, column = 'throughput_tflops') =>
  chart.series.reduce(
    (total, series) => total + series.rows.filter((row) => row[column] !== null).length,
    0,
  );
const flaggedCount = (chart: typeof alternating) =>
  chart.series.reduce(
    (total, series) =>
      total + series.rows.filter((row) => (row.executions_rethrottled as number) > 0).length,
    0,
  );
const cell = (chart: typeof alternating, series: string, n: number, column: string) =>
  chart.series
    .find((entry) => entry.key === series)!
    .rows.find((row) => row.n_moving_columns === n)![column] as number;

const datumY = ($point: JQuery<HTMLElement>) =>
  ($point[0] as unknown as { __data__: { y: number } }).__data__.y;
// The production bundle can reprint a JSON number one unit in the last place away from the source
// file (904.8000359535217 ships as 904.8000359535216), so plotted values are compared to 1e-9.
const expectPlotted = ($point: JQuery<HTMLElement>, value: number) =>
  expect(datumY($point)).to.be.closeTo(value, 1e-9);

export function matmulPerformanceTests() {
  describe('Trainium3 matmul performance', () => {
    it('draws five modes of the alternating workload with peaks and flags, and no untiled kernel', () => {
      cy.visit(trainium3Path(SLUG), dismissStarModal);
      cy.get('meta[name="robots"]').should('have.attr', 'content').and('contain', 'noindex');
      cy.get('link[rel="alternate"][hreflang="zh-CN"]')
        .invoke('attr', 'href')
        .should('include', '/zh/ubx/trainium3/matmul-performance');
      cy.get('[data-testid="ubenchx-test-select"]').should('contain', 'Matmul Performance');
      cy.contains(
        'h2',
        'Tensor Engine matmul throughput by mode: alternating LoadStationary + MultiplyMoving',
      ).should('be.visible');

      expect(alternating.series.map((series) => series.key)).to.deep.eq([
        'bf16',
        'fp8_double_row',
        'mxfp8_full_array',
        'mxfp8_kp64_tiled',
        'mxfp8_kp32_tiled',
      ]);
      expect(pointCount(alternating)).to.eq(61);
      chartPoints(ALTERNATING).should('have.length', 61);
      for (const series of alternating.series)
        chartPoints(ALTERNATING, series.key).should('have.length', series.rows.length);
      // The untiled Kp = 64 and Kp = 32 kernels have no line, no point and no legend entry.
      for (const key of UNTILED) {
        chartPoints(ALTERNATING, key).should('have.length', 0);
        cy.get(legendLabel(key)).should('not.exist');
      }
      cy.get(`#${ALTERNATING} path[stroke-dasharray="6 4"]`).should('not.exist');
      cy.get('[data-testid="chart-legend"]').should('not.contain', 'untiled');
      cy.get(`#${ALTERNATING} g.trn3-reference`)
        .should('have.length', 3)
        .and('contain', 'Peak at 1 value per PE: 78.6 TFLOP/s')
        .and('contain', 'Peak at 2 values per PE: 157.3 TFLOP/s')
        .and('contain', 'Peak at 4 values per PE: 314.6 TFLOP/s');
      expect(flaggedCount(alternating)).to.eq(14);
      cy.get(`#${ALTERNATING} circle.trn3-flag`).should('have.length', 14);
      // The legend lists the full-array modes, then the two MXFP8 row-tiled ones.
      expectLegendSections([
        ['Full array', ['BF16 (K=128)', 'FP8 double-row (K=256)', 'MXFP8 (Kp=128, K=512)']],
        ['MXFP8 row tiling', ['2 row tiles of Kp=64', '4 row tiles of Kp=32']],
      ]);
      cy.get('[data-testid="chart-legend"] [data-testid="legend-line-swatch"]').should(
        'have.length',
        5,
      );

      // BF16 at N = 8 plots the full-rate value and reports the rate it sustains.
      chartPoint(ALTERNATING, 'bf16', 8)
        .should(($point) => {
          expectPlotted($point, cell(alternating, 'bf16', 8, 'throughput_tflops'));
        })
        .trigger('mouseenter', { force: true });
      cy.get(`[data-chart-tooltip="${ALTERNATING}"]`)
        .should('contain', 'N = 8')
        .and('contain', 'BF16 (K=128) · alternating')
        .and('contain', '13.7 TFLOP/s')
        .and('contain', '17.5%')
        .and('contain', 'FLOP utilization (of 78.6 TFLOP/s)')
        .and('contain', '46 cycles')
        .and('contain', 'Initiation interval (19.1 ns)')
        .and('contain', '427 cycles')
        .and('contain', 'K=128 · M=128 · N=8')
        .and('contain', '2 of 3')
        .and('contain', '1 dropped: throttle never released')
        .and(
          'contain',
          'Re-throttled in 2 of 2 kept executions: full rate held for 113–129 of 1,024 matmuls, then 80 cycles per matmul (7.86 TFLOP/s sustained).',
        )
        .and('contain', 'trn3_48xlarge_rev2_2026-11-10_alt_warmup.csv · NeuronCore 0 (chip 0)')
        .and('contain', '32 warmup matmuls');
      // FP8 at N = 48: BF16 was not measured there, so there is no speed-up, and no flag.
      chartPoint(ALTERNATING, 'fp8_double_row', 48).trigger('mouseenter', { force: true });
      cy.get(`[data-chart-tooltip="${ALTERNATING}"]`)
        .should('contain', 'FP8 double-row (K=256) · alternating')
        .and('contain', '41.1 TFLOP/s')
        .and('contain', 'BF16 not measured at this N')
        .and('not.contain', 'Re-throttled');

      cy.get('[data-testid="trainium3-matmul-performance-sources"] a')
        .should('have.length', 10)
        .first()
        .should('have.attr', 'href')
        .and(
          'match',
          /InferenceX\/blob\/[0-9a-f]{40}\/ubenchX\/trn3_matmul\/results\/trn3_48xlarge_rev2_2026-11-10_fixed\.csv$/u,
        );
    });

    it('switches workload and metric, and drops a hidden mode with its peak', () => {
      cy.visit(trainium3Path(SLUG), dismissStarModal);
      chartPoints(ALTERNATING).should('have.length', 61);
      chooseOption('trainium3-matmul-workload', 'Back-to-back, one stationary');
      cy.contains(
        'h2',
        'Tensor Engine matmul throughput by mode: back-to-back MultiplyMoving',
      ).should('be.visible');
      chartPoints(BACK_TO_BACK).should('have.length', 36);
      cy.get(`#${BACK_TO_BACK} circle.trn3-flag`).should('have.length', 0);
      cy.get('[data-testid="chart-legend"] [data-testid="legend-line-swatch"]').should(
        'have.length',
        3,
      );
      chartPoint(BACK_TO_BACK, 'mxfp8_full_array', 1024).trigger('mouseenter', { force: true });
      cy.get(`[data-chart-tooltip="${BACK_TO_BACK}"]`)
        .should('contain', 'N = 1,024')
        .and('contain', 'MXFP8, full array (Kp=128, K=512) · back-to-back')
        .and('contain', '272 TFLOP/s')
        .and('contain', '86.5%')
        .and('contain', '3.48×')
        .and('contain', '1,184 cycles')
        .and('contain', 're-run, replaces 3 earlier executions');

      // Hiding MXFP8 removes its points and its peak; the other two peaks stay.
      hideLegendSeries('mxfp8_full_array');
      chartPoints(BACK_TO_BACK).should('have.length', 22);
      cy.get(`#${BACK_TO_BACK} g.trn3-reference`)
        .should('have.length', 2)
        .and('not.contain', '314.6');
      cy.get(`[data-testid="${BACK_TO_BACK}-reset-filter"]`).click();
      chartPoints(BACK_TO_BACK).should('have.length', 36);
      cy.get(`#${BACK_TO_BACK} g.trn3-reference`).should('have.length', 3);

      chooseOption('trainium3-matmul-metric', 'FLOP Utilization (%)');
      cy.contains('h2', 'Matmul FLOP utilization by mode: back-to-back MultiplyMoving').should(
        'be.visible',
      );
      cy.contains(`#${BACK_TO_BACK} text`, 'FLOP utilization (% of the mode’s peak)').should(
        'exist',
      );
      chartPoints(BACK_TO_BACK).should('have.length', 36);
      chartPoint(BACK_TO_BACK, 'bf16', 512).should(($point) => {
        expectPlotted($point, cell(backToBack, 'bf16', 512, 'flop_utilization_pct'));
      });
      cy.get(`#${BACK_TO_BACK} g.trn3-reference`)
        .should('have.length', 1)
        .and('contain', 'Each mode’s own peak: 100%');

      chooseOption('trainium3-matmul-metric', 'Latency (cycles)');
      cy.contains(`#${BACK_TO_BACK} text`, 'Latency (Tensor Engine cycles at 2.4 GHz)').should(
        'exist',
      );
      cy.get(`#${BACK_TO_BACK} g.trn3-reference`)
        .should('have.length', 2)
        .and('contain', 'Model: N + 254')
        .and('contain', 'Fit: N + 393');
      chartPoint(BACK_TO_BACK, 'bf16', 512)
        .should(($point) => {
          expectPlotted($point, cell(backToBack, 'bf16', 512, 'latency_cycles'));
        })
        .trigger('mouseenter', { force: true });
      cy.get(`[data-chart-tooltip="${BACK_TO_BACK}"]`)
        .should('contain', '905 cycles')
        .and('contain', 'Model N + 254 / fit N + 393')
        .and('contain', '766 / 905');
    });

    it('draws the initiation interval against its models, and has no M sweep', () => {
      cy.visit(trainium3Path(SLUG), dismissStarModal);
      chooseOption('trainium3-matmul-metric', 'Initiation interval (cycles)');
      cy.contains('h2', 'Matmul initiation interval by mode: alternating').should('be.visible');
      chartPoints(ALTERNATING).should('have.length', 61);
      cy.get(`#${ALTERNATING} g.trn3-reference`)
        .should('have.length', 2)
        .and('contain', 'Model: N')
        .and('contain', 'Fit: N + 6');
      // Row-tiled intervals sit below both lines; the note says why, and the tooltip gives both.
      chartPoint(ALTERNATING, 'mxfp8_kp32_tiled', 1024)
        .should(($point) => {
          expectPlotted($point, cell(alternating, 'mxfp8_kp32_tiled', 1024, 'ii_cycles'));
        })
        .trigger('mouseenter', { force: true });
      cy.get(`[data-chart-tooltip="${ALTERNATING}"]`)
        .should('contain', 'MXFP8, 4 row tiles of Kp=32 · alternating')
        .and('contain', '265 cycles')
        .and('contain', 'Shape of each of 4 row tiles')
        .and('contain', 'K=128 · M=128 · N=1,024')
        .and('contain', 'Model N / fit N + 6')
        .and('contain', '1,024 / 1,030');

      // The page draws the sweep over N only: no X-axis control and no M-sweep graph, in either
      // workload, and the Y-axis has its four choices in both.
      cy.get('[data-testid="trainium3-matmul-axis"]').should('not.exist');
      cy.contains('label', 'X-axis').should('not.exist');
      cy.get('[id^="trainium3-matmul-m-sweep"]').should('not.exist');
      chooseOption('trainium3-matmul-workload', 'Back-to-back, one stationary');
      cy.get(`#${BACK_TO_BACK}`).should('exist');
      cy.get('[id^="trainium3-matmul-m-sweep"]').should('not.exist');
      cy.get('[data-testid="trainium3-matmul-metric"]').click();
      // The speed-up over BF16 is a tooltip value only: the Y-axis has no graph of it.
      cy.get('[role="listbox"] [role="option"]').should(($options) => {
        expect([...$options].map((option) => option.textContent?.trim())).to.deep.eq([
          'Throughput (TFLOP/s)',
          'FLOP Utilization (%)',
          'Initiation interval (cycles)',
          'Latency (cycles)',
        ]);
      });
      cy.get('body').type('{esc}');
      // The sweep over M and the two untiled kernels are not drawn, and stay in the read-only API.
      cy.request('/api/v1/views/ubenchx?hardware=trainium3&test=matmul-performance').then(
        ({ body }) => {
          expect(body.charts.map((chart: { id: string }) => chart.id)).to.deep.eq([
            'n-sweep-alternating',
            'n-sweep-back-to-back',
            'm-sweep-alternating',
            'm-sweep-back-to-back',
          ]);
          const served = body.charts[0].series as { key: string; rows: unknown[] }[];
          expect(served.map((series) => series.key)).to.deep.eq([
            'bf16',
            'fp8_double_row',
            'mxfp8_full_array',
            'mxfp8_kp64_tiled',
            'mxfp8_kp64_untiled',
            'mxfp8_kp32_tiled',
            'mxfp8_kp32_untiled',
          ]);
          // Every drawn series is the API's series of the same key, row for row.
          for (const series of alternating.series)
            expect(served.find((entry) => entry.key === series.key)!.rows).to.have.length(
              series.rows.length,
            );
          expect(served.reduce((total, series) => total + series.rows.length, 0)).to.eq(87);
        },
      );
    });

    it('shows the drawn modes as the CSV table, without PNG export, and the chart again', () => {
      cy.visit(trainium3Path(SLUG), dismissStarModal);
      chartPoints(ALTERNATING).should('have.length', 61);
      const table = trainium3ChartTable(alternating);
      expect(table.rows).to.have.length(61);
      showTable(ALTERNATING);
      expectTable(ALTERNATING, table.headers, 61);
      expectFirstRow(ALTERNATING, ['bf16', 'bf16', 'bf16', '8', '128', '128', '13.741']);
      cy.contains(
        'h2',
        'Tensor Engine matmul throughput by mode: alternating LoadStationary + MultiplyMoving',
      ).should('be.visible');
      cy.get('[data-testid="trainium3-matmul-performance-sources"] a').should('have.length', 10);
      expectPngExport(false);
      showChart(ALTERNATING);
      chartPoints(ALTERNATING).should('have.length', 61);
      expectPngExport(true);
    });

    it('draws the chart on /zh', () => {
      cy.visit(trainium3Path(SLUG, 'zh'), dismissStarModal);
      chartPoints(ALTERNATING).should('have.length', 61);
      cy.get('[data-testid="chart-legend"] li label').should('have.length', 5);
      cy.get(`#${ALTERNATING} g.trn3-reference`).should('have.length', 3);
      cy.get('[data-testid="trainium3-matmul-workload"]').should('be.visible');
    });
  });
}
