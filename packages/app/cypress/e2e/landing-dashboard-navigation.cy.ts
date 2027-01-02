import type { AvailabilityRow } from '@/lib/api/api';
import { CANVAS_POINT_SURFACE_CLASS } from '@/lib/d3-chart/layers/canvas-points';

import { expectObservedChartWidth } from '../support/chart-width';
import { availabilityBody } from '../support/e2e';
import { landingBenchmarkFixture } from '../support/landing-benchmark-fixture';
import { vrPublicationRows } from '../support/vr-publication-fixtures';
import { modelSelectionBenchmarks } from '../support/model-selection-fixtures';
import {
  type ScatterPoint,
  clickScatterPoint,
  expectHwKeyOpacity,
} from '../support/scatter-points';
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
const b200At400 = ({ datum }: ScatterPoint) => datum.hwKey === 'b200_sglang' && datum.x === 400;

function zoomedReading(points: ScatterPoint[]) {
  const target = points.find(b200At400)!;
  const svg = target.hitArea.closest('svg')! as SVGSVGElement & { __zoom: { k: number } };
  const plot = svg.parentElement!.querySelector<HTMLCanvasElement>(
    `.${CANVAS_POINT_SURFACE_CLASS}`,
  )!;
  const x = target.x / plot.clientWidth;
  const y = target.y / plot.clientHeight;
  expect(svg.__zoom.k, 'zoom factor').to.be.greaterThan(1);
  expect(x, 'horizontal position').to.be.within(0, 1);
  expect(y, 'vertical position').to.be.within(0, 1);
  return { x, y, k: svg.__zoom.k };
}

