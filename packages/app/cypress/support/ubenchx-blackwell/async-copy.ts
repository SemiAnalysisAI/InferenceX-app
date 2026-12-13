import {
  blackwellApi,
  blackwellPath,
  chartPoint,
  chartPoints,
  chooseOption,
  dismissStarModal,
  expectLegendSections,
  expectOptions,
  expectSeriesPoints,
  legendLabel,
  referenceLines,
} from './common';

const SLUG = 'async-copy';
const CHART = 'blackwell-async-copy';
const TOOLTIP = `[data-chart-tooltip="${CHART}"]`;
const METRIC = 'blackwell-async-copy-metric';
const CONFIG = 'blackwell-async-copy-config';
const GROUPING = 'blackwell-async-copy-grouping';
const control = (testId: string) => cy.get(`[data-testid="${testId}"]`);
const KIB = 1024;

const THROUGHPUT = 'Throughput (TB/s)';
const MBU = 'Memory bandwidth utilization (MBU)';
const LATENCY = 'Latency (ns)';
const LOAD_SIZES = ['4 B', '8 B', '16 B'];

type ApiRow = Record<string, number | boolean>;
interface ApiChart {
  id: string;
  references: { key: string; value: number }[];
  series: { key: string; rows: ApiRow[] }[];
}

/** The `best` rows of one API series as `[bytes in flight, value]`, by rising bytes. */
const bestPoints = (chart: ApiChart, series: string, column: string) =>
  chart.series
    .find((entry) => entry.key === series)!
    .rows.filter((row) => row.best === true)
    .map((row) => [row.bytes_in_flight as number, row[column] as number] as const)
    .toSorted((a, b) => a[0] - b[0]);

const withCharts = (callback: (charts: Record<string, ApiChart>) => void) =>
  cy.request(blackwellApi(SLUG)).then(({ body }) => {
    expect(body.params).to.deep.eq({ hardware: 'blackwell', test: SLUG });
    callback(Object.fromEntries((body.charts as ApiChart[]).map((chart) => [chart.id, chart])));
  });

