import type { AvailabilityRow } from '@/lib/api/api';

import { availabilityBody } from '../support/e2e';
import { vrPublicationRows } from '../support/vr-publication-fixtures';
import { modelSelectionBenchmarks } from '../support/model-selection-fixtures';
import { expectHwKeyOpacity } from '../support/scatter-points';
import {
  assertTpuGb300Selected,
  interceptTpuLaunchData,
  tpuLaunchRows,
} from '../support/tpu-launch-fixtures';

const minimaxM3RubinRows = vrPublicationRows.map((row) => ({ ...row, model: 'minimaxm3' }));

// The shared Jalapeño preview snapshots only cover single-turn workloads.
const museJalapenoRows = vrPublicationRows
  .filter((row) => row.hardware === 'vr200' && row.precision === 'fp4')
  .map((row) => ({
    ...row,
    id: row.id + 2000,
    model: 'musespark',
    hardware: 'jalapeno',
    framework: 'teacup',
    disagg: false,
    is_multinode: false,
    date: '2026-12-14',
  }));

function interceptMuseJalapenoData(): void {
  cy.intercept('GET', '/api/v1/availability/compact', {
    body: availabilityBody(museJalapenoRows.map(({ metrics: _metrics, ...row }) => row)),
  });
  cy.intercept('GET', '/api/v1/benchmarks*', (request) => {
    if (request.query.model === 'Muse-Spark-Open') {
      request.reply({ body: museJalapenoRows });
    }
  });
}

function interceptMinimaxM3RubinData(
  rows: typeof minimaxM3RubinRows = minimaxM3RubinRows,
  extraAvailability: readonly AvailabilityRow[] = [],
): void {
  cy.fixture<AvailabilityRow[]>('api/availability.json').then((availability) => {
    cy.intercept('GET', '/api/v1/availability/compact', {
      body: availabilityBody([
        ...availability.filter((row) => row.model !== 'minimaxm3'),
        ...rows.map(({ metrics: _metrics, ...row }) => row),
        ...extraAvailability,
      ]),
    });
  });
  cy.intercept('GET', '/api/v1/benchmarks*', (request) => {
    if (String(request.query.model).includes('MiniMax-M3')) {
      request.reply({ body: rows });
    }
  });
}

const TARGET = '/infx/inference/deepseek-v41-flash';

describe('Muse Spark Open results', () => {
  beforeEach(() => {
    cy.fixture('api/muse-spark-unofficial-run.json').then((body) => {
      cy.intercept('GET', '/api/unofficial-run*', { body }).as('museRun');
    });
  });
  for (const prefix of ['', '/zh']) {
    it(`opens the canonical Muse dashboard from ${prefix}/compare with the Meta logo`, () => {
      cy.visit(`${prefix}/compare`);
      cy.get('[data-testid="compare-agentx-model-muse-spark-open"]')
        .should('contain.text', prefix ? '查看结果' : 'View results')
        .and('not.contain.text', prefix ? '预览' : 'Preview')
        .find('img')
        .should('have.attr', 'src', '/logos/meta-color.svg');
      cy.get('[data-testid="compare-agentx-model-muse-spark-open"]').should(
        'have.attr',
        'href',
        `${prefix}/infx/inference/muse-spark-open`,
      );
      cy.get('[data-testid="compare-agentx-model-muse-spark-open"]').click();
      cy.location('pathname').should('eq', `${prefix}/infx/inference/muse-spark-open`);
      cy.location('search').should('eq', '');
      cy.get('[data-testid="model-selector"]').should('contain.text', 'Muse Spark 1.3/Open 816B');
      cy.get('[data-testid="model-selector"] img').should(
        'have.attr',
        'src',
        '/logos/meta-color.svg',
      );
      cy.title().should('contain', 'Muse Spark 1.3/Open');
      cy.get('[data-testid="scenario-selector"]').should('not.exist');
      cy.get('[data-slot="unofficial-banner"]').should('not.exist');
      cy.get('@museRun.all').should('have.length', 0);
    });

    it(`still opens an explicitly requested Muse unofficial run under ${prefix || '/'}`, () => {
      cy.visit(`${prefix}/infx/inference/muse-spark-open?unofficialRun=38825822770`);
      cy.wait('@museRun');
      cy.location('search').should('match', /unofficialruns?=38825822770/iu);
      cy.get('[data-testid="model-selector"]')
        .should('contain.text', 'Muse Spark 1.3/Open 816B')
        .find('img')
        .should('have.attr', 'src', '/logos/meta-color.svg');
      cy.get('[data-testid="scatter-graph"] .unofficial-overlay-pt').should(
        'have.length.greaterThan',
        0,
      );
      cy.get('[data-slot="unofficial-banner"]').should('be.visible');
    });
  }
});

