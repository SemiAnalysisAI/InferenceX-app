import { MATMUL_PERFORMANCE_RESULT } from '@/components/ubenchx/trainium3/matmul-performance/result';
import { hasTrainium3Test } from '@/components/ubenchx/trainium3/tests';

import {
  chartPoint,
  chartPoints,
  chooseOption,
  dismissStarModal,
  legendLabel,
  trainium3Path,
} from './common';

const SLUG = 'matmul-performance';
const NOTES = '[data-testid="trainium3-matmul-performance-notes"]';
const ALTERNATING = 'trainium3-matmul-n-sweep-alternating';
const BACK_TO_BACK = 'trainium3-matmul-n-sweep-back-to-back';
const M_SWEEP = 'trainium3-matmul-m-sweep-back-to-back';

const chartOf = (id: string) => MATMUL_PERFORMANCE_RESULT.charts.find((chart) => chart.id === id)!;
const alternating = chartOf('n-sweep-alternating');
const backToBack = chartOf('n-sweep-back-to-back');
const mSweep = chartOf('m-sweep-back-to-back');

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
    it('draws all seven modes of the alternating workload with peaks, flags and notes', () => {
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

      expect(pointCount(alternating)).to.eq(87);
      chartPoints(ALTERNATING).should('have.length', 87);
      for (const series of alternating.series)
        chartPoints(ALTERNATING, series.key).should('have.length', series.rows.length);
      cy.get(`#${ALTERNATING} g.trn3-reference`)
        .should('have.length', 3)
        .and('contain', 'Peak at 1 value per PE: 78.6 TFLOP/s')
        .and('contain', 'Peak at 2 values per PE: 157.3 TFLOP/s')
        .and('contain', 'Peak at 4 values per PE: 314.6 TFLOP/s');
      expect(flaggedCount(alternating)).to.eq(31);
      cy.get(`#${ALTERNATING} circle.trn3-flag`).should('have.length', 31);
      cy.get(legendLabel('mxfp8_kp32_tiled')).should('contain', 'MXFP8, 4 row tiles of Kp=32');
      cy.get(legendLabel('mxfp8_kp32_untiled')).should('contain', 'MXFP8, Kp=32 untiled');
      cy.get('[data-testid="chart-legend"] [data-testid="legend-line-swatch"]').should(
        'have.length',
        7,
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
        .and('contain', 'Share of the 78.6 TFLOP/s peak')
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

      cy.get('[data-testid="trainium3-matmul-performance-notes"]')
        .should('contain', 'They are not sustained or whole-chip rates')
        .and('contain', 'The public data has no N sweep for MXFP4, so it is not in this chart')
        .and('contain', 'The grey dotted lines are models, not measurements')
        .and('contain', 'BF16 at N = 8 plots 13.7 TFLOP/s (46 cycles per matmul)')
        .and('contain', 'sustains 7.86 TFLOP/s (80 cycles)')
        .and('contain', '4 row tiles at N = 2,048 and 4,096, and 2 row tiles at N = 4,096')
        .and('contain', 'Untiled Kp=32 has no full-rate value at N = 2,048 or 4,096')
        // The row-tiling interval caveat belongs to the interval metric only.
        .and('not.contain', 'A row-tiled mode issues 2 or 4 side by side');
      // The sustained rates are linked once the power throttling view is in the menu.
      if (hasTrainium3Test('power-throttling'))
        cy.contains(`${NOTES} a`, 'Power Throttling').should(
          'have.attr',
          'href',
          '/ubx/trainium3/power-throttling',
        );
      else cy.get(NOTES).should('not.contain', 'Power Throttling');
      cy.contains(`${NOTES} a`, 'Systolic Array Model').should(
        'have.attr',
        'href',
        '/ubx/trainium3/systolic-array',
      );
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
      chartPoints(ALTERNATING).should('have.length', 87);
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
      cy.get('[data-testid="trainium3-matmul-performance-notes"]')
        .should('contain', 'MXFP8 at N ≥ 1,024 runs at 272 TFLOP/s back-to-back')
        .and('contain', '10%–11% below the alternating kernel at the same N (303–306 TFLOP/s)')
        .and('contain', 'about 15% above N + 6')
        .and('not.contain', 'Ringed points');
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
      cy.get(legendLabel('mxfp8_full_array')).click();
      chartPoints(BACK_TO_BACK).should('have.length', 22);
      cy.get(`#${BACK_TO_BACK} g.trn3-reference`)
        .should('have.length', 2)
        .and('not.contain', '314.6');
      cy.get(`[data-testid="${BACK_TO_BACK}-reset-filter"]`).click();
      chartPoints(BACK_TO_BACK).should('have.length', 36);
      cy.get(`#${BACK_TO_BACK} g.trn3-reference`).should('have.length', 3);

      chooseOption('trainium3-matmul-metric', 'Speed-up over BF16 (×)');
      cy.contains('h2', 'Matmul speed-up over BF16 by mode').should('be.visible');
      // No point where BF16 has no measurement: 9 + 8 + 9 of the 36.
      expect(pointCount(backToBack, 'speedup_over_bf16')).to.eq(26);
      chartPoints(BACK_TO_BACK).should('have.length', 26);
      chartPoints(BACK_TO_BACK, 'fp8_double_row').should('have.length', 8);
      chartPoint(BACK_TO_BACK, 'mxfp8_full_array', 1024).should(($point) => {
        expectPlotted($point, cell(backToBack, 'mxfp8_full_array', 1024, 'speedup_over_bf16'));
      });
      cy.get(`#${BACK_TO_BACK} g.trn3-reference`)
        .should('have.length', 3)
        .and('contain', '1× (BF16)')
        .and('contain', '4× ceiling: 4 values per PE');

      chooseOption('trainium3-matmul-metric', 'Share of the mode’s peak (%)');
      chartPoints(BACK_TO_BACK).should('have.length', 36);
      chartPoint(BACK_TO_BACK, 'bf16', 512).should(($point) => {
        expectPlotted($point, cell(backToBack, 'bf16', 512, 'peak_share_pct'));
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

    it('sweeps BF16 over M and keeps the alternating initiation interval reachable', () => {
      cy.visit(trainium3Path(SLUG), dismissStarModal);
      chooseOption('trainium3-matmul-metric', 'Initiation interval (cycles)');
      cy.contains('h2', 'Matmul initiation interval by mode: alternating').should('be.visible');
      chartPoints(ALTERNATING).should('have.length', 87);
      cy.get(`#${ALTERNATING} g.trn3-reference`)
        .should('have.length', 2)
        .and('contain', 'Model: N')
        .and('contain', 'Fit: N + 6');
      // Row-tiled intervals sit below both lines; the note says why, and the tooltip gives both.
      cy.get('[data-testid="trainium3-matmul-performance-notes"]').should(
        'contain',
        'A row-tiled mode issues 2 or 4 side by side and its interval is counted across all tiles',
      );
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

      chooseOption('trainium3-matmul-metric', 'Speed-up over BF16 (×)');
      chooseOption('trainium3-matmul-workload', 'Back-to-back, one stationary');
      chooseOption('trainium3-matmul-axis', 'M sweep (stationary, BF16 only)');
      // BF16 is the only mode over M, so the speed-up falls back to throughput and leaves the menu.
      cy.get('[data-testid="trainium3-matmul-metric"]').should('contain', 'Throughput (TFLOP/s)');
      cy.contains(
        'h2',
        'BF16 matmul throughput across the stationary width M: back-to-back MultiplyMoving',
      ).should('be.visible');
      expect(pointCount(mSweep)).to.eq(15);
      chartPoints(M_SWEEP).should('have.length', 15);
      for (const key of ['bf16_n128', 'bf16_n512', 'bf16_n4096'])
        chartPoints(M_SWEEP, key).should('have.length', 5);
      cy.get(legendLabel('bf16_n4096')).should('contain', 'BF16, N=4,096');
      cy.get(`#${M_SWEEP} g.trn3-reference`)
        .should('have.length', 1)
        .and('contain', 'Peak for M columns: 0.6144 × M TFLOP/s');
      cy.get('[data-testid="trainium3-matmul-metric"]').click();
      cy.get('[role="listbox"] [role="option"]').should(($options) => {
        expect([...$options].map((option) => option.textContent?.trim())).to.deep.eq([
          'Throughput (TFLOP/s)',
          'Share of the mode’s peak (%)',
          'Initiation interval (cycles)',
          'Latency (cycles)',
        ]);
      });
      cy.contains('[role="option"]', 'Initiation interval (cycles)').click();
      cy.get(`#${M_SWEEP} g.trn3-reference`)
        .should('have.length', 3)
        .and('contain', 'Fit N + 6 at N=512: 518 cycles');
      cy.get('[data-testid="trainium3-matmul-performance-notes"]').should(
        'not.contain',
        'A row-tiled mode issues 2 or 4 side by side',
      );
      chartPoint(M_SWEEP, 'bf16_n512', 64).trigger('mouseenter', { force: true });
      cy.get(`[data-chart-tooltip="${M_SWEEP}"]`)
        .should('contain', 'M = 64')
        .and('contain', 'BF16, N=512 · back-to-back')
        .and('contain', '38.9 TFLOP/s')
        .and('contain', 'Share of the 39.3 TFLOP/s peak')
        .and('contain', '518 cycles')
        .and('contain', 'K=128 · M=64 · N=512');
      cy.get('[data-testid="trainium3-matmul-performance-notes"]').should(
        'contain',
        'Only BF16 was swept over the stationary width M',
      );
      chooseOption('trainium3-matmul-metric', 'Share of the mode’s peak (%)');
      chartPoints(M_SWEEP).should('have.length', 15);
      cy.get(`#${M_SWEEP} g.trn3-reference`)
        .should('have.length', 1)
        .and('contain', 'Peak for M columns: 100%');
    });

    // Chinese copy is pending the translation pass: check only that the page draws the chart.
    it('draws the chart on /zh', () => {
      cy.visit(trainium3Path(SLUG, 'zh'), dismissStarModal);
      chartPoints(ALTERNATING).should('have.length', 87);
      cy.get('[data-testid="chart-legend"] li label').should('have.length', 7);
      cy.get(`#${ALTERNATING} g.trn3-reference`).should('have.length', 3);
      cy.get('[data-testid="trainium3-matmul-workload"]').should('be.visible');
    });
  });
}
