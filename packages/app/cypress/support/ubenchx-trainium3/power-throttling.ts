import { powerRun } from '@/components/ubenchx/trainium3/power-throttling/result';

import {
  chartPoint,
  chartPoints,
  chooseOption,
  dismissStarModal,
  legendLabel,
  trainium3Path,
} from './common';

const SLUG = 'power-throttling';
const CHART = 'trainium3-power-throttling';
const TOOLTIP = `[data-chart-tooltip="${CHART}"]`;
const METRIC = 'trainium3-power-metric';
const CLOCK = 'trainium3-power-clock';
const API = `/api/v1/views/ubenchx?hardware=trainium3&test=${SLUG}`;
/** The lazily loaded timelines arrive after the page. */
const LOADED = { timeout: 30000 };

type Metric = 'utilization_pct' | 'allowed_pct' | 'tflops_per_neuroncore';
type Clock = '2400mhz' | '2000mhz';

const PRECISIONS = ['bf16', 'fp8-double-row', 'mxfp8', 'mxfp4'] as const;
const chip = (precision: string, clock: Clock) => `${precision}_eight-neuroncores_${clock}`;
const core = (precision: string, clock: Clock) => `${precision}_one-neuroncore_${clock}`;
/** Legend order: per precision, 1 chip and then 1 NeuronCore. */
const keys = (clock: Clock) =>
  PRECISIONS.flatMap((precision) => [chip(precision, clock), core(precision, clock)]);

const MXFP8_CHIP = chip('mxfp8', '2400mhz');
const MXFP8_CORE = core('mxfp8', '2400mhz');
const MXFP4_CHIP = chip('mxfp4', '2400mhz');
const MXFP4_CORE = core('mxfp4', '2400mhz');

/** A value of a run's overview row in the result module, as the view prints a percentage. */
const percent = (run: string, column: string) =>
  `${(powerRun(run).row[column] as number).toFixed(1)}%`;

/** Waits for the graph: every drawn sample of the eight series at 2.4 GHz. */
const ready = () => cy.get(`#${CHART} circle.point`, LOADED).should('have.length', 1719);
const references = () => cy.get(`#${CHART} g.trn3-reference`);
const reference = (key: string) => `#${CHART} g.trn3-reference[data-reference="${key}"]`;
const datum = <T>(element: Element) => (element as unknown as { __data__: T }).__data__;
const legendLabels = () => cy.get('[data-testid="chart-legend"] li label');
const legendText = ($labels: JQuery<HTMLElement>) =>
  [...$labels].map((label) => label.textContent?.trim());
/** A legend entry names its run and carries no value, whatever the y axis and the clock are. */
const LEGEND = ['BF16', 'FP8 double-row', 'MXFP8', 'MXFP4'].flatMap((name) => [
  `${name} (1 chip)`,
  `${name} (1 NeuronCore)`,
]);
const expectLegend = () =>
  legendLabels().should(($labels) => {
    expect(legendText($labels)).to.deep.eq(LEGEND);
    for (const label of legendText($labels)) expect(label).not.to.match(/%|TFLOP|:/u);
  });
/**
 * The mean of a run's settled samples in the plotted quantity. A point's tooltip gives it; the
 * first drawn point of a run is used, which is sampled before the throttle engages.
 */
function expectMean(run: string, mean: string) {
  chartPoints(CHART, run).first().trigger('mouseenter', { force: true });
  cy.get(TOOLTIP)
    .should('contain', run.includes('one-neuroncore') ? 'Mean, 3 to 48 s' : 'Mean, 90 to 168 s')
    .and('contain', mean);
}
const yTicks = () => cy.get(`#${CHART} g.y-axis g.tick text`);
const largestYTick = ($ticks: JQuery<HTMLElement>) =>
  Math.max(...[...$ticks].map((tick) => Number(tick.textContent!.replaceAll(',', ''))));
