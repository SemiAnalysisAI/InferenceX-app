import { availabilityBody } from '../support/e2e';
import { assertShareLinkParams } from '../support/share-link';

const MODEL = 'dsv4';
const DATE = '2026-09-01';
const RUN_ID = '34716669498';
const RUN_URL = `https://github.com/SemiAnalysisAI/InferenceX/actions/runs/${RUN_ID}`;
const OVERLAY_RUN_ID = '31415926535';
const OVERLAY_RUN_URL = `https://github.com/SemiAnalysisAI/InferenceX/actions/runs/${OVERLAY_RUN_ID}`;
const START_MS = Date.UTC(2026, 8, 1, 20, 0, 0);

const CONFIGS: [number, number, number, number][] = [
  [16, 90, 200, 500],
  [64, 60, 400, 600],
  [256, 30, 800, 700],
];

const resultName = (hardware: string, conc: number) =>
  `dsv4_8k1k_fp4_sglang_tp8-pp1-dcp1-pcp1-ep1-dpafalse_disagg-false_spec-none_conc${conc}_${hardware}-host-0123456789abcdef0123`;

let rowId = 980000;
const rows = (runUrl: string, hardware: 'b200' | 'h200') =>
  CONFIGS.map(([conc, intvty, outputTput, watts]) => ({
    id: hardware === 'b200' ? rowId++ : 0,
    hardware,
    framework: 'sglang',
    model: MODEL,
    precision: 'fp4',
    spec_method: 'none',
    disagg: false,
    is_multinode: false,
    prefill_tp: 8,
    decode_tp: 8,
    num_prefill_gpu: 8,
    num_decode_gpu: 8,
    isl: 8192,
    osl: 1024,
    conc,
    offload_mode: 'off',
    benchmark_type: 'single_turn',
    image: 'sglang:test',
    metrics: {
      median_intvty: intvty,
      median_itl: 1 / intvty,
      median_e2el: 20,
      median_ttft: 0.5,
      tput_per_gpu: outputTput * 9,
      output_tput_per_gpu: outputTput,
      input_tput_per_gpu: outputTput * 8,
      power_valid: 1,
      power_metric_schema_version: 2,
      avg_power_w: watts,
      avg_total_gpu_power_w: watts * 8,
      joules_per_output_token: watts / outputTput,
    },
    workers: null,
    power_audit: {
      source: `power_validation_${resultName(hardware, conc)}.json`,
      sample_count: 160,
      window_start_unix: (START_MS + 40_000) / 1000,
      window_end_unix: (START_MS + 60_000) / 1000,
      observed_gpu_ids: ['0', '1', '2', '3', '4', '5', '6', '7'],
    },
    date: DATE,
    run_url: runUrl,
  }));

const seriesFor = (hardware: string, runUrl: string, runId: string) => ({
  runInfo: {
    id: Number(runId),
    name: 'Run Sweep',
    branch: hardware === 'b200' ? 'main' : 'powerx-timeline',
    sha: 'abc123',
    createdAt: `${DATE}T20:00:00Z`,
    url: runUrl,
    conclusion: 'success',
    status: 'completed',
  },
  series: CONFIGS.map((config) => {
    const [conc] = config;
    const watts = config[3];
    const t = Array.from({ length: 61 }, (_, i) => i);
    return {
      artifact: `gpu_metrics_${resultName(hardware, conc)}`,
      startMs: START_MS,
      bucketSeconds: 1,
      gpus: [0, 1],
      t,
      power: [0, 1].map((gpu) => t.map((second) => (second >= 40 ? watts + gpu : 150 + gpu))),
    };
  }),
});

const availability = [
  {
    model: MODEL,
    isl: 8192,
    osl: 1024,
    precision: 'fp4',
    hardware: 'b200',
    framework: 'sglang',
    spec_method: 'none',
    disagg: false,
    benchmark_type: 'single_turn',
    date: DATE,
  },
];

