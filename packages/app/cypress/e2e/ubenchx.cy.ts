import { runtimeLabel } from '@/components/ubenchx/device-specs';
import { TPC_SKYLINE_RUNS } from '@/components/ubenchx/tpc-skyline-data';

import { chartFrameTests } from '../support/ubenchx-chart-frame';
import { memBwChartTests } from '../support/ubenchx-mem-bw';
import { hideLegendSeries, legendLabel } from '../support/ubenchx-trainium3/common';
import { dismiss } from '../support/ubenchx-sets';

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
  it('opens /ubx on the Rubin set, and the mem-bw view with the Beta title badge and test selector', () => {
    cy.visit('/ubx', dismissModal);
    cy.location('pathname').should('equal', '/ubx/rubin/mma-best-k');
    cy.get('[data-testid="nav-link-ubenchx"]').should('have.attr', 'href', '/ubx/rubin/mma-best-k');
    cy.visit('/ubx/mem-bw', dismissModal);
    cy.contains('h1', 'uBenchX Microbenchmarks').should('be.visible');
    cy.get('h1 [data-slot="badge"]').should('have.text', 'Beta');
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
    // A GPU of two dies lists the GPCs of each die, because no GPC spans them.
    cy.contains('[data-testid="tpc-skyline-table"] tr', 'VR NVL72')
      .should('contain', 'die 0[14, 12, 12, 8, 1, 1, 1, 1, 1]')
      .and('contain', 'die 1[14, 12, 12, 8, 1, 1, 1, 1, 1, 1, 1, 1, 1]')
      .find('td')
      .then(($td) => {
        expect($td.eq(1).text()).to.equal('22');
        expect($td.eq(2).text()).to.equal('212');
      });
    // The environment sits under Methodology. Every field differs across the devices now that
    // VR NVL72 is listed, so each one is a column of the table and nothing is stated once.
    cy.get('[data-testid="tpc-skyline-device-specs"]').should('not.exist');
    cy.get('[data-testid="tpc-skyline-methodology-toggle"]').click();
    cy.get('[data-testid="tpc-skyline-shared-specs"]').should('not.exist');
    cy.get('[data-testid="tpc-skyline-device-specs"] thead th').then(($th) => {
      expect([...$th].map((th) => th.textContent)).to.deep.equal([
        'Device',
        'Hardware',
        'Driver',
        'CUDA',
        'Container',
      ]);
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

chartFrameTests();
memBwChartTests();