const xTickLabels = () =>
  cy
    .get(`#${CHART} .x-axis .tick text`)
    .then(($ticks) =>
      [...$ticks]
        .filter((tick) => tick.getAttribute('visibility') !== 'hidden')
        .map((tick) => tick.textContent),
    );

interface ApiRow {
  time_s: number;
  probe_active: boolean;
  partial_interval: boolean;
  [column: string]: number | boolean;
}
interface ApiChart {
  id: string;
  metrics: { key: string }[];
  series: { key: string; rows: ApiRow[] }[];
}

/**
 * Every drawn point is a row of the API's `timeline` chart, value for value: the rows before the
 * profiler probe, without the partial first sample of a one-NeuronCore run.
 */
function expectApiParity(metric: Metric, clock: Clock) {
  cy.request(API).then(({ body }) => {
    expect(body.params).to.deep.eq({ hardware: 'trainium3', test: SLUG });
    const charts = body.charts as ApiChart[];
    expect(charts.map((entry) => entry.id)).to.deep.eq(['overview', 'timeline']);
    const timeline = charts[1];
    expect(timeline.metrics.map((entry) => entry.key)).to.include(metric);
    expect(timeline.series).to.have.length(16);
    for (const key of keys(clock)) {
      const rows = timeline.series
        .find((entry) => entry.key === key)!
        .rows.filter((row) => !row.probe_active && !row.partial_interval);
      chartPoints(CHART, key).should(($points) => {
        const drawn = [...$points]
          .map((point) => datum<{ x: number; y: number }>(point))
          .toSorted((a, b) => a.x - b.x);
        expect(drawn).to.have.length(rows.length);
        for (const [index, point] of drawn.entries()) {
          expect(point.x).to.eq(rows[index].time_s);
          expect(point.y).to.be.closeTo(rows[index][metric] as number, 1e-9);
        }
      });
    }
  });
}

