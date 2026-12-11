import {
  chartPoint,
  chartPoints,
  chooseOption,
  dismissStarModal,
  legendLabel,
  trainium3Path,
} from './common';

const SLUG = 'transcendental-functions';
const CHART = 'trainium3-transcendental-functions';
const METRIC_SELECT = 'trainium3-transcendental-metric';
const NOTES = '[data-testid="trainium3-transcendental-functions-notes"]';
const TOOLTIP = `[data-chart-tooltip="${CHART}"]`;
const API = '/api/v1/views/ubenchx?hardware=trainium3&test=transcendental-functions';

type Metric = 'throughput_elements_per_cycle' | 'datapath_utilization_pct' | 'interval_cycles';

/** The four drawn curves in legend order: API chart id, API series key, legend label. */
const DRAWN = [
  ['softmax-bf16', 'exp_vector_softmax', 'Softmax exp, VectorE (FP32 in)'],
  ['softmax-bf16', 'exp_vector_softmax_bf16', 'Softmax exp, VectorE (BF16 in)'],
  ['softmax-bf16', 'exp_scalar_softmax', 'Softmax exp, ScalarE (FP32 in)'],
  ['activations-mean', 'act_mean', 'Activations, ScalarE (FP32 in)'],
] as const;
const VECTOR_FP32 = 'softmax-bf16/exp_vector_softmax';
const VECTOR_BF16 = 'softmax-bf16/exp_vector_softmax_bf16';
const SCALAR_FP32 = 'softmax-bf16/exp_scalar_softmax';
const ACTIVATIONS = 'activations-mean/act_mean';

const references = () => cy.get(`#${CHART} g.trn3-reference`);
const datum = <T>(element: Element) => (element as unknown as { __data__: T }).__data__;
const drawnY = ($point: JQuery<HTMLElement>) => datum<{ y: number }>($point[0]).y;

interface ApiChart {
  id: string;
  series: { key: string; rows: Record<string, number>[] }[];
}

/** Every drawn point is a row of the read-only API, value for value. */
function expectApiParity(metric: Metric) {
  cy.request(API).then(({ body }) => {
    expect(body.params).to.deep.eq({ hardware: 'trainium3', test: SLUG });
    const charts = body.charts as ApiChart[];
    expect(charts.map((chart) => chart.id)).to.deep.eq([
      'softmax-fp32',
      'softmax-bf16',
      'activations',
      'activations-mean',
    ]);
    for (const [chartId, seriesKey] of DRAWN) {
      const series = charts
        .find((chart) => chart.id === chartId)!
        .series.find((entry) => entry.key === seriesKey)!;
      chartPoints(CHART, `${chartId}/${seriesKey}`).should(($points) => {
        const points = [...$points]
          .map((point) => datum<{ x: number; y: number }>(point))
          .toSorted((a, b) => a.x - b.x)
          .map(({ x, y }) => [x, y]);
        expect(points).to.deep.eq(series.rows.map((row) => [row.fdim, row[metric]]));
      });
    }
  });
}

