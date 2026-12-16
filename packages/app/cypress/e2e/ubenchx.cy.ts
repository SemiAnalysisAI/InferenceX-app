import { runtimeLabel } from '@/components/ubenchx/device-specs';
import { TPC_SKYLINE_RUNS } from '@/components/ubenchx/tpc-skyline-data';
import { BLACKWELL_TEST_SLUGS } from '@/components/ubenchx/blackwell/tests';
import { HUAWEI_DEFAULT_TEST, huaweiTestPath } from '@/components/ubenchx/huawei/tests';
import { TRAINIUM3_TEST_SLUGS } from '@/components/ubenchx/trainium3/tests';

import { chartFrameTests } from '../support/ubenchx-chart-frame';
import { memBwChartTests } from '../support/ubenchx-mem-bw';
import { hideLegendSeries, legendLabel } from '../support/ubenchx-trainium3/common';
import { hbmBandwidthTests } from '../support/ubenchx-trainium3/hbm-bandwidth';
import { psumSbufBandwidthTests } from '../support/ubenchx-trainium3/psum-sbuf-bandwidth';
import { systolicArrayTests } from '../support/ubenchx-trainium3/systolic-array';
import { matmulPerformanceTests } from '../support/ubenchx-trainium3/matmul-performance';
import { powerThrottlingTests } from '../support/ubenchx-trainium3/power-throttling';
import { transcendentalFunctionsTests } from '../support/ubenchx-trainium3/transcendental-functions';
import { intraLncCommunicationTests } from '../support/ubenchx-trainium3/intra-lnc-communication';
import { collectivesTests } from '../support/ubenchx-trainium3/collectives';
import { topologyTests } from '../support/ubenchx-trainium3/topology';
import { heatmapTests } from '../support/ubenchx-trainium3/heatmap';
import { asyncCopyVsTmaTests } from '../support/ubenchx-blackwell/async-copy-vs-tma';
import { asyncCopyTests } from '../support/ubenchx-blackwell/async-copy';
import { coreMemoryProfileTests as huaweiCoreMemoryProfileTests } from '../support/ubenchx-huawei/core-memory-profile';
import { mmaInFlightTests } from '../support/ubenchx-blackwell/mma-in-flight';
import { mmaTests } from '../support/ubenchx-blackwell/mma';
import { tmaMulticastTests } from '../support/ubenchx-blackwell/tma-multicast';
import { tmaTests } from '../support/ubenchx-blackwell/tma';
import { tpcSkylineTests } from '../support/ubenchx-blackwell/tpc-skyline';
import { concurrentPointerChasesTests } from '../support/ubenchx-huawei/concurrent-pointer-chases';
import { dieSharingGroupsTests } from '../support/ubenchx-huawei/die-sharing-groups';
import { gemmTests } from '../support/ubenchx-huawei/gemm';
import { aicpuOffloadTests } from '../support/ubenchx-huawei/aicpu-offload';

const TPC_SKYLINE_GPU_COUNT = Object.keys(TPC_SKYLINE_RUNS).length;

const dismissModal = {
  onBeforeLoad(win: Cypress.AUTWindow) {
    win.localStorage.setItem('inferencex-star-modal-dismissed', String(Date.now()));
  },
};

/** Where an element is drawn on the page. */
const boxOf = (doc: Document, selector: string) =>
  doc.querySelector(selector)!.getBoundingClientRect();

/** Orders table rows by their first cell, to compare two tables whatever their row order. */
const byFirstCell = (a: readonly string[], b: readonly string[]) => a[0].localeCompare(b[0]);

