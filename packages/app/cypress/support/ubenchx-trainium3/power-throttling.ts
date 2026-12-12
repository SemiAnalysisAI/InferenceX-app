import { powerRun } from '@/components/ubenchx/trainium3/power-throttling/result';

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
const SCOPE = 'trainium3-power-scope';
const API = `/api/v1/views/ubenchx?hardware=trainium3&test=${SLUG}`;
/** The lazily loaded timelines arrive after the page. */
const LOADED = { timeout: 30000 };

type Scope = 'eight-neuroncores' | 'one-neuroncore';
type Clock = '2400mhz' | '2000mhz';

const PRECISIONS = ['bf16', 'fp8-double-row', 'mxfp8', 'mxfp4'] as const;
const CLOCKS: Clock[] = ['2400mhz', '2000mhz'];
const run = (precision: string, scope: Scope, clock: Clock) => `${precision}_${scope}_${clock}`;
/** The drawn series of a scope: panel by panel, the four precisions in each. */
const keys = (scope: Scope) =>
  CLOCKS.flatMap((clock) => PRECISIONS.map((precision) => run(precision, scope, clock)));
/** A panel is as long as its runs are drawn, and the second starts 7% of that after the first. */
const SPAN: Record<Scope, number> = { 'eight-neuroncores': 168, 'one-neuroncore': 48 };
const offset = (scope: Scope, clock: Clock) => (clock === '2400mhz' ? 0 : SPAN[scope] * 1.07);

const MXFP8_CHIP = run('mxfp8', 'eight-neuroncores', '2400mhz');
const MXFP8_CHIP_LIMITED = run('mxfp8', 'eight-neuroncores', '2000mhz');
const LEGEND = ['BF16 (K=128)', 'FP8 double-row (K=256)', 'MXFP8 (K=512)', 'MXFP4 (K=512)'];

/** The labels of the article's figure for the whole chip, run by run. */
const ARTICLE_LABELS: Record<string, string> = {
  'bf16_eight-neuroncores_2400mhz': 'MFU 97.7% · allowed 99.2%',
  'fp8-double-row_eight-neuroncores_2400mhz': 'MFU 90.0% · allowed 91.4%',
  'mxfp8_eight-neuroncores_2400mhz': 'MFU 68.6% · allowed 73.9%',
  'mxfp4_eight-neuroncores_2400mhz': 'MFU 86.1% · allowed 87.5%',
  'bf16_eight-neuroncores_2000mhz': 'MFU 97.7%, allowed 99.2% of the 2.0 GHz rate · MFU 81.5%',
  'fp8-double-row_eight-neuroncores_2000mhz':
    'MFU 97.8%, allowed 99.2% of the 2.0 GHz rate · MFU 81.5%',
  'mxfp8_eight-neuroncores_2000mhz': 'MFU 84.5%, allowed 91.3% of the 2.0 GHz rate · MFU 70.5%',
  'mxfp4_eight-neuroncores_2000mhz': 'MFU 97.7%, allowed 99.2% of the 2.0 GHz rate · MFU 81.4%',
};

const percent = (value: number) => `${value.toFixed(1)}%`;
/** A run's label from its overview row in the result module, as the view prints it. */
const label = (key: string) => {
  const row = powerRun(key).row as Record<string, number>;
  const mfu = percent(row.utilization_ref_pct);
  return key.endsWith('2400mhz')
    ? `MFU ${mfu} · allowed ${percent(row.allowed_ref_pct)}`
    : `MFU ${percent(row.utilization_pct)}, allowed ${percent(row.allowed_pct)} of the 2.0 GHz rate · MFU ${mfu}`;
};

