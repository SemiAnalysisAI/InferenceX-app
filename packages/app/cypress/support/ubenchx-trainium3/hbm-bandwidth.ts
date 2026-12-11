import { HBM_BANDWIDTH_RESULT } from '@/components/ubenchx/trainium3/hbm-bandwidth/result';

import {
  chartPoint,
  chartPoints,
  chooseOption,
  dismissStarModal,
  legendLabel,
  trainium3Path,
} from './common';

const CHART = 'trainium3-hbm-bandwidth';
const TOOLTIP = `[data-chart-tooltip="${CHART}"]`;
const API = '/api/v1/views/ubenchx?hardware=trainium3&test=hbm-bandwidth';

type Direction = 'load' | 'store';
type Metric = 'bandwidth_gbps' | 'mbu_pct';

const LEGEND = [
  'Static descriptors (1 chip)',
  'Static descriptors (1 NeuronCore)',
  'Hardware DGE (1 chip)',
  'Hardware DGE (1 NeuronCore)',
  'Software DGE (1 chip)',
  'Software DGE (1 NeuronCore)',
];
const MODES = ['static', 'hwdge', 'swdge'];
const chipKeys = (direction: Direction) => MODES.map((mode) => `full-chip/${direction}_${mode}`);

/** Partial captures of one direction in the result module, over both scopes. */
const flaggedRows = (direction: Direction) =>
  HBM_BANDWIDTH_RESULT.charts.flatMap((chart) =>
    chart.series
      .filter((series) => series.dimensions.direction === direction)
      .flatMap((series) => series.rows.filter((row) => (row.captured_fraction as number) < 1)),
  ).length;

const references = () => cy.get(`#${CHART} g.trn3-reference`);
const reference = (key: string) => `#${CHART} g.trn3-reference[data-reference="${key}"]`;
const datum = <T>(element: Element) => (element as unknown as { __data__: T }).__data__;

/** The largest number printed on the y axis. */
const largestYTick = ($ticks: JQuery<HTMLElement>) =>
  Math.max(...[...$ticks].map((tick) => Number(tick.textContent!.replaceAll(',', ''))));
const yTicks = () => cy.get(`#${CHART} g.y-axis g.tick text`);

interface ApiChart {
  id: string;
  references: { key: string; value: number }[];
  series: {
    key: string;
    dimensions: { direction: string };
    rows: Record<string, number>[];
  }[];
}

/** Every drawn point is a row of the read-only API, value for value, for both API charts. */
function expectApiParity(direction: Direction, metric: Metric) {
  cy.request(API).then(({ body }) => {
    expect(body.params).to.deep.eq({ hardware: 'trainium3', test: 'hbm-bandwidth' });
    const charts = body.charts as ApiChart[];
    expect(charts.map((chart) => chart.id)).to.deep.eq(['one-neuroncore', 'full-chip']);
    for (const chart of charts) {
      const series = chart.series.filter((entry) => entry.dimensions.direction === direction);
      expect(series.map((entry) => entry.key)).to.deep.eq(
        MODES.map((mode) => `${direction}_${mode}`),
      );
      for (const entry of series)
        chartPoints(CHART, `${chart.id}/${entry.key}`).should(($points) => {
          const drawn = [...$points]
            .map((point) => datum<{ x: number; y: number }>(point))
            .toSorted((a, b) => a.x - b.x)
            .map(({ x, y }) => [x, y]);
          expect(drawn).to.deep.eq(entry.rows.map((row) => [row.transfer_bytes, row[metric]]));
        });
      if (metric === 'bandwidth_gbps')
        cy.get(reference(chart.references[0].key)).should(($line) => {
          expect(datum<{ value: number }>($line[0]).value).to.eq(chart.references[0].value);
        });
    }
  });
}

