import {
  chartPoint,
  chartPoints,
  dismissStarModal,
  expectLegendSections,
  legendLabel,
  trainium3Path,
} from './common';

const SLUG = 'power-throttling';
const CHART = 'trainium3-power-throttling';
const TOOLTIP = `[data-chart-tooltip="${CHART}"]`;
const PROFILE = 'trainium3-power-profile';
const METRIC = 'trainium3-power-metric';
const SCOPE = 'trainium3-power-scope';
const API = `/api/v1/views/ubenchx?hardware=trainium3&test=${SLUG}`;
/** The lazily loaded timelines arrive after the page. */
const LOADED = { timeout: 30000 };

type Scope = 'eight-neuroncores' | 'one-neuroncore';
type Clock = '2400mhz' | '2000mhz';
type Line = 'achieved' | 'allowed';
type Metric = 'throughput' | 'flop-utilization' | 'normalized-flop-utilization';

const PRECISIONS = ['bf16', 'fp8-double-row', 'mxfp8', 'mxfp4'] as const;
const LINES: Line[] = ['achieved', 'allowed'];
/** The column of the API's `timeline` rows that each line of each y axis plots. */
const COLUMNS: Record<Metric, Record<Line, string>> = {
  throughput: { achieved: 'tflops', allowed: 'allowed_tflops' },
  'flop-utilization': { achieved: 'utilization_ref_pct', allowed: 'allowed_ref_pct' },
  'normalized-flop-utilization': { achieved: 'utilization_pct', allowed: 'allowed_pct' },
};
const run = (precision: string, scope: Scope, clock: Clock) => `${precision}_${scope}_${clock}`;
const series = (precision: string, scope: Scope, clock: Clock, line: Line) =>
  `${run(precision, scope, clock)}_${line}`;

const CHIP: Scope = 'eight-neuroncores';
const CORE: Scope = 'one-neuroncore';
const MXFP8_ACHIEVED = series('mxfp8', CHIP, '2400mhz', 'achieved');
const MXFP8_ALLOWED = series('mxfp8', CHIP, '2400mhz', 'allowed');
const LEGEND = ['BF16 (K=128)', 'FP8 double-row (K=256)', 'MXFP8 (K=512)', 'MXFP4 (K=512)'];
const LEGEND_SECTIONS = [
  ['Achieved', LEGEND],
  ['Allowed', LEGEND],
] as const;
const CHIP_SECONDS = ['0', '20', '40', '60', '80', '100', '120', '140', '160'];

const percent = (value: number) => `${value.toFixed(1)}%`;

/** Waits for the graph of the whole chip: every drawn sample of its eight lines. */
const ready = () => cy.get(`#${CHART} circle.point`, LOADED).should('have.length', 8 * 335);
const datum = <T>(element: Element) => (element as unknown as { __data__: T }).__data__;
const line = (key: string) => `#${CHART} path[data-line-key="${key}"]`;
const visibleTicks = (axis: 'x' | 'y') =>
  cy
    .get(`#${CHART} .${axis}-axis .tick text`)
    .then(($ticks) =>
      [...$ticks]
        .filter((tick) => tick.getAttribute('visibility') !== 'hidden')
        .map((tick) => tick.textContent),
    );
/** Picks an option by its exact text: "NeuronCore" and "FLOP Utilization (%)" are part of others. */
function choose(testId: string, option: string) {
  cy.get(`[data-testid="${testId}"]`).click();
  cy.get('[role="option"]')
    .filter((_, element) => element.textContent?.trim() === option)
    .click();
  cy.get(`[data-testid="${testId}"]`).should('have.text', option);
}
/** The options of a select, as listed. */
function expectOptions(testId: string, options: readonly string[]) {
  cy.get(`[data-testid="${testId}"]`).click();
  cy.get('[role="listbox"] [role="option"]').should(($options) => {
    expect([...$options].map((option) => option.textContent?.trim())).to.deep.eq(options);
  });
  cy.get('body').type('{esc}');
}

type ApiRow = Record<string, number | boolean>;
interface ApiChart {
  id: string;
  metrics: { key: string }[];
  series: { key: string; rows: ApiRow[] }[];
}
interface Drawn {
  x: number;
  y: number;
  row: ApiRow;
}

/**
 * Every drawn point is a row of the API's `timeline` chart: the rows before the profiler probe,
 * without the partial first sample of a one-NeuronCore run. An achieved line and an allowed line
 * each plot one column of those rows, at the row's time.
 */