export function transcendentalFunctionsTests() {
  describe('Trainium3 transcendental functions', () => {
    it('draws softmax exp and the activation functions on one graph, as the read-only API serves it', () => {
      cy.visit(trainium3Path(SLUG), dismissStarModal);
      cy.get('meta[name="robots"]').should('have.attr', 'content').and('contain', 'noindex');
      cy.get('link[rel="alternate"][hreflang="zh-CN"]')
        .invoke('attr', 'href')
        .should('include', '/zh/ubx/trainium3/transcendental-functions');
      cy.get('[data-testid="ubenchx-test-select"]').should('contain', 'Transcendental Functions');
      // One graph: the only control is the Y-axis.
      cy.get('[data-testid="trainium3-transcendental-chart"]').should('not.exist');
      cy.get(`[data-testid="${METRIC_SELECT}"]`).should('contain', 'Elements per cycle');
      cy.contains('h2', 'Transcendental function throughput on VectorE and ScalarE: 1 NeuronCore')
        .should('be.visible')
        .and('contain', 'softmax exp on trn3n.48xlarge 2026-11-24')
        .and('contain', 'activation functions on trn3.48xlarge 2026-11-06');

      chartPoints(CHART).should('have.length', 40);
      cy.get('[data-testid="chart-legend"] li label').should(($labels) => {
        expect([...$labels].map((label) => label.textContent?.trim())).to.deep.eq(
          DRAWN.map((curve) => curve[2]),
        );
      });
      // The second curve of each pair that overlaps is dashed.
      cy.get('[data-testid="chart-legend"] [data-testid="legend-line-swatch"] line').should(
        ($swatches) => {
          expect(
            [...$swatches].map((swatch) => swatch.getAttribute('stroke-dasharray')),
          ).to.deep.eq([null, '6 4', null, '6 4']);
        },
      );
      expectApiParity('throughput_elements_per_cycle');
      references().should(($lines) => {
        expect([...$lines].map((line) => line.textContent)).to.deep.eq([
          'VectorE BF16 width (model): 512/cycle',
          'VectorE FP32 width (model): 256/cycle',
          'ScalarE FP32 width (model): 128/cycle',
        ]);
      });
      // Every point is a complete measurement, so none carries a flag ring.
      cy.get(`#${CHART} circle.trn3-flag`).should('have.length', 0);

      chartPoint(CHART, VECTOR_FP32, 256).trigger('mouseenter', { force: true });
      cy.get(TOOLTIP)
        .should('contain', 'Softmax exp, VectorE (FP32 in) · fdim 256')
        .and('contain', 'VectorE nisa.exponential · FP32 → BF16')
        .and('contain', '215.4 elements/cycle')
        .and('contain', 'All 128 partitions · 1.683 per partition (lane)')
        .and('contain', '84.2%')
        .and('contain', 'Data-path utilization (of 256 elements/cycle)')
        .and('contain', '152.1 cycles')
        .and('contain', '126.8 ns')
        .and('contain', '32,768 elements · 128 KiB')
        .and('contain', 'Input tile [128, 256] · 1,034 GB/s')
        .and('contain', '0.0 cycles')
        .and(
          'contain',
          'Measured minus linear fit 24.1 + 0.500 × fdim (extrapolated below fdim 512)',
        )
        .and(
          'contain',
          'Median of 3 profiled executions (range 152.10–152.10 cycles) · trn3n.48xlarge · 2026-11-24',
        );
      // On VectorE's floor the measurement sits 28 cycles above the extrapolated fit.
      chartPoint(CHART, VECTOR_FP32, 8).trigger('mouseenter', { force: true });
      cy.get(TOOLTIP).should('contain', '56.1 cycles').and('contain', '+28.0 cycles');
      // At fdim 8 the BF16 point lies on the FP32 point, where the pointer reaches only one of
      // them: the tooltip of one carries a short card for the other.
      cy.get(`${TOOLTIP} [data-coincident="${VECTOR_BF16}"]`).should(
        'contain',
        'Softmax exp, VectorE (BF16 in)',
      );
      cy.get(`${TOOLTIP} [data-coincident]`).should('have.length', 1);
      chartPoint(CHART, VECTOR_FP32, 256).trigger('mouseenter', { force: true });
      cy.get(TOOLTIP).should('contain', 'fdim 256');
      cy.get(`${TOOLTIP} [data-coincident]`).should('not.exist');
      // ScalarE stays on its line down to fdim 8.
      chartPoint(CHART, SCALAR_FP32, 8).trigger('mouseenter', { force: true });
      cy.get(TOOLTIP)
        .should('contain', 'ScalarE nisa.activation(nl.exp) · FP32 → BF16')
        .and('contain', '31.1 cycles')
        .and('contain', '0.0 cycles')
        .and('contain', 'Measured minus linear fit 23.1 + 1.000 × fdim');
      chartPoint(CHART, VECTOR_BF16, 4096).trigger('mouseenter', { force: true });
      cy.get(TOOLTIP)
        .should('contain', 'VectorE nisa.exponential · BF16 → BF16')
        .and('contain', '499.3 elements/cycle')
        .and('contain', 'All 128 partitions · 3.901 per partition (lane)')
        .and('contain', '97.5%')
        .and('contain', 'Data-path utilization (of 512 elements/cycle)')
        .and('contain', '524,288 elements · 1 MiB')
        .and('contain', 'Measured minus linear fit 26.1 + 0.250 × fdim (fitted over fdim ≥ 512)');
      // The activation curve is the mean of six functions, with their spread in the tooltip.
      chartPoint(CHART, ACTIVATIONS, 16).trigger('mouseenter', { force: true });
      cy.get(TOOLTIP)
        .should('contain', 'Activations, ScalarE (FP32 in) · fdim 16')
        .and(
          'contain',
          'ScalarE nisa.activation · silu, sigmoid, rsqrt, softplus, sqrt, tanh · FP32',
        )
        .and('contain', '53.7 elements/cycle')
        .and('contain', '42.0%')
        .and('contain', '38.1 cycles')
        .and('contain', 'Lowest to highest of the six functions')
        .and(
          'contain',
          'Mean of six functions, each the median of 3 profiled executions · trn3.48xlarge · 2026-11-06',
        )
        .and('contain', 'The six functions differ by at most 0.0012 cycles at this fdim.');
      chartPoint(CHART, ACTIVATIONS, 256).trigger('mouseenter', { force: true });
      cy.get(TOOLTIP)
        .should('contain', '117.8 elements/cycle')
        .and('contain', 'The six functions measure the same interval at this fdim.');

      cy.get(NOTES)
        .should('contain', '1.2 GHz for both VectorE and ScalarE')
        .and('contain', 'a model and not a measurement')
        .and(
          'contain',
          'VectorE holds a floor of about 56 cycles per instruction up to fdim 64 with FP32 input and up to fdim 128 with BF16 input',
        )
        .and(
          'contain',
          'softmax exp costs fdim + 23.1 cycles and an activation function fdim + 22.1 cycles',
        )
        .and('contain', 'The activation curve is the mean of silu, sigmoid, rsqrt, softplus, sqrt')
        .and('contain', 'an earlier FP32-only run on trn3.48xlarge agrees with it within 1 cycle')
        .and('contain', 'Not in the public data: gelu, any function on the GpSimd engine');
      cy.get('[data-testid="trainium3-transcendental-functions-sources"] a')
        .should('have.length', 2)
        .then(($links) => {
          const hrefs = [...$links].map((link) => link.getAttribute('href'));
          expect(hrefs[0]).to.match(
            /InferenceX\/blob\/[0-9a-f]{40}\/ubenchX\/trn3_exp_bw\/results\/trn3_48xlarge_rev2_2026-11-06_act\.csv$/u,
          );
          expect(hrefs[1]).to.match(
            /InferenceX\/blob\/[0-9a-f]{40}\/ubenchX\/trn3_exp_bw\/results\/trn3n_48xlarge_rev2_2026-11-24_exp\.csv$/u,
          );
        });
    });

    it('switches the y axis to data-path utilization and to cycles per instruction', () => {
      cy.visit(trainium3Path(SLUG), dismissStarModal);
      chartPoints(CHART).should('have.length', 40);

      chooseOption(METRIC_SELECT, 'Data-path utilization');
      cy.contains(
        'h2',
        'Data-path utilization of transcendental functions on VectorE and ScalarE: 1 NeuronCore',
      ).should('be.visible');
      cy.contains(`#${CHART} text`, 'Data-path utilization (%)').should('exist');
      chartPoints(CHART).should('have.length', 40);
      expectApiParity('datapath_utilization_pct');
      // Every curve is divided by its own width, so one line at 100% serves all four.
      references()
        .should('have.length', 1)
        .and('have.text', '100%: the modelled data-path width')
        .and(($line) => expect(datum<{ value: number }>($line[0]).value).to.eq(100));
      chartPoint(CHART, VECTOR_BF16, 1024).should(($point) => {
        expect(drawnY($point).toFixed(1)).to.equal('90.7');
      });
      cy.get(NOTES).should(
        'contain',
        'Data-path utilization divides each curve by its own data-path width',
      );

      chooseOption(METRIC_SELECT, 'Cycles per instruction');
      cy.contains(
        'h2',
        'Cycles per instruction of transcendental functions on VectorE and ScalarE: 1 NeuronCore',
      ).should('be.visible');
      cy.contains(`#${CHART} text`, 'Cycles per instruction (start to start)').should('exist');
      chartPoints(CHART).should('have.length', 40);
      expectApiParity('interval_cycles');
      references().should('have.length', 0);
      // VectorE's floor: BF16 input still costs about 56 cycles at fdim 128.
      chartPoint(CHART, VECTOR_BF16, 128).should(($point) => {
        expect(drawnY($point).toFixed(1)).to.equal('55.9');
      });
      cy.get(NOTES)
        .should('not.contain', 'dotted line')
        .and('contain', 'VectorE holds a floor of about 56 cycles per instruction');

      chooseOption(METRIC_SELECT, 'Elements per cycle');
      expectApiParity('throughput_elements_per_cycle');
      references().should('have.length', 3);
    });

    it('hides a curve and its width line from the legend, and draws the chart on /zh', () => {
      cy.visit(trainium3Path(SLUG), dismissStarModal);
      chartPoints(CHART).should('have.length', 40);
      cy.get(`[data-testid="${CHART}-reset-filter"]`).should('be.disabled');

      chartPoint(CHART, VECTOR_FP32, 4096).then(($point) => {
        const before = { cx: $point.attr('cx'), fill: $point.attr('fill') };
        cy.get(legendLabel(VECTOR_BF16)).click();
        chartPoints(CHART, VECTOR_BF16).should('have.length', 0);
        chartPoints(CHART).should('have.length', 30);
        // The 512 line belongs to the hidden curve alone, so it goes with it.
        references().should('have.length', 2).and('not.contain', 'VectorE BF16 width');
        // Hiding a curve neither moves the others along x nor recolours them.
        chartPoint(CHART, VECTOR_FP32, 4096).should(($after) => {
          expect($after.attr('cx')).to.eq(before.cx);
          expect($after.attr('fill')).to.eq(before.fill);
        });
      });
      // The 128 line serves two curves and stays while either is shown.
      cy.get(legendLabel(SCALAR_FP32)).click();
      chartPoints(CHART).should('have.length', 20);
      references().should('have.length', 2).and('contain', 'ScalarE FP32 width (model): 128/cycle');
      cy.get(legendLabel(ACTIVATIONS)).click();
      chartPoints(CHART).should('have.length', 10);
      references()
        .should('have.length', 1)
        .and('have.text', 'VectorE FP32 width (model): 256/cycle');
      cy.get(`[data-testid="${CHART}-reset-filter"]`).should('be.enabled').click();
      chartPoints(CHART).should('have.length', 40);
      references().should('have.length', 3);

      // Chinese copy is pending the translation pass: check only that the page draws the chart.
      cy.visit(trainium3Path(SLUG, 'zh'), dismissStarModal);
      cy.get(`[data-testid="${METRIC_SELECT}"]`).should('be.visible');
      chartPoints(CHART).should('have.length', 40);
      cy.get('[data-testid="chart-legend"] li label').should('have.length', 4);
      references().should('have.length', 3);
    });
  });
}
