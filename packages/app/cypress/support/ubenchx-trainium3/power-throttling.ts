import { expectObservedChartWidth } from '../chart-width';
import {
  chartPoint,
  chartPoints,
  dismissStarModal,
  emulateReducedMotion,
  expectLegendSections,
  hideLegendSeries,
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
/** The columns of the API's `timeline` rows that each y axis plots: the line, and the band's top. */
const COLUMNS: Record<Metric, Record<Line, string>> = {
  throughput: { achieved: 'tflops', allowed: 'allowed_tflops' },
  'flop-utilization': { achieved: 'utilization_ref_pct', allowed: 'allowed_ref_pct' },
  'normalized-flop-utilization': { achieved: 'utilization_pct', allowed: 'allowed_pct' },
};
/** The API's series of a run. */
const run = (precision: string, scope: Scope, clock: Clock) => `${precision}_${scope}_${clock}`;
/** A precision's series on the graph: the same under both profiles. */
const drawnKey = (precision: string, scope: Scope) => `${precision}_${scope}`;

const CHIP: Scope = 'eight-neuroncores';
const CORE: Scope = 'one-neuroncore';
const MXFP8 = drawnKey('mxfp8', CHIP);
/** The plot of the chart, which reports the motion of its series. */
const MOTION = `#${CHART} g[data-trn3-motion]`;
const LEGEND = ['BF16 (K=128)', 'FP8 double-row (K=256)', 'MXFP8 (K=512)', 'MXFP4 (K=512)'];
/** One entry per precision, under the scope's heading. */
const CHIP_LEGEND = [['1 chip', LEGEND]] as const;
const CORE_LEGEND = [['1 NeuronCore', LEGEND]] as const;
const CHIP_SECONDS = ['0', '20', '40', '60', '80', '100', '120', '140', '160'];

const percent = (value: number) => `${value.toFixed(1)}%`;

/** Waits for the graph of the whole chip: every drawn sample of its four runs. */
const ready = () => cy.get(`#${CHART} circle.point`, LOADED).should('have.length', 4 * 335);
const datum = <T>(element: Element) => (element as unknown as { __data__: T }).__data__;
const line = (key: string) => `#${CHART} path[data-line-key="${key}"]`;
const band = (key: string) => `#${CHART} g.trn3-band[data-band="${key}"]`;
const visibleTicks = (axis: 'x' | 'y') =>
  cy
    .get(`#${CHART} .${axis}-axis .tick text`)
    .then(($ticks) =>
      [...$ticks]
        .filter((tick) => tick.getAttribute('visibility') !== 'hidden')
        .map((tick) => tick.textContent),
    );
/** The path a drawn mark has now. */
const d = (selector: string) => Cypress.$(selector).attr('d')!;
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
  bandTo: number;
  row: ApiRow;
}

/**
 * Every drawn point is a row of the API's `timeline` chart: the rows before the profiler probe,
 * without the partial first sample of a one-NeuronCore run. The line is what the run achieved and
 * the top of its band what the chip allowed: two columns of those rows, at the row's time.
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
      chartPoints(CHART, drawnKey(precision, scope)).should(($points) => {
        const drawn = [...$points]
          .map((point) => datum<Drawn>(point))
          .toSorted((a, b) => a.x - b.x);
        expect(drawn).to.have.length(rows.length);
        for (const [index, point] of drawn.entries()) {
          expect(point.x).to.be.closeTo(rows[index].time_s as number, 1e-9);
          expect(point.y).to.be.closeTo(rows[index][COLUMNS[metric].achieved] as number, 1e-9);
          expect(point.bandTo).to.be.closeTo(rows[index][COLUMNS[metric].allowed] as number, 1e-9);
        }
      });
    }
  });
}

/** Every precision has a solid line and, in the line's colour, a band above it. */
function expectRuns(scope: Scope) {
  cy.get(`#${CHART} path[data-line-key]`).should('have.length', 4);
  cy.get(`#${CHART} g.trn3-band`).should('have.length', 4);
  const strokes: string[] = [];
  for (const precision of PRECISIONS) {
    const key = drawnKey(precision, scope);
    cy.get(line(key))
      .should('have.attr', 'stroke-dasharray', 'none')
      .invoke('attr', 'stroke')
      .then((stroke) => {
        strokes.push(stroke!);
        cy.get(`${band(key)} path.trn3-band-fill`)
          .should('have.attr', 'fill', stroke)
          .and('have.attr', 'd')
          .and('match', /^M/u);
        cy.get(`${band(key)} path.trn3-band-edge`).should('have.attr', 'stroke', stroke);
      });
  }
  cy.then(() => expect(new Set(strokes).size, 'one colour per precision').to.eq(4));
}

