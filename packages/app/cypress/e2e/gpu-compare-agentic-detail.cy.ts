import {
  availabilityBody,
  expectNoPageOverflow,
  interceptBenchmarkPresence,
  unlockAgenticGate,
} from '../support/e2e';
import { agenticMetrics } from '../support/agentic-fixtures';
import { b300Rows, interceptOverlayRun, OVERLAY_RUN_ID } from '../support/overlay-fixtures';

const DEFAULT_MODEL_DB_KEY = 'dsv4';
const AGENTIC_DATE = '2026-06-12';

const AGENTIC_HARDWARE = [
  { hardware: 'b200', framework: 'vllm', disagg: false },
  { hardware: 'b200', framework: 'sglang', disagg: false },
  { hardware: 'b300', framework: 'vllm', disagg: false },
];

const agenticAvailability = [
  ...AGENTIC_HARDWARE.map((g) => ({
    model: DEFAULT_MODEL_DB_KEY,
    isl: null,
    osl: null,
    precision: 'fp4',
    hardware: g.hardware,
    framework: g.framework,
    spec_method: 'none',
    disagg: g.disagg,
    benchmark_type: 'agentic_traces',
    date: AGENTIC_DATE,
  })),
  ...AGENTIC_HARDWARE.map((g) => ({
    model: DEFAULT_MODEL_DB_KEY,
    isl: 8192,
    osl: 1024,
    precision: 'fp4',
    hardware: g.hardware,
    framework: g.framework,
    spec_method: 'none',
    disagg: g.disagg,
    benchmark_type: 'single_turn',
    date: AGENTIC_DATE,
  })),
];

let benchIdCursor = 800100;
const agenticBenchmarks = AGENTIC_HARDWARE.flatMap((g) =>
  [16, 64, 128].map((conc) => ({
    id: benchIdCursor++,
    hardware: g.hardware,
    framework: g.framework,
    model: DEFAULT_MODEL_DB_KEY,
    precision: 'fp4',
    spec_method: 'none',
    disagg: g.disagg,
    is_multinode: false,
    prefill_tp: 8,
    prefill_ep: 1,
    prefill_dp_attention: false,
    prefill_num_workers: 0,
    decode_tp: 8,
    decode_ep: 1,
    decode_dp_attention: false,
    decode_num_workers: 0,
    num_prefill_gpu: 8,
    num_decode_gpu: 8,
    isl: null,
    osl: null,
    conc,
    offload_mode: 'on',
    benchmark_type: 'agentic_traces',
    image: 'vllm/vllm-openai:v0.9.0',
    metrics: {
      ...agenticMetrics(conc),
      kv_offloading: 'dram',
      kv_offload_backend: 'mooncake',
      kv_offload_backend_version: '0.3.11.post1',
      router_name: 'vllm-router',
      router_version: '0.1.14',
      server_gpu_cache_hit_rate: 0.875,
    },
    workers: null,
    date: AGENTIC_DATE,
    run_url: null,
  })),
);

const agenticIds = new Set(agenticBenchmarks.map((b) => b.id));

function expectCompatibleSelection($inputs: JQuery<HTMLElement>) {
  const ids = [...$inputs].map((input) => input.id).sort();
  expect(ids).to.deep.equal(['checkbox-b200_sglang', 'checkbox-b300_vllm']);
}

function dismissPromptsWithGateLocked(win: Window) {
  win.localStorage.setItem('inferencex-star-modal-dismissed', String(Date.now()));
  win.localStorage.setItem('inferencex-filter-hint-nudge-dismissed', 'true');
  win.localStorage.removeItem('inferencex-feature-gate-konami-v1');
}

const neverBothEngines = ($inputs: JQuery<HTMLElement>) => {
  const ids = [...$inputs].map((input) => input.id).join(',');
  expect(ids.includes('b200_sglang') && ids.includes('b200_vllm')).to.equal(false);
};

// Narrow axes may not label 350. Interpolate its position from the visible ticks.
function checkSpeedGuide(svg: Element) {
  const ticks = [...svg.querySelectorAll<SVGGElement>('.x-axis .tick')];
  expect(ticks.length).to.be.at.least(2);
  const first = ticks[0]!;
  const last = ticks.at(-1)!;
  const pixelsPerToken =
    (last.getCTM()!.e - first.getCTM()!.e) / (Number(last.textContent) - Number(first.textContent));
  const x = first.getCTM()!.e + (350 - Number(first.textContent)) * pixelsPerToken;
  const guide = svg.querySelector<SVGGElement>('g.comparison-guide')!;
  expect(guide.textContent).to.eq('350');
  expect(guide.getCTM()!.e, 'guide at 350 tok/s/user').to.be.closeTo(x, 1);
  return pixelsPerToken;
}