export function hbmBandwidthTests() {
  describe('Trainium3 HBM bandwidth', () => {
    it('draws load for 1 chip and 1 NeuronCore on one graph, as the read-only API serves it', () => {
      cy.visit(trainium3Path('hbm-bandwidth'), dismissStarModal);
      cy.get('meta[name="robots"]').should('have.attr', 'content').and('contain', 'noindex');
      cy.get('link[rel="alternate"][hreflang="zh-CN"]')
        .invoke('attr', 'href')
        .should('include', '/zh/ubx/trainium3/hbm-bandwidth');

      cy.get('[data-testid="trainium3-hbm-scope"]').should('not.exist');
      cy.get('[data-testid="trainium3-hbm-direction"]').should('contain', 'Load (HBM → SBUF)');
      cy.get('[data-testid="trainium3-hbm-metric"]').should('contain', 'Bandwidth (GB/s)');
      cy.contains('h2', 'HBM bandwidth by DMA descriptor mode: load (HBM → SBUF)')
        .should('be.visible')
        .and('contain', '1 NeuronCore 2026-11-04, 1 chip 2026-11-05');

      cy.get('[data-testid="chart-legend"] li label').should(($labels) => {
        expect([...$labels].map((label) => label.textContent?.trim())).to.deep.eq(LEGEND);
      });
      // Scope is the line style: 1 chip solid, 1 NeuronCore dashed, in the swatch and on the plot.
      cy.get('[data-testid="chart-legend"] [data-testid="legend-line-swatch"] line').should(
        ($swatches) => {
          expect(
            [...$swatches].map((swatch) => swatch.getAttribute('stroke-dasharray')),
          ).to.deep.eq([null, '6 4', null, '6 4', null, '6 4']);
        },
      );
      cy.get(`#${CHART} path[data-line-key="full-chip/load_swdge"]`).should(
        'have.attr',
        'stroke-dasharray',
        'none',
      );
      cy.get(`#${CHART} path[data-line-key="one-neuroncore/load_swdge"]`).should(
        'have.attr',
        'stroke-dasharray',
        '6 4',
      );

      chartPoints(CHART).should('have.length', 42);
      expectApiParity('load', 'bandwidth_gbps');
      references().should('have.length', 2);
      cy.get(reference('chip_hbm')).should('have.text', 'Chip HBM (AWS): 4.9 TB/s');
      cy.get(reference('neuroncore_share')).should('have.text', '1 NeuronCore’s share: 612.5 GB/s');
      yTicks().should(($ticks) => expect(largestYTick($ticks)).to.be.within(4900, 6000));
      cy.get(`#${CHART} circle.trn3-flag`).should('have.length', flaggedRows('load'));

      cy.get('[data-testid="trainium3-hbm-bandwidth-notes"]')
        .should('contain', 'each byte counted once')
        .and('contain', 'Solid lines are 1 chip')
        .and('contain', 'Dashed lines are 1 NeuronCore running alone')
        .and('contain', 'not measured limits: 4.9 TB/s for 1 chip')
        .and('not.contain', 'ringed');
      cy.contains('a', 'HBM copy bandwidth').should('have.attr', 'href', '/ubx/mem-bw');
      cy.get('[data-testid="trainium3-hbm-bandwidth-sources"] a')
        .should('have.length', 2)
        .first()
        .should('have.attr', 'href')
        .and(
          'match',
          /InferenceX\/blob\/[0-9a-f]{40}\/ubenchX\/trn3_dma_bw\/results\/trn3_48xlarge_rev2_2026-11-04_single_core\.csv$/u,
        );
    });

    it('switches the direction to store and the y axis to memory bandwidth utilization', () => {
      cy.visit(trainium3Path('hbm-bandwidth'), dismissStarModal);
      chartPoints(CHART).should('have.length', 42);

      chooseOption('trainium3-hbm-direction', 'Store (SBUF → HBM)');
      cy.contains('h2', 'HBM bandwidth by DMA descriptor mode: store (SBUF → HBM)').should(
        'be.visible',
      );
      chartPoints(CHART).should('have.length', 42);
      chartPoints(CHART, 'full-chip/load_static').should('have.length', 0);
      expectApiParity('store', 'bandwidth_gbps');
      cy.get('[data-testid="chart-legend"] li label').should(($labels) => {
        expect([...$labels].map((label) => label.textContent?.trim())).to.deep.eq(LEGEND);
      });
      references().should('have.length', 2);
      // The half-captured static stores of both scopes, and only they, carry a ring.
      expect(flaggedRows('store')).to.eq(2);
      cy.get(`#${CHART} circle.trn3-flag`).should('have.length', flaggedRows('store'));
      cy.get('[data-testid="trainium3-hbm-bandwidth-notes"]').should(
        'contain',
        'The ringed points (static stores at 128 KiB, 1 chip and 1 NeuronCore) are partial captures',
      );
      chartPoint(CHART, 'one-neuroncore/store_static', 131072).trigger('mouseenter', {
        force: true,
      });
      cy.get(TOOLTIP)
        .should('contain', 'Store (SBUF → HBM) · Static descriptors · 1 NeuronCore')
        .and('contain', 'Partial capture: the trace holds 50% of the burst');

      chooseOption('trainium3-hbm-metric', 'Memory bandwidth utilization (MBU)');
      cy.contains(`#${CHART} text`, 'Memory bandwidth utilization (MBU, %)').should('exist');
      chartPoints(CHART).should('have.length', 42);
      expectApiParity('store', 'mbu_pct');
      references()
        .should('have.length', 1)
        .and('have.text', '100% MBU: 4.9 TB/s per chip, 612.5 GB/s per NeuronCore')
        .and(($line) => expect(datum<{ value: number }>($line[0]).value).to.eq(100));
      yTicks().should(($ticks) => expect(largestYTick($ticks)).to.be.within(100, 120));
      cy.get('[data-testid="trainium3-hbm-bandwidth-notes"]').should(
        'contain',
        'MBU is each series’ bandwidth as a percentage of its own reference',
      );

      chooseOption('trainium3-hbm-direction', 'Load (HBM → SBUF)');
      expectApiParity('load', 'mbu_pct');
      cy.get(`#${CHART} circle.trn3-flag`).should('have.length', 0);
    });

    it('hides series from the legend and rescales the y axis and its references to what is shown', () => {
      cy.visit(trainium3Path('hbm-bandwidth'), dismissStarModal);
      chartPoints(CHART).should('have.length', 42);
      cy.get(`[data-testid="${CHART}-reset-filter"]`).should('be.disabled');
      const [staticChip, hwdgeChip, swdgeChip] = chipKeys('load');

      chartPoint(CHART, 'one-neuroncore/load_static', 65536).then(($point) => {
        const before = { cx: $point.attr('cx'), fill: $point.attr('fill') };

        // Two of the three 1 chip series hidden: their reference stays for the third.
        cy.get(legendLabel(staticChip)).click();
        cy.get(`${legendLabel(hwdgeChip)} [role="button"]`).click({ force: true });
        chartPoints(CHART).should('have.length', 28);
        chartPoints(CHART, staticChip).should('have.length', 0);
        chartPoints(CHART, hwdgeChip).should('have.length', 0);
        references().should('have.length', 2);
        yTicks().should(($ticks) => expect(largestYTick($ticks)).to.be.within(4900, 6000));

        cy.get(legendLabel(swdgeChip)).click();
        chartPoints(CHART).should('have.length', 21);
        for (const mode of MODES)
          chartPoints(CHART, `one-neuroncore/load_${mode}`).should('have.length', 7);
        cy.get(reference('chip_hbm')).should('not.exist');
        references().should('have.length', 1).and('have.text', '1 NeuronCore’s share: 612.5 GB/s');
        // The axis now ends just above the 612.5 GB/s reference instead of near 5,000.
        yTicks().should(($ticks) => expect(largestYTick($ticks)).to.be.within(600, 999));
        // Hiding a series neither moves the others along x nor recolours them.
        chartPoint(CHART, 'one-neuroncore/load_static', 65536).should(($after) => {
          expect($after.attr('cx')).to.eq(before.cx);
          expect($after.attr('fill')).to.eq(before.fill);
        });
      });

      // A hidden entry comes back with a click; "Reset filter" brings back the rest.
      cy.get(legendLabel(swdgeChip)).click();
      chartPoints(CHART).should('have.length', 28);
      cy.get(reference('chip_hbm')).should('exist');
      cy.get(`[data-testid="${CHART}-reset-filter"]`).should('be.enabled').click();
      chartPoints(CHART).should('have.length', 42);
      references().should('have.length', 2);
      cy.get(reference('chip_hbm')).should('have.text', 'Chip HBM (AWS): 4.9 TB/s');
      yTicks().should(($ticks) => expect(largestYTick($ticks)).to.be.within(4900, 6000));
      cy.get(`[data-testid="${CHART}-reset-filter"]`).should('be.disabled');
    });

    it('pins exact values for a 1 chip and a 1 NeuronCore point, and draws the chart on /zh', () => {
      cy.visit(trainium3Path('hbm-bandwidth'), dismissStarModal);
      chartPoints(CHART).should('have.length', 42);

      chartPoint(CHART, 'full-chip/load_static', 2097152).click({ force: true });
      cy.get(TOOLTIP)
        .should('have.css', 'pointer-events', 'auto')
        .and('contain', '2 MiB per copy')
        .and('contain', 'Load (HBM → SBUF) · Static descriptors · 1 chip')
        .and('contain', '4,805.8 GB/s')
        .and('contain', 'Chip bandwidth')
        .and('contain', '98.1%')
        .and('contain', 'MBU (of 4.9 TB/s)')
        .and('contain', '600.7 GB/s')
        .and('contain', '590.3–608.3 GB/s')
        .and('contain', '608.2 GB/s')
        .and('contain', 'One NeuronCore alone')
        .and('contain', '-1.2%')
        .and('contain', '128 copies, 256 MiB')
        .and('not.contain', 'Partial capture');
      // Pinned: another point under the pointer does not replace it.
      chartPoint(CHART, 'one-neuroncore/load_swdge', 65536).trigger('mouseenter', { force: true });
      cy.get(TOOLTIP).should('contain', '4,805.8 GB/s').and('not.contain', 'Software DGE');
      cy.get('body').type('{esc}');
      cy.get(TOOLTIP).should('have.css', 'display', 'none');

      chartPoint(CHART, 'one-neuroncore/load_swdge', 65536).click({ force: true });
      cy.get(TOOLTIP)
        .should('have.css', 'pointer-events', 'auto')
        .and('contain', '64 KiB per copy')
        .and('contain', 'Load (HBM → SBUF) · Software DGE · 1 NeuronCore')
        .and('contain', '94.8 GB/s')
        .and('contain', '15.5%')
        .and('contain', 'MBU (of 612.5 GB/s)')
        .and('contain', '94.7–94.8 GB/s')
        .and('contain', '1,024 copies, 64 MiB')
        .and('contain', '708 µs')
        .and('contain', 'DMA engines')
        .and('contain', '78.7 GB/s')
        .and('not.contain', 'Chip bandwidth');

      // Chinese copy is pending the translation pass: check only that the page draws the chart.
      cy.visit(trainium3Path('hbm-bandwidth', 'zh'), dismissStarModal);
      cy.get('[data-testid="trainium3-hbm-direction"]').should('be.visible');
      cy.get('[data-testid="trainium3-hbm-metric"]').should('be.visible');
      chartPoints(CHART).should('have.length', 42);
      cy.get('[data-testid="chart-legend"] li label').should('have.length', 6);
      references().should('have.length', 2);
    });
  });
}