describe('uBenchX hub and test routes', () => {
  it('opens /ubx on the mem-bw view with the Beta title badge and test selector', () => {
    cy.visit('/ubx', dismissModal);
    cy.url().should('include', '/ubx/mem-bw');
    cy.contains('h1', 'uBenchX Microbenchmarks').should('be.visible');
    cy.get('h1 [data-slot="badge"]').should('have.text', 'Beta');
    cy.get('[data-testid="nav-link-ubenchx"]').should('have.attr', 'href', '/ubx/mem-bw');
    cy.get('[data-testid="ubenchx-test-select"]').should('contain', 'HBM Bandwidth');
    cy.get('meta[name="robots"]').should('have.attr', 'content').and('contain', 'noindex');
    cy.contains('H100 SXM').should('be.visible');
    cy.get('[data-testid="ubenchx-metric-select"]').should('contain', 'MBU');
    cy.contains('h2', 'Memory Bandwidth Utilization').should('be.visible');
    cy.get('[data-testid="ubenchx-metric-select"]').click();
    cy.contains('[role="option"]', 'Bandwidth (TB/s)').click();
    cy.contains('h2', 'Bandwidth vs Message Size').should('be.visible');
    cy.get('[data-testid="ubenchx-metric-select"]').should('contain', 'TB/s');
  });

  it('moves old /ubenchx links to /ubx with the query intact', () => {
    cy.visit('/ubenchx/mem-bw?x=1', dismissModal);
    cy.location().should((location) => {
      expect(location.pathname).to.eq('/ubx/mem-bw');
      expect(location.search).to.eq('?x=1');
    });
    cy.get('[data-testid="nav-link-ubenchx"]').should('have.attr', 'aria-current', 'page');
  });

  it('lists only the cross-hardware tests in the test selector: no core memory-access profile', () => {
    cy.visit('/ubx/mem-bw', dismissModal);
    cy.contains('uBenchX').should('be.visible');
    cy.get('[data-testid="ubenchx-metric-select"]').should('be.visible');
    cy.get('meta[name="robots"]').should('have.attr', 'content').and('contain', 'noindex');
    cy.get('link[rel="alternate"][hreflang="zh-CN"]')
      .invoke('attr', 'href')
      .should('include', '/zh/ubx/mem-bw');

    cy.get('[data-testid="ubenchx-test-select"]').click();
    cy.get('[role="listbox"] [role="option"]').should(($options) => {
      expect([...$options].map((option) => option.textContent?.trim())).to.deep.eq([
        'HBM Bandwidth',
        'TPC Skyline & SKU Configurations',
      ]);
    });
    cy.get('body').type('{esc}');
  });

  it('switches to the TPC Skyline table with the test selector', () => {
    cy.visit('/ubx/mem-bw', dismissModal);
    cy.get('[data-testid="ubenchx-test-select"]').click();
    cy.contains('[role="option"]', 'TPC Skyline').click();
    cy.url().should('include', '/ubx/tpc-skyline');
    cy.contains('h2', 'NVIDIA Measured TPC Groupings').should('be.visible');
    cy.get('[data-testid="tpc-skyline-table"] th').then(($th) => {
      expect([...$th].map((th) => th.textContent)).to.deep.equal([
        'Product',
        'Measured # of GPCs',
        'Measured # of SMs',
        'Measured TPC Groupings',
      ]);
    });
    cy.get('[data-testid="tpc-skyline-table"] tbody tr').should(
      'have.length',
      TPC_SKYLINE_GPU_COUNT,
    );
    cy.contains('[data-testid="tpc-skyline-table"] tr', 'H100 SXM')
      .should('contain', '[9, 9, 8, 8, 8, 8, 8, 4, 1, 1, 1, 1]')
      .find('td')
      .then(($td) => {
        expect($td.eq(1).text()).to.equal('12');
        expect($td.eq(2).text()).to.equal('132');
      });
    cy.contains('[data-testid="tpc-skyline-table"] tr', 'B200 SXM').should(
      'contain',
      '[10, 10, 10, 9, 9, 9, 9, 5, 1, 1, 1]',
    );
    // The environment sits under Methodology: shared values once, per-device values in a table.
    cy.get('[data-testid="tpc-skyline-device-specs"]').should('not.exist');
    cy.get('[data-testid="tpc-skyline-methodology-toggle"]').click();
    cy.get('[data-testid="tpc-skyline-shared-specs"]')
      .should('contain', 'CUDA 13.0 (V13.0.88)')
      .and('contain', 'nvidia/cuda:13.0.3-devel-ubuntu24.04');
    cy.get('[data-testid="tpc-skyline-device-specs"] thead th').then(($th) => {
      expect([...$th].map((th) => th.textContent)).to.deep.equal(['Device', 'Hardware', 'Driver']);
    });
    cy.get('[data-testid="tpc-skyline-device-specs"] tbody tr').should(
      'have.length',
      TPC_SKYLINE_GPU_COUNT,
    );
    cy.get('meta[name="robots"]').should('have.attr', 'content').and('contain', 'noindex');
  });

  it('keeps the TPC groupings table as wide as its content, with the methodology on its right on a wide page and under it on a narrow one', () => {
    const table = '[data-testid="tpc-skyline-table"]';
    const fold = '[data-testid="tpc-skyline-methodology"]';
    for (const path of ['/ubx/tpc-skyline', '/zh/ubx/tpc-skyline']) {
      cy.viewport(1600, 900);
      cy.visit(path, dismissModal);
      cy.get('[data-testid="tpc-skyline-methodology-toggle"]').click();
      cy.get('[data-testid="tpc-skyline-device-specs"]').should('be.visible');
      cy.document().should((doc) => {
        const card = boxOf(doc, '[data-testid="tpc-groupings"]');
        const tableBox = boxOf(doc, table);
        const foldBox = boxOf(doc, fold);
        // The table does not stretch across the card: the room it leaves holds the methodology.
        expect(tableBox.width).to.be.lessThan(card.width * 0.6);
        expect(foldBox.left).to.be.at.least(tableBox.right);
        expect(foldBox.top).to.be.lessThan(tableBox.bottom);
        expect(foldBox.right).to.be.at.most(card.right);
      });
      cy.viewport(900, 900);
      cy.document().should((doc) => {
        const tableBox = boxOf(doc, table);
        const foldBox = boxOf(doc, fold);
        expect(foldBox.top).to.be.at.least(tableBox.bottom);
        expect(foldBox.left).to.be.closeTo(tableBox.left, 1);
      });
    }
  });

  it('collapses methodology notes by default on every cross-hardware uBenchX test and expands them on click', () => {
    const cases = [
      ['/ubx/mem-bw', 'ubenchx', 'triton.testing.do_bench'],
      ['/ubx/tpc-skyline', 'tpc-skyline', null],
    ] as const;
    for (const [path, testId, text] of cases) {
      cy.visit(path, dismissModal);
      const toggle = `[data-testid="${testId}-methodology-toggle"]`;
      cy.get(toggle)
        .first()
        .should('have.attr', 'aria-expanded', 'false')
        .and('contain', 'Methodology');
      cy.get(`[data-testid="${testId}-methodology"]`).first().find('p').should('not.exist');
      if (text) cy.contains(text).should('not.exist');
      cy.get(toggle).first().click();
      cy.get(toggle).first().should('have.attr', 'aria-expanded', 'true');
      cy.get(`[data-testid="${testId}-methodology"]`).first().find('p').should('be.visible');
      if (text) cy.contains(text).should('be.visible');
    }
  });
});

const dismiss = {
  onBeforeLoad(win: Cypress.AUTWindow) {
    win.localStorage.setItem('inferencex-star-modal-dismissed', String(Date.now()));
  },
};

describe('core memory-access profiles under their hardware sets', () => {
  it('sends the former combined page to the Huawei page, in one hop and in both locales', () => {
    for (const prefix of ['', '/zh']) {
      cy.request({ url: `${prefix}/ubx/core-memory-profiles`, followRedirect: false }).then(
        (response) => {
          expect(response.status).to.eq(308);
          expect(response.redirectedToUrl).to.match(
            new RegExp(`${prefix}/ubx/huawei/core-memory-profile$`, 'u'),
          );
        },
      );
      cy.visit(`${prefix}/ubx/core-memory-profiles`, dismiss);
      cy.location('pathname').should('equal', `${prefix}/ubx/huawei/core-memory-profile`);
      cy.get('[data-testid="ascend-core-profiles"]').should('exist');
      cy.get('[data-testid="sm-l2-heatmap"]').should('not.exist');
    }
  });

  it('sends the legacy SM matrix page and old /ubenchx links straight to their hardware page', () => {
    // The B200 SM matrix is the heatmap of the Blackwell SM-to-SM Latency page.
    for (const [from, to] of [
      ['/ubx/sm-l2-distance', '/ubx/blackwell/tpc-skyline'],
      ['/zh/ubx/sm-l2-distance', '/zh/ubx/blackwell/tpc-skyline'],
      ['/ubenchx/sm-l2-distance', '/ubx/blackwell/tpc-skyline'],
      ['/ubenchx/core-memory-profiles', '/ubx/huawei/core-memory-profile'],
      ['/zh/ubenchx/core-memory-profiles', '/zh/ubx/huawei/core-memory-profile'],
    ])
      cy.request({ url: from, followRedirect: false }).then((response) => {
        expect(response.status, from).to.eq(308);
        expect(response.redirectedToUrl, from).to.match(new RegExp(`${to}$`, 'u'));
      });
    cy.visit('/ubx/sm-l2-distance', dismiss);
    cy.location('pathname').should('equal', '/ubx/blackwell/tpc-skyline');
    cy.get('[data-testid="sm-l2-heatmap"]').should('exist');
    cy.get('[data-testid="ascend-core-profiles"]').should('not.exist');
  });

  it('keeps the cross-vendor API collection: both devices, each the data of its set', () => {
    cy.request('/api/v1/views/ubenchx?test=core-memory-profiles').then(({ body }) => {
      expect(body.params).to.deep.eq({
        hardware: 'all',
        test: 'core-memory-profiles',
        gpu: 'all',
      });
      expect(body.gpus.map((entry: { gpu: string }) => entry.gpu)).to.deep.eq([
        'Ascend 950PR_9579',
        'B200 SXM',
      ]);
      const [ascend, b200] = body.gpus;
      expect(ascend.panels[0].unit).to.eq('SYS_CNT ticks');
      expect(b200.unit).to.eq('clock64 cycles');
      cy.request('/api/v1/views/ubenchx?hardware=huawei&test=core-memory-profile').then((set) => {
        expect(set.body.extras.profile).to.deep.eq(ascend);
      });
      // The B200 matrix is the one the Blackwell SM-to-SM Latency page draws.
      cy.request('/api/v1/views/ubenchx?hardware=blackwell&test=tpc-skyline').then((set) => {
        const [heatmap] = set.body.smL2Distance.gpus;
        expect(heatmap.gpu).to.eq(b200.gpu);
        expect(heatmap.matrix).to.deep.eq(b200.matrix);
        expect(heatmap.stats).to.deep.eq(b200.stats);
      });
    });
  });
});

