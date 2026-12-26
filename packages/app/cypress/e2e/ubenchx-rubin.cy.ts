import { assertSelectedSet } from '../support/ubenchx-sets';
import { chartPoint, chartPoints, chooseOption } from '../support/ubenchx-trainium3/common';

const SWEEP = 'rubin-latency-sweep';
const MMA = 'rubin-mma-shapes';
const BEST_K = 'rubin-mma-best-k';
const POWER = 'rubin-power-throttling';
/** The element formats of the power run, as the legend lists them: by sustained throughput. */
const POWER_LEGEND = [
  ['mxfp4-k128', 'MXFP4 (K=128)'],
  ['nvfp4-k128', 'NVFP4 (K=128)'],
  ['nvfp4-k64', 'NVFP4 (K=64)'],
  ['fp8-k64', 'FP8 E4M3 (K=64)'],
  ['mxfp8-k64', 'MXFP8 (K=64)'],
  ['fp6-k32', 'FP6 E2M3 (K=32)'],
  ['fp8-k32', 'FP8 E4M3 (K=32)'],
  ['bf16', 'BF16 (K=16)'],
  ['fp16', 'FP16 (K=16)'],
  ['tf32', 'TF32 (K=8)'],
] as const;
interface PowerSeries {
  format: string;
  sustained: { tflops: number };
  points: { t: number; tflops: number; min: number; max: number }[];
}
const legendLabel = (seriesKey: string) =>
  `[data-testid="chart-legend"] label[for="checkbox-${seriesKey}"]`;