function interceptRows() {
  cy.intercept('GET', '/api/v1/availability/compact', { body: availabilityBody(availability) }).as(
    'availability',
  );
  cy.intercept('GET', '/api/v1/benchmarks*', { body: rows(RUN_URL, 'b200') }).as('benchmarks');
  cy.intercept('GET', '/api/v1/workflow-info*', {
    body: { runs: [], changelogs: [], configs: [] },
  });
  cy.intercept('GET', '/api/v1/workflow-changelogs*', { body: { dates: [] } });
  cy.intercept('POST', `/api/gpu-metrics?runId=${RUN_ID}*`, {
    body: seriesFor('b200', RUN_URL, RUN_ID),
  }).as('series');
}

function interceptOverlay() {
  cy.intercept('GET', '/api/unofficial-run*', {
    body: {
      runInfos: [
        {
          id: OVERLAY_RUN_ID,
          name: 'powerx-timeline',
          branch: 'powerx-timeline',
          sha: 'abc000',
          createdAt: `${DATE}T00:00:00Z`,
          url: OVERLAY_RUN_URL,
          conclusion: 'success',
          status: 'completed',
          isNonMainBranch: true,
        },
      ],
      benchmarks: rows(OVERLAY_RUN_URL, 'h200'),
      evaluations: [],
    },
  }).as('unofficialRun');
  cy.intercept('POST', `/api/gpu-metrics?runId=${OVERLAY_RUN_ID}*`, {
    body: seriesFor('h200', OVERLAY_RUN_URL, OVERLAY_RUN_ID),
  }).as('overlaySeries');
}

function visitChart(extraParams: string) {
  interceptRows();
  cy.visit(`/pwx?g_model=DeepSeek-V4-Pro&i_seq=8k/1k&i_prec=fp4${extraParams}`, {
    onBeforeLoad(win) {
      win.localStorage.setItem('inferencex-star-modal-dismissed', String(Date.now()));
      win.localStorage.setItem('inferencex-feature-gate-konami-v1', '1');
    },
  });
  cy.wait(['@availability', '@benchmarks']);
  cy.get('[data-testid="inference-chart-display"]').should('exist');
}

describe('PowerX measured power timeline', () => {
  beforeEach(() => {
    cy.on('uncaught:exception', (error) => {
      if (error.message === 'ResizeObserver loop completed with undelivered notifications.') {
        return false;
      }
    });
  });

  it('moves old /powerx links to /pwx with the query intact', () => {
    const query = '?g_model=DeepSeek-V4-Pro&i_seq=8k%2F1k&i_prec=fp4';
    // Read the server redirect itself: once the page hydrates, the URL-state writer may drop
    // defaults such as g_model, so the address bar is not a stable place to check the query.
    cy.request({ url: `/powerx${query}`, followRedirect: false }).then((response) => {
      expect(response.status).to.be.oneOf([301, 302, 307, 308]);
      const target = new URL(String(response.headers.location), 'http://localhost');
      expect(target.pathname).to.eq('/pwx');
      expect(target.search).to.eq(query);
    });
    interceptRows();
    cy.visit(`/powerx${query}`, {
      onBeforeLoad(win) {
        win.localStorage.setItem('inferencex-star-modal-dismissed', String(Date.now()));
        win.localStorage.setItem('inferencex-feature-gate-konami-v1', '1');
      },
    });
    cy.location('pathname').should('eq', '/pwx');
    cy.get('[data-testid="inference-chart-display"]').should('exist');
  });

  it('restores the shared serving-window view and focus on an unofficial trace', () => {
    interceptOverlay();
    const focus = `${OVERLAY_RUN_ID}:${resultName('h200', 64)}`;
    visitChart(
      `&i_metric=y_measuredPowerTimeline&unofficialrun=${OVERLAY_RUN_ID}&i_ptaxis=serving&i_ptlines=gpu&i_ptwindow=window&i_ptfocus=${encodeURIComponent(focus)}`,
    );
    cy.wait(['@series', '@unofficialRun', '@overlaySeries']);
    cy.get('[data-testid="power-timeline-focus"]').should('contain.text', 'c64');
    cy.get('[data-testid="power-timeline-per-gpu"]').should('have.attr', 'data-state', 'checked');
    cy.get('[data-testid="power-timeline-window-only"]').should(
      'have.attr',
      'data-state',
      'checked',
    );
    cy.get('path.power-trace[data-segment="full"]').should('not.exist');
    cy.get('path.power-trace[data-run-index="0"][data-segment="window"]').should('exist');
    // PowerX shows no interaction hint under the timeline.
    cy.contains('p', 'pin tooltip').should('not.exist');
    assertShareLinkParams({
      i_metric: 'y_measuredPowerTimeline',
      i_ptaxis: 'serving',
      i_ptlines: 'gpu',
      i_ptwindow: 'window',
      i_ptfocus: focus,
    });
    cy.get('[data-testid="power-timeline-focus-clear"]').click();
    assertShareLinkParams({ i_ptfocus: null, i_ptlines: 'gpu', i_ptwindow: 'window' });
  });
});