function expectApiParity(scope: Scope, clock: Clock, metric: Metric) {
  cy.request(API).then(({ body }) => {
    expect(body.params).to.deep.eq({ hardware: 'trainium3', test: SLUG });
    const charts = body.charts as ApiChart[];
    expect(charts.map((entry) => entry.id)).to.deep.eq(['overview', 'timeline']);
    const timeline = charts[1];
    const metrics = timeline.metrics.map((entry) => entry.key);
    for (const lineName of LINES) expect(metrics).to.include(COLUMNS[metric][lineName]);
    expect(timeline.series).to.have.length(16);
    for (const precision of PRECISIONS) {
      const rows = timeline.series
        .find((entry) => entry.key === run(precision, scope, clock))!
        .rows.filter((row) => !row.probe_active && !row.partial_interval);
      for (const lineName of LINES)
        chartPoints(CHART, series(precision, scope, clock, lineName)).should(($points) => {
          const drawn = [...$points]
            .map((point) => datum<Drawn>(point))
            .toSorted((a, b) => a.x - b.x);
          expect(drawn).to.have.length(rows.length);
          for (const [index, point] of drawn.entries()) {
            expect(point.x).to.be.closeTo(rows[index].time_s as number, 1e-9);
            expect(point.y).to.be.closeTo(rows[index][COLUMNS[metric][lineName]] as number, 1e-9);
          }
        });
    }
  });
}

/** Every precision has a solid achieved line and a dashed allowed line of one colour. */
function expectLines(scope: Scope, clock: Clock) {
  cy.get(`#${CHART} path[data-line-key]`).should('have.length', 8);
  const strokes: string[] = [];
  for (const precision of PRECISIONS)
    cy.get(line(series(precision, scope, clock, 'achieved')))
      .should('have.attr', 'stroke-dasharray', 'none')
      .invoke('attr', 'stroke')
      .then((stroke) => {
        strokes.push(stroke!);
        cy.get(line(series(precision, scope, clock, 'allowed')))
          .should('have.attr', 'stroke-dasharray', '6 4')
          .and('have.attr', 'stroke', stroke);
      });
  cy.then(() => expect(new Set(strokes).size, 'one colour per precision').to.eq(4));
}