describe('Huawei copy-bandwidth evidence', () => {
  it('renders Huawei 950PR and qualifies the graph timing in English and Chinese', () => {
    cy.visit('/ubx/mem-bw', dismiss);
    cy.contains('Huawei 950PR').should('be.visible');
    cy.contains('910B3').should('not.exist');
    cy.get('circle.point')
      .filter((_, el) => {
        const d = (el as unknown as { __data__: { gpuKey: string; bytes: number } }).__data__;
        return d.gpuKey === 'Huawei 950PR' && d.bytes < 4096;
      })
      .should('have.length', 9);
    cy.get('[data-testid="ubenchx-metric-select"]').click();
    cy.contains('[role="option"]', 'Bandwidth (TB/s)').click();
    cy.contains('h2', 'Bandwidth vs Message Size').should('be.visible');
    cy.visit('/zh/ubx/mem-bw', dismiss);
    cy.contains('Huawei 950PR').should('be.visible');
    cy.contains('910B3').should('not.exist');
  });
});

const TRAINIUM3_CHIP = 'Trainium3 (1 chip)';
const TRAINIUM3_CORE = 'Trainium3 (1 NeuronCore)';
const TRAINIUM3_KEYS = [TRAINIUM3_CHIP, TRAINIUM3_CORE] as const;

const bandwidthSeriesPoints = (gpuKey: string) =>
  cy
    .get('#ubenchx-mbu circle.point')
    .filter(
      (_, element) =>
        (element as unknown as { __data__: { gpuKey: string } }).__data__.gpuKey === gpuKey,
    );

/** Densely sampled series are drawn first, so their markers sit underneath the other series. */
const assertDenseMarkersFirst = () =>
  cy.get('#ubenchx-mbu circle.point').should(($points) => {
    const dense = [...$points].map((element) =>
      (TRAINIUM3_KEYS as readonly string[]).includes(
        (element as unknown as { __data__: { gpuKey: string } }).__data__.gpuKey,
      ),
    );
    expect(dense.filter(Boolean)).to.have.length.above(800);
    expect(dense.lastIndexOf(true)).to.be.lessThan(dense.indexOf(false));
  });

describe('Mobile memory bandwidth specifications', () => {
  for (const [path, label, hint, lastColumn] of [
    ['/ubx/mem-bw', 'Device specifications', 'More columns', 'Runtime'],
    ['/zh/ubx/mem-bw', '设备规格', '查看更多列', '运行时'],
  ]) {
    it(`keeps device names beside the last column on ${path}`, () => {
      cy.viewport(375, 812);
      cy.visit(path, dismiss);
      const specs = '[data-testid="ubenchx-device-specs"]';
      cy.get(specs).scrollIntoView().focus().should('have.attr', 'aria-label', label);
      cy.contains(hint).should('be.visible');
      cy.get(specs).scrollTo('right');
      cy.get(specs).should((region) => {
        const box = region[0].getBoundingClientRect();
        expect(region[0].scrollLeft).to.be.greaterThan(0);
        const rows = region.find('tr').toArray();
        expect(rows.length).to.be.greaterThan(1);
        for (const row of rows) {
          const device = row.firstElementChild!.getBoundingClientRect();
          const last = row.lastElementChild!.getBoundingClientRect();
          expect(device.left).to.be.closeTo(box.left, 1);
          expect(last.left).to.be.at.least(device.right);
          expect(last.right).to.be.closeTo(box.right, 1);
        }
      });
      cy.contains(`${specs} th`, lastColumn).should('be.visible');
      cy.contains(hint).should('not.exist');
    });
  }
});

it('lists every device once under the HBM Bandwidth chart, with the hardware, driver and runtime the read-only API gives', () => {
  cy.visit('/ubx/mem-bw', dismiss);
  const specs = '[data-testid="ubenchx-device-specs"]';
  cy.get(`${specs} thead th`).should(($th) => {
    expect([...$th].map((th) => th.textContent)).to.deep.equal([
      'Device',
      'Hardware',
      'Driver',
      'Runtime',
    ]);
  });
  cy.request('/api/v1/views/ubenchx?test=mem-bw&gpu=all').then(({ body }) => {
    // The two Trainium3 series ran on one chip and one software stack, so they share a row. The
    // page lists devices in legend order and the API in its own, so the rows are compared sorted.
    const rows = new Map<string, string[]>();
    for (const run of body.gpus) {
      const device = (TRAINIUM3_KEYS as readonly string[]).includes(run.gpu)
        ? 'Trainium3'
        : run.gpu;
      const row = [device, run.metadata.gpu, run.metadata.driver, runtimeLabel(run.metadata)];
      if (rows.has(device)) expect(rows.get(device)).to.deep.equal(row);
      rows.set(device, row);
    }
    expect(rows.size).to.equal(body.gpus.length - 1);
    cy.get(`${specs} tbody tr`).should(($rows) => {
      const drawn = [...$rows].map((row) =>
        [...row.children].map((cell) => cell.textContent ?? ''),
      );
      expect(drawn.toSorted(byFirstCell)).to.deep.equal([...rows.values()].toSorted(byFirstCell));
    });
  });
});

