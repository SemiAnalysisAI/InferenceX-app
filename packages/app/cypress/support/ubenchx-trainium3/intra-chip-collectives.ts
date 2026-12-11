import { INTRA_CHIP_COLLECTIVES_RESULT } from '@/components/ubenchx/trainium3/intra-chip-collectives/result';

import {
  chartPoint,
  chartPoints,
  chooseOption,
  dismissStarModal,
  legendLabel,
  trainium3Path,
} from './common';

const SLUG = 'intra-chip-collectives';
const ALL = 'trainium3-intra-chip-all';
const REDUCE_SCATTER = 'trainium3-intra-chip-reduce_scatter';
const COLLECTIVE_SELECT = 'trainium3-intra-chip-collective';
const METRIC_SELECT = 'trainium3-intra-chip-metric';

const KIB = 1024;
const MIB = 1024 * KIB;

const SERIES = INTRA_CHIP_COLLECTIVES_RESULT.charts[0].series;
const TOTAL = SERIES.reduce((sum, series) => sum + series.rows.length, 0);
const rowsOf = (key: string) => SERIES.find((series) => series.key === key)!.rows;
const cell = (key: string, bytes: number, column: string) =>
  rowsOf(key).find((row) => row.size_bytes === bytes)![column] as number;

const tooltip = (chartId: string) => cy.get(`[data-chart-tooltip="${chartId}"]`);
/** The tooltip's text without the zero-width spaces that let a file name wrap. */
const tooltipText = ($tooltip: JQuery) => $tooltip.text().replaceAll('\u200B', '');