describe('uBenchX Rubin set', () => {
  for (const prefix of ['', '/zh'])
    it(`draws the SM-to-SM heatmap with its block means${prefix && ' in Chinese'}`, () => {
      cy.visit(`${prefix}/ubx/rubin/sm-l2-latency`);
      if (!prefix) assertSelectedSet('rubin');
      cy.get('[data-testid="sm-l2-heatmap"] svg image').should('have.attr', 'href');
      cy.get('[data-testid="sm-l2-block-mean"]').should('have.length', 4);
      cy.get('[data-testid="sm-l2-block-mean"]').first().should('contain', '29.3');
      // The measured TPC skyline of the same run is the second half of the subtitle, per die.
      cy.contains(prefix ? 'TPC Skyline：22 个 GPC，106 个 TPC' : 'TPC skyline: 22 GPCs, 106 TPCs')
        .should('contain', 'die 0 [14, 12, 12, 8, 1, 1, 1, 1, 1]')
        .and('contain', 'die 1 [14, 12, 12, 8, 1, 1, 1, 1, 1, 1, 1, 1, 1]');
    });

  it('draws the latency sweep: a line per placement, the remote-L2 mark and both cross-die gaps', () => {
    cy.visit('/ubx/rubin/latency-sweep');
    assertSelectedSet('rubin');
    cy.get(`#${SWEEP}`).should('be.visible');
    for (const key of ['own', 'other', 'default', 'remote-l2', 'gap-hbm', 'gap-l2'])
      cy.get(legendLabel(key)).should('exist');
    // Both cross-die marks span the same +402 cycles, one in HBM and one in L2, and each
    // carries the gap beside the mark itself, not in the legend alone.
    cy.get(legendLabel('gap-hbm')).should('contain', '+402.3');
    cy.get(legendLabel('gap-l2')).should('contain', '+402.1');
    cy.get(`#${SWEEP} [data-annotation="gap-hbm"]`).should('have.text', '+402.3 cycles');
    cy.get(`#${SWEEP} [data-annotation="gap-l2"]`).should('have.text', '+402.1 cycles');
    // The hops are drawn as lines, with no p25 to p75 band around them.
    cy.get(`#${SWEEP} [data-band]`).should('not.exist');
    // The three cache marks stand on the x axis.
    cy.get(`#${SWEEP}`)
      .should('contain', 'L1, 256 KiB')
      .and('contain', 'One die’s L2, 64 MiB')
      .and('contain', 'L2, 128 MiB');
  });

  it('serves the sweep the page draws through the read-only API', () => {
    cy.request('/api/v1/views/ubenchx?hardware=rubin&test=latency-sweep').then(({ body }) => {
      expect(body.params).to.deep.equal({ hardware: 'rubin', test: 'latency-sweep' });
      const placements = body.latencySweep.series.map(
        (entry: { placement: string }) => entry.placement,
      );
      expect(placements).to.deep.equal(['own', 'other', 'default']);
      for (const entry of body.latencySweep.series) expect(entry.points).to.have.length(97);
      expect(body.latencySweep.remoteL2.cycles).to.equal(715);
      // The plateaus the figure labels: the cross-die penalty is the +402 cycles of exp 042.
      const plateau = (placement: string) =>
        body.latencySweep.series
          .find((entry: { placement: string }) => entry.placement === placement)
          .points.at(-1).mean;
      expect(plateau('own')).to.be.closeTo(720, 0.5);
      expect(plateau('other')).to.be.closeTo(1123, 0.5);
      expect(plateau('other') - plateau('own')).to.be.closeTo(402, 0.5);
      expect(body.charts).to.equal(undefined);
    });
  });

  it('draws every MMA shape against its marketed rate', () => {
    cy.visit('/ubx/rubin/mma-shapes');
    assertSelectedSet('rubin');
    cy.get(`#${MMA}`).should('be.visible');
    // NVFP4 dense opens the page: the marketed line at 512 x K 128 takes the place of its peak.
    cy.get(`#${MMA} [data-reference="marketed"]`).should('contain', 'Marketed: 65,536');
    cy.get(`#${MMA} [data-reference="peak-128"]`).should('not.exist');
    cy.get(`#${MMA} [data-reference="peak-64"]`).should('exist');
    cy.get(`#${MMA} [data-reference="peak-96"]`).should('exist');
    // A SOL line for each shape shared memory binds: A from SMEM, never A from TMEM here.
    cy.get(legendLabel('128-1-128-smem-sol')).should('exist');
    cy.get(legendLabel('128-1-128-tmem-sol')).should('not.exist');
    // The sparse instruction says it is preliminary.
    chooseOption('rubin-mma-shapes-format', 'NVFP4 sparse (tcgen05.mma.sp)');
    cy.get(`#${MMA} [data-reference="marketed"]`).should('contain', 'Marketed: 98,304');
    cy.contains('preliminary: one tray, one night, no second run').should('be.visible');
    // Sparse K 192 on one SM reads more B than the math hides, even with A in TMEM.
    cy.get(legendLabel('192-1-128-tmem-sol')).should('exist');
  });

  it('serves the MMA shapes through the read-only API', () => {
    cy.request('/api/v1/views/ubenchx?hardware=rubin&test=mma-shapes').then(({ body }) => {
      expect(body.params).to.deep.equal({ hardware: 'rubin', test: 'mma-shapes' });
      expect(body.mmaShapes.series).to.have.length(52);
      expect(body.marketedFlopPerCycleSm).to.deep.equal({
        bf16: 8192,
        fp8: 32768,
        mxfp8: 32768,
        nvfp4: 65536,
        'nvfp4-sparse': 98304,
      });
      const sparse = body.mmaShapes.series.find(
        (entry: { format: string; k: number; ctaGroup: number; source: string }) =>
          entry.format === 'nvfp4-sparse' &&
          entry.k === 192 &&
          entry.ctaGroup === 2 &&
          entry.source === 'tmem',
      );
      expect(sparse.points.at(-1).flopPerCycleSm).to.equal(98109.9);
      expect(body.charts).to.equal(undefined);
    });
  });

  it('draws the best rate of each format at each K as bars, under each marketed line', () => {
    cy.visit('/ubx/rubin/mma-best-k');
    assertSelectedSet('rubin');
    cy.get(`#${BEST_K}`).should('be.visible');
    cy.get(`#${BEST_K} .rubin-mma-bar`).should('have.length', 10);
    cy.get(`#${BEST_K} .rubin-mma-marketed[data-format="nvfp4"]`).should(
      'contain',
      'Marketed 65,536',
    );
    cy.get(`#${BEST_K} .rubin-mma-marketed[data-format="fp8"]`).should(
      'contain',
      'Marketed 32,768',
    );
    cy.get(`#${BEST_K} .rubin-mma-marketed[data-format="mxfp8"]`).should(
      'contain',
      'Marketed 32,768',
    );
    // Selecting a K in the legend isolates its bars: K 64 is in FP8, MXFP8 and dense NVFP4.
    cy.get(legendLabel('k-64')).click();
    cy.get(`#${BEST_K} .rubin-mma-bar`).should('have.length', 3);
    cy.request('/api/v1/views/ubenchx?hardware=rubin&test=mma-best-k').then(({ body }) => {
      expect(body.mmaBestPerK).to.have.length(10);
      expect(body.marketedFlopPerCycleSm).to.deep.equal({
        bf16: 8192,
        fp8: 32768,
        mxfp8: 32768,
        nvfp4: 65536,
        'nvfp4-sparse': 98304,
      });
    });
  });

  it('draws tensor core throughput over time on a log time axis, a line per element format', () => {
    cy.visit('/ubx/rubin/power-throttling');
    assertSelectedSet('rubin');
    cy.get(`#${POWER}`).should('be.visible');
    cy.get(`#${POWER} path.line-path`).should('have.length', POWER_LEGEND.length);
    // The legend lists the formats as their lines end, the highest sustained throughput first.
    cy.get('[data-testid="chart-legend"] label[for^="checkbox-"]').should(($labels) => {
      expect([...$labels].map((label) => label.getAttribute('for'))).to.deep.eq(
        POWER_LEGEND.map(([key]) => `checkbox-${key}`),
      );
    });
    for (const [key, label] of POWER_LEGEND) cy.get(legendLabel(key)).should('contain', label);
    // The time axis is logarithmic: each decade from 10 ms to 100 s takes the same width.
    cy.get(`#${POWER} .x-axis .tick`).should(($ticks) => {
      const at = (label: string) => {
        const tick = [...$ticks].find(
          (entry) => entry.querySelector('text')?.textContent === label,
        );
        expect(tick, `the ${label} s tick`).to.not.equal(undefined);
        return tick!.querySelector('line')!.getBoundingClientRect().left;
      };
      const decades = ['0.01', '0.1', '1', '10', '100'].map(at);
      const widths = decades.slice(1).map((left, index) => left - decades[index]);
      for (const width of widths) {
        expect(width).to.be.greaterThan(40);
        expect(width).to.be.closeTo(widths[0], 1);
      }
    });
    cy.get(`#${POWER}`)
      .should('contain', 'Time since the load started (s)')
      .and('contain', 'TFLOP/s per GPU');
    // Lines alone: the lowest and the highest GPU are in the tooltip and the CSV, not a band.
    cy.get(`#${POWER} [data-band]`).should('not.exist');
    cy.contains('preliminary: one tray, one night').should('be.visible');
    // Every drawn point is a row of the read-only API, and no point stands at time zero.
    cy.request('/api/v1/views/ubenchx?hardware=rubin&test=power-throttling').then(({ body }) => {
      expect(body.params).to.deep.equal({ hardware: 'rubin', test: 'power-throttling' });
      const series = body.powerThrottling.series as PowerSeries[];
      expect(series).to.have.length(POWER_LEGEND.length);
      for (const entry of series) {
        expect(entry.points[0].t).to.equal(0.01);
        expect(entry.points.at(-1)!.t).to.equal(180);
        chartPoints(POWER, entry.format).should(($points) => {
          const drawn = [...$points]
            .map((point) => (point as unknown as { __data__: { x: number; y: number } }).__data__)
            .toSorted((first, second) => first.x - second.x)
            .map(({ x, y }) => [x, y]);
          expect(drawn).to.deep.eq(entry.points.map((point) => [point.t, point.tflops]));
        });
      }
      // The sustained throughput of the run's headline, in TFLOP/s per GPU.
      const sustained = (format: string) =>
        series.find((entry) => entry.format === format)!.sustained.tflops;
      expect(sustained('bf16')).to.equal(3555.7);
      expect(sustained('fp8-k64')).to.equal(9592.9);
      expect(sustained('nvfp4-k128')).to.equal(20678.8);
      expect(body.charts).to.equal(undefined);
    });
    // The tooltip of a point names its window and the sustained level of its format.
    chartPoint(POWER, 'nvfp4-k128', 180).trigger('mouseenter', { force: true });
    cy.get(`[data-chart-tooltip="${POWER}"]`)
      .should('contain', '179 to 180 s')
      .and('contain', 'NVFP4 (K=128)')
      .and('contain', '20,679 TFLOP/s · 61.4%')
      .and('contain', '1,493 MHz · 2,285 W');
    // Selecting a format in the legend isolates its line.
    cy.get(legendLabel('bf16')).click();
    cy.get(`#${POWER} path.line-path`).should('have.length', 1);
  });

  it('draws the power throttling chart on /zh', () => {
    cy.visit('/zh/ubx/rubin/power-throttling');
    cy.get(`#${POWER}`).should('be.visible');
    cy.get(`#${POWER} path.line-path`).should('have.length', POWER_LEGEND.length);
    cy.contains('功耗上限下 tcgen05.mma 吞吐量随时间的变化').should('be.visible');
    cy.get(`#${POWER}`).should('contain', '负载开始后的时间（s）').and('contain', '单 GPU TFLOP/s');
    cy.get(legendLabel('nvfp4-k128')).should('contain', 'NVFP4 (K=128)');
  });

  it('draws the sweep on /zh', () => {
    cy.visit('/zh/ubx/rubin/latency-sweep');
    cy.get(`#${SWEEP}`).should('be.visible');
    cy.get(legendLabel('own')).should('contain', '链表位于该 SM 所属的局部性域');
    cy.get(`#${SWEEP}`).should('contain', '单个 die 的 L2，64 MiB');
  });
});
