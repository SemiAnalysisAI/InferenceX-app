import { PSUM_SBUF_BANDWIDTH_RESULT } from '@/components/ubenchx/trainium3/psum-sbuf-bandwidth/result';

import {
  chartPoint,
  chartPoints,
  chooseOption,
  dismissStarModal,
  legendLabel,
  trainium3Path,
} from './common';

const SLUG = 'psum-sbuf-bandwidth';
const CHART = 'trainium3-psum-sbuf-bandwidth';
const TOOLTIP = `[data-chart-tooltip="${CHART}"]`;
const METRIC = 'trainium3-psum-metric';
const API = `/api/v1/views/ubenchx?hardware=trainium3&test=${SLUG}`;
const KIB = 1024;
const MIB = 1024 ** 2;

type Metric = 'bytes_per_cycle' | 'mbu_pct' | 'copy_time_cycles';

const SCALAR_ALONE = 'each-engine-alone/scalar';
const SCALAR_BOTH = 'both-engines/scalar';
const VECTOR_ALONE = 'each-engine-alone/vector';
const VECTOR_BOTH = 'both-engines/vector';
const COMBINED = 'both-engines-combined/combined';
const PER_ENGINE = [SCALAR_ALONE, SCALAR_BOTH, VECTOR_ALONE, VECTOR_BOTH];
const LEGEND = [
  'ScalarE (alone)',
  'ScalarE (both at once)',
  'VectorE (alone)',
  'VectorE (both at once)',
  'ScalarE + VectorE (both at once)',
];

/** One value of the result module, by drawn series key (`<chart>/<series>`) and copy size. */
const cell = (key: string, bytes: number, column: string) => {
  const [chart, series] = key.split('/');
  return PSUM_SBUF_BANDWIDTH_RESULT.charts
    .find((candidate) => candidate.id === chart)!
    .series.find((entry) => entry.key === series)!
    .rows.find((row) => row.copy_bytes === bytes)![column] as number;
};
const one = (value: number) =>
  value.toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
/** A column of one engine's row in the per-copy fit table. */
const fit = (engine: string, column: string) =>
  PSUM_SBUF_BANDWIDTH_RESULT.tables!.find((table) => table.id === 'per-copy-fit')!.rows.find(
    (row) => row.engine === engine,
  )![column] as number;

const references = () => cy.get(`#${CHART} g.trn3-reference`);
const reference = (key: string) => `#${CHART} g.trn3-reference[data-reference="${key}"]`;
const datum = <T>(element: Element) => (element as unknown as { __data__: T }).__data__;
const legendLabels = () => cy.get('[data-testid="chart-legend"] li label');
const yTicks = () => cy.get(`#${CHART} g.y-axis g.tick text`);
const tickValues = ($ticks: JQuery<HTMLElement>) =>
  [...$ticks].map((tick) => Number(tick.textContent!.replaceAll(',', '')));
const largestYTick = ($ticks: JQuery<HTMLElement>) => Math.max(...tickValues($ticks));

/**
 * A reference label starts at the left end of its line, where the series are well below their
 * ceilings, and the plot clips what sticks out, so a label wider than the plot loses its end.
 */
const labelsFitInsidePlot = () =>
  references().each(($reference) => {
    const line = $reference.find('line')[0].getBoundingClientRect();
    const label = $reference.find('text')[0].getBoundingClientRect();
    expect($reference.find('text').attr('text-anchor')).to.eq('start');
    expect(label.width).to.be.greaterThan(0);
    expect(label.left).to.be.at.least(line.left);
    expect(label.right).to.be.at.most(line.right);
  });
/** The x tick labels that are shown, in order, none of them touching the next. */
const sizeTicksDoNotCollide = (labels: string[]) =>
  cy.get(`#${CHART} .x-axis .tick text`).should(($ticks) => {
    const shown = [...$ticks].filter((tick) => tick.getAttribute('visibility') !== 'hidden');
    expect(shown.map((tick) => tick.textContent)).to.deep.eq(labels);
    const boxes = shown.map((tick) => tick.getBoundingClientRect());
    for (const [index, box] of boxes.entries())
      if (index > 0) expect(box.left).to.be.greaterThan(boxes[index - 1].right);
  });

interface ApiChart {
  id: string;
  metrics: { key: string }[];
  references: { key: string; metric: string; value: number }[];
  series: { key: string; rows: Record<string, number>[] }[];
}