export function asyncCopyTests() {
  describe('Async copy (LDGSTS)', () => {
    it('draws the MHA sweep by load size against the 8 TB/s of HBM, as the API serves it', () => {
      cy.visit(blackwellPath(SLUG), dismissStarModal);
      cy.contains('h1', 'uBenchX Microbenchmarks').should('be.visible');
      cy.get('[data-testid="ubenchx-test-select"]').should('contain', 'Async Copy (LDGSTS)');
      cy.contains('h2', 'Async copy (LDGSTS) throughput by load size, MHA kernel configurations')
        .should('be.visible')
        .and('contain', 'NVIDIA B200');

      control(METRIC).should('contain', THROUGHPUT);
      control(CONFIG).should('contain', 'MHA');
      control(GROUPING).should('not.exist');
      expectOptions(METRIC, [THROUGHPUT, MBU, LATENCY]);
      expectOptions(CONFIG, ['MHA', 'MLA']);

      expectLegendSections([['Load size', LOAD_SIZES]]);
      // Twelve bytes-in-flight values per load size, each drawn at its best configuration.
      chartPoints(CHART).should('have.length', 36);
      withCharts((charts) => {
        for (const size of [4, 8, 16])
          expectSeriesPoints(
            CHART,
            `mha-throughput/load_bytes_${size}`,
            bestPoints(charts['mha-throughput'], `load_${size}b`, 'throughput_tbps'),
          );
        expect(charts['mha-throughput'].references[0].value).to.eq(8);
      });
      referenceLines(CHART).should('have.length', 1).and('have.text', 'B200 HBM: 8 TB/s');
      cy.contains(`#${CHART} text`, 'Bytes in flight per SM').should('exist');
      cy.contains(`#${CHART} text`, 'Throughput (TB/s)').should('exist');
      // A log axis of bytes, ticked at powers of two.
      cy.get(`#${CHART} g.x-axis g.tick text`).should(($ticks) => {
        expect([...$ticks].map((tick) => tick.textContent)).to.deep.eq([
          '256 B',
          '512 B',
          '1 KiB',
          '2 KiB',
          '4 KiB',
          '8 KiB',
          '16 KiB',
          '32 KiB',
          '64 KiB',
        ]);
      });
      cy.get(`#${CHART} circle.trn3-flag`).should('have.length', 0);

      cy.get('[data-testid="blackwell-async-copy-sources"] a').should(($links) => {
        expect([...$links].map((link) => link.textContent)).to.deep.eq([
          'ldgsts_tput_mha_results.csv',
          'ldgsts_tput_mla_results.csv',
          'ldgsts_lat_results.csv',
        ]);
      });
    });

    it('names the configuration behind a point in its tooltip', () => {
      cy.visit(blackwellPath(SLUG), dismissStarModal);
      chartPoint(CHART, 'mha-throughput/load_bytes_16', 32 * KIB).trigger('mouseenter', {
        force: true,
      });
      cy.get(TOOLTIP)
        .should('be.visible')
        .and('contain', '32 KiB in flight per SM')
        .and('contain', '4 CTAs per SM · 2 stages · 8 warps · 16 B loads')
        .and('contain', '6.55 TB/s')
        .and('contain', '81.9%')
        .and('contain', 'Configurations measured here');
    });

    it('redraws the same points as memory bandwidth utilization, with the reference at 100%', () => {
      cy.visit(blackwellPath(SLUG), dismissStarModal);
      chooseOption(METRIC, MBU);
      cy.contains(
        'h2',
        'Async copy (LDGSTS) memory bandwidth utilization by load size, MHA kernel configurations',
      ).should('be.visible');
      control(CONFIG).should('contain', 'MHA');
      chartPoints(CHART).should('have.length', 36);
      withCharts((charts) =>
        expectSeriesPoints(
          CHART,
          'mha-throughput/load_bytes_16',
          bestPoints(charts['mha-throughput'], 'load_16b', 'mbu_pct'),
        ),
      );
      referenceLines(CHART).should('have.length', 1).and('have.text', '100% MBU: 8 TB/s');
      cy.contains(`#${CHART} text`, 'Memory bandwidth utilization (MBU, %)').should('exist');
    });

    it('draws the MLA sweep by stages or by load warps and rings the kernel’s own configuration', () => {
      cy.visit(blackwellPath(SLUG), dismissStarModal);
      chooseOption(CONFIG, 'MLA');
      cy.contains('h2', 'Async copy (LDGSTS) throughput, MLA kernel configurations')
        .should('be.visible')
        .and('contain', '1 CTA per SM, 16 B loads');
      control(GROUPING).should('contain', 'Pipeline stages');
      expectOptions(GROUPING, ['Pipeline stages', 'Load warps']);
      expectLegendSections([
        ['Pipeline stages', ['4 stages', '8 stages', '12 stages', '16 stages']],
      ]);
      chartPoints(CHART).should('have.length', 11);
      withCharts((charts) => {
        for (const stages of [4, 8, 12, 16])
          expectSeriesPoints(
            CHART,
            `mla-throughput/stages_${stages}`,
            bestPoints(charts['mla-throughput'], `stages_${stages}`, 'throughput_tbps'),
          );
      });
      // 12 stages and 2 load warps is what the FlashInfer MLA kernel runs.
      cy.get(`#${CHART} circle.trn3-flag`).should('have.length', 1);
      chartPoint(CHART, 'mla-throughput/stages_12', 12 * KIB).trigger('mouseenter', {
        force: true,
      });
      cy.get(TOOLTIP)
        .should('be.visible')
        .and('contain', '1 CTA per SM · 12 stages · 2 warps · 16 B loads')
        .and('contain', '2.26 TB/s')
        .and('contain', 'The configuration of the FlashInfer MLA kernel')
        .and('not.contain', 'Configurations measured here');

      chooseOption(GROUPING, 'Load warps');
      expectLegendSections([['Load warps', ['2 warps', '4 warps', '8 warps']]]);
      chartPoints(CHART).should('have.length', 11);
      chartPoints(CHART, 'mla-throughput/load_warps_2').should('have.length', 4);
      cy.get(`#${CHART} circle.trn3-flag`).should('have.length', 1);
      referenceLines(CHART).should('have.length', 1).and('have.text', 'B200 HBM: 8 TB/s');

      // Back on MHA the grouping has nothing to group, and it comes back with MLA as it was left.
      chooseOption(CONFIG, 'MHA');
      control(GROUPING).should('not.exist');
      chartPoints(CHART).should('have.length', 36);
      chooseOption(CONFIG, 'MLA');
      control(GROUPING).should('contain', 'Load warps');
    });

    it('draws latency as one sweep of its own: no kernel config and no reference', () => {
      cy.visit(blackwellPath(SLUG), dismissStarModal);
      chooseOption(CONFIG, 'MLA');
      chooseOption(METRIC, LATENCY);
      cy.contains('h2', 'Async copy (LDGSTS) latency of one load')
        .should('be.visible')
        .and('contain', 'one load per thread, no pipeline');
      control(CONFIG).should('not.exist');
      control(GROUPING).should('not.exist');
      // One line over every load size: the best configuration at each bytes in flight.
      expectLegendSections([['', ['LDGSTS']]]);
      chartPoints(CHART).should('have.length', 14);
      withCharts((charts) => {
        expect(charts.latency.series.map((entry) => entry.key)).to.deep.eq(['ldgsts']);
        expectSeriesPoints(
          CHART,
          'latency/ldgsts',
          bestPoints(charts.latency, 'ldgsts', 'latency_ns'),
        );
      });
      referenceLines(CHART).should('have.length', 0);
      cy.get(`#${CHART} circle.trn3-flag`).should('have.length', 0);
      cy.contains(`#${CHART} text`, 'Latency of one load (ns)').should('exist');
      chartPoint(CHART, 'latency/ldgsts', 128).trigger('mouseenter', { force: true });
      cy.get(TOOLTIP)
        .should('be.visible')
        .and('contain', '128 B in flight per SM')
        .and('contain', '1 CTA per SM · 1 warp · 4 B loads')
        .and('contain', '611 ns (1,200 cycles)')
        .and('contain', '658 to 2,162 cycles');

      // The kernel config comes back with throughput, as it was left.
      chooseOption(METRIC, THROUGHPUT);
      control(CONFIG).should('contain', 'MLA');
      chartPoints(CHART).should('have.length', 11);
    });

    it('hides a load size from the legend and keeps the other two', () => {
      cy.visit(blackwellPath(SLUG), dismissStarModal);
      chartPoints(CHART).should('have.length', 36);
      cy.get(`[data-testid="${CHART}-reset-filter"]`).should('be.disabled');
      cy.get(legendLabel('mha-throughput/load_bytes_4')).click();
      chartPoints(CHART).should('have.length', 24);
      chartPoints(CHART, 'mha-throughput/load_bytes_4').should('have.length', 0);
      cy.get(`[data-testid="${CHART}-reset-filter"]`).should('be.enabled').click();
      chartPoints(CHART).should('have.length', 36);
      cy.get(`[data-testid="${CHART}-reset-filter"]`).should('be.disabled');
    });

    it('keeps the byte ticks apart on a phone by dropping every second or third one', () => {
      cy.viewport(390, 844);
      cy.visit(blackwellPath(SLUG), dismissStarModal);
      chartPoints(CHART).should('have.length', 36);
      cy.get(`#${CHART} g.x-axis g.tick text`).should(($ticks) => {
        const labels = [...$ticks].map((tick) => tick.textContent);
        // Counted from the first tick, so the axis still starts at 256 B.
        expect(labels[0]).to.eq('256 B');
        expect(labels.length).to.be.within(3, 5);
        const boxes = [...$ticks].map((tick) => tick.getBoundingClientRect());
        for (const [index, box] of boxes.entries())
          if (index > 0) expect(box.left, labels[index]!).to.be.greaterThan(boxes[index - 1].right);
      });
    });

    it('serves the same graph under /zh and keeps the prefix in the menu', () => {
      cy.visit(blackwellPath(SLUG, 'zh'), dismissStarModal);
      cy.get('html').should('have.attr', 'lang', 'zh-CN');
      chartPoints(CHART).should('have.length', 36);
      cy.get('[data-testid="ubenchx-set-blackwell"]').should('have.attr', 'aria-pressed', 'true');
      cy.get('[data-testid="ubenchx-set-all"]').click();
      cy.location('pathname').should('equal', '/zh/ubx/mem-bw');
    });
  });
}