describe('Phone AgentX comparison', () => {
  const ranking = '[data-testid="system-ranking"]';
  const sheet = '[data-testid="benchmark-sheet"]';
  const benchmark = '[data-testid="accelerator-benchmark"]';

  it('ranks at one speed, recomputes a swapped comparison and keeps the chosen metric in Full controls', () => {
    // The two straight lines give 12k and 8k tok/s/chip halfway between their measurements.
    const rows = [
      ...b300Rows(null, 'b300', [
        [8, 300, 14000, 24],
        [4, 400, 10000, 18],
      ]),
      ...b300Rows(null, 'b200', [
        [8, 300, 10000, 24],
        [4, 400, 6000, 18],
      ]),
    ].map((row) => ({ ...row, model: 'dsv41flash', date: '2026-09-12' }));
    cy.intercept('GET', '/api/v1/availability/compact', { body: availabilityBody(rows) });
    cy.intercept('GET', '/api/v1/benchmarks*', { body: rows });
    interceptBenchmarkPresence();
    cy.viewport(390, 844);
    cy.visit('/infx/inference/deepseek-v41-flash', {
      onBeforeLoad: dismissPromptsWithGateLocked,
    });
    cy.get(`${ranking} li`).should('have.length', 2);
    cy.get(`${benchmark} input[type="range"]`).should('have.value', '350');

    const price = `${benchmark} button[aria-label^="Pricing & metric"]`;
    cy.get(price).click({ scrollBehavior: 'center' });
    cy.contains(`${sheet} button`, 'Cloud rental').click();
    cy.contains(`${sheet} button`, 'Cloud rental').should('have.attr', 'aria-pressed', 'true');
    cy.get(`${sheet} button[aria-label="Cancel"]`).click();
    cy.get(price).should('contain.text', 'Owned · Provisioned').click({ scrollBehavior: 'center' });
    cy.contains(`${sheet} button`, 'Throughput per chip').click();
    cy.get(`${sheet} [aria-live="polite"]`).should('contain.text', '12k tok/s/chip');
    cy.get(`${sheet} button[aria-label="Done"]`).click();
    cy.get(`${ranking} li`).first().should('contain.text', 'B300').and('contain.text', '12k');
    cy.get(`${ranking} li`).last().should('contain.text', 'B200').and('contain.text', '8k');
    expectNoPageOverflow();

    cy.contains('button', /^Compare$/u).click();
    cy.get(sheet).should('contain.text', '+50.0%');
    cy.get(`${sheet} button[aria-label="Swap accelerators"]`).click();
    cy.get(sheet).should('contain.text', '−33.3%');
    cy.contains(`${sheet} button`, 'View comparison').click();
    cy.get(benchmark)
      .should('contain.text', 'B200 vs B300')
      .and('contain.text', 'Compared with B300');
    cy.get(`${benchmark} dl`)
      .should('contain.text', 'B300')
      .and('contain.text', 'B200')
      .and('not.contain.text', 'SGLang')
      .and('not.contain.text', 'vLLM');
    cy.contains(`${benchmark} button`, 'View measurements').click({ scrollBehavior: 'center' });
    cy.get(`${sheet} section`).should('have.length', 2);
    cy.get(`${sheet} section`)
      .first()
      .should('contain.text', 'B200')
      .and('contain.text', '8k tok/s/chip');
    cy.get(`${sheet} section`)
      .last()
      .should('contain.text', 'B300')
      .and('contain.text', '12k tok/s/chip');
    cy.get(`${sheet} button[aria-label="Close"]`).click();
    expectNoPageOverflow();

    cy.get(`${benchmark} button[aria-label="Full controls"]`).click({ scrollBehavior: 'center' });
    cy.get(benchmark).should('not.exist');
    cy.get('[data-testid="benchmark-back"]').should('have.focus');
    cy.get('[data-testid="model-selector"]').should('be.visible');
    cy.get('[data-testid="precision-multiselect"]').should('be.visible');
    cy.get('[data-testid="inference-secondary-controls"] > button').should(
      'have.attr',
      'aria-expanded',
      'false',
    );
    cy.get('[data-testid="inference-run-context"]').should('not.be.visible');
    cy.get('#chart-0 [data-testid="d3-chart-svg"]').should(($svg) => {
      const rect = $svg[0].getBoundingClientRect();
      const viewportHeight = $svg[0].ownerDocument.documentElement.clientHeight;
      const visible = Math.min(rect.bottom, viewportHeight) - Math.max(rect.top, 0);
      expect(visible, 'visible plot height without scrolling').to.be.greaterThan(200);
    });
    cy.get('#chart-0 [data-testid="inference-secondary-controls"]').should('not.exist');
    cy.get('#chart-0 h2 .export-only').should('contain.text', 'DeepSeek V4.1 Flash');
    cy.get('[data-testid="chart-figure"] h2').should('contain.text', 'Token Throughput per Chip');
    const readout = '[data-testid="benchmark-readout"]';
    cy.get(readout)
      .should('contain.text', 'B200 8k')
      .and('contain.text', 'B300 12k')
      .and('contain.text', 'Est. tok/s/chip');
    cy.get('#chart-0 [data-series-state="active"] input').should(($series) => {
      expect([...$series].map((row) => row.id)).to.deep.equal([
        'checkbox-b200_sglang',
        'checkbox-b300_sglang',
      ]);
    });
    const chart = '#chart-0 [data-testid="d3-chart-svg"]';
    const reset = '[data-testid="zoom-reset-button"]';
    cy.get(chart)
      .should(($svg) => {
        checkSpeedGuide($svg[0]!);
      })
      .then(($svg) => {
        const initial = checkSpeedGuide($svg[0]!);
        cy.get(`${readout} button[aria-label="Zoom to 350 tok/s/user"]`).click({
          scrollBehavior: 'center',
        });
        cy.get(reset).should('be.enabled');
        cy.get(chart).should(($zoomed) => {
          expect(checkSpeedGuide($zoomed[0]!)).to.be.greaterThan(initial);
        });
        cy.get(reset).click({ scrollBehavior: 'center' });
        cy.get(reset).should('be.disabled');
        cy.get(chart).should(($reset) => {
          expect(checkSpeedGuide($reset[0]!)).to.be.closeTo(initial, 0.001);
        });
      });
    expectNoPageOverflow();
    cy.contains('button', 'Back to comparison').click({ scrollBehavior: 'center' });
    cy.get('[data-testid="benchmark-full-controls"]').should('have.focus');
    cy.get(price).should('contain.text', 'Total tok/s/chip');
    cy.get(benchmark)
      .should('contain.text', 'B200 vs B300')
      .and('contain.text', 'B200 trails by 33.3%');
    cy.get('button[aria-label="Rankings"]').click();
    cy.get(`${ranking} li`).should('have.length', 2);
  });

  it('keeps official and unofficial rankings separate on a narrow Chinese page', () => {
    interceptOverlayRun({ overlayHardware: 'b200' });
    cy.viewport(375, 812);
    cy.visit(`/zh/infx/inference/deepseek-v4?unofficialrun=${OVERLAY_RUN_ID}`, {
      onBeforeLoad: dismissPromptsWithGateLocked,
    });
    cy.wait('@unofficialRun');
    cy.get(ranking).should('contain.text', 'B300').and('not.contain.text', 'B200');
    cy.contains(`${benchmark} button`, '非官方 1').click({ scrollBehavior: 'center' });
    cy.get(ranking).should('contain.text', 'B200').and('not.contain.text', 'B300');
    cy.contains('button', /^对比$/u).should('be.disabled');
    cy.contains(`${benchmark} button`, /^官方$/u).click({ scrollBehavior: 'center' });
    cy.get(ranking).should('contain.text', 'B300').and('not.contain.text', 'B200');
    expectNoPageOverflow();
  });
});