/** Every drawn point is a row of the read-only API, value for value, for all three API charts. */
function expectApiParity(metric: Metric) {
  cy.request(API).then(({ body }) => {
    expect(body.params).to.deep.eq({ hardware: 'trainium3', test: SLUG });
    const charts = body.charts as ApiChart[];
    expect(charts.map((chart) => chart.id)).to.deep.eq([
      'each-engine-alone',
      'both-engines',
      'both-engines-combined',
    ]);
    for (const chart of charts)
      for (const entry of chart.series) {
        // A chart without the metric (the sum has no time per copy) has no drawn series.
        const rows = chart.metrics.some((candidate) => candidate.key === metric) ? entry.rows : [];
        chartPoints(CHART, `${chart.id}/${entry.key}`).should(($points) => {
          const drawn = [...$points]
            .map((point) => datum<{ x: number; y: number }>(point))
            .toSorted((a, b) => a.x - b.x)
            .map(({ x, y }) => [x, y]);
          expect(drawn).to.deep.eq(rows.map((row) => [row.copy_bytes, row[metric]]));
        });
      }
    if (metric === 'bytes_per_cycle')
      for (const chart of charts) {
        const ceiling = chart.references.find((candidate) => candidate.metric === metric)!;
        cy.get(reference(ceiling.key)).should(($line) => {
          expect(datum<{ value: number }>($line[0]).value).to.eq(ceiling.value);
        });
      }
  });
}