function openFullControls(prefix: string) {
  cy.contains(
    '[data-testid="benchmark-full-controls"]',
    prefix ? '全部设置' : 'Full controls',
  ).click({ scrollBehavior: 'center' });
}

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
    it(`shows accelerator results on ${prefix || '/'} without changing compare coverage`, () => {
      cy.intercept('GET', '/api/v1/views/inference*', { body: landingBenchmarkFixture().view });
      cy.visit(prefix || '/');
      cy.get('[data-testid="compare-agentx-primary"]').within(() => {
        cy.get('h1').should('have.text', prefix ? '加速器基准测试' : 'Accelerator benchmarks');
        cy.get('[data-testid="landing-accelerators"]').should('be.visible');
        cy.contains(
          prefix ? '全球几乎所有主要算力买家' : 'endorsed by almost all major buyers',
        ).should('not.exist');
        cy.get('[data-testid="compare-agentx-dashboard-link"]').should(
          'have.attr',
          'href',
          `${prefix}${TARGET}?i_speed=300&i_prec=fp4&i_seq=agentic-traces`,
        );
        cy.get('[data-testid="compare-agentx-revenue-calculator-link"]').should(
          'have.attr',
          'href',
          `${prefix}/infx/profit-estimator-per-gigawatt`,
        );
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
        cy.get('[data-testid^="landing-"][data-testid$="-results-link"]').should(($links) => {
          expect([...$links].map((link) => link.dataset.testid)).to.deep.eq([
            'landing-jalapeno-results-link',
            'landing-huawei-results-link',
            'landing-trainium-glm-5-2-results-link',
            'landing-tpu-kimi-k31-pro-results-link',
            'landing-rubin-mma-best-k-results-link',
            'landing-mi355x-ergo-results-link',
          ]);
        });
        cy.get('[data-testid="landing-mi355x-ergo-results-link"]')
          .should('have.attr', 'href', `${prefix}/infx/inference/amazon-ergo`)
          .and('contain.text', 'AMD MI355X')
          .and(
            'contain.text',
            prefix ? 'Ergo · 1.1 万亿参数 · AgentX' : 'Ergo · 1.1T Parameters · AgentX',
          );
        cy.get('[data-testid="landing-mi355x-ergo-amd-logo"]').should('exist');
        cy.get('[data-testid="landing-trainium-glm-5-2-results-link"]')
          .should('have.attr', 'href', `${prefix}/infx/inference/glm-5-3`)
          .and('contain.text', 'Amazon Trainium3')
          .and(
            'contain.text',
            prefix ? 'GLM 5.2 · 7440 亿参数 · AgentX' : 'GLM 5.2 · 744B Parameters · AgentX',
          );
        cy.get('[data-new-badge="landing-trainium-glm-5-2"]')
          .should('contain.text', prefix ? '新' : 'New')
          .and('not.have.class', 'new-badge-glimmer')
          .should(($badge) => {
            const badge = $badge[0];
            const win = badge.ownerDocument.defaultView!;
            expect(win.getComputedStyle(badge).animationName).to.equal('none');
            expect(win.getComputedStyle(badge, '::before').animationName).to.equal('none');
          });
        cy.get('[data-testid="landing-trainium-glm-5-2-amazon-logo"] path').should(
          'have.length',
          2,
        );
        cy.get('[data-testid="landing-huawei-results-link"]')
          .should('have.attr', 'href', `${prefix}/ubx/huawei/core-memory-profile`)
          .and('contain.text', prefix ? '华为 Ascend 950PR' : 'Huawei Ascend 950PR')
          .and(
            'contain.text',
            prefix ? '核心与内存性能剖析 · uBenchX' : 'Core and Memory Profiles · uBenchX',
          );
        cy.get('nav').should('not.exist');
        cy.get('[data-testid="landing-minimax-m31-flash-results-link"]').should('not.exist');
        cy.get('[data-testid="landing-huawei-results-link"]')
          .find('[data-new-badge="landing-huawei"]')
          .should('contain.text', prefix ? '新' : 'New')
          .and('not.have.class', 'new-badge-glimmer');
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
          .and('not.have.class', 'new-badge-glimmer');
        cy.get('[data-testid="landing-rubin-mma-best-k-results-link"]')
          .should('have.attr', 'href', `${prefix}/ubx/rubin/mma-best-k`)
          .and('contain.text', 'Vera Rubin NVL72')
          .and(
            'contain.text',
            prefix ? '每周期 MMA FLOPs · uBenchX' : 'MMA FLOPs per Cycle · uBenchX',
          );
        cy.get('[data-testid="landing-rubin-mma-best-k-nvidia-logo"] path').should(
          'have.attr',
          'fill',
          '#76B900',
        );
        cy.get('[data-testid="landing-rubin-results-link"]').should('not.exist');
        cy.get('[data-testid="landing-jalapeno-results-link"]')
          .should(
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
          .and('not.have.class', 'new-badge-glimmer');
        cy.get('[data-testid="landing-jalapeno-openai-logo"] path').should(
          'have.attr',
          'fill',
          'currentColor',
        );
      });

      cy.visit(`${prefix}/compare`);
      cy.get('[data-testid="compare-agentx-primary"]').within(() => {
        cy.get('h1').should(
          'have.text',
          prefix ? '加速器系统性能' : 'Accelerator System Performance',
        );
        cy.get('[data-testid="landing-accelerators"]').should('not.exist');
        cy.get('[data-testid="landing-trainium-glm-5-2-results-link"]').should('not.exist');
        cy.get('[data-testid="landing-tpu-kimi-k31-pro-results-link"]').should('not.exist');
        cy.get('[data-testid="landing-rubin-mma-best-k-results-link"]').should('not.exist');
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

    it(`opens the Rubin MMA uBenchX page from ${prefix || '/'}`, () => {
      cy.visit(prefix || '/');
      cy.get('[data-testid="landing-rubin-mma-best-k-results-link"]').click();
      cy.location('pathname').should('eq', `${prefix}/ubx/rubin/mma-best-k`);
      cy.title().should('contain', prefix ? 'Rubin 各 K 最佳 MMA' : 'Rubin MMA Best per K');
      cy.go('back');
      cy.location('pathname').should('eq', prefix || '/');
    });

    it(`opens MiniMax M3 Rubin AgentX results from ${prefix}/compare`, () => {
      interceptMinimaxM3RubinData();
      cy.visit(`${prefix}/compare`);
      cy.get('[data-testid="compare-agentx-model-minimax-m3"]').click();
      cy.location('pathname').should('eq', `${prefix}/infx/inference/minimax-m3`);
      cy.location('search').should('not.contain', 'i_spec=');
      openFullControls(prefix);
      cy.get('[data-testid^="remove-filter-spec-"]').should('not.exist');
      cy.get('[data-testid="scenario-selector"]').should('not.exist');
      cy.get('[data-testid="chart-legend"]').should('contain.text', 'Vera Rubin NVL72');
      cy.location('search').should('include', 'i_full=1');
      cy.reload();
      cy.get('[data-testid="benchmark-back"]').should('be.visible');
      cy.location('search').should('include', 'i_full=1');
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
    openFullControls('');
    cy.get('[data-testid="precision-multiselect"]')
      .should('contain.text', 'FP4')
      .and('contain.text', 'FP8');
    cy.get('[data-testid="chart-legend"]').should('contain.text', 'Vera Rubin NVL72');
    cy.reload();
    openFullControls('');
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

function expectReadings(testId: string, speed: 300 | 301 | 400) {
  const results = `[data-testid="${testId}"] dl`;
  const [b200, mi355x] = {
    300: ['18M', '14.4M'],
    301: ['17.95M', '14.35M'],
    400: ['10.08M', '12.6M'], // The crossover fixture.
  }[speed];
  cy.get(`[data-testid="${testId}"] input[type="range"]`).should('have.value', String(speed));
  cy.get(`${results} dt`).first().should('contain.text', 'B200');
  cy.get(`${results} dt`).last().should('contain.text', 'MI355X');
  cy.get(`${results} dd`).first().should('contain.text', `${b200} tok/$`);
  cy.get(`${results} dd`).last().should('contain.text', `${mi355x} tok/$`);
}

describe('landing → accelerator comparison', () => {
  const open = '[data-testid="open-accelerator-comparison"]';
  const dashboard = '[data-testid="compare-agentx-dashboard-link"]';
  const viewUrl = '/api/v1/views/inference*';

  function interceptComparison({ rows, view } = landingBenchmarkFixture()) {
    cy.intercept('GET', viewUrl, { body: view }).as('acceleratorView');
    cy.intercept('GET', '/api/v1/availability/compact', { body: availabilityBody(rows) });
    cy.intercept('GET', '/api/v1/benchmarks*', { body: rows });
  }

  it('keeps the Chinese dashboard reachable when there are no results to compare', () => {
    const { params } = landingBenchmarkFixture().view;
    cy.intercept('GET', viewUrl, { body: { params, series: [] } });
    cy.viewport(375, 812);
    cy.visit('/zh');
    cy.get('[data-testid="landing-accelerators"] [role="status"]').should(
      'have.text',
      '该工作负载下暂无两款加速器可供对比。',
    );
    cy.get(open).should('not.exist');
    cy.contains('[data-testid="landing-accelerators"] button', '重试').should('not.exist');
    cy.get(dashboard).should('contain.text', '全部加速器').and('have.attr', 'href', `/zh${TARGET}`);
  });

  it('recovers the actual pair on retry after a failed comparison request', () => {
    cy.intercept('GET', viewUrl, { statusCode: 503, body: {} });
    cy.viewport(390, 844);
    cy.visit('/');
    const hero = '[data-testid="landing-accelerators"]';
    cy.get(`${hero} [role="status"]`).should('contain.text', 'The comparison couldn’t load');
    cy.get(open).should('not.exist');
    cy.get(dashboard).should('have.attr', 'href', TARGET);
    cy.intercept('GET', viewUrl, { body: landingBenchmarkFixture().view }).as('retry');
    cy.contains(`${hero} button`, 'Try again').click({ scrollBehavior: 'center' });
    cy.wait('@retry');
    expectReadings('landing-accelerators', 300);
    cy.get(open).should('have.attr', 'href').and('include', 'i_accelerators=b200%2Cmi355x');
    cy.contains(`${hero} button`, 'Try again').should('not.exist');
  });

  it('opens every vendor in one history step after leaving a filtered dashboard', () => {
    interceptComparison();
    cy.viewport(390, 844);
    cy.visit(`/zh${TARGET}?i_vendor=NVIDIA`);
    cy.get('[data-testid="remove-filter-vendors-NVIDIA"]').should('be.visible');
    cy.get('[data-testid="header-brand"]').click();
    cy.location('pathname').should('eq', '/zh');
    cy.get(dashboard)
      .should('contain.text', '全部加速器')
      .and('have.attr', 'href', `/zh${TARGET}?i_speed=300&i_prec=fp4&i_seq=agentic-traces`);
    cy.window().then((win) => {
      const before = win.history.length;
      cy.get(dashboard).click({ scrollBehavior: 'center' });
      cy.location('pathname').should('eq', `/zh${TARGET}`);
      cy.location('search').should('eq', '?i_speed=300&i_prec=fp4&i_seq=agentic-traces');
      cy.get('[data-testid="accelerator-benchmark"] input[type="range"]').should(
        'have.value',
        '300',
      );
      cy.get('[data-testid="system-ranking"] li')
        .should('have.length', 2)
        .and('contain.text', 'B200')
        .and('contain.text', 'MI355X');
      cy.get('[data-testid="active-quick-filters"]').should('not.exist');
      cy.window()
        .its('history.length')
        .should('eq', before + 1);
    });
    cy.go('back');
    cy.location('pathname').should('eq', '/zh');
    cy.get(dashboard).should('be.visible');
    cy.go('forward');
    cy.location('pathname').should('eq', `/zh${TARGET}`);
    cy.get('[data-testid="system-ranking"] li').should('have.length', 2);
  });

  it('restores Full controls after a refresh from a direct dashboard visit', () => {
    interceptComparison();
    cy.viewport(393, 852);
    cy.visit('/infx/inference');
    cy.location('pathname').should('eq', TARGET);
    const speed = '[data-testid="accelerator-benchmark"] input[type="range"]';
    cy.get(speed).should('have.value', '350');
    cy.location('search').should('eq', '');
    openFullControls('');
    const ranking = '?i_speed=350&i_prec=fp4&i_seq=agentic-traces';
    cy.location('search').should('eq', `${ranking}&i_full=1`);
    cy.reload();
    cy.get('[data-testid="benchmark-readout"]').should('contain.text', '350');
    cy.get('.comparison-guide text').should('have.text', '350');
    cy.get('[data-testid="benchmark-back"]').click();
    cy.location('search').should('eq', ranking);
    cy.get(speed).should('have.value', '350');
  });

  it('keeps the selected speed on All accelerators and on reload without pinning a pair', () => {
    interceptComparison();
    cy.viewport(1440, 900);
    cy.visit('/');
    cy.get('[data-testid="landing-accelerators"] input[type="range"]')
      .should('have.value', '300')
      .focus();
    cy.press(Cypress.Keyboard.Keys.END);
    cy.get(dashboard).should(
      'have.attr',
      'href',
      `${TARGET}?i_speed=400&i_prec=fp4&i_seq=agentic-traces`,
    );
    cy.get(dashboard).click({ scrollBehavior: 'center' });
    cy.location('pathname').should('eq', TARGET);
    const speed = '[data-testid="accelerator-benchmark"] input[type="range"]';
    cy.get(speed).should('have.value', '400').focus();
    cy.press(Cypress.Keyboard.Keys.LEFT);
    cy.get(speed).should('have.value', '399');
    cy.location('search').should('eq', '?i_speed=399&i_prec=fp4&i_seq=agentic-traces');
    cy.reload();
    cy.get('[data-testid="system-ranking"] li').should('have.length', 2);
    cy.get(speed).should('have.value', '399');
  });

  it('carries the change of leader and units into the phone comparison from Try 400', () => {
    interceptComparison(landingBenchmarkFixture('crossover'));
    cy.viewport(390, 844);
    cy.visit('/');
    const home = '[data-testid="landing-accelerators"]';
    const benchmark = '[data-testid="accelerator-benchmark"]';
    cy.get(`${home} p strong`).should('have.text', '+25.0%');
    cy.contains(`${home} button`, 'Try 400').click({ scrollBehavior: 'center' });
    cy.get(`${home} p strong`).should('have.text', '−20.0%');
    expectReadings('landing-accelerators', 400);
    cy.get(open).click({ scrollBehavior: 'center' });
    expectReadings('accelerator-benchmark', 400);
    cy.get(benchmark).should('contain.text', 'B200 trails by 20.0%');

    // The speed guide crosses a real measurement here. The point must still receive the tap.
    openFullControls('');
    cy.get('.comparison-guide text').should('have.text', '400');
    cy.scatterPoints('#chart-0')
      .should((points) => {
        const target = points.find(b200At400);
        expect(target?.interactive, 'B200 at 400 tok/s/user').to.equal(true);
        const { hitArea, clientX, clientY } = target!;
        expect(hitArea.ownerDocument.elementFromPoint(clientX, clientY)).to.equal(hitArea);
      })
      .then((points) => clickScatterPoint(points.find(b200At400)!));
    cy.get('[data-testid="point-details-panel"]').should('be.visible').and('contain.text', 'B200');
    cy.get('[data-testid="point-details-close"]').click({ scrollBehavior: 'center' });
    cy.get('[data-testid="point-details-panel"]').should('not.exist');
    cy.get('[data-testid="benchmark-readout"]').should('contain.text', '400');
  });

  it('carries the selected speed and pair into the phone benchmark in one history step', () => {
    interceptComparison();
    cy.viewport(390, 844);
    cy.visit('/');
    cy.wait('@acceleratorView');
    const speed = '[data-testid="landing-accelerators"] input[type="range"]';
    cy.get(speed).should('have.value', '300').focus();
    cy.press(Cypress.Keyboard.Keys.RIGHT);
    cy.get(speed).should('have.value', '301');
    expectReadings('landing-accelerators', 301);
    cy.get<HTMLAnchorElement>(open)
      .should(($link) => {
        const url = new URL($link[0].href);
        expect(url.pathname).to.eq(TARGET);
        expect(url.searchParams.get('i_accelerators')).to.eq('b200,mi355x');
        expect(url.searchParams.get('i_speed')).to.eq('301');
        expect(url.searchParams.get('i_prec')).to.eq('fp4');
        expect(url.searchParams.get('i_seq')).to.eq('agentic-traces');
      })
      .click({ scrollBehavior: 'center' });
    cy.location('pathname').should('eq', TARGET);
    cy.get('[data-testid="accelerator-benchmark"] input[type="range"]').should('have.value', '301');
    expectReadings('accelerator-benchmark', 301);
    cy.get('[data-testid="benchmark-sheet"]').should('not.exist');
    cy.go('back');
    cy.location('pathname').should('eq', '/');
    cy.get('[data-testid="landing-accelerators"]').should('be.visible');
  });

  it('shares a phone comparison into the desktop chart with its original speed and return path', () => {
    interceptComparison(landingBenchmarkFixture('crossover'));
    cy.viewport(393, 852);
    cy.visit(`${TARGET}?i_accelerators=b200%2Cmi355x&i_speed=400&i_prec=fp4&i_seq=agentic-traces`);
    expectReadings('accelerator-benchmark', 400);
    cy.get('[data-testid="benchmark-full-controls"]').click({ scrollBehavior: 'center' });
    const readout = '[data-testid="benchmark-readout"]';
    cy.get(readout).should('contain.text', '400');
    cy.location('search').should('include', 'i_full=1');
    cy.reload();
    cy.get(readout).should('contain.text', '400');
    cy.get('[data-inference-workspace] header [data-testid="share-button"]').click();
    cy.get('[data-testid="share-url-input"]')
      .invoke('val')
      .should('include', 'i_speed=400')
      .then((value) => {
        const url = new URL(String(value));
        expect(url.searchParams.get('i_full')).to.eq('1');
        expect(url.searchParams.get('i_accelerators')).to.eq('b200,mi355x');
        expect(url.searchParams.get('i_speed')).to.eq('400');
        cy.viewport(1440, 960);
        cy.visit(url.pathname + url.search);
      });
    cy.get(readout)
      .should('contain.text', '400')
      .and('contain.text', 'B200')
      .and('contain.text', 'MI355X');
    cy.get('.comparison-guide text').should('have.text', '400');
    cy.get('[data-testid="benchmark-back"]').click();
    cy.location('search').should('not.include', 'i_full');
    expectReadings('accelerator-benchmark', 400);
  });

  it('keeps the measured point in view when resizing the zoomed comparison in both directions', () => {
    interceptComparison(landingBenchmarkFixture('crossover'));
    cy.viewport(1440, 960);
    cy.visit(
      `${TARGET}?i_accelerators=b200%2Cmi355x&i_speed=400&i_prec=fp4&i_seq=agentic-traces&i_full=1`,
    );
    expectObservedChartWidth('chart-0');
    cy.get('[data-testid="benchmark-readout"] button[aria-label^="Zoom to 400"]').click();
    cy.scatterPoints('#chart-0')
      .should((points) => {
        zoomedReading(points);
      })
      .then((points) => {
        const initial = zoomedReading(points);
        for (const [width, height] of [
          [393, 852],
          [1440, 960],
        ]) {
          cy.viewport(width, height);
          expectObservedChartWidth('chart-0');
          cy.scatterPoints('#chart-0').should((resized) => {
            const reading = zoomedReading(resized);
            expect(reading.k).to.equal(initial.k);
            expect(reading.x).to.be.closeTo(initial.x, 0.01);
            expect(reading.y).to.be.closeTo(initial.y, 0.01);
          });
          cy.get('.comparison-guide text').should('have.text', '400');
        }
      });
  });

  it('opens the exact landing comparison after using a different metric on desktop', () => {
    interceptComparison();
    cy.viewport(1440, 900);
    cy.visit(`${TARGET}?i_accelerators=mi355x%2Cb200&i_speed=400&i_prec=fp4&i_seq=agentic-traces`);
    const price = '[data-testid="accelerator-benchmark"] button[aria-label^="Pricing & metric"]';
    const sheet = '[data-testid="benchmark-sheet"]';
    cy.get('[data-testid="accelerator-benchmark"] dl dt').first().should('contain.text', 'MI355X');
    cy.get(price).click({ scrollBehavior: 'center' });
    cy.contains(`${sheet} button`, 'Throughput per chip').click();
    cy.get(`${sheet} button[aria-label="Done"]`).click();
    cy.get(price).should('contain.text', 'Total tok/s/chip');
    cy.location('search').should('include', 'i_metric=y_tpPerGpu');

    // Use the site's Home link so the shared layout is still mounted before the handoff.
    cy.get('[data-testid="header-brand"]').click();
    cy.location('pathname').should('eq', '/');
    expectReadings('landing-accelerators', 300);
    cy.document().then((landing) => {
      cy.get(open).click({ scrollBehavior: 'center' });
      cy.location('pathname').should('eq', TARGET);
      cy.document().should((doc) => expect(doc, 'comparison document').not.to.equal(landing));
    });
    cy.get(price).should('contain.text', 'Owned · Provisioned');
    cy.get('[data-testid="accelerator-benchmark"] input[type="range"]').should('have.value', '300');
    expectReadings('accelerator-benchmark', 300);
    cy.location('search').should((search) => {
      expect(Object.fromEntries(new URLSearchParams(search))).to.deep.equal({
        i_accelerators: 'b200,mi355x',
        i_speed: '300',
        i_prec: 'fp4',
        i_seq: 'agentic-traces',
      });
    });
  });
});

describe('landing → dashboard navigation', () => {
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

  it('commits exactly one client navigation from the header on a cold dashboard load', () => {
    cy.viewport(1440, 900);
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

    cy.window().then((win) => {
      cy.wrap(win.history.length).as('historyLenBefore');
    });

    cy.get('[data-testid="nav-link-dashboard"]').click();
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
    cy.get('[data-testid="nav-link-dashboard"]').should('be.visible');
    cy.go('forward');
    cy.location('pathname').should('eq', TARGET);
  });
});