describe('Trainium3 copy-bandwidth evidence', () => {
  it('draws every API row of both series and qualifies on-device timing and chip bins', () => {
    cy.visit('/ubx/mem-bw', dismiss);
    cy.request('/api/v1/views/ubenchx?test=mem-bw&gpu=all').then(({ body }) => {
      for (const key of TRAINIUM3_KEYS) {
        const run = body.gpus.find((candidate: { gpu: string }) => candidate.gpu === key);
        expect(run.metadata.protocol).to.equal('nki-dma-copy-static-device-time');
        bandwidthSeriesPoints(key).should('have.length', run.rows.length);
        cy.get(legendLabel(key)).should('contain', key);
      }
      const chip = body.gpus.find((candidate: { gpu: string }) => candidate.gpu === TRAINIUM3_CHIP);
      const core = body.gpus.find((candidate: { gpu: string }) => candidate.gpu === TRAINIUM3_CORE);
      cy.contains('[data-testid="ubenchx-device-specs"] tbody tr', 'Trainium3')
        .should('contain', 'NKI 0.7.0')
        .find('th')
        .should('have.text', 'Trainium3');
      expect(chip.metadata.unit).to.equal('chip');
      expect(core.metadata).to.include({ unit: 'core', kernel: 'copy_h2h_static' });
      const { survey } = chip.metadata.chipVariation;
      const timing = 'Huawei uses amortized rotating-buffer graph timing';
      const bins = 'Trainium3 chips fall into two speed bins';
      cy.contains(timing).should('not.exist');
      cy.contains(bins).should('not.exist');
      cy.contains('neuron-explorer profiler').should('not.exist');
      cy.get('[data-testid="ubenchx-methodology-toggle"]').click();
      cy.get('[data-testid="ubenchx-methodology"]')
        .should('contain', timing)
        .and('contain', 'on-device profiler time for an NKI DMA copy')
        .find('[data-testid="ubenchx-trainium3-bins"]')
        .should('contain', bins)
        .and('contain', `${survey.fastBinChips} of ${survey.chips} surveyed chips`)
        .and('contain', '4,284 GB/s (87% MBU)')
        .and('contain', '3,947 GB/s (81%)');
      const endpoint = chip.rows.at(-1);
      bandwidthSeriesPoints(TRAINIUM3_CHIP).last().trigger('mouseenter', { force: true });
      cy.get('[data-chart-tooltip="ubenchx-mbu"]')
        .should('contain', TRAINIUM3_CHIP)
        .and('contain', '16 GiB')
        .and('contain', 'On-device time (ms)')
        .and('contain', `${endpoint.mbuPercent.toFixed(1)}%`)
        .and('contain', 'Bandwidth reference 4.9 TB/s');
    });
    cy.contains('neuron-explorer profiler').should('be.visible');
    cy.contains('a quarter of it, 1,225 GB/s').should('be.visible');
    cy.contains('one physical NeuronCore at LNC=1').should('be.visible');
    cy.contains('a', 'mem-bw.json')
      .should('have.attr', 'href')
      .and(
        'match',
        /InferenceX\/blob\/[0-9a-f]{40}\/ubenchX\/trn3_core_membw\/results\/mem-bw\.json$/u,
      );
  });

  it('hides a Trainium3 series from the legend and keeps the Chinese notes', () => {
    cy.visit('/zh/ubx/mem-bw', dismiss);
    for (const key of TRAINIUM3_KEYS) bandwidthSeriesPoints(key).should('have.length.above', 300);
    cy.get('[data-testid="ubenchx-trainium3-bins"]').should('not.exist');
    cy.contains('Huawei 使用轮转缓冲区的图执行摊销计时').should('not.exist');
    cy.get('[data-testid="ubenchx-methodology-toggle"]').click();
    cy.get('[data-testid="ubenchx-methodology"]')
      .should('contain', 'Huawei 使用轮转缓冲区的图执行摊销计时')
      .find('[data-testid="ubenchx-trainium3-bins"]')
      .should('contain', '48 颗')
      .and('contain', '4,284 GB/s')
      .and('contain', '3,947 GB/s');
    cy.contains('Trainium3 使用 profiler 记录的 NKI DMA 拷贝设备端执行时间').should('be.visible');
    hideLegendSeries(TRAINIUM3_CORE);
    bandwidthSeriesPoints(TRAINIUM3_CORE).should('have.length', 0);
    bandwidthSeriesPoints(TRAINIUM3_CHIP).should('have.length.above', 300);
    bandwidthSeriesPoints(TRAINIUM3_CHIP).last().trigger('mouseenter', { force: true });
    cy.get('[data-chart-tooltip="ubenchx-mbu"]').should('contain', '设备端执行时间（ms）');
  });

  it('highlights a series on hover, isolates it on click and restores all on a second click', () => {
    cy.visit('/ubx/mem-bw', dismiss);
    assertDenseMarkersFirst();
    const lines = '#ubenchx-mbu path[data-line-key]';
    const core = `${lines}[data-line-key="${TRAINIUM3_CORE}"]`;
    const chip = `${lines}[data-line-key="${TRAINIUM3_CHIP}"]`;
    const label = legendLabel(TRAINIUM3_CORE);
    cy.get(label).trigger('mouseover');
    cy.get(chip).should('have.css', 'opacity', '0.15');
    cy.get(core).should('have.css', 'opacity', '1');
    cy.get(label).trigger('mouseout');
    cy.get(chip).should('have.css', 'opacity', '1');

    cy.get(lines).then(($lines) => {
      const count = $lines.length;
      cy.get(label).click();
      cy.get(lines).should('have.length', 1).and('have.attr', 'data-line-key', TRAINIUM3_CORE);
      bandwidthSeriesPoints(TRAINIUM3_CHIP).should('have.length', 0);
      cy.get(label).click();
      cy.get(lines).should('have.length', count);
      hideLegendSeries(TRAINIUM3_CORE);
      cy.get(lines).should('have.length', count - 1);
      bandwidthSeriesPoints(TRAINIUM3_CORE).should('have.length', 0);
      cy.get(label).click();
      cy.get(lines).should('have.length', count);
    });
    assertDenseMarkersFirst();
  });
});

function assertBandwidthRuler(chart: string) {
  cy.get(`${chart} circle.point`)
    .filter((_, element) => {
      const datum = (
        element as unknown as SVGCircleElement & { __data__: { gpuKey: string; bytes: number } }
      ).__data__;
      return datum.gpuKey === 'H200 SXM' && datum.bytes === 33554432;
    })
    .should('have.length', 1)
    .then(($point) => {
      const x = Number($point.attr('cx')),
        y = Number($point.attr('cy'));
      cy.wrap($point).trigger('mouseenter', { force: true });
      cy.get(`${chart} .horizontal-ruler`).should(($line) => {
        expect(Number($line.attr('y1'))).to.be.closeTo(y, 0.01);
        expect(Number($line.attr('y2'))).to.be.closeTo(y, 0.01);
      });
      cy.get(`${chart} .vertical-ruler`).should(($line) => {
        expect(Number($line.attr('x1'))).to.be.closeTo(x, 0.01);
        expect(Number($line.attr('x2'))).to.be.closeTo(x, 0.01);
      });
    });
}