export function powerThrottlingTests() {
  describe('Trainium3 power throttling', () => {
    it('draws the whole chip under the default profile: what each precision achieved and was allowed, as the read-only API serves it', () => {
      cy.visit(trainium3Path(SLUG), dismissStarModal);
      cy.get('meta[name="robots"]').should('have.attr', 'content').and('contain', 'noindex');
      cy.get('link[rel="alternate"][hreflang="zh-CN"]')
        .invoke('attr', 'href')
        .should('include', `/zh/ubx/trainium3/${SLUG}`);
      cy.get('[data-testid="ubenchx-test-select"]').should('contain', 'Power Throttling');

      // Three selectors: the profile, the y axis and the scope.
      cy.get(`[data-testid="${PROFILE}"]`).should('have.text', 'Default');
      cy.get(`[data-testid="${METRIC}"]`).should('have.text', 'Throughput');
      cy.get(`[data-testid="${SCOPE}"]`).should('have.text', 'Chip (8× NeuronCores)');
      for (const removed of ['clock', 'view', 'scale', 'precision'])
        cy.get(`[data-testid="trainium3-power-${removed}"]`).should('not.exist');
      expectOptions(PROFILE, ['Default', 'Clock-limited']);
      expectOptions(METRIC, [
        'Throughput',
        'FLOP Utilization (%)',
        'Normalized FLOP Utilization (%)',
      ]);
      expectOptions(SCOPE, ['Chip (8× NeuronCores)', 'NeuronCore']);
      ready();
      cy.contains('h2', 'Matmul throughput over time')
        .should('be.visible')
        .and('contain', '1 chip, 8 NeuronCores at once')
        .and('contain', 'Default profile: 2.4 GHz Tensor Engine')
        .and('contain', 'trn3n.48xlarge, Trainium3 silicon revision v2')
        .and('contain', 'M = 128, N = 512, LNC=1')
        .and('contain', '2026-11-24');

      // One profile on one pair of axes: no panels, bands, direct labels or mark key.
      for (const removed of ['g.trn3-panel', 'g.trn3-band', 'g.trn3-end-label'])
        cy.get(`#${CHART} ${removed}`).should('not.exist');
      cy.get('[data-testid="trainium3-power-key"]').should('not.exist');
      cy.contains(`#${CHART} text`, 'Throughput (TFLOP/s)').should('exist');
      cy.contains(`#${CHART} text`, 'Seconds since all 8 NeuronCores started').should('exist');
      visibleTicks('x').should('deep.eq', CHIP_SECONDS);
      visibleTicks('y').should('deep.eq', ['0', '500', '1000', '1500', '2000', '2500']);

      // The four precisions under each of two headings. An entry carries no value.
      expectLegendSections(LEGEND_SECTIONS);
      cy.get('[data-testid="chart-legend"] [data-testid="legend-line-swatch"]').should(
        'have.length',
        8,
      );
      expectLines(CHIP, '2400mhz');

      // 335 sweeps of each run before its probe at 168 s.
      chartPoints(CHART, MXFP8_ACHIEVED).should('have.length', 335);
      chartPoints(CHART, MXFP8_ALLOWED).should('have.length', 335);
      expectApiParity(CHIP, '2400mhz', 'throughput');
      // Sampled every 0.5 s, so a point is an unpainted hover target and the line alone is drawn.
      chartPoints(CHART, MXFP8_ACHIEVED).each(($point) => {
        expect($point.attr('fill')).to.eq('transparent');
      });
      cy.get(`#${CHART} circle.trn3-open-marker`).should('not.exist');
      cy.get(`#${CHART} circle.trn3-flag`).should('not.exist');
      cy.get(`#${CHART} g.trn3-reference`).should('not.exist');

      cy.get(`[data-testid="trainium3-${SLUG}-sources"] a`)
        .should('have.length', 6)
        .first()
        .should('have.attr', 'href')
        .and(
          'match',
          /InferenceX\/blob\/[0-9a-f]{40}\/ubenchX\/full_chip_matmul\/results\/trn3n_48xlarge_rev2_2026-11-24_full_chip_cores\.csv$/u,
        );
    });

    it('switches the profile to the clock-limited one on the same y axis', () => {
      cy.visit(trainium3Path(SLUG), dismissStarModal);
      ready();
      visibleTicks('y').then((ticks) => {
        choose(PROFILE, 'Clock-limited');
        ready();
        cy.contains('h2', 'Matmul throughput over time')
          .should('contain', 'Clock-limited profile: 2.0 GHz Tensor Engine')
          .and('not.contain', 'Default profile');
        // The axis does not move, so the two profiles compare by eye.
        visibleTicks('y').should('deep.eq', ticks);
      });
      visibleTicks('x').should('deep.eq', CHIP_SECONDS);
      expectLegendSections(LEGEND_SECTIONS);
      expectLines(CHIP, '2000mhz');
      chartPoints(CHART, MXFP8_ACHIEVED).should('have.length', 0);
      expectApiParity(CHIP, '2000mhz', 'throughput');

      choose(PROFILE, 'Default');
      ready();
      chartPoints(CHART, MXFP8_ACHIEVED).should('have.length', 335);
    });

    it('switches the y axis to FLOP Utilization and to Normalized FLOP Utilization', () => {
      cy.visit(trainium3Path(SLUG), dismissStarModal);
      ready();

      // Against the 2.4 GHz peak, under both profiles.
      choose(METRIC, 'FLOP Utilization (%)');
      ready();
      cy.contains('h2', 'Matmul FLOP utilization over time').should('be.visible');
      cy.contains(
        `#${CHART} text`,
        'FLOP Utilization (% of the Tensor Engine peak at 2.4 GHz)',
      ).should('exist');
      // The axis starts at 55, as the published figure's.
      visibleTicks('y').should('deep.eq', ['60', '70', '80', '90', '100']);
      expectLines(CHIP, '2400mhz');
      expectApiParity(CHIP, '2400mhz', 'flop-utilization');
      choose(PROFILE, 'Clock-limited');
      ready();
      cy.contains(
        `#${CHART} text`,
        'FLOP Utilization (% of the Tensor Engine peak at 2.4 GHz)',
      ).should('exist');
      visibleTicks('y').should('deep.eq', ['60', '70', '80', '90', '100']);
      expectApiParity(CHIP, '2000mhz', 'flop-utilization');

      // Against the peak at the clock of the profile.
      choose(METRIC, 'Normalized FLOP Utilization (%)');
      ready();
      cy.contains('h2', 'Normalized matmul FLOP utilization over time').should('be.visible');
      cy.contains(
        `#${CHART} text`,
        'Normalized FLOP Utilization (% of the Tensor Engine peak at 2.0 GHz)',
      ).should('exist');
      visibleTicks('y').should('deep.eq', ['60', '70', '80', '90', '100']);
      expectApiParity(CHIP, '2000mhz', 'normalized-flop-utilization');
      choose(PROFILE, 'Default');
      ready();
      cy.contains(
        `#${CHART} text`,
        'Normalized FLOP Utilization (% of the Tensor Engine peak at 2.4 GHz)',
      ).should('exist');
      expectApiParity(CHIP, '2400mhz', 'normalized-flop-utilization');
      expectLegendSections(LEGEND_SECTIONS);
    });

    it('switches the scope to 1 NeuronCore alone, which the chip does not throttle', () => {
      cy.visit(trainium3Path(SLUG), dismissStarModal);
      ready();
      choose(SCOPE, 'NeuronCore');
      cy.contains('h2', 'Matmul throughput over time')
        .should('be.visible')
        .and('contain', '1 NeuronCore alone');
      // Eight lines of 95 samples up to the probe at 48 s, less one for both lines of a run that
      // is a sample short.
      chartPoints(CHART).should('have.length', 8 * 95 - 2);
      expectLegendSections(LEGEND_SECTIONS);
      cy.contains(`#${CHART} text`, 'Seconds since the NeuronCore started').should('exist');
      visibleTicks('x').should('deep.eq', ['0', '10', '20', '30', '40']);
      expectLines(CORE, '2400mhz');
      expectApiParity(CORE, '2400mhz', 'throughput');

      // Every precision is allowed its full rate, 253 of 255: on the normalized axis the four
      // allowed lines are one line at 99.2%.
      choose(METRIC, 'Normalized FLOP Utilization (%)');
      chartPoints(CHART).should('have.length', 8 * 95 - 2);
      visibleTicks('y').should('deep.eq', ['85', '90', '95', '100']);
      for (const precision of PRECISIONS)
        chartPoints(CHART, series(precision, CORE, '2400mhz', 'allowed')).should(($points) => {
          const settled = [...$points]
            .map((point) => datum<Drawn>(point))
            .filter((point) => point.x >= 3);
          expect(settled.length).to.be.greaterThan(80);
          for (const point of settled) expect(percent(point.y)).to.eq('99.2%');
        });
      expectApiParity(CORE, '2400mhz', 'normalized-flop-utilization');

      choose(SCOPE, 'Chip (8× NeuronCores)');
      ready();
      expectLegendSections(LEGEND_SECTIONS);
    });

    it('gives a sample’s achieved and allowed values on all three y axes, the means and the probe’s sources in a tooltip', () => {
      cy.visit(trainium3Path(SLUG), dismissStarModal);
      ready();
      chartPoint(CHART, MXFP8_ACHIEVED, 20.503).trigger('mouseenter', { force: true });
      cy.get(TOOLTIP)
        .should('contain', '20.5 s')
        .and('contain', 'MXFP8 · Achieved · 1 chip · default profile')
        .and('contain', 'Throughput, achieved / allowed')
        .and('contain', '1,691.9 / 1,820.8 TFLOP/s')
        .and('contain', 'FLOP Utilization, achieved / allowed')
        .and('contain', '67.2% / 72.4%')
        .and('contain', 'Normalized FLOP Utilization, achieved / allowed')
        .and('contain', 'Throttle level')
        .and('contain', '184.5 / 255')
        .and('contain', 'Normalized FLOP Utilization across the eight NeuronCores')
        .and('contain', '67.2%–67.3%')
        .and('contain', 'Mean Throughput, 90 to 168 s, achieved / allowed')
        .and('contain', '1,727.2 / 1,860.7 TFLOP/s')
        .and('contain', 'Profiler probe at 168 s: power_3 99.1% · activity_1 0.9%.')
        // The throttle has long settled.
        .and('not.contain', 'still includes idle time');

      // The allowed line of the same run reads the same sample.
      chartPoint(CHART, MXFP8_ALLOWED, 20.503).trigger('mouseenter', { force: true });
      cy.get(TOOLTIP)
        .should('contain', 'MXFP8 · Allowed · 1 chip · default profile')
        .and('contain', '1,691.9 / 1,820.8 TFLOP/s');

      // The first sample of a run: the driver's level still includes idle time.
      chartPoint(CHART, MXFP8_ACHIEVED, 0.5).trigger('mouseenter', { force: true });
      cy.get(TOOLTIP)
        .should('contain', '0.5 s')
        .and('contain', 'the driver’s throttle level still includes idle time');

      // The mean follows the y axis: the article's 68.6% of the peak, allowed 73.9%.
      choose(METRIC, 'FLOP Utilization (%)');
      ready();
      chartPoint(CHART, MXFP8_ACHIEVED, 20.503).trigger('mouseenter', { force: true });
      cy.get(TOOLTIP)
        .should('contain', 'Mean FLOP Utilization, 90 to 168 s, achieved / allowed')
        .and('contain', '68.6% / 73.9%');

      // Under the clock-limited profile the two utilizations differ by the share of the clock.
      choose(PROFILE, 'Clock-limited');
      ready();
      chartPoints(CHART, series('mxfp8', CHIP, '2000mhz', 'achieved')).then(($points) => {
        const point = [...$points].find(
          (candidate) => (datum<Drawn>(candidate).row.time_s as number) > 60,
        )!;
        const { row } = datum<Drawn>(point);
        cy.wrap(point).trigger('mouseenter', { force: true });
        cy.get(TOOLTIP)
          .should('contain', 'MXFP8 · Achieved · 1 chip · clock-limited profile')
          .and(
            'contain',
            `${percent(row.utilization_ref_pct as number)} / ${percent(row.allowed_ref_pct as number)}`,
          )
          .and(
            'contain',
            `${percent(row.utilization_pct as number)} / ${percent(row.allowed_pct as number)}`,
          )
          .and('contain', 'Mean FLOP Utilization, 90 to 168 s, achieved / allowed')
          .and('contain', '70.5% / 76.1%');
        // Against the 2.4 GHz peak a value is five sixths of the one against the run's own clock.
        expect(row.utilization_ref_pct as number).to.be.closeTo(
          ((row.utilization_pct as number) * 2) / 2.4,
          1e-3,
        );
      });

      // 1 NeuronCore alone: no spread over NeuronCores, its own window and an activity-only probe.
      choose(PROFILE, 'Default');
      choose(METRIC, 'Throughput');
      choose(SCOPE, 'NeuronCore');
      chartPoint(CHART, series('mxfp8', CORE, '2400mhz', 'achieved'), 0.886).trigger('mouseenter', {
        force: true,
      });
      cy.get(TOOLTIP)
        .should('contain', 'MXFP8 · Achieved · 1 NeuronCore · default profile')
        .and('contain', '94.5%')
        .and('contain', '225 / 255')
        .and('contain', 'Mean Throughput, 3 to 48 s, achieved / allowed')
        .and('contain', '297.1 / 312.1 TFLOP/s')
        .and('contain', 'Profiler probe at 48 s: activity_0 98.8% · activity_1 1.2%.')
        .and('contain', 'the driver’s throttle level still includes idle time')
        .and('not.contain', 'across the eight NeuronCores')
        .and('not.contain', 'power_3');
    });

    it('hides one line of a precision from its legend entry', () => {
      cy.visit(trainium3Path(SLUG), dismissStarModal);
      ready();
      cy.get(`[data-testid="${CHART}-reset-filter"]`).should('be.disabled');

      visibleTicks('y').then((ticks) => {
        cy.get(legendLabel(MXFP8_ALLOWED)).click();
        chartPoints(CHART).should('have.length', 7 * 335);
        chartPoints(CHART, MXFP8_ALLOWED).should('have.length', 0);
        cy.get(line(MXFP8_ALLOWED)).should('not.exist');
        // Its achieved line stays.
        cy.get(line(MXFP8_ACHIEVED)).should('exist');
        chartPoints(CHART, MXFP8_ACHIEVED).should('have.length', 335);
        // The axis keeps its range, so the other lines do not move.
        visibleTicks('y').should('deep.eq', ticks);
      });
      cy.get(`[data-testid="${CHART}-reset-filter"]`).should('not.be.disabled').click();
      ready();
      cy.get(line(MXFP8_ALLOWED)).should('exist');
    });

    it('draws the eight lines on a phone and keeps the page inside the screen', () => {
      cy.viewport(390, 844);
      cy.visit(trainium3Path(SLUG), dismissStarModal);
      ready();
      cy.get(`#${CHART} path[data-line-key]`).should('have.length', 8);
      for (const selector of [PROFILE, METRIC, SCOPE])
        cy.get(`[data-testid="${selector}"]`).should('be.visible');
      // One profile at a time fits the screen: nothing scrolls sideways.
      cy.contains('Scroll sideways').should('not.exist');
      cy.get(`#${CHART} [data-testid="d3-chart-svg"]`).should(($svg) => {
        expect($svg[0].getBoundingClientRect().right).to.be.at.most(390);
      });
      cy.document().then((document) => {
        expect(document.documentElement.scrollWidth).to.be.at.most(390);
      });
    });

    it('draws the chart on /zh', () => {
      cy.visit(trainium3Path(SLUG, 'zh'), dismissStarModal);
      ready();
      cy.get('[data-testid="chart-legend"] li label').should('have.length', 8);
      cy.get(`#${CHART} path[data-line-key]`).should('have.length', 8);
      for (const selector of [PROFILE, METRIC, SCOPE])
        cy.get(`[data-testid="${selector}"]`).should('be.visible');
    });
  });
}