/** Waits for the graph of the whole chip: every drawn sample of its eight runs. */
const ready = () => cy.get(`#${CHART} circle.point`, LOADED).should('have.length', 8 * 335);
const datum = <T>(element: Element) => (element as unknown as { __data__: T }).__data__;
const endLabel = (key: string) => `#${CHART} g.trn3-end-label[data-end-label="${key}"]`;
const band = (key: string) => `#${CHART} g.trn3-band[data-band="${key}"]`;
const line = (key: string) => `#${CHART} path[data-line-key="${key}"]`;
const visibleTicks = (axis: 'x' | 'y') =>
  cy
    .get(`#${CHART} .${axis}-axis .tick text`)
    .then(($ticks) =>
      [...$ticks]
        .filter((tick) => tick.getAttribute('visibility') !== 'hidden')
        .map((tick) => tick.textContent),
    );
/** Picks a scope by the exact text of its option: "NeuronCore" is also part of the other one. */
function chooseScope(option: string) {
  cy.get(`[data-testid="${SCOPE}"]`).click();
  cy.get('[role="option"]')
    .filter((_, element) => element.textContent?.trim() === option)
    .click();
  cy.get(`[data-testid="${SCOPE}"]`).should('have.text', option);
}

interface ApiRow {
  time_s: number;
  utilization_ref_pct: number;
  allowed_ref_pct: number;
  probe_active: boolean;
  partial_interval: boolean;
}
interface ApiChart {
  id: string;
  metrics: { key: string }[];
  series: { key: string; rows: ApiRow[] }[];
}
interface Drawn {
  x: number;
  y: number;
  bandTo: number;
  row: Record<string, number | boolean>;
}

/**
 * Every drawn point is a row of the API's `timeline` chart: the rows before the profiler probe,
 * without the partial first sample of a one-NeuronCore run. The line is the utilization and the
 * band's edge the allowed rate, both against the 2.4 GHz peak, at the row's time in its panel.
 */
function expectApiParity(scope: Scope) {
  cy.request(API).then(({ body }) => {
    expect(body.params).to.deep.eq({ hardware: 'trainium3', test: SLUG });
    const charts = body.charts as ApiChart[];
    expect(charts.map((entry) => entry.id)).to.deep.eq(['overview', 'timeline']);
    const timeline = charts[1];
    const metrics = timeline.metrics.map((entry) => entry.key);
    expect(metrics).to.include('utilization_ref_pct');
    expect(metrics).to.include('allowed_ref_pct');
    expect(timeline.series).to.have.length(16);
    for (const key of keys(scope)) {
      const rows = timeline.series
        .find((entry) => entry.key === key)!
        .rows.filter((row) => !row.probe_active && !row.partial_interval);
      const start = offset(scope, key.endsWith('2400mhz') ? '2400mhz' : '2000mhz');
      chartPoints(CHART, key).should(($points) => {
        const drawn = [...$points]
          .map((point) => datum<Drawn>(point))
          .toSorted((a, b) => a.x - b.x);
        expect(drawn).to.have.length(rows.length);
        for (const [index, point] of drawn.entries()) {
          expect(point.x).to.be.closeTo(start + rows[index].time_s, 1e-9);
          expect(point.y).to.be.closeTo(rows[index].utilization_ref_pct, 1e-9);
          expect(point.bandTo).to.be.closeTo(rows[index].allowed_ref_pct, 1e-9);
        }
      });
    }
  });
}

/** Every run has its line, its band in the line's colour, and its label. */
function expectRuns(scope: Scope, labels: (key: string) => string) {
  cy.get(`#${CHART} g.trn3-band`).should('have.length', 8);
  cy.get(`#${CHART} g.trn3-end-label`).should('have.length', 8);
  for (const key of keys(scope)) {
    cy.get(line(key))
      .should('have.attr', 'stroke-dasharray', 'none')
      .invoke('attr', 'stroke')
      .then((stroke) => {
        cy.get(`${band(key)} path.trn3-band-fill`)
          .should('have.attr', 'fill', stroke)
          .and('have.attr', 'd')
          .and('match', /^M/u);
        cy.get(`${band(key)} path.trn3-band-edge`).should('have.attr', 'stroke', stroke);
        cy.get(`${endLabel(key)} line`).should('have.attr', 'stroke', stroke);
      });
    cy.get(`${endLabel(key)} text`).should('have.text', labels(key));
  }
}