it('keeps bandwidth hover guides on the rendered point in every metric and after zoom', () => {
  cy.visit('/ubx/mem-bw', dismiss);
  assertBandwidthRuler('#ubenchx-mbu');
  for (const [label, chart] of [
    ['Bandwidth (TB/s)', '#ubenchx-bandwidth'],
    ['Latency (ms)', '#ubenchx-latency'],
  ]) {
    cy.get('[data-testid="ubenchx-metric-select"]').click();
    cy.contains('[role="option"]', label).click();
    assertBandwidthRuler(chart);
  }
  cy.get('#ubenchx-latency circle.point')
    .first()
    .then(($point) => {
      const previousX = $point.attr('cx');
      cy.get('#ubenchx-latency [data-testid="d3-chart-svg"]').then(($svg) => {
        const rect = $svg[0].getBoundingClientRect();
        cy.wrap($svg).trigger('wheel', {
          eventConstructor: 'WheelEvent',
          deltaY: -200,
          shiftKey: true,
          clientX: rect.left + 150,
          clientY: rect.top + 100,
          force: true,
        });
      });
      cy.get('#ubenchx-latency circle.point')
        .first()
        .should(($current) => {
          expect($current.attr('cx')).not.to.equal(previousX);
        });
    });
  assertBandwidthRuler('#ubenchx-latency');
});

describe('Huawei SKU configurations alongside measured TPC groups', () => {
  it('preserves source values and matches the read-only API', () => {
    cy.visit('/ubx/tpc-skyline', dismissModal);
    cy.get('[data-testid="huawei-sku-table"] tbody tr').should('have.length', 9);
    cy.request('/api/v1/views/ubenchx?test=tpc-skyline').then(({ body }) => {
      for (const row of body.skuConfigurations) {
        cy.get(`[data-sku="${row.sku}"] td`).then(($cells) => {
          expect([...$cells].map((cell) => cell.textContent)).to.deep.equal(
            [
              row.cubeCores,
              row.vectorCores,
              row.aiCpuCores,
              row.cubeClockMHz,
              row.memoryGiB,
              row.l2MiB,
              row.ddrRate.base,
              row.virtualisationOptions.join(', '),
            ].map(String),
          );
        });
      }
      cy.request(body.skuConfigurations[0].source.url).its('status').should('eq', 200);
    });
    cy.get('[data-sku="PR_9579"]').should('contain', 'Profiled SKU');
    cy.get('[data-testid="huawei-sku-configurations"]').should(
      'contain',
      'not measured TPC or GPC',
    );
    cy.contains('a', 'View measured PR_9579 core profiles').click();
    cy.location('pathname').should('equal', '/ubx/huawei/core-memory-profile');
    cy.get('[data-testid="ascend-core-profiles"]').should('be.visible');
  });

  it('keeps Chinese mobile configuration columns accessible by scrolling', () => {
    cy.viewport(390, 844);
    cy.visit('/zh/ubx/tpc-skyline', dismissModal);
    cy.get('[data-testid="ubenchx-test-select"]').should('contain', 'TPC Skyline 与 SKU 配置');
    cy.get('[data-testid="huawei-sku-configurations"]').scrollIntoView();
    cy.contains('h2', 'Huawei 950PR SKU 配置').should('be.visible');
    cy.get('[data-sku="PR_957c"]').should('contain', '84').and('contain', '112');
    cy.get('[data-testid="huawei-sku-configurations"] [role="region"]').as('tableRegion');
    cy.get('@tableRegion').then(($region) => {
      expect($region[0].scrollWidth).to.be.greaterThan($region[0].clientWidth);
    });
    cy.get('@tableRegion').scrollTo('right');
    cy.contains('[data-testid="huawei-sku-table"] th', '虚拟化选项').should('be.visible');
    cy.get('@tableRegion').scrollTo('left');
    cy.contains('a', '查看 PR_9579 实测核心访存特征').should(
      'have.attr',
      'href',
      '/zh/ubx/huawei/core-memory-profile',
    );
    cy.viewport(1280, 720);
  });
});

/** The benchmark-set switcher at the top of the hub card, and which segment is selected. */
const SET_TOGGLE = '[data-testid="ubenchx-set-toggle"]';
type BenchmarkSet = 'all' | 'trainium3' | 'blackwell' | 'huawei';
const setSegment = (set: BenchmarkSet) => cy.get(`[data-testid="ubenchx-set-${set}"]`);
const topOf = (selector: string) => Cypress.$(selector)[0].getBoundingClientRect().top;
const assertSelectedSet = (set: BenchmarkSet) =>
  cy.get(`${SET_TOGGLE} button`).should(($segments) => {
    expect([...$segments].map((segment) => segment.textContent?.trim())).to.deep.eq([
      'Cross-hardware',
      'Trainium3',
      'Blackwell',
      'Ascend 950PR',
    ]);
    expect([...$segments].map((segment) => segment.getAttribute('aria-pressed'))).to.deep.eq([
      String(set === 'all'),
      String(set === 'trainium3'),
      String(set === 'blackwell'),
      String(set === 'huawei'),
    ]);
  });

/** How bright a CSS color is once painted over an opaque backdrop (0 to 255), read from a canvas. */
const brightnessOver = (doc: Document, backdrop: string, color: string) => {
  const canvas = doc.createElement('canvas');
  canvas.width = 1;
  canvas.height = 1;
  const context = canvas.getContext('2d')!;
  for (const fill of [backdrop, color]) {
    context.fillStyle = fill;
    context.fillRect(0, 0, 1, 1);
  }
  const [red, green, blue] = context.getImageData(0, 0, 1, 1).data;
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
};

/** The two forms of the Blackwell button's logo: the plain mark, and NVIDIA green while selected. */
const PLAIN_NVIDIA_LOGO = /^\/logos\/nvidia(?:-dark)?\.svg$/u;
const SELECTED_NVIDIA_LOGO = /^\/logos\/nvidia-color\.svg$/u;

/**
 * The button of an accelerator set shows one logo, of the given form (one file for a light surface
 * and one for a dark one), before its name. The logo is decoration, so the button is still named
 * by its label.
 */
