import {
  INTRA_LNC_COMMUNICATION_RESULT as RESULT,
  INTRA_LNC_COMMUNICATION_SUMMARY as SUMMARY,
} from '@/components/ubenchx/trainium3/intra-lnc-communication/result';

import {
  chartPoint,
  chartPoints,
  chooseOption,
  dismissStarModal,
  legendLabel,
  trainium3Path,
} from './common';

const SLUG = 'intra-lnc-communication';
const COMPARISON = 'trainium3-intra-lnc-comparison';
const METRIC = 'trainium3-intra-lnc-metric';
const NOTES = '[data-testid="trainium3-intra-lnc-communication-notes"]';
const KIB = 1024;
const MIB = 1024 * 1024;

const chartId = (comparison: string) => `trainium3-intra-lnc-${comparison}`;
const tooltipOf = (comparison: string) => `[data-chart-tooltip="${chartId(comparison)}"]`;

/** What each state of the Comparison selector draws; undrawn series stay in tooltips. */
const STATES = [
  {
    id: 'sendrecv',
    option: 'sendrecv: main DMA vs GpSimd DMA',
    title: 'Intra-LNC sendrecv: main DMA vs GpSimd DMA (Neuron SDK 2.33 build)',
    series: ['sr_dma_bf16', 'sr_gpsimd_bf16'],
  },
  {
    id: 'all-reduce',
    option: 'All-reduce: sendrecv + add vs fused',
    title: 'Intra-LNC 2-rank all-reduce: sendrecv + add vs sendrecv_compute',
    series: ['sr_add_bf16', 'src_add_bf16'],
  },
  {
    id: 'shared-hbm',
    option: 'All-gather: shared HBM vs local copy',
    title: 'Intra-LNC 2-rank all-gather: shared HBM vs a local copy',
    series: ['shm_barrier_bf16', 'local_copy_bf16'],
  },
  {
    id: 'tile-shape',
    option: 'Local copy: tile shapes',
    title: 'Local copy through HBM: the same message in different tile shapes',
    series: ['local_copy_bf16_512', 'local_copy_bf16_2048'],
  },
  {
    id: 'partition-bytes',
    option: 'Local copy: bytes per partition',
    title: 'Local copy through HBM at 128 partitions, by bytes per partition',
    series: ['local_copy_bf16_p128_multiple_of_32_bytes', 'local_copy_bf16_p128_other'],
  },
] as const;

const chartOf = (comparison: string) => RESULT.charts.find((chart) => chart.id === comparison)!;
const rowsOf = (comparison: string, series: string) =>
  chartOf(comparison).series.find((entry) => entry.key === series)!.rows;
const cell = (comparison: string, series: string, x: number, column: string) =>
  rowsOf(comparison, series).find((row) => row[chartOf(comparison).x.key] === x)![column] as number;

const API = `/api/v1/views/ubenchx?hardware=trainium3&test=${SLUG}`;
type Metric = 'latency_cycles' | 'bandwidth_gbps';

interface ApiChart {
  id: string;
  x: { key: string };
  series: { key: string; rows: Record<string, number>[] }[];
}

/**
 * Every drawn point of a Comparison state is a row of the read-only API, value for value: a state
 * draws the API chart of the same id, and its drawn series are that chart's series of the same key.
 */
function expectApiParity(state: (typeof STATES)[number], metric: Metric) {
  cy.request(API).then(({ body }) => {
    expect(body.params).to.deep.eq({ hardware: 'trainium3', test: SLUG });
    const charts = body.charts as ApiChart[];
    expect(charts.map((chart) => chart.id)).to.deep.eq(STATES.map((entry) => entry.id));
    const chart = charts.find((entry) => entry.id === state.id)!;
    for (const key of state.series) {
      const series = chart.series.find((entry) => entry.key === key)!;
      chartPoints(chartId(state.id), key).should(($points) => {
        const points = [...$points]
          .map((point) => (point as unknown as { __data__: { x: number; y: number } }).__data__)
          .toSorted((a, b) => a.x - b.x)
          .map(({ x, y }) => [x, y]);
        expect(points).to.deep.eq(
          series.rows.map((row) => [row[chart.x.key], row[metric]]).toSorted((a, b) => a[0] - b[0]),
        );
      });
    }
  });
}