const tab = (value: string) => cy.get(`[data-testid="powerx-tab-${value}"]`);
const expectTab = (value: string) => tab(value).should('have.attr', 'aria-selected', 'true');

describe('PowerX tabs and share links', () => {
  beforeEach(() => {
    cy.viewport(1360, 900);
  });

  it('keeps the active tab in the address bar, so a reload or copied address reopens it', () => {
    visitChart('');
    expectTab('energy');
    for (const value of ['power', 'breakdown', 'time', 'energy'] as const) {
      tab(value).click();
      expectTab(value);
      // The live address bar follows the tab without a history entry.
      cy.location('search').should((search) => {
        const params = new URLSearchParams(search);
        if (value === 'breakdown') expect(params.get('i_pcompare')).to.eq('breakdown');
        if (value === 'time') expect(params.get('i_metric')).to.eq('y_measuredPowerTimeline');
        if (value === 'power') expect(params.get('i_metric')).to.match(/Power|Watts/u);
        if (value === 'energy') expect(params.get('i_metric')).to.match(/^y_measuredJPer/u);
      });
      cy.reload();
      expectTab(value);
    }
  });

  it('opens old GPU role links on the matching tab and role, and rewrites the address', () => {
    visitChart('&i_metric=y_measuredAvgPower&i_pcompare=roles');
    expectTab('breakdown');
    cy.location('search').should('contain', 'i_role=split').and('not.contain', 'roles');
    visitChart('&i_metric=y_measuredDecodeJPerOutputToken');
    expectTab('energy');
    cy.location('search').should('contain', 'i_role=decode');
    // These rows run aggregated, so the role keeps its place in the link and All GPUs is drawn.
    cy.get('[data-testid="powerx-role-all"]').should('have.attr', 'aria-pressed', 'true');
    cy.get('[data-testid="powerx-role-decode"]').should('be.disabled');
    cy.get('[data-testid="powerx-role-no-data"]').should('contain.text', 'Showing All GPUs.');
    cy.get('[data-testid="scatter-graph"] path.roofline-path').should('exist');
  });

  it('reads Compare at from i_at on Breakdown, defaults to 80 and writes a preset back', () => {
    visitChart('');
    // Compare at only moves the Breakdown bars, so the other tabs leave it out of Chart Config.
    cy.get('[data-testid="powerx-chart-config"]').should('exist');
    cy.get('[data-testid="powerx-compare-at"]').should('not.exist');
    tab('breakdown').click();
    cy.get('[data-testid="powerx-compare-at"]').should('contain.text', '80');
    cy.location('search').should('not.contain', 'i_at=');
    visitChart('&i_pcompare=breakdown&i_at=30');
    cy.get('[data-testid="powerx-compare-at"]').should('contain.text', '30').click();
    cy.get('[data-testid="powerx-compare-at-preset-50"]').click();
    cy.get('[data-testid="powerx-compare-at"]').should('contain.text', '50');
    cy.location('search').should('contain', 'i_at=50');
    cy.reload();
    cy.get('[data-testid="powerx-compare-at"]').should('contain.text', '50');
  });
});