const assertSetLogo = (set: BenchmarkSet, label: string, file: RegExp) =>
  setSegment(set)
    .should('have.text', label)
    .find('img')
    .filter(':visible')
    .should('have.length', 1)
    .and('have.attr', 'aria-hidden', 'true')
    .should(($logo) => {
      const logo = $logo[0] as HTMLImageElement;
      expect(logo.getAttribute('src')).to.match(file);
      expect(logo.naturalWidth, 'the logo loaded').to.be.greaterThan(0);
      expect(logo.getBoundingClientRect().height, 'logo height').to.be.closeTo(16, 0.5);
      // It stands to the left of the name.
      const name = logo.ownerDocument.createRange();
      name.selectNode([...logo.closest('button')!.childNodes].find((node) => node.nodeType === 3)!);
      expect(logo.getBoundingClientRect().right).to.be.at.most(name.getBoundingClientRect().left);
    });
const assertTrainium3Logo = (selected: boolean) => {
  assertSetLogo('trainium3', 'Trainium3', /^\/logos\/amazon-color\.svg$/u);
  setSegment('trainium3')
    .find('img')
    .should(($img) => {
      const img = $img[0];
      const box = img.getBoundingClientRect();
      const button = img.closest('button')!.getBoundingClientRect();
      expect(box.width).to.equal(16);
      expect(box.top + box.height / 2).to.be.closeTo(button.top + button.height / 2, 0.5);
      const filter = img.ownerDocument.defaultView!.getComputedStyle(img.parentElement!).filter;
      expect(filter === 'none', 'Amazon smile in color when selected').to.equal(selected);
    });
};

/** Where the text of a menu row starts: the left edge of its box plus its left padding. */
const textLeft = (element: Element) =>
  element.getBoundingClientRect().left +
  Number.parseFloat(element.ownerDocument.defaultView!.getComputedStyle(element).paddingLeft);

describe('Trainium3 microbenchmark set', () => {
  it('opens from the benchmark-set switcher with its own grouped test menu and returns to cross-hardware', () => {
    cy.visit('/ubx/mem-bw', dismiss);
    cy.get('[data-testid="ubenchx-hardware-select"]').should('not.exist');
    cy.contains('label', 'Benchmark set').should('be.visible');
    cy.get(SET_TOGGLE).should('be.visible').and('have.attr', 'aria-label', 'Benchmark set');
    assertSelectedSet('all');
    assertTrainium3Logo(false);
    // The switcher sits between the page header and the control panels.
    cy.get(SET_TOGGLE).should(($toggle) => {
      expect($toggle[0].getBoundingClientRect().top).to.be.within(
        topOf('h1'),
        topOf('[data-slot="control-panel"]'),
      );
    });
    // The selected segment does nothing: only the Trainium3 click pushes a history entry.
    cy.window().then((win) => cy.spy(win.history, 'pushState').as('pushState'));
    setSegment('all').click();
    setSegment('trainium3').click();
    cy.location('pathname').should('equal', '/ubx/trainium3/matmul-performance');
    cy.get('@pushState').should('have.been.calledOnce');
    assertSelectedSet('trainium3');
    // Selected, the logo is in Amazon colors: the orange smile. The cross-hardware button has
    // no logo.
    assertTrainium3Logo(true);
    setSegment('all').find('img').should('not.exist');
    cy.get('[data-testid="nav-link-ubenchx"]').should('have.attr', 'aria-current', 'page');
    cy.get('[data-testid="ubenchx-test-select"]').should('contain', 'Matmul Performance').click();
    cy.get('[role="listbox"]').should('not.contain', 'TPC Skyline');
    // Collectives includes the unlisted intra-LNC measurement as a world size.
    cy.get('[role="listbox"] [role="group"]').should(($groups) => {
      const menu = [...$groups].map((group) =>
        [...group.querySelectorAll('[data-slot="select-label"], [role="option"]')].map((item) =>
          item.textContent?.trim(),
        ),
      );
      expect(menu).to.deep.eq([
        [
          'Compute',
          'Matmul Performance',
          'Systolic Array Model',
          'Power Throttling',
          'Transcendental Functions',
        ],
        ['Memory', 'HBM Bandwidth', 'PSUM and SBUF Bandwidth'],
        ['Communication', 'Collectives', 'UltraServer Topology', 'Heatmap'],
      ]);
      // A view stands a step in from the name of its section.
      for (const group of $groups) {
        const title = textLeft(group.querySelector('[data-slot="select-label"]')!);
        for (const option of group.querySelectorAll('[role="option"]'))
          expect(textLeft(option) - title, option.textContent ?? '').to.be.within(6, 12);
      }
    });
    cy.get('body').type('{esc}');
    setSegment('all').click();
    cy.location('pathname').should('equal', '/ubx/mem-bw');
    assertSelectedSet('all');
    assertTrainium3Logo(false);
    cy.get('[data-testid="ubenchx-test-select"]').should('contain', 'HBM Bandwidth').click();
    cy.contains('[role="option"]', 'TPC Skyline').should('be.visible');
    cy.get('body').type('{esc}');
  });

  it('gives the selected set a lighter shade than the usual pressed segment, in the light and the dark theme', () => {
    // Light last, so the tests after this one run in the default theme again.
    for (const theme of ['dark', 'light'] as const) {
      cy.visit('/ubx/trainium3/hbm-bandwidth', {
        onBeforeLoad(win) {
          win.localStorage.setItem('inferencex-star-modal-dismissed', String(Date.now()));
          win.localStorage.setItem('theme', theme);
        },
      });
      cy.get('html').should('have.class', theme);
      assertTrainium3Logo(true);
      setSegment('trainium3')
        .should('have.attr', 'aria-pressed', 'true')
        .should(($pressed) => {
          const doc = $pressed[0].ownerDocument;
          const view = doc.defaultView!;
          const token = (name: string) =>
            view.getComputedStyle(doc.documentElement).getPropertyValue(name).trim();
          const card = token('--card');
          const surface = brightnessOver(doc, card, 'transparent');
          const selected = brightnessOver(
            doc,
            card,
            view.getComputedStyle($pressed[0]).backgroundColor,
          );
          // The shade of every other pressed segment of the app in this theme.
          const usual = brightnessOver(doc, card, token(theme === 'light' ? '--muted' : '--input'));
          expect(selected, 'lighter than the usual pressed segment').to.be.greaterThan(usual + 10);
          // Still a shade of its own, apart from the card the unpressed segment shows.
          expect(Math.abs(selected - surface), 'apart from the card').to.be.greaterThan(20);
          const idle = doc.querySelector('[data-testid="ubenchx-set-all"]')!;
          expect(
            brightnessOver(doc, card, view.getComputedStyle(idle).backgroundColor),
            'the unpressed segment has no shade',
          ).to.equal(surface);
        });
    }
    cy.window().then((win) => win.localStorage.removeItem('theme'));
  });

  it('keeps the /zh prefix in the switcher', () => {
    cy.visit('/zh/ubx/tpc-skyline', dismiss);
    cy.get(`${SET_TOGGLE} button`).should('have.length', 4);
    setSegment('trainium3').click();
    cy.location('pathname').should('equal', '/zh/ubx/trainium3/matmul-performance');
    cy.get('[data-testid="ubenchx-test-select"]').should('contain', 'Matmul 性能');
    setSegment('trainium3').should('have.attr', 'aria-pressed', 'true');
    setSegment('all').click();
    cy.location('pathname').should('equal', '/zh/ubx/mem-bw');
    setSegment('all').should('have.attr', 'aria-pressed', 'true');
  });

  it('switches sets from the keyboard and fits a phone screen', () => {
    cy.viewport(390, 844);
    cy.visit('/ubx/tpc-skyline', dismiss);
    assertSelectedSet('all');
    // Every segment is on the first screen, inside its width, as a 44 px touch target.
    cy.get(`${SET_TOGGLE} button`).each(($segment) => {
      const box = $segment[0].getBoundingClientRect();
      expect(box.left).to.be.at.least(0);
      expect(box.right).to.be.at.most(390);
      expect(box.bottom).to.be.at.most(844);
      expect(box.height).to.be.at.least(44);
    });
    // Real key presses: Tab moves from one segment to the next, Space activates the focused one.
    setSegment('all').focus();
    cy.press(Cypress.Keyboard.Keys.TAB);
    cy.focused().should('have.attr', 'data-testid', 'ubenchx-set-trainium3');
    cy.press(Cypress.Keyboard.Keys.SPACE);
    cy.location('pathname').should('equal', '/ubx/trainium3/matmul-performance');
    assertSelectedSet('trainium3');
    setSegment('all').focus();
    cy.press(Cypress.Keyboard.Keys.SPACE);
    cy.location('pathname').should('equal', '/ubx/mem-bw');
    assertSelectedSet('all');
    cy.viewport(1280, 720);
  });

  it('opens Matmul Performance from both bare Trainium3 paths', () => {
    for (const prefix of ['', '/zh']) {
      cy.visit(`${prefix}/ubx/trainium3`, dismiss);
      cy.location('pathname').should('equal', `${prefix}/ubx/trainium3/matmul-performance`);
    }
  });

  it('shows the attribution and the source links under a Trainium3 view: no notes and no methodology fold', () => {
    for (const slug of TRAINIUM3_TEST_SLUGS) {
      cy.visit(`/ubx/trainium3/${slug}`, dismiss);
      const sources = `[data-testid="trainium3-${slug}-sources"]`;
      if (slug === 'systolic-array') {
        // A model has no source files, so nothing follows its diagram.
        cy.get('[data-testid="systolic-cycle"]').should('be.visible');
        cy.get(sources).should('not.exist');
      } else {
        cy.get(sources)
          .prev('[data-testid="result-context"]')
          .should('have.text', 'SourceSemiAnalysis InferenceX™');
        cy.get(sources)
          .should('contain', 'Source data: ')
          .find('a')
          .should('have.length.at.least', 1)
          .each(($link) => {
            expect($link.attr('href')).to.match(
              /^https:\/\/github\.com\/SemiAnalysisAI\/InferenceX\/blob\/[0-9a-f]{40}\/ubenchX\//u,
            );
          });
      }
      cy.get('[data-testid$="-notes"]').should('not.exist');
      cy.get('[data-testid$="-methodology-toggle"]').should('not.exist');
      cy.get('[data-testid$="-methodology"]').should('not.exist');
    }
  });

  hbmBandwidthTests();
  psumSbufBandwidthTests();
  systolicArrayTests();
  matmulPerformanceTests();
  powerThrottlingTests();
  transcendentalFunctionsTests();
  intraLncCommunicationTests();
  collectivesTests();
  topologyTests();
  heatmapTests();
});

