import { HBM_BANDWIDTH_RESULT } from '@/components/ubenchx/trainium3/hbm-bandwidth/result';

import {
  chartPoint,
  chartPoints,
  chooseOption,
  dismissStarModal,
  legendLabel,
  trainium3Path,
} from './common';

const ONE = 'trainium3-hbm-one-neuroncore';
const CHIP = 'trainium3-hbm-full-chip';
const KERNELS = HBM_BANDWIDTH_RESULT.charts[0].series.map((series) => series.key);

const cell = (chart: number, kernel: string, bytes: number, column: string) =>
  HBM_BANDWIDTH_RESULT.charts[chart].series
    .find((series) => series.key === kernel)!
    .rows.find((row) => row.transfer_bytes === bytes)![column] as number;

export function hbmBandwidthTests() {
  describe('Trainium3 HBM bandwidth', () => {
    it('draws every measured point of one NeuronCore with its reference and partial capture', () => {
      cy.visit(trainium3Path('hbm-bandwidth'), dismissStarModal);
      cy.get('meta[name="robots"]').should('have.attr', 'content').and('contain', 'noindex');
      cy.get('link[rel="alternate"][hreflang="zh-CN"]')
        .invoke('attr', 'href')
        .should('include', '/zh/ubx/trainium3/hbm-bandwidth');
      cy.contains('h2', 'HBM bandwidth by DMA descriptor mode: one NeuronCore').should(
        'be.visible',
      );
      chartPoints(ONE).should('have.length', 42);
      for (const kernel of KERNELS) chartPoints(ONE, kernel).should('have.length', 7);
      // The drawn points are the rows the read-only API returns, value for value.
      cy.request('/api/v1/views/ubenchx?hardware=trainium3&test=hbm-bandwidth').then(({ body }) => {
        expect(body.params).to.deep.eq({ hardware: 'trainium3', test: 'hbm-bandwidth' });
        const chart = body.charts.find((c: { id: string }) => c.id === 'one-neuroncore');
        for (const series of chart.series as {
          key: string;
          rows: { transfer_bytes: number; bandwidth_gbps: number }[];
        }[])
          chartPoints(ONE, series.key).should(($points) => {
            const drawn = [...$points]
              .map((point) => (point as unknown as { __data__: { x: number; y: number } }).__data__)
              .toSorted((a, b) => a.x - b.x)
              .map(({ x, y }) => [x, y]);
            expect(drawn).to.deep.eq(
              series.rows.map((row) => [row.transfer_bytes, row.bandwidth_gbps]),
            );
          });
      });
      cy.get(`#${ONE} g.trn3-reference`)
        .should('have.length', 1)
        .and('contain', 'One NeuronCore’s share of chip HBM: 612.5 GB/s');
      cy.get(`#${ONE} circle.trn3-flag`).should('have.length', 1);
      cy.get(legendLabel('store_hwdge')).should('contain', 'Store, hardware DGE');
      cy.get('[data-testid="chart-legend"] [data-testid="legend-line-swatch"]').should(
        'have.length',
        6,
      );

      chartPoint(ONE, 'store_static', 65536).trigger('mouseenter', { force: true });
      cy.get(`[data-chart-tooltip="${ONE}"]`)
        .should('contain', '64 KiB per copy')
        .and('contain', 'Store (SBUF → HBM) · Static descriptors')
        .and('contain', `${cell(0, 'store_static', 65536, 'bandwidth_gbps').toFixed(1)} GB/s`)
        .and('contain', '88.9%')
        .and('contain', '1,024 copies, 64 MiB')
        .and('not.contain', 'Partial capture');
      chartPoint(ONE, 'store_static', 131072).trigger('mouseenter', { force: true });
      cy.get(`[data-chart-tooltip="${ONE}"]`).should(
        'contain',
        'Partial capture: the trace holds 50% of the burst',
      );

      cy.get('[data-testid="trainium3-hbm-bandwidth-notes"]')
        .should('contain', 'each byte counted once')
        .and('contain', 'not a measured limit');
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

    it('switches scope and metric, and hides a series from the legend', () => {
      cy.visit(trainium3Path('hbm-bandwidth'), dismissStarModal);
      chartPoints(ONE).should('have.length', 42);
      chooseOption('trainium3-hbm-scope', 'Full chip (8 NeuronCores)');
      cy.contains('h2', 'full chip, eight NeuronCores at once').should('be.visible');
      chartPoints(CHIP).should('have.length', 42);
      cy.get(`#${CHIP} g.trn3-reference`).should('contain', 'Chip HBM (AWS): 4.9 TB/s');
      chartPoint(CHIP, 'load_static', 2097152).trigger('mouseenter', { force: true });
      cy.get(`[data-chart-tooltip="${CHIP}"]`)
        .should('contain', '4,805.8 GB/s')
        .and('contain', '98.1%')
        .and('contain', 'One NeuronCore alone')
        .and('contain', `${cell(1, 'load_static', 2097152, 'change_from_alone_pct').toFixed(1)}%`);

      chooseOption('trainium3-hbm-metric', 'Share of reference (%)');
      cy.contains(`#${CHIP} text`, 'Share of reference bandwidth (%)').should('exist');
      chartPoint(CHIP, 'load_static', 2097152).should(($point) => {
        const { y } = ($point[0] as unknown as { __data__: { y: number } }).__data__;
        expect(y).to.be.closeTo(cell(1, 'load_static', 2097152, 'reference_share_pct'), 1e-9);
      });

      cy.get(legendLabel('load_swdge')).click();
      chartPoints(CHIP, 'load_swdge').should('have.length', 0);
      chartPoints(CHIP).should('have.length', 35);
      cy.get(`[data-testid="${CHIP}-reset-filter"]`).click();
      chartPoints(CHIP).should('have.length', 42);
    });

    it('renders the Chinese page with translated controls and notes', () => {
      cy.visit(trainium3Path('hbm-bandwidth', 'zh'), dismissStarModal);
      cy.get('[data-testid="ubenchx-test-select"]').should('contain', 'HBM 带宽');
      cy.contains('h2', '不同 DMA 描述符模式下的 HBM 带宽：单个 NeuronCore').should('be.visible');
      chartPoints(ONE).should('have.length', 42);
      cy.get(legendLabel('load_static')).should('contain', 'Load，静态描述符');
      chooseOption('trainium3-hbm-scope', '整颗芯片（8 个 NeuronCore）');
      chartPoints(CHIP).should('have.length', 42);
      cy.contains('a', 'HBM 拷贝带宽').should('have.attr', 'href', '/zh/ubx/mem-bw');
      cy.get('[data-testid="trainium3-hbm-bandwidth-methodology-toggle"]')
        .should('contain', '测试方法')
        .click();
      cy.contains('三种描述符模式的区别只在于 DMA 描述符的来源').should('be.visible');
    });
  });
}