/** The labels of one panel end at one place, do not run into each other and stay in the plot. */
function expectLabelsApart(scope: Scope) {
  cy.get(`#${CHART} g.trn3-end-label`).should(($labels) => {
    // The y axis line spans the plot from its upper to its lower edge.
    const plot = Cypress.$(`#${CHART} .y-axis path.domain`)[0].getBoundingClientRect();
    for (const clock of CLOCKS) {
      const boxes = [...$labels]
        .filter((element) => element.dataset.endLabel!.endsWith(`${scope}_${clock}`))
        .map((element) => element.querySelector('text')!.getBoundingClientRect())
        .toSorted((a, b) => a.top - b.top);
      expect(boxes).to.have.length(4);
      expect(boxes[0].top).to.be.at.least(plot.top - 1);
      expect(boxes.at(-1)!.bottom).to.be.at.most(plot.bottom);
      for (let index = 1; index < boxes.length; index++) {
        expect(boxes[index].top).to.be.at.least(boxes[index - 1].bottom - 2);
        expect(boxes[index].right).to.be.closeTo(boxes[0].right, 1);
      }
    }
  });
}

export function powerThrottlingTests() {
  describe('Trainium3 power throttling', () => {
    it('draws the article’s figure for the whole chip: both profiles side by side, as the read-only API serves it', () => {
      cy.visit(trainium3Path(SLUG), dismissStarModal);
      cy.get('meta[name="robots"]').should('have.attr', 'content').and('contain', 'noindex');
      cy.get('link[rel="alternate"][hreflang="zh-CN"]')
        .invoke('attr', 'href')
        .should('include', `/zh/ubx/trainium3/${SLUG}`);
      cy.get('[data-testid="ubenchx-test-select"]').should('contain', 'Power Throttling');

      // One graph with one selector, the scope: both profiles and both quantities are on it.
      cy.get(`[data-testid="${SCOPE}"]`).should('have.text', 'Chip (8× NeuronCores)');
      for (const removed of ['metric', 'clock', 'view', 'scale', 'precision'])
        cy.get(`[data-testid="trainium3-power-${removed}"]`).should('not.exist');
      ready();
      cy.contains('h2', 'Full-chip matmul utilization (MFU) over time: 8 NeuronCores at once')
        .should('be.visible')
        .and('contain', 'trn3n.48xlarge, Trainium3 silicon revision v2')
        .and('contain', 'M = 128, N = 512, LNC=1')
        .and('contain', '2026-11-24')
        .and('contain', 'labels: means from 90 s on');

      // Two titled panels on one pair of axes, with a rule between them.
      cy.get(`#${CHART} g.trn3-panel text`).should(($titles) => {
        expect([...$titles].map((title) => title.textContent)).to.deep.eq([
          'Default profile: 2.4 GHz Tensor Engine',
          'Clock-limited profile: 2.0 GHz Tensor Engine',
        ]);
        const [first, second] = [...$titles].map((title) => title.getBoundingClientRect());
        expect(second.left).to.be.greaterThan(first.right);
      });
      cy.get(`#${CHART} g.trn3-panel[data-panel="2400mhz"] line`).should(
        'have.attr',
        'visibility',
        'hidden',
      );
      cy.get(`#${CHART} g.trn3-panel[data-panel="2000mhz"] line`).should(
        'have.attr',
        'visibility',
        'visible',
      );
      cy.contains(`#${CHART} text`, '% of the Tensor Engine peak at 2.4 GHz').should('exist');
      cy.contains(`#${CHART} text`, 'Seconds since all 8 NeuronCores started').should('exist');
      // The y axis starts at 55, as the published figure's, and each panel counts its own seconds.
      visibleTicks('y').should('deep.eq', ['60', '70', '80', '90', '100']);
      const seconds = ['0', '20', '40', '60', '80', '100', '120', '140', '160'];
      visibleTicks('x').should('deep.eq', [...seconds, ...seconds]);

      // One legend entry per precision, under the scope's heading, and a key for the marks. An
      // entry carries no value.
      expectLegendSections([['1 chip', LEGEND]]);
      cy.get('[data-testid="trainium3-power-key"]')
        .should('contain', 'Line: MFU, the TFLOP/s over the peak at 2.4 GHz')
        .and('contain', 'Band: up to the rate the chip allows');

      // Each run: a line, a band up to the allowed rate, and the label of the published figure,
      // which is the run's overview value in the result module.
      expectRuns('eight-neuroncores', (key) => ARTICLE_LABELS[key]);
      for (const key of keys('eight-neuroncores')) expect(label(key)).to.eq(ARTICLE_LABELS[key]);
      expectLabelsApart('eight-neuroncores');

      // 335 sweeps of each run before its probe at 168 s.
      chartPoints(CHART, MXFP8_CHIP).should('have.length', 335);
      chartPoints(CHART, MXFP8_CHIP_LIMITED).should('have.length', 335);
      expectApiParity('eight-neuroncores');
      // Sampled every 0.5 s, so a point is an unpainted hover target and the line alone is drawn.
      chartPoints(CHART, MXFP8_CHIP).each(($point) => {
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

    it('switches the scope to 1 NeuronCore alone, which the chip does not throttle', () => {
      cy.visit(trainium3Path(SLUG), dismissStarModal);
      ready();
      cy.get(`[data-testid="${SCOPE}"]`).click();
      cy.get('[role="listbox"] [role="option"]').should(($options) => {
        expect([...$options].map((option) => option.textContent?.trim())).to.deep.eq([
          'Chip (8× NeuronCores)',
          'NeuronCore',
        ]);
      });
      cy.get('body').type('{esc}');

      chooseScope('NeuronCore');
      cy.contains('h2', 'Matmul utilization (MFU) over time: 1 NeuronCore alone')
        .should('be.visible')
        .and('contain', 'labels: means from 3 s on');
      // Eight runs of 95 samples up to the probe at 48 s, less one where a run is short.
      chartPoints(CHART).should('have.length', 8 * 95 - 1);
      expectLegendSections([['1 NeuronCore', LEGEND]]);
      cy.contains(`#${CHART} text`, 'Seconds since the NeuronCore started').should('exist');
      const seconds = ['0', '10', '20', '30', '40'];
      visibleTicks('x').should('deep.eq', [...seconds, ...seconds]);
      expectRuns('one-neuroncore', label);
      expectLabelsApart('one-neuroncore');
      // Every run is allowed its full rate: 253 of 255.
      for (const key of keys('one-neuroncore')) expect(label(key)).to.contain('allowed 99.2%');
      cy.get(`${endLabel('mxfp8_one-neuroncore_2400mhz')} text`).should(
        'have.text',
        'MFU 94.4% · allowed 99.2%',
      );
      expectApiParity('one-neuroncore');

      chooseScope('Chip (8× NeuronCores)');
      ready();
      expectLegendSections([['1 chip', LEGEND]]);
    });

    it('gives a sample’s values on both scales, the run’s mean and the probe’s sources in a tooltip', () => {
      cy.visit(trainium3Path(SLUG), dismissStarModal);
      ready();
      chartPoint(CHART, MXFP8_CHIP, 20.503).trigger('mouseenter', { force: true });
      cy.get(TOOLTIP)
        .should('contain', '20.5 s')
        .and('contain', 'MXFP8 · 1 chip · Default profile: 2.4 GHz Tensor Engine')
        .and('contain', 'MFU (of the 2.4 GHz peak)')
        .and('contain', '67.2%')
        .and('contain', 'Allowed rate (of the 2.4 GHz peak)')
        .and('contain', '72.4%')
        .and('contain', 'Throttle level')
        .and('contain', '184.5 / 255')
        .and('contain', 'MFU across the eight NeuronCores (of the 2.4 GHz rate)')
        .and('contain', '67.2%–67.3%')
        .and('contain', 'Throughput per NeuronCore')
        .and('contain', '211.5 TFLOP/s')
        .and('contain', 'Mean MFU, 90 to 168 s')
        .and('contain', '68.6%')
        .and('contain', 'Profiler probe at 168 s: power_3 99.1% · activity_1 0.9%.')
        // At the reference clock there is one scale, and the throttle has long settled.
        .and('not.contain', 'of the 2.0 GHz rate')
        .and('not.contain', 'still includes idle time');

      // A run at 2.0 GHz also reads against its own clock's rate.
      chartPoints(CHART, MXFP8_CHIP_LIMITED).then(($points) => {
        const point = [...$points].find(
          (candidate) => (datum<Drawn>(candidate).row.time_s as number) > 60,
        )!;
        const { row } = datum<Drawn>(point);
        cy.wrap(point).trigger('mouseenter', { force: true });
        cy.get(TOOLTIP)
          .should('contain', 'MXFP8 · 1 chip · Clock-limited profile: 2.0 GHz Tensor Engine')
          .and('contain', percent(row.utilization_ref_pct as number))
          .and('contain', percent(row.allowed_ref_pct as number))
          .and('contain', 'MFU, of the 2.0 GHz rate')
          .and('contain', percent(row.utilization_pct as number))
          .and('contain', 'Allowed, of the 2.0 GHz rate')
          .and('contain', percent(row.allowed_pct as number))
          .and('contain', 'MFU across the eight NeuronCores (of the 2.0 GHz rate)')
          .and('contain', 'Mean MFU, 90 to 168 s')
          .and('contain', '70.5%');
        // On the axis' scale the value is five sixths of the one against the run's own clock.
        expect(row.utilization_ref_pct as number).to.be.closeTo(
          ((row.utilization_pct as number) * 2) / 2.4,
          1e-3,
        );
      });

      // The first sample of a run: the driver's level still includes idle time.
      chartPoint(CHART, MXFP8_CHIP, 0.5).trigger('mouseenter', { force: true });
      cy.get(TOOLTIP)
        .should('contain', '0.5 s')
        .and('contain', 'the driver’s throttle level still includes idle time');

      // 1 NeuronCore alone: no spread over NeuronCores, its own window and an activity-only probe.
      chooseScope('NeuronCore');
      chartPoint(CHART, 'mxfp8_one-neuroncore_2400mhz', 0.886).trigger('mouseenter', {
        force: true,
      });
      cy.get(TOOLTIP)
        .should('contain', 'MXFP8 · 1 NeuronCore · Default profile: 2.4 GHz Tensor Engine')
        .and('contain', '94.5%')
        .and('contain', '225 / 255')
        .and('contain', 'Mean MFU, 3 to 48 s')
        .and('contain', '94.4%')
        .and('contain', 'Profiler probe at 48 s: activity_0 98.8% · activity_1 1.2%.')
        .and('contain', 'the driver’s throttle level still includes idle time')
        .and('not.contain', 'across the eight NeuronCores')
        .and('not.contain', 'power_3');
    });

    it('hides a precision in both panels from its one legend entry', () => {
      cy.visit(trainium3Path(SLUG), dismissStarModal);
      ready();
      cy.get(`[data-testid="${CHART}-reset-filter"]`).should('be.disabled');
      cy.get('[data-testid="chart-legend"] [data-testid="legend-line-swatch"]').should(
        'have.length',
        4,
      );

      cy.get(legendLabel('mxfp8')).click();
      chartPoints(CHART).should('have.length', 6 * 335);
      for (const key of [MXFP8_CHIP, MXFP8_CHIP_LIMITED]) {
        chartPoints(CHART, key).should('have.length', 0);
        cy.get(line(key)).should('not.exist');
        cy.get(band(key)).should('not.exist');
        cy.get(endLabel(key)).should('not.exist');
      }
      cy.get(`#${CHART} g.trn3-band`).should('have.length', 6);
      cy.get(`#${CHART} g.trn3-end-label`).should('have.length', 6);
      // The axis keeps its range, so the other runs do not move.
      visibleTicks('y').should('deep.eq', ['60', '70', '80', '90', '100']);
      cy.get(`[data-testid="${CHART}-reset-filter"]`).should('not.be.disabled').click();
      ready();
      cy.get(`#${CHART} g.trn3-band`).should('have.length', 8);
      cy.get(endLabel(MXFP8_CHIP)).should('exist');
    });

    it('scrolls the two panels sideways on a phone and keeps the page inside the screen', () => {
      cy.viewport(390, 844);
      cy.visit(trainium3Path(SLUG), dismissStarModal);
      ready();
      cy.contains('Scroll sideways to see both profiles').should('be.visible');
      cy.get(`#${CHART} [data-chart-scroll]`).should(($scroller) => {
        expect($scroller[0].scrollWidth).to.be.greaterThan($scroller[0].clientWidth);
        expect($scroller[0].getBoundingClientRect().right).to.be.at.most(390);
      });
      // A sideways swipe that starts on the drawing pans the scroller.
      cy.get(`#${CHART} [data-testid="d3-chart-svg"]`).should(
        'have.css',
        'touch-action',
        'pan-x pan-y',
      );
      cy.get(`#${CHART} g.trn3-panel text`).should('have.length', 2);
      cy.document().then((document) => {
        expect(document.documentElement.scrollWidth).to.be.at.most(390);
      });
    });

    it('scrolls wherever the chart has less room than the plot needs, and only there', () => {
      // Wider than a phone, and still narrower than the two panels need.
      cy.viewport(768, 900);
      cy.visit(trainium3Path(SLUG), dismissStarModal);
      ready();
      cy.get(`[data-testid="${CHART}-room"]`).should(($room) => {
        expect($room.attr('data-scrolls')).to.eq('true');
        expect($room[0].getBoundingClientRect().width).to.be.lessThan(720);
      });
      cy.contains('Scroll sideways to see both profiles').should('be.visible');
      cy.get(`#${CHART} [data-chart-scroll]`).should(($scroller) => {
        expect($scroller.attr('role')).to.eq('region');
        expect($scroller[0].scrollWidth).to.be.greaterThan($scroller[0].clientWidth);
        expect($scroller[0].getBoundingClientRect().right).to.be.at.most(768);
      });
      cy.get(`#${CHART} [data-testid="d3-chart-svg"]`).should(
        'have.css',
        'touch-action',
        'pan-x pan-y',
      );
      cy.document().then((document) => {
        expect(document.documentElement.scrollWidth).to.be.at.most(768);
      });

      // With room for the plot there is no scroller, and the plot is as wide as its chart.
      cy.viewport(1280, 900);
      cy.get(`[data-testid="${CHART}-room"]`).should(($room) => {
        expect($room.attr('data-scrolls')).to.eq('false');
        expect($room[0].getBoundingClientRect().width).to.be.at.least(720);
      });
      cy.contains('Scroll sideways to see both profiles').should('not.exist');
      cy.get(`#${CHART} [data-chart-scroll]`).should(($scroller) => {
        expect($scroller.attr('role')).to.eq(undefined);
        expect($scroller[0].scrollWidth).to.be.at.most($scroller[0].clientWidth);
      });
      cy.get(`#${CHART} [data-testid="d3-chart-svg"]`).should('have.css', 'touch-action', 'pan-y');
      cy.document().then((document) => {
        expect(document.documentElement.scrollWidth).to.be.at.most(1280);
      });
    });

    it('draws the chart on /zh', () => {
      cy.visit(trainium3Path(SLUG, 'zh'), dismissStarModal);
      ready();
      cy.get('[data-testid="chart-legend"] li label').should('have.length', 4);
      cy.get(`#${CHART} g.trn3-end-label`).should('have.length', 8);
      cy.get(`[data-testid="${SCOPE}"]`).should('be.visible');
    });
  });
}