describe('Blackwell microbenchmark set', () => {
  it('opens from the benchmark-set switcher with the NVIDIA mark and its own grouped menu', () => {
    cy.visit('/ubx/mem-bw', dismiss);
    assertSelectedSet('all');
    // Not selected, the Blackwell button carries the plain NVIDIA mark.
    assertSetLogo('blackwell', 'Blackwell', PLAIN_NVIDIA_LOGO);
    setSegment('blackwell').click();
    cy.location('pathname').should('equal', '/ubx/blackwell/async-copy-vs-tma');
    assertSelectedSet('blackwell');
    // Selected, the mark is in NVIDIA green, and the Trainium3 logo beside it stays plain.
    assertSetLogo('blackwell', 'Blackwell', SELECTED_NVIDIA_LOGO);
    assertTrainium3Logo(false);
    cy.get('[data-testid="nav-link-ubenchx"]').should('have.attr', 'aria-current', 'page');
    cy.get('[data-testid="ubenchx-test-select"]').should('contain', 'Async Copy vs. TMA').click();
    cy.get('[role="listbox"]').should('not.contain', 'HBM Bandwidth');
    cy.get('[role="listbox"] [role="group"]').should(($groups) => {
      const menu = [...$groups].map((group) =>
        [...group.querySelectorAll('[data-slot="select-label"], [role="option"]')].map((item) =>
          item.textContent?.trim(),
        ),
      );
      expect(menu).to.deep.eq([
        [
          'Memory Subsystem',
          'Async Copy vs. TMA',
          'Asynchronous Copy',
          'Tensor Memory Accelerator (TMA)',
          'TMA Multicast',
        ],
        [
          'Compute',
          'Tensor Core 5th Generation MMA',
          'Performance at Different In-Flight Instruction Count',
        ],
      ]);
      // A view stands a step in from the name of its section.
      for (const group of $groups) {
        const title = textLeft(group.querySelector('[data-slot="select-label"]')!);
        for (const option of group.querySelectorAll('[role="option"]'))
          expect(textLeft(option) - title, option.textContent ?? '').to.be.within(6, 12);
      }
    });
    // The standalone latency entry aligns with the section names.
    cy.get('[role="listbox"] [role="option"]')
      .last()
      .should(($own) => {
        expect($own.text().trim()).to.eq('SM-to-SM Latency');
        expect($own[0].closest('[role="group"]')).to.eq(null);
        const title = Cypress.$('[role="listbox"] [data-slot="select-label"]')[0];
        expect(textLeft($own[0]) - textLeft(title)).to.be.within(-0.5, 0.5);
      });
    cy.get('body').type('{esc}');
    // From one accelerator set straight to the other, and back to the cross-hardware one.
    setSegment('trainium3').click();
    cy.location('pathname').should('equal', '/ubx/trainium3/matmul-performance');
    assertSelectedSet('trainium3');
    setSegment('blackwell').click();
    cy.location('pathname').should('equal', '/ubx/blackwell/async-copy-vs-tma');
    setSegment('all').click();
    cy.location('pathname').should('equal', '/ubx/mem-bw');
    assertSelectedSet('all');
  });

  it('sends the bare Blackwell path to its first microbenchmark, in both locales', () => {
    cy.visit('/ubx/blackwell', dismiss);
    cy.location('pathname').should('equal', '/ubx/blackwell/async-copy-vs-tma');
    cy.visit('/zh/ubx/blackwell', dismiss);
    cy.location('pathname').should('equal', '/zh/ubx/blackwell/async-copy-vs-tma');
  });

  it('shows the attribution and the source links under a Blackwell view: no notes and no methodology fold', () => {
    // The latency heatmap links to its own measurement PR, tested separately.
    for (const slug of BLACKWELL_TEST_SLUGS.filter((view) => view !== 'tpc-skyline')) {
      cy.visit(`/ubx/blackwell/${slug}`, dismiss);
      cy.get(`[data-testid="blackwell-${slug}-sources"]`)
        .prev('[data-testid="result-context"]')
        .should('have.text', 'SourceSemiAnalysis InferenceX™');
      cy.get(`[data-testid="blackwell-${slug}-sources"]`)
        .should('contain', 'Source data: ')
        .find('a')
        .should('have.length.at.least', 1)
        .each(($link) => {
          expect($link.attr('href')).to.match(
            /^https:\/\/github\.com\/SemiAnalysisAI\/microbench-blackwell\/blob\/[0-9a-f]{40}\//u,
          );
        });
      cy.get('[data-testid$="-notes"]').should('not.exist');
      cy.get('[data-testid$="-methodology-toggle"]').should('not.exist');
      cy.get('[data-testid$="-methodology"]').should('not.exist');
    }
  });

  asyncCopyVsTmaTests();
  asyncCopyTests();
  tmaTests();
  tmaMulticastTests();
  mmaTests();
  mmaInFlightTests();
  tpcSkylineTests();
});