export function psumSbufBandwidthTests() {
  describe('Trainium3 PSUM and SBUF bandwidth', () => {
    it('draws each engine alone, both at once and their sum on one graph, as the read-only API serves it', () => {
      cy.visit(trainium3Path(SLUG), dismissStarModal);
      cy.get('meta[name="robots"]').should('have.attr', 'content').and('contain', 'noindex');
      cy.get('link[rel="alternate"][hreflang="zh-CN"]')
        .invoke('attr', 'href')
        .should('include', `/zh/ubx/trainium3/${SLUG}`);
      cy.get('[data-testid="ubenchx-test-select"]').should('contain', 'PSUM and SBUF Bandwidth');

      // One graph: the Y-axis is the only selector.
      cy.get('[data-testid="trainium3-psum-view"]').should('not.exist');
      cy.get(`[data-testid="${METRIC}"]`).should('contain', 'Bytes per cycle');
      cy.contains('h2', 'PSUM to SBUF bandwidth by engine')
        .should('be.visible')
        .and('contain', 'cycles of the 1.2 GHz engine clock')
        .and('contain', 'alone 2026-11-05, both engines at once 2026-11-06');

      legendLabels().should(($labels) => {
        expect([...$labels].map((label) => label.textContent?.trim())).to.deep.eq(LEGEND);
      });
      // The condition is the line style: alone solid, both engines at once dashed.
      cy.get('[data-testid="chart-legend"] [data-testid="legend-line-swatch"] line').should(
        ($swatches) => {
          expect(
            [...$swatches].map((swatch) => swatch.getAttribute('stroke-dasharray')),
          ).to.deep.eq([null, '6 4', null, '6 4', '6 4']);
        },
      );
      cy.get(`#${CHART} path[data-line-key="${SCALAR_ALONE}"]`).should(
        'have.attr',
        'stroke-dasharray',
        'none',
      );
      cy.get(`#${CHART} path[data-line-key="${SCALAR_BOTH}"]`).should(
        'have.attr',
        'stroke-dasharray',
        '6 4',
      );

      chartPoints(CHART).should('have.length', 32);
      chartPoints(CHART, SCALAR_ALONE).should('have.length', 7);
      chartPoints(CHART, VECTOR_ALONE).should('have.length', 7);
      // The sweep with both engines stops at 1 MiB per engine.
      chartPoints(CHART, SCALAR_BOTH).should('have.length', 6);
      chartPoints(CHART, VECTOR_BOTH).should('have.length', 6);
      chartPoints(CHART, COMBINED).should('have.length', 6);
      expectApiParity('bytes_per_cycle');
      // Both-at-once points are open rings, so they show around the alone points they lie on.
      cy.get(`#${CHART} circle.trn3-open-marker`)
        .should('have.length', 18)
        .and(($rings) => {
          const keys = new Set(
            [...$rings].map((ring) => datum<{ seriesKey: string }>(ring).seriesKey),
          );
          expect([...keys].toSorted()).to.deep.eq([SCALAR_BOTH, VECTOR_BOTH, COMBINED].toSorted());
          for (const ring of $rings) expect(ring.getAttribute('fill')).to.eq('var(--card)');
        });
      chartPoint(CHART, SCALAR_BOTH, 32 * KIB).should('have.attr', 'fill', 'transparent');
      chartPoint(CHART, SCALAR_ALONE, 32 * KIB)
        .should('have.attr', 'fill')
        .and('not.eq', 'transparent');

      references().should('have.length', 2);
      cy.get(reference('engine_ceiling')).should(
        'have.text',
        'Model ceiling, one engine: 512 B/cycle',
      );
      cy.get(reference('both_engines_ceiling')).should(
        'have.text',
        'Model ceiling, both engines: 1,024 B/cycle',
      );
      labelsFitInsidePlot();
      yTicks().should(($ticks) => expect(largestYTick($ticks)).to.be.within(1024, 1300));
      cy.get(`#${CHART} circle.trn3-flag`).should('not.exist');
      cy.contains(`#${CHART} text`, 'PSUM bytes read per cycle').should('exist');
      cy.contains(`#${CHART} text`, 'Copy message size (per engine)').should('exist');
      sizeTicksDoNotCollide([
        '32 KiB',
        '64 KiB',
        '128 KiB',
        '256 KiB',
        '512 KiB',
        '1 MiB',
        '2 MiB',
      ]);

      cy.get(`[data-testid="trainium3-${SLUG}-notes"]`)
        .should('contain', 'Solid lines with filled markers are one engine copying alone')
        .and('contain', 'Dashed lines with open markers are both engines copying at once')
        .and('contain', 'the largest change is ScalarE at 256 KiB: -0.21%')
        .and('contain', 'model ceilings, not measurements')
        .and('contain', 'No measured point reaches them')
        .and('contain', '511.0 bytes per cycle for one engine (ScalarE alone at 2 MiB)')
        .and('contain', '1,018.2 for both (1 MiB per engine)')
        .and('contain', 'the sum of the two engines’ rates measured in the same run')
        // The notes stay in cycle units: the GB/s equivalent is a tooltip and methodology value.
        .and('not.contain', '614.4 GB/s');
      cy.contains('a', 'HBM bandwidth').should('have.attr', 'href', '/ubx/trainium3/hbm-bandwidth');
      cy.get(`[data-testid="trainium3-${SLUG}-sources"] a`)
        .should('have.length', 2)
        .first()
        .should('have.attr', 'href')
        .and(
          'match',
          /InferenceX\/blob\/[0-9a-f]{40}\/ubenchX\/trn3_psum_bw\/results\/trn3_48xlarge_rev2_2026-11-05_psum\.csv$/u,
        );

      // The methodology states the fixed cost per copy that the public data give.
      cy.get(`[data-testid="trainium3-${SLUG}-methodology-toggle"]`).click();
      cy.get(`[data-testid="trainium3-${SLUG}-methodology"]`)
        .should('contain', '8.2 cycles (6.8 ns) on ScalarE and 15.1 cycles (12.6 ns) on VectorE')
        .and(
          'contain',
          `${one(fit('scalar', 'fixed_cycles'))} cycles (${one(fit('scalar', 'fixed_ns'))} ns) on ScalarE and ${one(fit('vector', 'fixed_cycles'))} cycles (${one(fit('vector', 'fixed_ns'))} ns) on VectorE`,
        )
        .and('contain', 'the intercept of a fit, not a directly timed quantity')
        .and('contain', 'about 8 and 15 cycles')
        .and('contain', 'or 614.4 GB/s at 1.2 GHz')
        .and('contain', 'Memory bandwidth utilization (MBU) is a rate as a percentage');
    });

    it('switches the y axis to memory bandwidth utilization and to cycles per copy', () => {
      cy.visit(trainium3Path(SLUG), dismissStarModal);
      chartPoints(CHART).should('have.length', 32);
      cy.get(`[data-testid="${METRIC}"]`).click();
      cy.get('[role="listbox"] [role="option"]').should(($options) => {
        expect([...$options].map((option) => option.textContent?.trim())).to.deep.eq([
          'Bytes per cycle',
          'Memory bandwidth utilization (MBU)',
          'Cycles per copy',
        ]);
      });
      cy.get('body').type('{esc}');

      chooseOption(METRIC, 'Memory bandwidth utilization (MBU)');
      cy.contains('h2', 'PSUM to SBUF memory bandwidth utilization (MBU) by engine').should(
        'be.visible',
      );
      cy.contains(`#${CHART} text`, 'Memory bandwidth utilization (MBU, %)').should('exist');
      chartPoints(CHART).should('have.length', 32);
      expectApiParity('mbu_pct');
      legendLabels().should('have.length', 5);
      // Every series is a share of its own ceiling, so one line at 100% serves all five.
      references()
        .should('have.length', 1)
        .and('have.text', '100% MBU: the model ceiling')
        .and(($line) => expect(datum<{ value: number }>($line[0]).value).to.eq(100));
      yTicks().should(($ticks) => expect(largestYTick($ticks)).to.be.within(100, 120));
      cy.get(`[data-testid="trainium3-${SLUG}-notes"]`)
        .should('contain', 'MBU is each series’ rate as a percentage of its own model ceiling')
        .and('contain', '99.8% for one engine (ScalarE alone at 2 MiB)')
        .and('contain', '99.4% for both (1 MiB per engine)');
      chartPoint(CHART, COMBINED, 32 * KIB).trigger('mouseenter', { force: true });
      cy.get(TOOLTIP)
        .should('contain', 'ScalarE + VectorE · both at once')
        .and('contain', 'MBU (of 1,024 B/cycle)')
        .and('contain', '84.7%');

      chooseOption(METRIC, 'Cycles per copy');
      cy.contains('h2', 'PSUM to SBUF time per copy by engine').should('be.visible');
      cy.contains(`#${CHART} text`, 'Cycles per copy').should('exist');
      // Time per copy belongs to one engine: the two engines’ sum is not drawn.
      chartPoints(CHART).should('have.length', 26);
      chartPoints(CHART, COMBINED).should('have.length', 0);
      expectApiParity('copy_time_cycles');
      legendLabels().should(($labels) => {
        expect([...$labels].map((label) => label.textContent?.trim())).to.deep.eq(
          LEGEND.slice(0, 4),
        );
      });
      references().should('not.exist');
      // The log axis labels 1, 2 and 5 of each decade, not the decades alone.
      yTicks().should(($ticks) => {
        expect(tickValues($ticks)).to.deep.eq([100, 200, 500, 1000, 2000, 5000]);
      });
      cy.get(`[data-testid="trainium3-${SLUG}-notes"]`)
        .should('contain', 'plus a fixed cost of about 8.2 cycles on ScalarE and 15.1 on VectorE')
        .and('contain', 'the two engines’ sum is not drawn on this axis')
        .and('not.contain', 'It is computed on this page');
      chartPoint(CHART, VECTOR_ALONE, 32 * KIB).trigger('mouseenter', { force: true });
      cy.get(TOOLTIP)
        .should('contain', 'VectorE · alone')
        .and('contain', '79.2 cycles')
        .and('contain', 'Above streaming at 512 B/cycle')
        .and('contain', '15.2 cycles')
        .and('contain', '66.0 ns')
        .and('contain', '413.9 B/cycle');

      chooseOption(METRIC, 'Bytes per cycle');
      chartPoints(CHART).should('have.length', 32);
      references().should('have.length', 2);
    });

    it('hides series from the legend and rescales the y axis and its references to what is shown', () => {
      cy.visit(trainium3Path(SLUG), dismissStarModal);
      chartPoints(CHART).should('have.length', 32);
      cy.get(`[data-testid="${CHART}-reset-filter"]`).should('be.disabled');

      chartPoint(CHART, SCALAR_ALONE, 32 * KIB).then(($point) => {
        const before = { cx: $point.attr('cx'), fill: $point.attr('fill') };

        // Without the two engines’ sum, its ceiling leaves and the axis ends above 512.
        cy.get(legendLabel(COMBINED)).click();
        chartPoints(CHART).should('have.length', 26);
        chartPoints(CHART, COMBINED).should('have.length', 0);
        cy.get(reference('both_engines_ceiling')).should('not.exist');
        references()
          .should('have.length', 1)
          .and('have.text', 'Model ceiling, one engine: 512 B/cycle');
        yTicks().should(($ticks) => expect(largestYTick($ticks)).to.be.within(512, 700));
        // Hiding a series neither moves the others along x nor recolours them.
        chartPoint(CHART, SCALAR_ALONE, 32 * KIB).should(($after) => {
          expect($after.attr('cx')).to.eq(before.cx);
          expect($after.attr('fill')).to.eq(before.fill);
        });
      });

      // The one-engine ceiling stays while any per-engine series is shown.
      cy.get(legendLabel(SCALAR_ALONE)).click();
      cy.get(`${legendLabel(VECTOR_ALONE)} [role="button"]`).click({ force: true });
      chartPoints(CHART).should('have.length', 12);
      cy.get(`#${CHART} circle.trn3-open-marker`).should('have.length', 12);
      references().should('have.length', 1);
      // With the alone series hidden, the 2 MiB size they alone reach keeps its place on the x axis.
      cy.contains(`#${CHART} .x-axis text`, '2 MiB').should('exist');

      // A hidden entry comes back with a click; "Reset filter" brings back the rest.
      cy.get(legendLabel(COMBINED)).click();
      chartPoints(CHART).should('have.length', 18);
      cy.get(reference('both_engines_ceiling')).should('exist');
      cy.get(`[data-testid="${CHART}-reset-filter"]`).should('be.enabled').click();
      chartPoints(CHART).should('have.length', 32);
      references().should('have.length', 2);
      for (const key of PER_ENGINE) chartPoints(CHART, key).should('have.length.at.least', 6);
      yTicks().should(($ticks) => expect(largestYTick($ticks)).to.be.within(1024, 1300));
      cy.get(`[data-testid="${CHART}-reset-filter"]`).should('be.disabled');
    });

    it('shows exact values in tooltips, stays readable on a phone, and draws the chart on /zh', () => {
      cy.visit(trainium3Path(SLUG), dismissStarModal);
      chartPoints(CHART).should('have.length', 32);

      chartPoint(CHART, SCALAR_ALONE, 2 * MIB).trigger('mouseenter', { force: true });
      cy.get(TOOLTIP)
        .should('contain', '2 MiB per copy')
        .and('contain', 'ScalarE · alone')
        .and('contain', '511.0 B/cycle')
        .and('contain', `${one(cell(SCALAR_ALONE, 2 * MIB, 'bytes_per_cycle'))} B/cycle`)
        .and('contain', 'MBU (of 512 B/cycle)')
        .and('contain', '99.8%')
        .and('contain', '613.2 GB/s')
        .and('contain', 'Equivalent at 1.2 GHz')
        .and('contain', '4,104.2 cycles')
        .and('contain', '8.2 cycles')
        .and('contain', '3,420.2 ns')
        .and('contain', '4,096 fp32 per partition (16 KiB)')
        .and('contain', 'burst of 1,024 copies')
        .and('contain', 'median of 6 profiled executions')
        .and('not.contain', 'Same engine alone');

      // Where the two conditions coincide, the both-at-once point is on top and names the other.
      chartPoint(CHART, SCALAR_BOTH, 256 * KIB).trigger('mouseenter', { force: true });
      cy.get(TOOLTIP)
        .should('contain', '256 KiB per copy')
        .and('contain', 'ScalarE · both at once')
        .and('contain', '502.9 B/cycle')
        .and('contain', 'MBU (of 512 B/cycle)')
        .and('contain', 'Same engine alone')
        .and('contain', `${one(cell(SCALAR_ALONE, 256 * KIB, 'bytes_per_cycle'))} B/cycle`)
        .and('contain', 'Change with both running')
        .and('contain', '-0.211%')
        .and('contain', 'median of 3 profiled executions');

      chartPoint(CHART, COMBINED, 32 * KIB)
        .should(($point) => {
          // The sum is the two per-engine points measured in the same run, added.
          expect(datum<{ y: number }>($point[0]).y).to.equal(
            cell(VECTOR_BOTH, 32 * KIB, 'bytes_per_cycle') +
              cell(SCALAR_BOTH, 32 * KIB, 'bytes_per_cycle'),
          );
        })
        .trigger('mouseenter', { force: true });
      cy.get(TOOLTIP)
        .should('contain', '32 KiB per copy, per engine')
        .and('contain', 'ScalarE + VectorE · both at once')
        .and('contain', 'Both engines, rates added')
        .and('contain', '867.8 B/cycle')
        .and('contain', 'MBU (of 1,024 B/cycle)')
        .and('contain', '84.7%')
        .and('contain', '453.9 B/cycle')
        .and('contain', '413.9 B/cycle')
        .and('contain', '1,041.4 GB/s')
        .and('contain', 'All bytes over the combined window')
        .and('contain', '827.8 B/cycle')
        .and('contain', '91.2%')
        .and('contain', 'burst of 2,048 copies');

      cy.viewport(390, 800);
      cy.visit(trainium3Path(SLUG), dismissStarModal);
      chartPoints(CHART).should('have.length', 32);
      references().should('have.length', 2);
      labelsFitInsidePlot();
      // Every second measured size is labelled, counted from the largest; all seven are drawn.
      sizeTicksDoNotCollide(['32 KiB', '128 KiB', '512 KiB', '2 MiB']);
      chooseOption(METRIC, 'Memory bandwidth utilization (MBU)');
      references().should('have.length', 1);
      labelsFitInsidePlot();

      // Chinese copy is pending the translation pass: check only that the page draws the chart.
      cy.viewport(1280, 800);
      cy.visit(trainium3Path(SLUG, 'zh'), dismissStarModal);
      cy.get(`[data-testid="${METRIC}"]`).should('be.visible');
      chartPoints(CHART).should('have.length', 32);
      legendLabels().should('have.length', 5);
      references().should('have.length', 2);
    });
  });
}