export function intraChipCollectivesTests() {
  describe('Trainium3 intra-chip collectives', () => {
    it('draws every measured point of the eight series, with peaks in the legend and exact tooltips', () => {
      cy.visit(trainium3Path(SLUG), dismissStarModal);
      cy.get('meta[name="robots"]').should('have.attr', 'content').and('contain', 'noindex');
      cy.get('link[rel="alternate"][hreflang="zh-CN"]')
        .invoke('attr', 'href')
        .should('include', `/zh/ubx/trainium3/${SLUG}`);
      cy.get('[data-testid="ubenchx-test-select"]').should('contain', 'Intra-Chip Collectives');
      cy.contains(
        'h2',
        'Collective bus bandwidth on one Trainium3, HBM and SBUF buffers: pre-release build, Neuron runtime 2.35+',
      )
        .should('be.visible')
        .and(
          'contain',
          'driver 2.x.13366.0, runtime-lib 2.x.96811.0, collectives 2.x.95106.0, tools 2.0.32995.0',
        )
        .invoke('text')
        .should('not.match', /after|before/iu);

      expect(TOTAL).to.equal(199);
      chartPoints(ALL).should('have.length', TOTAL);
      for (const series of SERIES)
        chartPoints(ALL, series.key).should('have.length', series.rows.length);
      // Nothing here is a specification line or a caveated point.
      cy.get(`#${ALL} g.trn3-reference`).should('not.exist');
      cy.get(`#${ALL} circle.trn3-flag`).should('not.exist');
      // An SBUF line stops at its last result: no marker beyond 16 MiB for all-reduce.
      chartPoints(ALL, 'all_reduce_sbuf').should(($points) => {
        const sizes = [...$points].map(
          (point) => (point as unknown as { __data__: { x: number } }).__data__.x,
        );
        expect(Math.max(...sizes)).to.equal(16 * MIB);
      });

      const legend = {
        all_gather_hbm: 'All-gather HBM: 423 GB/s @ 512 MiB',
        all_gather_sbuf: 'All-gather SBUF: 261 GB/s @ 24 MiB',
        all_reduce_hbm: 'All-reduce HBM: 505 GB/s @ 64 MiB',
        all_reduce_sbuf: 'All-reduce SBUF: 222 GB/s @ 6 MiB',
        reduce_scatter_hbm: 'Reduce-scatter HBM: 530 GB/s @ 256 MiB',
        reduce_scatter_sbuf: 'Reduce-scatter SBUF: 181 GB/s @ 2 MiB',
        all_to_all_hbm: 'All-to-all HBM: 294 GB/s @ 2 GiB',
        all_to_all_sbuf: 'All-to-all SBUF: 277 GB/s @ 16 MiB',
      };
      for (const [key, label] of Object.entries(legend))
        cy.get(legendLabel(key)).should('contain', label);
      cy.get('[data-testid="chart-legend"] [data-testid="legend-line-swatch"]').should(
        'have.length',
        8,
      );

      chartPoint(ALL, 'all_reduce_hbm', 64 * MIB).trigger('mouseenter', { force: true });
      tooltip(ALL)
        .should('contain', '64 MiB')
        .and('contain', 'All-reduce · HBM to HBM')
        .and('contain', '505 GB/s')
        .and('contain', '337 GB/s')
        .and('contain', '199.26 µs')
        .and('contain', 'Mesh')
        .and('contain', 'Buffer bytes per rank')
        .and('contain', 'Timed iterations')
        .and('not.contain', 'Largest SBUF size')
        .and(($tooltip) => {
          expect(tooltipText($tooltip)).to.contain(
            'Source file: trn3_48xlarge_rev2_2026-11-19_prerelease_intrachip_cc.csv',
          );
        });
      chartPoint(ALL, 'reduce_scatter_hbm', 384 * MIB).trigger('mouseenter', { force: true });
      tooltip(ALL)
        .should('contain', 'Reduce-scatter · HBM to HBM')
        .and('contain', '255 GB/s')
        .and('contain', 'Ring')
        .and('contain', 'Input bytes')
        .and(($tooltip) => {
          expect(tooltipText($tooltip)).to.contain('prerelease_intrachip_cc_ext.csv');
        });
      chartPoint(ALL, 'all_reduce_sbuf', 16 * MIB).trigger('mouseenter', { force: true });
      tooltip(ALL)
        .should('contain', 'All-reduce · SBUF to SBUF')
        .and('contain', '194 GB/s')
        .and(
          'contain',
          'Largest SBUF size with a result for this collective. The run script also requests 24 MiB, which left no result.',
        );
      chartPoint(ALL, 'all_gather_sbuf', 24 * MIB).trigger('mouseenter', { force: true });
      tooltip(ALL)
        .should('contain', '261 GB/s')
        .and('contain', 'Output bytes')
        .and('contain', 'Largest SBUF size the run script requests.');

      cy.get(`[data-testid="trainium3-${SLUG}-notes"]`)
        .should('contain', 'Bus bandwidth is nccom-test’s normalized rate, not bytes on a wire')
        .and('contain', 'This is one placement on one Trainium3')
        .and('contain', 'those runs left none')
        .and(
          'contain',
          'In four respects the text of the SemiAnalysis Trainium3 article appears to describe a newer run than these public files',
        );
      cy.get(`[data-testid="trainium3-${SLUG}-sources"] a`)
        .should('have.length', 3)
        .each(($link, index) => {
          expect($link.attr('href')).to.equal(
            INTRA_CHIP_COLLECTIVES_RESULT.metadata.sources[index].url,
          );
        });
    });

    it('isolates one collective, switches to latency, and hides a series from the legend', () => {
      cy.visit(trainium3Path(SLUG), dismissStarModal);
      chartPoints(ALL).should('have.length', TOTAL);

      chooseOption(COLLECTIVE_SELECT, 'Reduce-scatter');
      cy.contains('h2', 'Reduce-scatter bus bandwidth on one Trainium3').should('be.visible');
      chartPoints(REDUCE_SCATTER).should('have.length', 50);
      chartPoints(REDUCE_SCATTER, 'reduce_scatter_hbm').should('have.length', 32);
      chartPoints(REDUCE_SCATTER, 'reduce_scatter_sbuf').should('have.length', 18);
      cy.get('[data-testid="chart-legend"] label').should('have.length', 2);
      cy.get(legendLabel('reduce_scatter_hbm'))
        .invoke('text')
        .should('equal', 'HBM: 530 GB/s @ 256 MiB');
      cy.get(legendLabel('reduce_scatter_sbuf'))
        .invoke('text')
        .should('equal', 'SBUF: 181 GB/s @ 2 MiB');
      chartPoint(REDUCE_SCATTER, 'reduce_scatter_hbm', 256 * MIB).should(($point) => {
        const { y } = ($point[0] as unknown as { __data__: { y: number } }).__data__;
        expect(y).to.equal(cell('reduce_scatter_hbm', 256 * MIB, 'bus_bandwidth_gbps'));
      });

      chooseOption(METRIC_SELECT, 'Latency (µs)');
      cy.contains('h2', 'Reduce-scatter latency on one Trainium3').should('be.visible');
      cy.contains(`#${REDUCE_SCATTER} text`, 'Average time of one collective (µs)').should('exist');
      chartPoints(REDUCE_SCATTER).should('have.length', 50);
      chartPoint(REDUCE_SCATTER, 'reduce_scatter_sbuf', 512).should(($point) => {
        const { y } = ($point[0] as unknown as { __data__: { y: number } }).__data__;
        expect(y).to.equal(13.46);
        expect(y).to.equal(cell('reduce_scatter_sbuf', 512, 'time_us'));
      });
      // The peak in the legend is a bus bandwidth, so the latency legend carries the name alone.
      cy.get(legendLabel('reduce_scatter_hbm')).invoke('text').should('equal', 'HBM');
      chartPoint(REDUCE_SCATTER, 'reduce_scatter_hbm', 4096 * MIB).trigger('mouseenter', {
        force: true,
      });
      tooltip(REDUCE_SCATTER)
        .should('contain', '4 GiB')
        .and('contain', '12,519.62 µs')
        .and('contain', '257 GB/s')
        .and('contain', 'Ring');
      cy.get(`[data-testid="trainium3-${SLUG}-notes"]`)
        .should('contain', 'Latency is the average time of one collective over 50 timed iterations')
        .and('not.contain', 'Bus bandwidth is nccom-test’s normalized rate');

      chooseOption(COLLECTIVE_SELECT, 'All collectives');
      chartPoints(ALL).should('have.length', TOTAL);
      cy.get(legendLabel('all_to_all_hbm')).should('have.text', 'All-to-all HBM').click();
      chartPoints(ALL, 'all_to_all_hbm').should('have.length', 0);
      chartPoints(ALL).should('have.length', TOTAL - 32);
      cy.get(`[data-testid="${ALL}-reset-filter"]`).click();
      chartPoints(ALL).should('have.length', TOTAL);
    });

    it('renders the Chinese page with translated controls, legend, tooltip and notes', () => {
      cy.visit(trainium3Path(SLUG, 'zh'), dismissStarModal);
      cy.get('[data-testid="ubenchx-test-select"]').should('contain', '芯片内集合通信');
      cy.contains(
        'h2',
        '集合通信：单颗 Trainium3 上的总线带宽，HBM 与 SBUF 缓冲区对比（预发布版本，Neuron runtime 2.35+）',
      ).should('be.visible');
      chartPoints(ALL).should('have.length', TOTAL);
      cy.get(legendLabel('all_gather_hbm')).should('contain', 'All-gather HBM：423 GB/s @ 512 MiB');
      chartPoint(ALL, 'all_to_all_sbuf', 16 * MIB).trigger('mouseenter', { force: true });
      tooltip(ALL)
        .should('contain', 'All-to-all · SBUF 到 SBUF')
        .and('contain', '总线带宽')
        .and('contain', '277 GB/s')
        .and('contain', '每个 rank 的缓冲区字节数')
        .and('contain', '运行脚本还请求了 24 MiB，但没有留下结果。')
        .and(($tooltip) => {
          expect(tooltipText($tooltip)).to.contain(
            '数据文件：trn3_48xlarge_rev2_2026-11-20_prerelease_intrachip_cc_sbuf_a2a.csv',
          );
        });

      chooseOption(COLLECTIVE_SELECT, 'All-gather');
      cy.contains('h2', 'All-gather：单颗 Trainium3 上的总线带宽').should('be.visible');
      chartPoints('trainium3-intra-chip-all_gather').should('have.length', 49);
      chooseOption(METRIC_SELECT, '延迟（µs）');
      cy.contains('h2', 'All-gather：单颗 Trainium3 上的延迟').should('be.visible');
      cy.get(`[data-testid="trainium3-${SLUG}-notes"]`)
        .should('contain', '延迟指 nccom-test 报告的单次集合通信平均耗时')
        .and('contain', '文章正文有四处与这些公开数据文件不一致');
      cy.get(`[data-testid="trainium3-${SLUG}-methodology-toggle"]`)
        .should('contain', '测试方法')
        .click();
      cy.contains('算法由集合通信库按消息大小选择，并由 nccom-test 报告').should('be.visible');
    });
  });
}