export function powerThrottlingTests() {
  describe('Trainium3 power throttling', () => {
    it('draws 1 chip and 1 NeuronCore of the four precisions on one graph, as the read-only API serves it', () => {
      cy.visit(trainium3Path(SLUG), dismissStarModal);
      cy.get('meta[name="robots"]').should('have.attr', 'content').and('contain', 'noindex');
      cy.get('link[rel="alternate"][hreflang="zh-CN"]')
        .invoke('attr', 'href')
        .should('include', `/zh/ubx/trainium3/${SLUG}`);
      cy.get('[data-testid="ubenchx-test-select"]').should('contain', 'Power Throttling');

      // One graph with two selectors: the Y-axis and the clock.
      cy.get(`[data-testid="${METRIC}"]`).should('contain', 'Tensor Engine utilization (MFU)');
      cy.get(`[data-testid="${CLOCK}"]`).should('contain', '2.4 GHz');
      for (const removed of ['view', 'scale', 'precision', 'scope'])
        cy.get(`[data-testid="trainium3-power-${removed}"]`).should('not.exist');
      ready();
      cy.get('#trainium3-power-overview').should('not.exist');
      cy.contains('h2', 'Tensor Engine utilization (MFU) under sustained matmul at 2.4 GHz')
        .should('be.visible')
        .and('contain', 'trn3n.48xlarge, Trainium3 silicon revision v2')
        .and('contain', 'node as found (MXFP4: profile 2.4ghz_tpb_1.2ghz_soc)')
        .and('contain', '2026-11-24');

      // A legend entry names its run. The mean after the throttle has settled is in the tooltip
      // of every point of the run, and it is the run's overview value in the result module.
      expectLegend();
      for (const run of keys('2400mhz')) expectMean(run, percent(run, 'utilization_pct'));
      expectMean(MXFP8_CHIP, '68.6%');
      expectMean(MXFP8_CORE, '94.4%');
      expectMean(MXFP4_CHIP, '86.1%');
      // The scope is the line style: 1 chip solid, 1 NeuronCore dashed.
      cy.get('[data-testid="chart-legend"] [data-testid="legend-line-swatch"] line').should(
        ($swatches) => {
          expect(
            [...$swatches].map((swatch) => swatch.getAttribute('stroke-dasharray')),
          ).to.deep.eq([null, '6 4', null, '6 4', null, '6 4', null, '6 4']);
        },
      );
      cy.get(`#${CHART} path[data-line-key="${MXFP8_CHIP}"]`).should(
        'have.attr',
        'stroke-dasharray',
        'none',
      );
      cy.get(`#${CHART} path[data-line-key="${MXFP8_CORE}"]`).should(
        'have.attr',
        'stroke-dasharray',
        '6 4',
      );

      // 335 sweeps of 1 chip before the probe at 168 s; a 1 NeuronCore run up to 48 s.
      chartPoints(CHART).should('have.length', 1719);
      chartPoints(CHART, MXFP8_CHIP).should('have.length', 335);
      chartPoints(CHART, MXFP8_CORE).should('have.length', 95);
      expectApiParity('utilization_pct', '2400mhz');
      // Sampled every 0.5 s, so a point is an unpainted hover target and the line alone is drawn.
      chartPoints(CHART, MXFP8_CHIP).each(($point) => {
        expect($point.attr('fill')).to.eq('transparent');
      });
      cy.get(`#${CHART} circle.trn3-open-marker`).should('not.exist');
      cy.get(`#${CHART} circle.trn3-flag`).should('not.exist');

      references().should('have.length', 2);
      cy.get(reference('full'))
        .should('have.text', '100% MFU: the model peak')
        .and(($line) => expect(datum<{ value: number }>($line[0]).value).to.eq(100));
      cy.get(reference('window'))
        .should('have.text', '1 chip: mean from 90 s')
        .and(($line) => expect(datum<{ value: number }>($line[0]).value).to.eq(90));
      yTicks().should(($ticks) => expect(largestYTick($ticks)).to.be.within(100, 120));
      cy.contains(`#${CHART} text`, 'Tensor Engine utilization (MFU, % of peak)').should('exist');
      cy.contains(`#${CHART} text`, 'Seconds since the kernels started').should('exist');
      xTickLabels().should('deep.eq', ['0', '30', '60', '90', '120', '150']);

      cy.get(`[data-testid="trainium3-${SLUG}-notes"]`)
        .should('contain', 'Solid lines are 1 chip: all eight NeuronCores of one Trainium3')
        .and('contain', 'Dashed lines are 1 NeuronCore running alone for 60 s')
        .and('contain', 'A line stops where the profiler probe of its run starts (168 s and 48 s)')
        .and('contain', '90 to 168 s for 1 chip, 3 to 48 s for 1 NeuronCore')
        .and('contain', '1 NeuronCore running alone is not throttled in any precision')
        .and('contain', 'its allowed rate reads 99.2%')
        .and(
          'contain',
          'BF16 keeps 97.7%, while FP8 double-row, MXFP4 and MXFP8 are throttled to 90.0%, 86.1% and 68.6%',
        )
        .and('contain', 'in the 4 throttled runs it names power_3 for 87.1% to 99.1% of the probe')
        .and('contain', 'temp_0 for at most 2.8%')
        .and('contain', 'Power and temperature themselves were not measured')
        .and('contain', 'The article’s 68.6% and 84.5% for MXFP8 are the 1 chip means')
        .and('contain', 'MXFP4 on 1 chip at 2.4 GHz is 86.1% in the public data');
      cy.contains(`[data-testid="trainium3-${SLUG}-notes"] a`, 'Matmul Performance').should(
        'have.attr',
        'href',
        '/ubx/trainium3/matmul-performance',
      );
      cy.get(`[data-testid="trainium3-${SLUG}-sources"] a`)
        .should('have.length', 6)
        .first()
        .should('have.attr', 'href')
        .and(
          'match',
          /InferenceX\/blob\/[0-9a-f]{40}\/ubenchX\/full_chip_matmul\/results\/trn3n_48xlarge_rev2_2026-11-24_full_chip_cores\.csv$/u,
        );

      cy.get(`[data-testid="trainium3-${SLUG}-methodology-toggle"]`).click();
      cy.get(`[data-testid="trainium3-${SLUG}-methodology"]`)
        .should(
          'contain',
          'The mean of a run is the mean of the sweeps from 90 s to 168 s (156 samples)',
        )
        .and('contain', 'mean from 3 s to 48 s (90 samples)')
        .and('contain', 'The first sample of a one-NeuronCore run is not drawn either')
        .and('contain', 'flagged probe_active and partial_interval')
        .and('contain', 'A running, unthrottled NeuronCore reads level 253 of 255 (99.2%)');
    });

    it('switches the y axis to the allowed rate and to throughput, and the clock to 2.0 GHz', () => {
      cy.visit(trainium3Path(SLUG), dismissStarModal);
      ready();
      cy.get(`[data-testid="${METRIC}"]`).click();
      cy.get('[role="listbox"] [role="option"]').should(($options) => {
        expect([...$options].map((option) => option.textContent?.trim())).to.deep.eq([
          'Tensor Engine utilization (MFU)',
          'Allowed rate (throttle level)',
          'Throughput per NeuronCore (TFLOP/s)',
        ]);
      });
      cy.get('body').type('{esc}');
      cy.get(`[data-testid="${CLOCK}"]`).click();
      cy.get('[role="listbox"] [role="option"]').should(($options) => {
        expect([...$options].map((option) => option.textContent?.trim())).to.deep.eq([
          '2.4 GHz',
          '2.0 GHz',
        ]);
      });
      cy.get('body').type('{esc}');

      chooseOption(METRIC, 'Allowed rate (throttle level)');
      cy.contains(
        'h2',
        'Tensor Engine allowed rate (throttle level) under sustained matmul at 2.4 GHz',
      ).should('be.visible');
      cy.contains(`#${CHART} text`, 'Allowed rate (% of full rate)').should('exist');
      chartPoints(CHART).should('have.length', 1719);
      expectApiParity('allowed_pct', '2400mhz');
      // The legend stays the same, and the tooltip's mean follows the y axis.
      expectLegend();
      expectMean(chip('bf16', '2400mhz'), '99.2%');
      expectMean(chip('fp8-double-row', '2400mhz'), '91.4%');
      expectMean(MXFP8_CHIP, '73.9%');
      expectMean(MXFP8_CORE, '99.2%');
      expectMean(MXFP4_CHIP, '87.5%');
      references().should('have.length', 2);
      cy.get(reference('full')).should('have.text', '100%: throttle level 255 of 255');

      chooseOption(METRIC, 'Throughput per NeuronCore (TFLOP/s)');
      cy.contains('h2', 'Sustained matmul throughput per NeuronCore at 2.4 GHz').should(
        'be.visible',
      );
      cy.contains(`#${CHART} text`, 'Throughput per NeuronCore (TFLOP/s)').should('exist');
      chartPoints(CHART).should('have.length', 1719);
      expectApiParity('tflops_per_neuroncore', '2400mhz');
      expectLegend();
      const throughput = [
        '76.9 TFLOP/s',
        '76.9 TFLOP/s',
        '141.6 TFLOP/s',
        '153.7 TFLOP/s',
        '215.9 TFLOP/s',
        '297.1 TFLOP/s',
        '271.0 TFLOP/s',
        '307.3 TFLOP/s',
      ];
      for (const [index, run] of keys('2400mhz').entries()) expectMean(run, throughput[index]);
      // Each precision's model peak, one line for the two precisions with K = 512.
      references().should('have.length', 4);
      cy.get(reference('peak-bf16')).should('have.text', 'BF16 peak: 78.6 TFLOP/s');
      cy.get(reference('peak-fp8-double-row')).should(
        'have.text',
        'FP8 double-row peak: 157.3 TFLOP/s',
      );
      cy.get(reference('peak-mxfp8')).should('have.text', 'MXFP8 and MXFP4 peak: 314.6 TFLOP/s');
      cy.get(reference('window')).should('have.text', '1 chip: mean from 90 s');
      yTicks().should(($ticks) => expect(largestYTick($ticks)).to.be.within(300, 400));

      chooseOption(CLOCK, '2.0 GHz');
      cy.contains('h2', 'Sustained matmul throughput per NeuronCore at 2.0 GHz')
        .should('be.visible')
        .and('contain', 'profile 2.0ghz_tpb_1.2ghz_soc');
      chartPoints(CHART).should('have.length', 1720);
      chartPoints(CHART, MXFP8_CHIP).should('have.length', 0);
      expectApiParity('tflops_per_neuroncore', '2000mhz');
      expectLegend();
      expectMean(chip('bf16', '2000mhz'), '64.1 TFLOP/s');
      expectMean(chip('mxfp8', '2000mhz'), '221.6 TFLOP/s');
      expectMean(core('mxfp8', '2000mhz'), '248.4 TFLOP/s');
      cy.get(reference('peak-bf16')).should('have.text', 'BF16 peak: 65.5 TFLOP/s');
      cy.get(reference('peak-fp8-double-row')).should(
        'have.text',
        'FP8 double-row peak: 131.1 TFLOP/s',
      );
      cy.get(reference('peak-mxfp8')).should('have.text', 'MXFP8 and MXFP4 peak: 262.1 TFLOP/s');
      cy.get(`[data-testid="trainium3-${SLUG}-notes"]`)
        .should('contain', 'At 2.0 GHz only MXFP8 on the whole chip is throttled, to 84.5%')
        .and('contain', '221.6 TFLOP/s per NeuronCore at 2.0 GHz and 215.9 at 2.4 GHz')
        .and('not.contain', 'BF16 keeps 97.7%');

      chooseOption(METRIC, 'Tensor Engine utilization (MFU)');
      cy.contains('h2', 'Tensor Engine utilization (MFU) under sustained matmul at 2.0 GHz').should(
        'be.visible',
      );
      expectApiParity('utilization_pct', '2000mhz');
      expectLegend();
      const utilization = ['97.7%', '97.7%', '97.8%', '97.8%', '84.5%', '94.7%', '97.7%', '97.7%'];
      for (const [index, run] of keys('2000mhz').entries()) {
        expectMean(run, utilization[index]);
        expectMean(run, percent(run, 'utilization_pct'));
      }
    });

    it('names the run, its mean and the probe’s sources in a point’s tooltip', () => {
      cy.visit(trainium3Path(SLUG), dismissStarModal);
      ready();
      chartPoint(CHART, MXFP8_CHIP, 20.503).trigger('mouseenter', { force: true });
      cy.get(TOOLTIP)
        .should('contain', '20.5 s')
        .and('contain', 'MXFP8 · 1 chip · 2.4 GHz')
        .and('contain', 'Utilization (MFU)')
        .and('contain', '67.2%')
        .and('contain', 'Allowed rate')
        .and('contain', '72.4%')
        .and('contain', 'Throttle level')
        .and('contain', '184.5 / 255')
        .and('contain', 'Across the eight NeuronCores')
        .and('contain', '67.2%–67.3%')
        .and('contain', 'Throughput per NeuronCore')
        .and('contain', '211.5 TFLOP/s')
        .and('contain', 'Mean, 90 to 168 s')
        .and('contain', '68.6%')
        .and('contain', 'Profiler probe at 168 s')
        .and('contain', 'power_3 99.1% · activity_1 0.9%');

      // 1 NeuronCore alone: no spread over NeuronCores, its own window and an activity-only probe.
      chartPoint(CHART, MXFP8_CORE, 0.886).trigger('mouseenter', { force: true });
      cy.get(TOOLTIP)
        .should('contain', 'MXFP8 · 1 NeuronCore · 2.4 GHz')
        .and('contain', '94.5%')
        .and('contain', '225 / 255')
        .and('contain', 'Mean, 3 to 48 s')
        .and('contain', '94.4%')
        .and('contain', 'Profiler probe at 48 s')
        .and('contain', 'activity_0 98.8% · activity_1 1.2%')
        .and('contain', 'the driver’s throttle level still includes idle time')
        .and('not.contain', 'Across the eight NeuronCores')
        .and('not.contain', 'power_3');
    });

    it('hides series from the legend and drops the references that belong to them', () => {
      cy.visit(trainium3Path(SLUG), dismissStarModal);
      ready();
      cy.get(`[data-testid="${CHART}-reset-filter"]`).should('be.disabled');

      cy.get(legendLabel(MXFP8_CHIP)).click();
      chartPoints(CHART).should('have.length', 1719 - 335);
      chartPoints(CHART, MXFP8_CHIP).should('have.length', 0);
      cy.get(`#${CHART} path[data-line-key="${MXFP8_CHIP}"]`).should('not.exist');
      references().should('have.length', 2);
      cy.get(`[data-testid="${CHART}-reset-filter"]`).should('not.be.disabled');

      // With every 1 chip series hidden, the line that marks their averaging window leaves.
      for (const precision of ['bf16', 'fp8-double-row', 'mxfp4'])
        cy.get(legendLabel(chip(precision, '2400mhz'))).click();
      chartPoints(CHART).should('have.length', 1719 - 4 * 335);
      cy.get(reference('window')).should('not.exist');
      cy.get(reference('full')).should('exist');
      cy.get(`[data-testid="${CHART}-reset-filter"]`).click();
      chartPoints(CHART).should('have.length', 1719);
      cy.get(reference('window')).should('exist');

      // A model peak stays while one of its precisions is shown.
      chooseOption(METRIC, 'Throughput per NeuronCore (TFLOP/s)');
      references().should('have.length', 4);
      cy.get(legendLabel(MXFP8_CHIP)).click();
      cy.get(legendLabel(MXFP8_CORE)).click();
      cy.get(reference('peak-mxfp8')).should('exist');
      cy.get(legendLabel(MXFP4_CHIP)).click();
      cy.get(legendLabel(MXFP4_CORE)).click();
      cy.get(reference('peak-mxfp8')).should('not.exist');
      references().should('have.length', 3);
      // Without the K = 512 precisions the axis ends above FP8 double-row's 157.3 TFLOP/s.
      yTicks().should(($ticks) => expect(largestYTick($ticks)).to.be.within(157, 200));
    });

    it('labels every minute and keeps the graph inside a phone screen', () => {
      cy.viewport(390, 844);
      cy.visit(trainium3Path(SLUG), dismissStarModal);
      ready();
      xTickLabels().should('deep.eq', ['0', '60', '120']);
      cy.get(`#${CHART} svg`)
        .first()
        .then(($svg) => {
          expect($svg[0].getBoundingClientRect().right).to.be.at.most(390);
        });
      cy.document().then((document) => {
        expect(document.documentElement.scrollWidth).to.be.at.most(390);
      });
    });

    it('draws the chart on /zh', () => {
      cy.visit(trainium3Path(SLUG, 'zh'), dismissStarModal);
      ready();
      legendLabels().should('have.length', 8);
      references().should('have.length', 2);
      cy.get(`[data-testid="${METRIC}"]`).should('be.visible');
      cy.get(`[data-testid="${CLOCK}"]`).should('be.visible');
    });
  });
}