export function powerThrottlingAxisTests() {
  describe('Trainium3 power throttling', () => {
    // One case lifts the browser's reduced-motion setting; no later case may inherit that.
    afterEach(() => {
      if (Cypress.browser.family === 'chromium') emulateReducedMotion('');
    });

    it('draws the whole chip under the default profile: each precision a line with a band up to what the chip allowed, as the read-only API serves it', () => {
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

      // One profile on one pair of axes: no panels and no direct labels.
      for (const removed of ['g.trn3-panel', 'g.trn3-end-label'])
        cy.get(`#${CHART} ${removed}`).should('not.exist');
      cy.contains(`#${CHART} text`, 'Throughput (TFLOP/s)').should('exist');
      cy.contains(`#${CHART} text`, 'Seconds since all 8 NeuronCores started').should('exist');
      visibleTicks('x').should('deep.eq', CHIP_SECONDS);
      visibleTicks('y').should('deep.eq', ['0', '500', '1000', '1500', '2000', '2500']);

      // One legend entry per precision under the scope's heading, and a key for the marks: the
      // allowed rate is the shaded region, not an entry. An entry carries no value.
      expectLegendSections(CHIP_LEGEND);
      cy.get('[data-testid="chart-legend"] [data-testid="legend-line-swatch"]').should(
        'have.length',
        4,
      );
      cy.get('[data-testid="chart-legend"] li label').should('have.length', 4);
      cy.get('[data-testid="trainium3-power-key"]')
        .should('contain', 'Line: achieved')
        .and('contain', 'Shaded: up to what the chip allows');
      expectRuns(CHIP);

      // 335 sweeps of each run before its probe at 168 s.
      chartPoints(CHART, MXFP8).should('have.length', 335);
      expectApiParity(CHIP, '2400mhz', 'throughput');
      // Sampled every 0.5 s, so a point is an unpainted hover target and the line alone is drawn.
      chartPoints(CHART, MXFP8).each(($point) => {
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
      expectLegendSections(CHIP_LEGEND);
      expectRuns(CHIP);
      // A precision is the same series under both profiles: its points are now the other run's.
      chartPoints(CHART, MXFP8).should('have.length', 335);
      expectApiParity(CHIP, '2000mhz', 'throughput');
      // CI's Chrome asks for reduced motion, so nothing moved on the way. Its Firefox does not.
      cy.window().then((win) => {
        const { matches } = win.matchMedia('(prefers-reduced-motion: reduce)');
        cy.get(MOTION).should('have.attr', 'data-trn3-motion-runs', matches ? '0' : '1');
      });

      choose(PROFILE, 'Default');
      ready();
      chartPoints(CHART, MXFP8).should('have.length', 335);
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
      expectRuns(CHIP);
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
      expectLegendSections(CHIP_LEGEND);
    });
  });
}

export function powerThrottlingDetailTests() {
  describe('Trainium3 power throttling', () => {
    // One case lifts the browser's reduced-motion setting; no later case may inherit that.
    afterEach(() => {
      if (Cypress.browser.family === 'chromium') emulateReducedMotion('');
    });

    it('switches the scope to 1 NeuronCore alone, which the chip does not throttle', () => {
      cy.visit(trainium3Path(SLUG), dismissStarModal);
      ready();
      choose(SCOPE, 'NeuronCore');
      cy.contains('h2', 'Matmul throughput over time')
        .should('be.visible')
        .and('contain', '1 NeuronCore alone');
      // Four runs of 95 samples up to the probe at 48 s, less one where a run is short.
      chartPoints(CHART).should('have.length', 4 * 95 - 1);
      expectLegendSections(CORE_LEGEND);
      cy.contains(`#${CHART} text`, 'Seconds since the NeuronCore started').should('exist');
      visibleTicks('x').should('deep.eq', ['0', '10', '20', '30', '40']);
      expectRuns(CORE);
      expectApiParity(CORE, '2400mhz', 'throughput');

      // Every precision is allowed its full rate, 253 of 255: on the normalized axis the four
      // bands end at one height, 99.2%.
      choose(METRIC, 'Normalized FLOP Utilization (%)');
      chartPoints(CHART).should('have.length', 4 * 95 - 1);
      visibleTicks('y').should('deep.eq', ['85', '90', '95', '100']);
      for (const precision of PRECISIONS)
        chartPoints(CHART, drawnKey(precision, CORE)).should(($points) => {
          const settled = [...$points]
            .map((point) => datum<Drawn>(point))
            .filter((point) => point.x >= 3);
          expect(settled.length).to.be.greaterThan(80);
          for (const point of settled) expect(percent(point.bandTo)).to.eq('99.2%');
        });
      expectApiParity(CORE, '2400mhz', 'normalized-flop-utilization');

      choose(SCOPE, 'Chip (8× NeuronCores)');
      ready();
      expectLegendSections(CHIP_LEGEND);
    });

    it('gives a sample’s achieved and allowed values on all three y axes, the means and the probe’s sources in a tooltip', () => {
      cy.visit(trainium3Path(SLUG), dismissStarModal);
      ready();
      chartPoint(CHART, MXFP8, 20.503).trigger('mouseenter', { force: true });
      cy.get(TOOLTIP)
        .should('contain', '20.5 s')
        .and('contain', 'MXFP8 · 1 chip · default profile')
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

      // The first sample of a run: the driver's level still includes idle time.
      chartPoint(CHART, MXFP8, 0.5).trigger('mouseenter', { force: true });
      cy.get(TOOLTIP)
        .should('contain', '0.5 s')
        .and('contain', 'the driver’s throttle level still includes idle time');

      // The mean follows the y axis: the article's 68.6% of the peak, allowed 73.9%.
      choose(METRIC, 'FLOP Utilization (%)');
      ready();
      chartPoint(CHART, MXFP8, 20.503).trigger('mouseenter', { force: true });
      cy.get(TOOLTIP)
        .should('contain', 'Mean FLOP Utilization, 90 to 168 s, achieved / allowed')
        .and('contain', '68.6% / 73.9%');

      // Under the clock-limited profile the two utilizations differ by the share of the clock.
      choose(PROFILE, 'Clock-limited');
      ready();
      chartPoints(CHART, MXFP8).then(($points) => {
        const point = [...$points].find(
          (candidate) => (datum<Drawn>(candidate).row.time_s as number) > 60,
        )!;
        const { row } = datum<Drawn>(point);
        cy.wrap(point).trigger('mouseenter', { force: true });
        cy.get(TOOLTIP)
          .should('contain', 'MXFP8 · 1 chip · clock-limited profile')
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
      chartPoint(CHART, drawnKey('mxfp8', CORE), 0.886).trigger('mouseenter', {
        force: true,
      });
      cy.get(TOOLTIP)
        .should('contain', 'MXFP8 · 1 NeuronCore · default profile')
        .and('contain', '94.5%')
        .and('contain', '225 / 255')
        .and('contain', 'Mean Throughput, 3 to 48 s, achieved / allowed')
        .and('contain', '297.1 / 312.1 TFLOP/s')
        .and('contain', 'Profiler probe at 48 s: activity_0 98.8% · activity_1 1.2%.')
        .and('contain', 'the driver’s throttle level still includes idle time')
        .and('not.contain', 'across the eight NeuronCores')
        .and('not.contain', 'power_3');
    });

    it('moves the lines and bands to the other profile’s values, and not for a reader who asks for reduced motion', () => {
      // Chromium only: the DevTools protocol lifts the reduced-motion setting of the test browser.
      if (Cypress.browser.family !== 'chromium') return;
      const paths = () =>
        cy
          .get(MOTION)
          .should('have.attr', 'data-trn3-motion', 'idle')
          .then(() => [d(line(MXFP8)), d(`${band(MXFP8)} path.trn3-band-fill`)]);
      emulateReducedMotion('no-preference');
      cy.visit(trainium3Path(SLUG), dismissStarModal);
      ready();
      expectObservedChartWidth(CHART);
      cy.get(MOTION).should('have.attr', 'data-trn3-motion-runs', '0');
      paths().then((defaultPaths) => {
        // The switch starts one motion of the drawn series; at rest they are the other profile's.
        choose(PROFILE, 'Clock-limited');
        cy.get(MOTION).should('have.attr', 'data-trn3-motion-runs', '1');
        paths().then((limitedPaths) => {
          expect(limitedPaths[0]).to.not.eq(defaultPaths[0]);
          expect(limitedPaths[1]).to.not.eq(defaultPaths[1]);
          expectApiParity(CHIP, '2000mhz', 'throughput');

          // Back again: the motion ends on the paths of the first draw.
          choose(PROFILE, 'Default');
          cy.get(MOTION).should('have.attr', 'data-trn3-motion-runs', '2');
          paths().should('deep.eq', defaultPaths);

          // With reduced motion the same switch draws the same paths at once.
          emulateReducedMotion('reduce');
          choose(PROFILE, 'Clock-limited');
          cy.contains('h2', 'Matmul throughput over time').should(
            'contain',
            'Clock-limited profile',
          );
          cy.get(MOTION).should('have.attr', 'data-trn3-motion-runs', '2');
          paths().should('deep.eq', limitedPaths);
        });
      });
      // Another y axis or scope is another chart: nothing moves between two units.
      choose(METRIC, 'FLOP Utilization (%)');
      ready();
      cy.get(MOTION).should('have.attr', 'data-trn3-motion-runs', '0');
    });

    it('hides a precision, its line and its band, from its legend entry', () => {
      cy.visit(trainium3Path(SLUG), dismissStarModal);
      ready();
      cy.get(`[data-testid="${CHART}-reset-filter"]`).should('be.disabled');

      visibleTicks('y').then((ticks) => {
        hideLegendSeries(MXFP8);
        chartPoints(CHART).should('have.length', 3 * 335);
        chartPoints(CHART, MXFP8).should('have.length', 0);
        cy.get(line(MXFP8)).should('not.exist');
        cy.get(band(MXFP8)).should('not.exist');
        cy.get(`#${CHART} g.trn3-band`).should('have.length', 3);
        // The axis keeps its range, so the other runs do not move.
        visibleTicks('y').should('deep.eq', ticks);
      });
      // A hidden precision stays hidden under the other profile.
      choose(PROFILE, 'Clock-limited');
      chartPoints(CHART).should('have.length', 3 * 335);
      cy.get(line(MXFP8)).should('not.exist');
      cy.get(band(MXFP8)).should('not.exist');
      choose(PROFILE, 'Default');
      chartPoints(CHART).should('have.length', 3 * 335);
      cy.get(`[data-testid="${CHART}-reset-filter"]`).should('not.be.disabled').click();
      ready();
      cy.get(line(MXFP8)).should('exist');
      cy.get(band(MXFP8)).should('exist');
    });

    it('draws the four runs on a phone and keeps the page inside the screen', () => {
      cy.viewport(390, 844);
      cy.visit(trainium3Path(SLUG), dismissStarModal);
      ready();
      cy.get(`#${CHART} path[data-line-key]`).should('have.length', 4);
      cy.get(`#${CHART} g.trn3-band`).should('have.length', 4);
      cy.get('[data-testid="ubenchx-chart-controls"]').focus();
      cy.press(Cypress.Keyboard.Keys.SPACE);
      cy.get('[data-testid="ubenchx-chart-controls"]').should('have.attr', 'aria-expanded', 'true');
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
      cy.get('[data-testid="chart-legend"] li label').should('have.length', 4);
      cy.get(`#${CHART} path[data-line-key]`).should('have.length', 4);
      cy.get(`#${CHART} g.trn3-band`).should('have.length', 4);
      for (const selector of [PROFILE, METRIC, SCOPE])
        cy.get(`[data-testid="${selector}"]`).should('be.visible');
    });
  });
}