describe('GPU comparison agentic point detail', () => {
  it('exposes the per-point charts as a normal browser link', () => {
    cy.intercept('GET', '/api/v1/availability/compact', {
      body: availabilityBody(agenticAvailability),
    }).as('agenticAvailability');
    cy.intercept('GET', '/api/v1/benchmarks*', { body: agenticBenchmarks }).as('agenticBenchmarks');
    interceptBenchmarkPresence({ trace: agenticIds, log: agenticIds }).as('benchmarkPresence');

    cy.visit('/infx/inference?g_model=DeepSeek-V4-Pro&i_seq=agentic-traces&i_prec=fp4', {
      onBeforeLoad(win) {
        win.localStorage.setItem('inferencex-star-modal-dismissed', String(Date.now()));
        unlockAgenticGate(win);
      },
    });

    cy.wait('@agenticAvailability');
    cy.get('[data-testid="inference-secondary-controls"] > button')
      .should(($toggle) => expect($toggle).to.have.attr('aria-expanded', 'false'))
      .click({ scrollBehavior: 'center' });
    cy.get('[data-testid="gpu-multiselect"] [role="combobox"]').click({ scrollBehavior: 'center' });
    cy.get('[role="option"]').first().click();
    cy.get('body').type('{esc}');
    cy.contains('Comparison Date Range').should('be.visible');
    cy.contains('button', 'Select date range')
      .should('not.have.class', 'animate-pulse')
      .and('not.have.class', 'border-red-500');
    cy.contains('button', 'Select date range').click();
    cy.get('body').then(($body) => {
      if ($body.text().includes('View anyway')) {
        cy.contains('button', 'View anyway').click();
      } else {
        cy.contains('button', 'Max Range').click();
        cy.contains('button', 'Apply').click();
      }
    });

    cy.get('[data-testid="gpu-graph"]').first().should('be.visible');
    cy.wait('@benchmarkPresence');
    cy.get('[data-testid="gpu-graph"]')
      .first()
      .find('svg .dot-group')
      .should('have.length.greaterThan', 0)
      .first()
      .find('.visible-shape')
      .click({ force: true });

    cy.get('[data-testid="point-details-panel"]')
      .should('have.length', 1)
      .and('not.contain', 'Offload Mode');
    cy.contains('[data-testid="point-details-panel"] .tooltip-line', 'Router').should(
      'contain.text',
      'vLLM Router 0.1.14',
    );
    for (const action of ['view-charts', 'view-logs']) {
      cy.get(`[data-testid="point-details-panel"] [data-action="${action}"]`)
        .should('be.visible')
        .invoke('attr', 'href')
        .then((href = '') => {
          const params = new URLSearchParams(href.slice(href.indexOf('?')));
          expect(params.get('i_seq')).to.equal('agentic-traces');
          expect(params.get('i_gpus')).to.be.a('string').and.not.equal('');
        });
    }
    cy.location('pathname').should('eq', '/infx/inference');
  });

  const CONFLICTING_GPU_URL =
    '/infx/inference?g_model=DeepSeek-V4-Pro&i_seq=agentic-traces&i_prec=fp4&i_gpus=b200_sglang,b200_vllm&i_dates=2026-06-12&i_dstart=2026-06-12&i_dend=2026-06-12';

  it('restores a soloed compatible selection without requesting engine consent', () => {
    cy.intercept('GET', '/api/v1/availability/compact', {
      body: availabilityBody(agenticAvailability),
    });
    cy.intercept('GET', '/api/v1/benchmarks*', { body: agenticBenchmarks });
    cy.visit('/infx/inference?g_model=DeepSeek-V4-Pro&i_seq=agentic-traces&i_prec=fp4', {
      onBeforeLoad(win) {
        win.localStorage.setItem('inferencex-star-modal-dismissed', String(Date.now()));
        win.localStorage.removeItem('inferencex-feature-gate-konami-v1');
      },
    });
    const checked = '[data-testid="chart-legend"] ul input[type="checkbox"]:checked';
    cy.get(checked).should(expectCompatibleSelection);
    cy.get('[data-testid="chart-legend"] label[for="checkbox-b200_sglang"]').click();
    cy.get(checked).should('have.length', 1).and('have.attr', 'id', 'checkbox-b200_sglang');
    cy.get('[data-testid="chart-legend"] label[for="checkbox-b200_sglang"]').click();
    cy.get('[data-testid="engine-comparison-confirmation"]').should('not.exist');
    cy.get(checked).should(expectCompatibleSelection);
  });

  it('defaults to the scored winner and never shows both engines on one SKU', () => {
    cy.intercept('GET', '/api/v1/availability/compact', {
      body: availabilityBody(agenticAvailability),
    });
    cy.intercept('GET', '/api/v1/benchmarks*', { body: agenticBenchmarks });
    cy.visit('/infx/inference?g_model=DeepSeek-V4-Pro&i_seq=agentic-traces&i_prec=fp4', {
      onBeforeLoad(win) {
        win.localStorage.setItem('inferencex-star-modal-dismissed', String(Date.now()));
        win.localStorage.removeItem('inferencex-feature-gate-konami-v1');
      },
    });
    const checked = '[data-testid="chart-legend"] ul input[type="checkbox"]:checked';
    cy.get(checked).should(($inputs) => {
      const ids = [...$inputs].map((input) => input.id).join(',');
      expect(ids).to.contain('b200_sglang');
      expect(ids).not.to.contain('b200_vllm');
    });
    cy.get('[data-testid="scatter-quick-filters"]').click();
    cy.get('[data-testid="quick-filter-best-per-sku"]').click();
    cy.contains('button', 'Done').click();
    cy.get('[data-testid="engine-comparison-confirmation"]').should('not.exist');
    cy.get(checked).should(neverBothEngines);
    cy.get('[data-testid="chart-legend"] input[id^="checkbox-b200_"]:not(:checked)')
      .first()
      .invoke('attr', 'id')
      .then((id) => {
        cy.get(`[data-testid="chart-legend"] label[for="${id}"]`).click();
        cy.get(`[data-testid="chart-legend"] input[id="${id}"]`).should('be.checked');
      });
    cy.get('[data-testid="engine-comparison-confirmation"]').should('not.exist');
    cy.get(checked).should(neverBothEngines);
  });

  it('surfaces automatic resolution of conflicting GPU URL state', () => {
    cy.intercept('GET', '/api/v1/availability/compact', {
      body: availabilityBody(agenticAvailability),
    }).as('agenticAvailability');
    cy.intercept('GET', '/api/v1/benchmarks*', { body: agenticBenchmarks }).as('agenticBenchmarks');

    cy.visit(CONFLICTING_GPU_URL, {
      onBeforeLoad(win) {
        win.localStorage.setItem('inferencex-star-modal-dismissed', String(Date.now()));
        win.localStorage.setItem('inferencex-filter-hint-nudge-dismissed', 'true');
        win.localStorage.removeItem('inferencex-feature-gate-konami-v1');
      },
    });

    cy.get('[data-testid="engine-comparison-conflict-notice"]')
      .should('be.visible')
      .and('contain.text', 'Kept vLLM and removed SGLang configs');
    cy.get('[data-testid="gpu-multiselect"] [data-slot="select-trigger"]')
      .should('contain.text', 'vLLM')
      .and('not.contain.text', 'SGLang');
    cy.contains('button', 'Jun 12, 2026').should('be.visible');
    // The popup is never collapsed: no expand toggle.
    cy.get('[data-testid="engine-comparison-conflict-notice"] button[aria-expanded]').should(
      'not.exist',
    );
    // There is no way to show both engines on one SKU.
    cy.contains('button', 'Review comparison warning').should('not.exist');
  });

  it('explains a server-rendered shared i_active link but not the default selection', () => {
    cy.intercept('GET', '/api/v1/availability/compact', {
      body: availabilityBody(agenticAvailability),
    });
    cy.intercept('GET', '/api/v1/benchmarks*', { body: agenticBenchmarks });
    const page = '/infx/inference?g_model=DeepSeek-V4-Pro&i_seq=agentic-traces&i_prec=fp4';
    const checked = '[data-testid="chart-legend"] ul input[type="checkbox"]:checked';

    cy.visit(page, { onBeforeLoad: dismissPromptsWithGateLocked });
    cy.get(checked).should(expectCompatibleSelection);
    cy.get('[data-testid="engine-comparison-conflict-notice"]').should('not.exist');

    cy.visit(`${page}&i_best=0&i_active=b200_sglang,b200_vllm`, {
      onBeforeLoad: dismissPromptsWithGateLocked,
    });
    cy.get('[data-testid="engine-comparison-conflict-notice"]')
      .should('be.visible')
      .and('contain.text', 'Kept vLLM and removed SGLang configs');
    cy.get(checked).should('have.length', 1).and('have.attr', 'id', 'checkbox-b200_vllm');
  });

  it('lifts the vLLM/SGLang guard when the feature gate is unlocked', () => {
    cy.intercept('GET', '/api/v1/availability/compact', {
      body: availabilityBody(agenticAvailability),
    }).as('agenticAvailability');
    cy.intercept('GET', '/api/v1/benchmarks*', { body: agenticBenchmarks }).as('agenticBenchmarks');

    cy.visit(CONFLICTING_GPU_URL, {
      onBeforeLoad(win) {
        win.localStorage.setItem('inferencex-star-modal-dismissed', String(Date.now()));
        unlockAgenticGate(win);
      },
    });

    cy.get('[data-testid="gpu-multiselect"] [data-slot="select-trigger"]').should(
      'contain.text',
      'SGLang',
    );
    cy.get('[data-testid="engine-comparison-conflict-notice"]').should('not.exist');
  });
});