interface HistoryWrite {
  kind: 'push' | 'replace';
  pathname: string;
}

const TPU_RESULTS_HREF =
  '/infx/inference/qwen-3-5?g_model=Qwen-3.5-397B-A17B&i_xmode=interactivity&i_seq=agentic-traces&i_prec=fp8';
const TPU_KIMI_ACTIVE_KEYS = [
  'b200_dynamo-vllm',
  'b300_dynamo-vllm',
  'gb200_vllm',
  'gb300_dynamo-vllm',
  'mi355x_tokenspeed',
  'mi355x_vllm',
  'tpuv7_vllm',
  'vr200_dynamo-vllm',
];
const TPU_KIMI_RESULTS_HREF = `/infx/inference/kimi-k31-pro?g_model=Kimi-K3.1-Pro&g_engine=vllm&i_seq=agentic-traces&i_best=0&i_active=${TPU_KIMI_ACTIVE_KEYS.join('%2C')}`;

function assertTpuView() {
  cy.get('[data-testid="model-selector"]').should('contain.text', 'Qwen3.5 397B');
  cy.get('[data-testid="scenario-selector"]')
    .invoke('text')
    .should('match', /Agentic|智能体/u);
  cy.get('[data-testid="precision-multiselect"]')
    .should('contain.text', 'FP8')
    .and('not.contain.text', 'FP4');
  cy.get('[data-testid="x-axis-mode-selector"]').should('have.attr', 'data-value', 'interactivity');
  cy.location('search').should('contain', 'i_prec=fp8');
  cy.location('search').should('not.contain', 'i_spec=');
  assertTpuGb300Selected();
}

// The TPU link opens Kimi K3.1 Pro's vLLM graph with TPUv7 and the GPU curves on.
function interceptKimiTpuData(): void {
  const rows = modelSelectionBenchmarks
    .filter((row) => row.model === 'dsv4' && row.framework === 'vllm')
    .map((row) => ({
      ...row,
      model: 'kimik3.1',
      ...(row.hardware === 'gb300'
        ? { hardware: 'tpuv7' }
        : { hardware: 'gb300', framework: 'dynamo-vllm' }),
    }));
  cy.fixture<AvailabilityRow[]>('api/availability.json').then((availability) => {
    cy.intercept('GET', '/api/v1/availability/compact', {
      body: availabilityBody([
        ...availability,
        ...rows.map(({ metrics: _metrics, ...row }) => row),
      ]),
    });
  });
  cy.intercept('GET', '/api/v1/benchmarks*', (request) => {
    if (request.query.model === 'Kimi-K3.1-Pro') request.reply({ body: rows });
  });
}

function assertKimiTpuView() {
  cy.get('[data-testid="model-selector"]')
    .should('contain.text', 'Kimi K3.1 Pro')
    .and('contain.text', 'Inferact DSpark');
  cy.location('search').should('contain', 'g_engine=vllm');
  for (const hwKey of ['tpuv7_vllm', 'gb300_dynamo-vllm']) {
    cy.get(`[data-testid="chart-legend"] #checkbox-${hwKey}`).should('be.checked');
    expectHwKeyOpacity(hwKey, 1);
  }
}