/**
 * The Ascend 950PR button shows one logo of the given form before its name: the plain mark (one
 * file for a light surface and one for a dark one) or Huawei's red mark. The set is named by the
 * product; the mark is decoration.
 */
const assertHuaweiLogo = (file: RegExp) =>
  setSegment('huawei')
    .should('have.text', 'Ascend 950PR')
    .find('img')
    .filter(':visible')
    .should('have.length', 1)
    .and('have.attr', 'aria-hidden', 'true')
    .should(($logo) => {
      const logo = $logo[0] as HTMLImageElement;
      expect(logo.getAttribute('src')).to.match(file);
      expect(logo.naturalWidth, 'the logo loaded').to.be.greaterThan(0);
      expect(logo.getBoundingClientRect().height, 'logo height').to.be.closeTo(16, 0.5);
      // It stands to the left of the name.
      const name = logo.ownerDocument.createRange();
      name.selectNode([...logo.closest('button')!.childNodes].find((node) => node.nodeType === 3)!);
      expect(logo.getBoundingClientRect().right).to.be.at.most(name.getBoundingClientRect().left);
    });
const PLAIN_HUAWEI_LOGO = /^\/logos\/huawei(?:-dark)?\.svg$/u;
const RED_HUAWEI_LOGO = /^\/logos\/huawei-color\.svg$/u;

describe('Ascend 950PR microbenchmark set', () => {
  /** The page the switcher opens: the first view of the set's menu. */
  const FIRST_PAGE = huaweiTestPath(HUAWEI_DEFAULT_TEST);

  it('opens from the benchmark-set switcher with the Huawei mark and its own grouped menu', () => {
    cy.visit('/ubx/mem-bw', dismiss);
    assertSelectedSet('all');
    // Plain while another set is the selected one, red once this one is.
    assertHuaweiLogo(PLAIN_HUAWEI_LOGO);
    setSegment('huawei').click();
    cy.location('pathname').should('equal', FIRST_PAGE);
    assertSelectedSet('huawei');
    assertHuaweiLogo(RED_HUAWEI_LOGO);
    cy.get('[data-testid="nav-link-ubenchx"]').should('have.attr', 'aria-current', 'page');
    cy.get('[data-testid="ubenchx-test-select"]').click();
    cy.get('[role="listbox"]').should('not.contain', 'TPC Skyline');
    cy.get('[role="listbox"] [role="group"]').should(($groups) => {
      const menu = [...$groups].map((group) =>
        [...group.querySelectorAll('[data-slot="select-label"], [role="option"]')].map((item) =>
          item.textContent?.trim(),
        ),
      );
      // Memory comes first and holds the core profile; a section without a view is not drawn.
      expect(menu[0][0]).to.eq('Memory');
      expect(menu[0]).to.include('Core Memory-Access Profile');
      // The views of each section, in the order of the menu.
      expect(menu).to.deep.eq([
        ['Memory', 'Concurrent Pointer Chases', 'Core Memory-Access Profile', 'Die Sharing Groups'],
        ['Compute', 'GEMM', 'AICPU vs Host CPU'],
      ]);
      for (const section of menu) expect(section).to.have.length.above(1);
      // A view stands a step in from the name of its section.
      for (const group of $groups) {
        const title = textLeft(group.querySelector('[data-slot="select-label"]')!);
        for (const option of group.querySelectorAll('[role="option"]'))
          expect(textLeft(option) - title, option.textContent ?? '').to.be.within(6, 12);
      }
    });
    cy.get('body').type('{esc}');
    // From one accelerator set straight to another, and back to the cross-hardware one.
    setSegment('blackwell').click();
    cy.location('pathname').should('equal', '/ubx/blackwell/async-copy-vs-tma');
    assertSelectedSet('blackwell');
    assertHuaweiLogo(PLAIN_HUAWEI_LOGO);
    setSegment('huawei').click();
    cy.location('pathname').should('equal', FIRST_PAGE);
    assertHuaweiLogo(RED_HUAWEI_LOGO);
    setSegment('all').click();
    cy.location('pathname').should('equal', '/ubx/mem-bw');
    assertSelectedSet('all');
  });

  it('sends the bare Huawei path to its first microbenchmark, in both locales', () => {
    cy.visit('/ubx/huawei', dismiss);
    cy.location('pathname').should('equal', FIRST_PAGE);
    cy.visit('/zh/ubx/huawei', dismiss);
    cy.location('pathname').should('equal', `/zh${FIRST_PAGE}`);
  });

  huaweiCoreMemoryProfileTests();
  concurrentPointerChasesTests();
  dieSharingGroupsTests();
  gemmTests();
  aicpuOffloadTests();
});

chartFrameTests();
memBwChartTests();