const cycles = (value: number) => Math.round(value).toLocaleString('en-US');
const signed = (value: number) => `${value > 0 ? '+' : ''}${value.toFixed(1)}%`;
const unsigned = (value: number) => `${Math.abs(value).toFixed(1)}%`;

export function intraLncCommunicationTests() {
  describe('Trainium3 intra-LNC communication', () => {
    it('draws the sendrecv figure with every measured point, exact tooltips, notes and sources', () => {
      cy.visit(trainium3Path(SLUG), dismissStarModal);
      cy.get('meta[name="robots"]').should('have.attr', 'content').and('contain', 'noindex');
      cy.get('link[rel="alternate"][hreflang="zh-CN"]')
        .invoke('attr', 'href')
        .should('include', `/zh/ubx/trainium3/${SLUG}`);
      // The view is out of the menu of the other pages. On its own page the selector still names
      // it, in its place before Collectives, so the reader sees where they are.
      cy.get('[data-testid="ubenchx-test-select"]')
        .should('contain', 'Intra-LNC Communication')
        .click();
      cy.get('[role="listbox"] [role="option"]').should(($options) => {
        const labels = [...$options].map((option) => option.textContent?.trim());
        expect(labels).to.have.length(9);
        expect(labels.slice(6, 8)).to.deep.eq(['Intra-LNC Communication', 'Collectives']);
      });
      cy.get('body').type('{esc}');
      cy.get('[role="option"]').should('not.exist');
      cy.contains('h2', STATES[0].title)
        .should('be.visible')
        .and('contain', 'torch-neuronx 2.14.0 container (Neuron SDK 2.33.0), NKI 0.7');

      const id = chartId('sendrecv');
      chartPoints(id).should('have.length', 16);
      chartPoints(id, 'sr_dma_bf16').should(
        'have.length',
        rowsOf('sendrecv', 'sr_dma_bf16').length,
      );
      chartPoints(id, 'sr_gpsimd_bf16').should('have.length', 5);
      cy.get(`#${id} g.trn3-reference`).should('not.exist');
      cy.get(`#${id} circle.trn3-flag`).should('not.exist');
      cy.get(legendLabel('sr_dma_bf16')).should('have.text', 'Main DMA');
      cy.get(legendLabel('sr_gpsimd_bf16')).should('have.text', 'GpSimd DMA');
      // A log axis ticked at 1, 2 and 5 times each power of ten.
      cy.contains(`#${id} text`, 'Op latency (cycles at 1.2 GHz)').should('exist');
      for (const tick of ['1,000', '2,000', '5,000', '10,000', '20,000'])
        cy.contains(`#${id} .tick text`, new RegExp(`^${tick}$`, 'u')).should('exist');

      chartPoint(id, 'sr_gpsimd_bf16', 512).trigger('mouseenter', { force: true });
      cy.get(tooltipOf('sendrecv'))
        .should('contain', '512 B message')
        .and('contain', 'nisa.sendrecv over GpSimd’s internal DMA (gpsimd_dma) · bf16')
        .and(
          'contain',
          `${cycles(cell('sendrecv', 'sr_gpsimd_bf16', 512, 'latency_cycles'))} cycles`,
        )
        .and('contain', '848 cycles')
        .and('contain', '707 ns')
        .and('contain', '0.724 GB/s')
        .and('contain', 'Op latency (range 848–854)')
        .and('contain', '128 × 2 bf16')
        .and('contain', 'Tile: partitions × elements, 4 B per partition')
        .and('contain', '731 cycles')
        .and('contain', 'Main DMA latency ÷ GpSimd DMA latency')
        .and('contain', '2.60×')
        .and(
          'contain',
          'Median of 6 observations (2 NeuronCores × 3 profiled executions) on chip 0.',
        )
        .and('contain', 'Source: 2026-11-11_lnc2_comm.csv')
        .and('not.contain', 'Timed from DMA queue family');
      // The main DMA has no 64 KiB point, so the last GpSimd point has nothing to be compared with.
      chartPoint(id, 'sr_gpsimd_bf16', 64 * KIB).trigger('mouseenter', { force: true });
      cy.get(tooltipOf('sendrecv'))
        .should('contain', '64 KiB message')
        .and('contain', '3,732 cycles')
        .and('contain', '21.1 GB/s')
        .and('not.contain', 'Main DMA latency ÷ GpSimd DMA latency');
      chartPoint(id, 'sr_dma_bf16', 14 * MIB).trigger('mouseenter', { force: true });
      cy.get(tooltipOf('sendrecv'))
        .should('contain', '14 MiB message')
        .and('contain', '30,776 cycles')
        .and('contain', '25,646.5 ns')
        .and('contain', '572 GB/s')
        .and('contain', '128 × 57,344 bf16')
        .and('contain', 'Source: 2026-11-11_lnc2_comm_8_14MiB.csv');

      cy.get(NOTES)
        .should('contain', 'one logical NeuronCore (LNC=2)')
        .and('contain', 'cycles of the 1.2 GHz NeuronCore clock')
        .and('contain', 'At 512 B the main DMA takes 2.60× as long as GpSimd’s internal DMA')
        .and('contain', 'its line ends there. No point failed.')
        .and('contain', 'Output data are not checked on hardware')
        .and(
          'contain',
          `holds only from 8 KiB to 128 KiB (${unsigned(SUMMARY.barrier_8_kib_to_128_kib.min)} to ${unsigned(SUMMARY.barrier_8_kib_to_128_kib.max)} here)`,
        )
        .and('contain', '(15.6% to 19.4% here)');
      cy.get('[data-testid="trainium3-intra-lnc-communication-sources"] a')
        .should('have.length', 5)
        .first()
        .should('have.attr', 'href')
        .and(
          'match',
          /InferenceX\/blob\/[0-9a-f]{40}\/ubenchX\/trn3_lnc_comm\/results\/trn3_48xlarge_rev2_2026-11-11_lnc2_comm\.csv$/u,
        );
    });

    it('reaches every figure of the article from the Comparison selector', () => {
      cy.visit(trainium3Path(SLUG), dismissStarModal);
      for (const state of STATES) {
        if (state.id !== 'sendrecv') chooseOption(COMPARISON, state.option);
        const id = chartId(state.id);
        cy.contains('h2', state.title).should('be.visible');
        chartPoints(id).should(
          'have.length',
          state.series.reduce((total, series) => total + rowsOf(state.id, series).length, 0),
        );
        for (const series of state.series)
          chartPoints(id, series).should('have.length', rowsOf(state.id, series).length);
        cy.get('[data-testid="chart-legend"] label[for^="checkbox-"]').should('have.length', 2);
        expectApiParity(state, 'latency_cycles');
      }

      // All-reduce: the fused kernel against the unfused one, and the undrawn fp32 twin.
      chooseOption(COMPARISON, STATES[1].option);
      chartPoints(chartId('all-reduce')).should('have.length', 20);
      chartPoint(chartId('all-reduce'), 'src_add_bf16', 4 * MIB).trigger('mouseenter', {
        force: true,
      });
      cy.get(tooltipOf('all-reduce'))
        .should('contain', 'nisa.sendrecv_compute (add fused into the DMA engine) · bf16')
        .and('contain', '24,508 cycles')
        .and('contain', 'sendrecv_compute vs sendrecv + add')
        .and('contain', '+31.0%')
        .and('contain', 'fp32 at this size (vs bf16)')
        .and('contain', '25,210 cycles (+2.9%)');
      // fp32 stops at 4 MiB and sendrecv + add at 8 MiB.
      chartPoint(chartId('all-reduce'), 'src_add_bf16', 14 * MIB).trigger('mouseenter', {
        force: true,
      });
      cy.get(tooltipOf('all-reduce'))
        .should('contain', '82,594 cycles')
        .and('not.contain', 'fp32 at this size')
        .and('not.contain', 'sendrecv_compute vs sendrecv + add');
      cy.get(NOTES).should(
        'contain',
        'takes 8.0% to 10.0% less time than sendrecv followed by a VectorE add up to 32 KiB, and 12.8% to 36.3% more from 512 KiB to 8 MiB',
      );

      // Shared HBM: the measured range behind the article's "10 to 20%".
      chooseOption(COMPARISON, STATES[2].option);
      chartPoint(chartId('shared-hbm'), 'shm_barrier_bf16', 8 * KIB).trigger('mouseenter', {
        force: true,
      });
      cy.get(tooltipOf('shared-hbm'))
        .should('contain', 'Shared HBM with nisa.core_barrier · bf16')
        .and('contain', '2,006 cycles')
        .and('contain', 'Shared HBM vs local copy')
        .and(
          'contain',
          signed(
            cell('shared-hbm', 'shm_barrier_bf16', 8 * KIB, 'shared_hbm_vs_local_copy_latency_pct'),
          ),
        )
        .and('contain', '+19.0%');
      cy.get(NOTES)
        .should(
          'contain',
          'From 8 KiB to 128 KiB the all-gather through shared HBM takes 15.6% to 19.4% longer',
        )
        .and('contain', 'the article’s “10 to 20%” cost of the core barrier')
        .and('contain', '+7.2% at 512 B, +60.4% at 2 KiB, +4.0% at 512 KiB')
        .and('contain', '4.4% to 14.7% less time than the local copy from 2 MiB to 14 MiB')
        .and('not.contain', 'Where the public data and the article differ');

      // Tile shape: the annotation, the ringed points and the undrawn shared-HBM twin.
      chooseOption(COMPARISON, STATES[3].option);
      const tile = chartId('tile-shape');
      cy.get(`#${tile} g.trn3-reference`)
        .should('have.length', 1)
        .and('contain', '32 B per partition');
      cy.get(`#${tile} circle.trn3-flag`).should('have.length', 4);
      chartPoint(tile, 'local_copy_bf16_512', 256).trigger('mouseenter', { force: true });
      cy.get(tooltipOf('tile-shape'))
        .should('contain', '512 B message')
        .and('contain', 'Local copy through private HBM (no peer, no barrier) · bf16')
        .and('contain', '1,282 cycles')
        .and('contain', '2 × 128 bf16')
        .and('contain', 'Tile: partitions × elements, 256 B per partition')
        .and('contain', 'Shared HBM + core_barrier, same tile (vs local copy)')
        .and('contain', '1,680 cycles (+31.1%)')
        .and(
          'contain',
          'Timed from DMA queue family qSyncSpillReload0-Q0; the other points of this method are timed from Q1.',
        )
        .and('contain', 'Source: 2026-11-12_lnc2_tile_shape.csv');
      chartPoint(tile, 'local_copy_bf16_512', 32).trigger('mouseenter', { force: true });
      cy.get(tooltipOf('tile-shape'))
        .should('contain', '1,247 cycles')
        .and('contain', '16 × 16 bf16')
        .and('not.contain', 'Timed from DMA queue family')
        .and('not.contain', 'Shared HBM + core_barrier, same tile');
      cy.get(NOTES)
        .should('contain', 'the latency is 2.71× (512 B) and 2.30× (2 KiB) that at 32 B')
        .and('contain', 'is an annotation, not a measurement')
        .and('contain', 'Ringed points (2 and 4 partitions)');

      // Bytes per partition: two classes of one method, and the points that pool two runs.
      chooseOption(COMPARISON, STATES[4].option);
      const fine = chartId('partition-bytes');
      cy.get('[data-testid="chart-legend"] [data-testid="legend-line-swatch"]').should(
        'have.length',
        2,
      );
      cy.get(legendLabel('local_copy_bf16_p128_other')).should('have.text', 'Other sizes');
      chartPoint(fine, 'local_copy_bf16_p128_other', 4).trigger('mouseenter', { force: true });
      cy.get(tooltipOf('partition-bytes'))
        .should('contain', '512 B message')
        .and('contain', '9,592 cycles')
        .and('contain', '128 × 2 bf16')
        .and(
          'contain',
          'Median of 12 observations (2 NeuronCores × 3 profiled executions × 2 runs) on chips 6, 7.',
        )
        .and('contain', 'Source: 2026-11-11_lnc2_comm.csv, 2026-11-12_lnc2_tile_shape.csv');
      cy.get(NOTES).should(
        'contain',
        'takes 1,655 to 1,685 cycles when each partition holds a multiple of 32 B, and 2,443 to 9,592 cycles at every other size measured',
      );
    });

    it('switches the y axis to bandwidth, and hides a series', () => {
      cy.visit(trainium3Path(SLUG), dismissStarModal);
      const id = chartId('sendrecv');
      chartPoints(id).should('have.length', 16);
      chooseOption(METRIC, 'Bandwidth (GB/s)');
      cy.contains(`#${id} text`, 'Bandwidth per NeuronCore (GB/s)').should('exist');
      // A legend entry names its series and quotes no value, whatever the y axis.
      cy.get(legendLabel('sr_dma_bf16')).should('have.text', 'Main DMA');
      cy.get(legendLabel('sr_gpsimd_bf16')).should('have.text', 'GpSimd DMA');
      chartPoint(id, 'sr_dma_bf16', 14 * MIB).should(($point) => {
        const { y } = ($point[0] as unknown as { __data__: { y: number } }).__data__;
        expect(y).to.equal(cell('sendrecv', 'sr_dma_bf16', 14 * MIB, 'bandwidth_gbps'));
        expect(y).to.be.closeTo(572.4003, 1e-4);
      });
      expectApiParity(STATES[0], 'bandwidth_gbps');

      cy.get(legendLabel('sr_gpsimd_bf16')).click();
      chartPoints(id, 'sr_gpsimd_bf16').should('have.length', 0);
      chartPoints(id).should('have.length', 11);
      cy.get(`[data-testid="${id}-reset-filter"]`).click();
      chartPoints(id).should('have.length', 16);

      // The metric stays when the comparison changes.
      chooseOption(COMPARISON, STATES[3].option);
      cy.get(`[data-testid="${METRIC}"]`).should('contain', 'Bandwidth (GB/s)');
      cy.get(legendLabel('local_copy_bf16_512')).should('have.text', '512 B message');
      cy.get(legendLabel('local_copy_bf16_2048')).should('have.text', '2 KiB message');
      chooseOption(COMPARISON, STATES[2].option);
      cy.get(legendLabel('shm_barrier_bf16')).should('have.text', 'Shared HBM + core_barrier');
      chooseOption(METRIC, 'Op latency (cycles)');
      cy.get(legendLabel('shm_barrier_bf16')).should('have.text', 'Shared HBM + core_barrier');
    });

    it('draws the chart on /zh', () => {
      // Chinese copy is pending the translation pass: check only that the page draws the chart.
      cy.visit(trainium3Path(SLUG, 'zh'), dismissStarModal);
      cy.get(`[data-testid="${COMPARISON}"]`).should('be.visible');
      cy.get(`[data-testid="${METRIC}"]`).should('be.visible');
      chartPoints(chartId('sendrecv')).should('have.length', 16);
      cy.get('[data-testid="chart-legend"] label[for^="checkbox-"]').should('have.length', 2);
    });
  });
}