describe('landing model curation', () => {
  for (const prefix of ['', '/zh']) {
    it(`shows the curated ledger on ${prefix || '/'} without changing compare coverage`, () => {
      const heading = prefix ? '加速器系统性能' : 'Accelerator System Performance';
      cy.visit(prefix || '/');
      cy.get('[data-testid="compare-agentx-primary"]').within(() => {
        cy.get('h1').should('have.text', heading);
        cy.get('[data-testid^="compare-agentx-model-"]').should('not.exist');
        cy.get('[data-testid="compare-agentx-model-kimi-k31-pro"]').should('not.exist');
        cy.get('[data-new-badge="agentx-ledger"]').should('not.exist');
        cy.get('[data-testid="compare-agentx-model-muse-spark-open"]').should('not.exist');
        cy.get('[data-testid="compare-agentx-model-kimi-k3"]').should('not.exist');
        cy.get('[data-testid="compare-agentx-model-glm-5-3"]').should('not.exist');
        cy.get('[data-testid="compare-agentx-model-deepseek-v4"]').should('not.exist');
        cy.get('[data-testid="compare-agentx-model-qwen-3-8-flash-next"]').should('not.exist');
        cy.get('[data-testid="compare-agentx-model-qwen-3-5"]').should('not.exist');
        cy.get('[data-testid="compare-agentx-model-minimax-m3"]').should('not.exist');
        cy.get('[data-testid="landing-mi355x-ergo-results-link"]')
          .should('match', ':first-child')
          .and('have.attr', 'href', `${prefix}/infx/inference/amazon-ergo`)
          .and('contain.text', 'AMD MI355X')
          .and(
            'contain.text',
            prefix ? 'Ergo · 1.1 万亿参数 · AgentX' : 'Ergo · 1.1T Parameters · AgentX',
          );
        cy.get('[data-testid="landing-mi355x-ergo-amd-logo"]').should('exist');
        cy.get('[data-testid="landing-trainium-glm-5-2-results-link"]')
          .prev()
          .should('have.attr', 'data-testid', 'landing-mi355x-ergo-results-link')
          .next()
          .and('have.attr', 'href', `${prefix}/infx/inference/glm-5-3`)
          .and('contain.text', 'Amazon Trainium3')
          .and(
            'contain.text',
            prefix ? 'GLM 5.2 · 7440 亿参数 · AgentX' : 'GLM 5.2 · 744B Parameters · AgentX',
          )
          .next()
          .should('have.attr', 'data-testid', 'landing-huawei-results-link');
        cy.get('[data-new-badge="landing-trainium-glm-5-2"]')
          .should('contain.text', prefix ? '新' : 'New')
          .and('have.class', 'new-badge-glimmer')
          .should(($badge) => {
            const badge = $badge[0];
            const win = badge.ownerDocument.defaultView!;
            const reduced = win.matchMedia('(prefers-reduced-motion: reduce)').matches;
            expect(win.getComputedStyle(badge).animationName).to.equal('none');
            expect(win.getComputedStyle(badge, '::before').animationName).to.equal(
              reduced ? 'none' : 'new-badge-glimmer',
            );
          });
        cy.get('[data-testid="landing-trainium-glm-5-2-amazon-logo"] path').should(
          'have.length',
          2,
        );
        cy.get('[data-testid="landing-huawei-results-link"]')
          .should('have.attr', 'href', `${prefix}/ubx/huawei/core-memory-profile`)
          .next()
          .should('have.attr', 'data-testid', 'landing-tpu-kimi-k31-pro-results-link')
          .parent()
          .next('nav')
          .should('not.exist');
        cy.get('[data-testid="landing-minimax-m31-flash-results-link"]').should('not.exist');
        cy.get('[data-testid="landing-huawei-results-link"]')
          .find('[data-new-badge="landing-huawei"]')
          .should('contain.text', prefix ? '新' : 'New')
          .and('have.class', 'new-badge-glimmer');
        cy.get('[data-testid="landing-tpu-kimi-k31-pro-results-link"]')
          .should('have.attr', 'href', `${prefix}${TPU_KIMI_RESULTS_HREF}`)
          .and('contain.text', 'Google TPU')
          .and(
            'contain.text',
            prefix
              ? 'Kimi K3.1 Pro · 2.8 万亿参数 · AgentX'
              : 'Kimi K3.1 Pro · 2.8T Parameters · AgentX',
          );
        cy.get('[data-testid="landing-tpu-kimi-k31-pro-google-logo"] path').should(
          'have.length',
          4,
        );
        cy.get('[data-new-badge="landing-tpu-kimi-k31-pro"]')
          .should('contain.text', prefix ? '新' : 'New')
          .and('have.class', 'new-badge-glimmer');
        cy.get('[data-testid="landing-tpu-kimi-k31-pro-results-link"]')
          .next()
          .should('have.attr', 'data-testid', 'landing-rubin-glm-5-3-results-link')
          .and('have.attr', 'href', `${prefix}/infx/inference/glm-5-3`)
          .and('contain.text', 'Vera Rubin NVL72')
          .and(
            'contain.text',
            prefix ? 'GLM 5.3 · 7440 亿参数 · AgentX' : 'GLM 5.3 · 744B Parameters · AgentX',
          );
        cy.get('[data-testid="landing-rubin-glm-5-3-nvidia-logo"] path').should(
          'have.attr',
          'fill',
          '#76B900',
        );
        cy.get('[data-testid="landing-rubin-results-link"]').should('not.exist');
        cy.get('[data-testid="landing-rubin-glm-5-3-results-link"]')
          .next()
          .should('have.attr', 'data-testid', 'landing-jalapeno-results-link')
          .and(
            'have.attr',
            'href',
            `${prefix}/infx/inference/muse-spark-open?i_seq=agentic-traces&i_prec=fp4&i_xmode=e2e`,
          )
          .and('contain.text', 'OpenAI Jalapeño')
          .and(
            'contain.text',
            prefix
              ? 'Muse Spark Open · 8160 亿参数 · AgentX'
              : 'Muse Spark Open · 816B Parameters · AgentX',
          );
        cy.get('[data-testid="landing-jalapeno-results-link"]')
          .find('[data-new-badge="landing-jalapeno"]')
          .should('contain.text', prefix ? '新' : 'New')
          .and('have.class', 'new-badge-glimmer');
        cy.get('[data-testid="landing-jalapeno-openai-logo"] path').should(
          'have.attr',
          'fill',
          'currentColor',
        );
        cy.get('[data-testid="landing-jalapeno-results-link"]')
          .should('match', ':last-child')
          .parent()
          .should('match', ':last-child');
      });

      cy.visit(`${prefix}/compare`);
      cy.get('[data-testid="compare-agentx-primary"]').within(() => {
        cy.get('h1').should('have.text', heading);
        cy.get('[data-testid="landing-trainium-glm-5-2-results-link"]').should('not.exist');
        cy.get('[data-testid="landing-tpu-kimi-k31-pro-results-link"]').should('not.exist');
        cy.get('[data-testid="landing-rubin-glm-5-3-results-link"]').should('not.exist');
        cy.get('[data-testid="landing-rubin-results-link"]').should('not.exist');
        cy.get('[data-testid="landing-jalapeno-results-link"]').should('not.exist');
        cy.get('[data-testid^="compare-agentx-model-"]').should('have.length', 9);
        cy.get('[data-testid="compare-agentx-model-kimi-k31-pro"]')
          .should('contain.text', 'Kimi K3.1 Pro')
          .and('contain.text', 'AgentX')
          .and('contain.text', prefix ? '查看结果' : 'View results')
          .find('img')
          .should('have.attr', 'src', '/logos/kimi-color.svg');
        for (const slug of [
          'kimi-k31-pro',
          'muse-spark-open',
          'deepseek-v4',
          'qwen-3-8-flash-next',
          'qwen-3-5',
          'minimax-m3',
        ]) {
          cy.get(`[data-testid="compare-agentx-model-${slug}"]`).should(
            'have.attr',
            'href',
            `${prefix}/infx/inference/${slug}`,
          );
        }
      });
    });

    it(`opens Kimi K3.1 Pro AgentX results from ${prefix}/compare and retains them on reload`, () => {
      cy.visit(`${prefix}/compare`);
      cy.get('[data-testid="compare-agentx-model-kimi-k31-pro"]').click();
      cy.location('pathname').should('eq', `${prefix}/infx/inference/kimi-k31-pro`);
      cy.get('[data-testid="model-selector"]')
        .invoke('text')
        .should('match', /Kimi[- ]K3\.1[- ]Pro/u);
      cy.reload();
      cy.location('pathname').should('eq', `${prefix}/infx/inference/kimi-k31-pro`);
      cy.get('[data-testid="model-selector"]')
        .invoke('text')
        .should('match', /Kimi[- ]K3\.1[- ]Pro/u);
    });

    it(`opens Kimi K3.1 Pro AgentX TPU results from ${prefix || '/'} and retains them on reload`, () => {
      interceptKimiTpuData();
      cy.visit(prefix || '/');
      cy.get('[data-testid="landing-tpu-kimi-k31-pro-results-link"]').click();
      cy.location('pathname').should('eq', `${prefix}/infx/inference/kimi-k31-pro`);
      assertKimiTpuView();
      cy.reload();
      assertKimiTpuView();
      cy.go('back');
      cy.location('pathname').should('eq', prefix || '/');
    });

    it(`opens GLM 5.3 Rubin AgentX results from ${prefix || '/'}`, () => {
      const rows = vrPublicationRows.map((row) => ({ ...row, model: 'glm5.2' }));
      cy.intercept('GET', '/api/v1/availability/compact', {
        body: availabilityBody(rows.map(({ metrics: _metrics, ...row }) => row)),
      });
      cy.intercept('GET', '/api/v1/benchmarks*', { body: rows });
      cy.visit(prefix || '/');
      cy.get('[data-testid="landing-rubin-glm-5-3-results-link"]').click();
      cy.location('pathname').should('eq', `${prefix}/infx/inference/glm-5-3`);
      cy.get('[data-testid="model-selector"]').should('contain.text', 'GLM5.3');
      cy.get('[data-testid="scenario-selector"]').should('not.exist');
      cy.get('[data-testid="chart-legend"]').should('contain.text', 'Vera Rubin NVL72');
      cy.reload();
      cy.location('pathname').should('eq', `${prefix}/infx/inference/glm-5-3`);
      cy.get('[data-testid="model-selector"]').should('contain.text', 'GLM5.3');
      cy.get('[data-testid="chart-legend"]').should('contain.text', 'Vera Rubin NVL72');
      cy.go('back');
      cy.location('pathname').should('eq', prefix || '/');
    });

    it(`opens MiniMax M3 Rubin AgentX results from ${prefix}/compare`, () => {
      interceptMinimaxM3RubinData();
      cy.visit(`${prefix}/compare`);
      cy.get('[data-testid="compare-agentx-model-minimax-m3"]').click();
      cy.location('pathname').should('eq', `${prefix}/infx/inference/minimax-m3`);
      cy.location('search').should('not.contain', 'i_spec=');
      cy.get('[data-testid^="remove-filter-spec-"]').should('not.exist');
      cy.get('[data-testid="scenario-selector"]').should('not.exist');
      cy.get('[data-testid="chart-legend"]').should('contain.text', 'Vera Rubin NVL72');
      cy.reload();
      cy.get('[data-testid="chart-legend"]').should('contain.text', 'Vera Rubin NVL72');
      cy.location('search').should('not.contain', 'i_spec=');
      cy.get('[data-testid^="remove-filter-spec-"]').should('not.exist');
      cy.go('back');
      cy.location('pathname').should('eq', `${prefix}/compare`);
    });

    it(`opens Jalapeño Muse Spark Open AgentX results from ${prefix || '/'}`, () => {
      interceptMuseJalapenoData();
      cy.visit(prefix || '/');
      cy.get('[data-testid="landing-jalapeno-results-link"]').click();
      cy.location('pathname').should('eq', `${prefix}/infx/inference/muse-spark-open`);
      cy.get('[data-testid="model-selector"]').should('contain.text', 'Muse Spark 1.3/Open 816B');
      cy.get('[data-testid="scenario-selector"]').should('not.exist');
      cy.get('[data-testid="precision-multiselect"]').should('contain.text', 'FP4');
      cy.get('[data-testid="x-axis-mode-selector"]').should('have.attr', 'data-value', 'e2e');
      cy.location('search').should('not.contain', 'i_spec=');
      cy.get('[data-testid^="remove-filter-spec-"]').should('not.exist');
      cy.get('[data-testid="chart-legend"]').should('contain.text', 'OpenAI Jalapeño');
      cy.reload();
      cy.get('[data-testid="x-axis-mode-selector"]').should('have.attr', 'data-value', 'e2e');
      cy.location('search').should('not.contain', 'i_spec=');
      cy.get('[data-testid^="remove-filter-spec-"]').should('not.exist');
      cy.get('[data-testid="chart-legend"]').should('contain.text', 'OpenAI Jalapeño');
    });
  }

  it('keeps the Qwen3.5 AgentX TPU deep link working on /', () => {
    interceptTpuLaunchData();
    cy.visit(TPU_RESULTS_HREF);
    cy.location('pathname').should('eq', '/infx/inference/qwen-3-5');
    assertTpuView();
    cy.reload();
    assertTpuView();
  });

  it('does not carry TPU precision through Back into Rubin on /compare', () => {
    const rubinRows = [
      ...minimaxM3RubinRows,
      ...minimaxM3RubinRows
        .filter((row) => row.hardware === 'vr200')
        .map((row) => ({
          ...row,
          id: row.id + 1000,
          hardware: 'h200',
          precision: 'fp8',
        })),
    ];
    interceptMuseJalapenoData();
    interceptTpuLaunchData();
    interceptMinimaxM3RubinData(rubinRows, [
      ...tpuLaunchRows().map(({ metrics: _metrics, ...row }) => row),
      ...museJalapenoRows.map(({ metrics: _metrics, ...row }) => row),
    ]);
    cy.visit('/compare');
    cy.visit(TPU_RESULTS_HREF);
    assertTpuView();
    cy.go('back');
    cy.location('pathname').should('eq', '/compare');
    cy.get('[data-testid="compare-agentx-model-minimax-m3"]').click();
    cy.get('[data-testid="precision-multiselect"]')
      .should('contain.text', 'FP4')
      .and('contain.text', 'FP8');
    cy.get('[data-testid="chart-legend"]').should('contain.text', 'Vera Rubin NVL72');
    cy.reload();
    cy.get('[data-testid="chart-legend"]').should('contain.text', 'Vera Rubin NVL72');
    cy.go('back');
    cy.location('pathname').should('eq', '/compare');
    cy.visit('/');
    cy.get('[data-testid="landing-jalapeno-results-link"]').click();
    cy.get('[data-testid="precision-multiselect"]').should('contain.text', 'FP4');
    cy.get('[data-testid^="remove-filter-spec-"]').should('not.exist');
    cy.get('[data-testid="chart-legend"]').should('contain.text', 'OpenAI Jalapeño');
  });
});

describe('landing → full dashboard navigation', () => {
  const isChromium = Cypress.browser.family === 'chromium';

  const setReducedMotion = (value: string) =>
    isChromium
      ? Cypress.automation('remote:debugger:protocol', {
          command: 'Emulation.setEmulatedMedia',
          params: { features: [{ name: 'prefers-reduced-motion', value }] },
        })
      : Promise.resolve();

  before(() => {
    cy.wrap(null).then(() => setReducedMotion('no-preference'));
  });

  after(() => {
    cy.wrap(null).then(() => setReducedMotion(''));
  });

  it('commits exactly one navigation and one history entry on a cold dashboard load', () => {
    const writes: HistoryWrite[] = [];

    cy.intercept({ url: /\/infx\/inference\/deepseek-v41-flash/ }, (req) => {
      if (req.headers['next-router-prefetch']) {
        req.reply({ statusCode: 404, body: '' });
        return;
      }
      req.on('response', (res) => {
        res.setDelay(800);
      });
    });

    cy.visit('/', {
      onBeforeLoad(win) {
        win.localStorage.setItem('inferencex-star-modal-dismissed', String(Date.now()));
        const origPush = win.history.pushState.bind(win.history);
        const origReplace = win.history.replaceState.bind(win.history);
        const pathnameOf = (url: unknown) =>
          new URL(String(url ?? win.location.href), win.location.origin).pathname;
        win.history.pushState = function (data, unused, url) {
          writes.push({ kind: 'push', pathname: pathnameOf(url) });
          return origPush(data, unused, url as string);
        };
        win.history.replaceState = function (data, unused, url) {
          writes.push({ kind: 'replace', pathname: pathnameOf(url) });
          return origReplace(data, unused, url as string);
        };
      },
    });

    cy.window().then((win) => {
      expect(
        win.matchMedia('(prefers-reduced-motion: reduce)').matches,
        'prefers-reduced-motion: reduce',
      ).to.eq(false);
    });

    // Click only once React owns the link, so the click is a client navigation.
    cy.get('[data-testid="compare-agentx-dashboard-link"]')
      .should('be.visible')
      .and(($link) => {
        expect(
          Object.keys($link[0]).some((key) => key.startsWith('__reactProps')),
          'dashboard link is hydrated',
        ).to.equal(true);
      });

    cy.window().then((win) => {
      cy.wrap(win.history.length).as('historyLenBefore');
    });

    cy.get('[data-testid="compare-agentx-dashboard-link"]').click();
    cy.location('pathname').should('eq', TARGET);

    // eslint-disable-next-line cypress/no-unnecessary-waiting
    cy.wait(1000);

    cy.location('pathname').should('eq', TARGET);
    cy.then(() => {
      const commits = writes.filter((w) => w.kind === 'push' && w.pathname === TARGET);
      expect(commits.length, 'router commits to the dashboard').to.eq(1);

      const firstCommit = writes.findIndex((w) => w.kind === 'push' && w.pathname === TARGET);
      const revertsAfterCommit = writes.slice(firstCommit + 1).filter((w) => w.pathname === '/');
      expect(
        revertsAfterCommit,
        'URL rewrites back to the landing page after the commit',
      ).to.deep.eq([]);
    });
    cy.window().then(function (win) {
      expect(win.history.length, 'exactly one new history entry').to.eq(
        Number(this.historyLenBefore) + 1,
      );
    });

    cy.go('back');
    cy.location('pathname').should('eq', '/');
    cy.get('[data-testid="compare-agentx-dashboard-link"]').should('be.visible');
    cy.go('forward');
    cy.location('pathname').should('eq', TARGET);
  });
});
