import { availabilityBody, interceptBenchmarkPresence } from '../support/e2e';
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
const rows = (runUrl: string, hardware: 'b200' | 'h200' | 'vr200') =>
  CONFIGS.map(([conc, intvty, outputTput, watts]) => ({
    id: hardware === 'h200' ? 0 : rowId++,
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

function interceptRows(hardware: 'b200' | 'vr200' = 'b200') {
  cy.intercept('GET', '/api/v1/availability/compact', {
    body: availabilityBody([{ ...availability[0], hardware }]),
  }).as('availability');
  cy.intercept('GET', '/api/v1/benchmarks*', { body: rows(RUN_URL, hardware) }).as('benchmarks');
  cy.intercept('GET', '/api/v1/workflow-info*', {
    body: { runs: [], changelogs: [], configs: [] },
  });
  cy.intercept('GET', '/api/v1/workflow-changelogs*', { body: { dates: [] } });
  cy.intercept('POST', `/api/gpu-metrics?runId=${RUN_ID}*`, {
    body: seriesFor(hardware, RUN_URL, RUN_ID),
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

function visitChart(extraParams: string, hardware?: 'b200' | 'vr200') {
  interceptRows(hardware);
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
      expect(response.status).to.eq(308);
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

const control = (id: string) => cy.get(`[data-testid="${id}"]`);
const tab = (value: string) => control(`powerx-tab-${value}`);
const expectTab = (value: string) => {
  tab(value).should('have.attr', 'aria-selected', 'true');
  cy.get('[data-testid="powerx-tabs"] [role="tab"]').should(($tabs) => {
    expect($tabs).to.have.length(4);
    const active = $tabs.filter('[aria-selected="true"]')[0]!;
    for (const trigger of $tabs) {
      const panel = trigger.ownerDocument.querySelector(
        `#${CSS.escape(trigger.getAttribute('aria-controls')!)}`,
      );
      expect(panel?.getAttribute('role')).to.equal('tabpanel');
      expect(panel?.getAttribute('aria-labelledby')).to.equal(active.id);
    }
  });
};

describe('PowerX tabs and share links', () => {
  beforeEach(() => {
    cy.viewport(1360, 900);
  });

  it('introduces the tutorial once and keeps the named link on a narrow phone', () => {
    cy.viewport(320, 600);
    cy.visit('/pwx', {
      onBeforeLoad(win) {
        win.localStorage.setItem('inferencex-feature-gate-konami-v1', '1');
        win.localStorage.removeItem('inferencex-powerx-guide-visits');
      },
    });
    control('powerx-tutorial-open').should('be.visible').and('have.attr', 'href', '/pwx/tutorial');
    control('powerx-tutorial-intro').find('button').click();
    control('powerx-tutorial-link').should('be.focused');
    cy.window()
      .its('localStorage')
      .invoke('getItem', 'inferencex-powerx-guide-visits')
      .should('eq', '1');
    cy.reload();
    control('powerx-tutorial-link')
      .should('be.visible')
      .and('contain.text', 'How we measure power');
    control('powerx-tutorial-intro').should('not.exist');
    control('powerx-tutorial-link').click();
    cy.location('pathname').should('eq', '/pwx/tutorial');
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
        // Energy per Token's default metric stays out of the link, as on a bare /pwx.
        if (value === 'energy') expect(params.has('i_metric')).to.eq(false);
      });
      cy.reload();
      expectTab(value);
    }
  });

  it('keeps the official and unofficial Energy curves visible and inspectable on a phone', () => {
    interceptOverlay();
    visitChart(
      `&i_metric=y_measuredJPerOutputToken&i_tokens=uncached&i_xmode=interactivity&unofficialrun=${OVERLAY_RUN_ID}`,
      'vr200',
    );
    control('powerx-energy-per-output')
      .should('be.visible')
      .and('have.attr', 'aria-pressed', 'true');
    const preview = '[data-testid="vera-rubin-official-preview-notice"]';
    cy.get(preview).should('be.visible');
    cy.viewport(390, 844);
    control('powerx-tabs').should(([$tabs]) => {
      expect($tabs.scrollHeight).to.equal($tabs.clientHeight);
    });
    cy.get(preview).should(($notice) => {
      const plot = $notice[0].ownerDocument.querySelector('.better-corner')!.closest('svg')!;
      const box = $notice[0].getBoundingClientRect();
      expect(box.top).to.be.gte(plot.getBoundingClientRect().bottom);
      expect(box.right).to.be.lte(390);
    });
    cy.get(preview).find('button').click();
    cy.get(preview).should('not.exist');
    control('chart-figure')
      .find('h2')
      .invoke('prop', 'innerText')
      .should('include', 'J/output token')
      .and('not.include', 'DeepSeek');
    control('powerx-advanced-toggle').should('have.attr', 'aria-expanded', 'false').click();
    control('powerx-energy-per')
      .should('have.value', 'output')
      .then(($per) => {
        const per = $per[0].getBoundingClientRect();
        control('powerx-boundary')
          .should('be.visible')
          .then(($boundary) => {
            const boundary = $boundary[0].getBoundingClientRect();
            expect(boundary.top).to.be.closeTo(per.top, 1);
            expect(boundary.right).to.be.lte(per.left);
          });
      });
    control('x-axis-mode-selector').should('be.visible');
    control('powerx-advanced-toggle').click();
    control('powerx-runs-toggle').should('have.attr', 'aria-expanded', 'false').click();
    control('gpu-multiselect').should('be.visible');
    control('powerx-runs-toggle').click();

    cy.get('.unofficial-overlay-pt').should('have.length', 3).eq(1).click();
    control('point-details-panel')
      .should('contain.text', 'Unofficial')
      .and('contain.text', 'J/output token')
      .and('contain.text', '1.5')
      .find(`a[href$="/runs/${OVERLAY_RUN_ID}"]`)
      .should('be.visible');
    cy.get('[data-run-config] summary').click();
    cy.get('[data-run-config] [data-pinned-parallelism]').should('be.visible');
    control('point-details-close').click();
    cy.get('#scatter-parallelism-labels').should('be.visible');
    cy.get('#scatter-gradient-labels').should('be.visible');
    const pointsButton = 'button[aria-label$=" data points"]';
    const overlay = `Unofficial run #${OVERLAY_RUN_ID}`;
    control('chart-legend')
      .should('not.contain.text', 'tok/s')
      .and('contain.text', 'Vera Rubin')
      .and('contain.text', overlay)
      .find(`input[type="number"], ${pointsButton}`)
      .should('not.exist');
    assertShareLinkParams({ unofficialruns: OVERLAY_RUN_ID });
    let caption = '';
    cy.window().then((win) => {
      cy.stub(win.HTMLAnchorElement.prototype, 'click').callsFake(function (
        this: HTMLAnchorElement,
      ) {
        if (this.download.endsWith('.png')) {
          caption = Cypress.$('#chart-0-export', win.document).prop('innerText') ?? '';
        }
      });
    });
    control('export-button').first().click();
    control('png-aspect-ratio').select('16:9');
    control('export-png-button').click();
    cy.wrap(null).should(() => {
      expect(caption).to.include('J/output token').and.include('Vera Rubin');
      expect(caption).to.include('DeepSeek');
      expect(caption).to.include(overlay);
    });
    cy.reload();
    control('chart-legend').should('contain.text', overlay);
    control('inference-table-view-btn').click();
    control('chart-figure').should('have.focus').find('tbody').should('be.visible');
    control('inference-chart-view-btn').click();
    control('chart-figure').should('have.focus');
    control('powerx-advanced-toggle').click();
    control('powerx-energy-per').should('have.value', 'output').select('total');
    cy.location('search').should('not.include', 'i_tokens=uncached');
    tab('power').click();
    control('chart-legend').find(pointsButton).should('be.visible');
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

/**
 * Share links that pin a PowerX view to one run, in the forms people have pasted into
 * write-ups, including parameters the redesign replaced (`i_pcompare=all`, `i_pbpoint`).
 * Each one has to keep opening the chart it was copied from: the same tab, controls, series
 * and run. The rows are mocked, so the drawn lines are the mock's; the controls are the app's.
 *
 * One mocked run per row; a later row of the same day is a later run of that day.
 */
const SERIES = (
  [
    ['dsv41flash', 'fp4', 'h100', 'vllm', '2026-11-06', '40457810253'],
    ['dsv41flash', 'fp4', 'h200', 'vllm', '2026-11-09', '42341901521'],
    ['dsv41flash', 'fp4', 'b200', 'vllm', '2026-11-05', '41894132869'],
    ['dsv41flash', 'fp4', 'b300', 'vllm', '2026-11-10', '42108214901'],
    ['dsv41flash', 'fp4', 'gb200', 'vllm', '2026-11-21', '44533350420'],
    ['dsv41flash', 'fp4', 'gb300', 'vllm', '2026-11-10', '42241164555'],
    ['dsv41flash', 'fp4', 'mi300x', 'vllm', '2026-11-20', '43350013915'],
    ['dsv41flash', 'fp4', 'mi325x', 'vllm', '2026-11-20', '43067500375'],
    ['dsv41flash', 'fp4', 'mi355x', 'vllm', '2026-11-21', '44689368479'],
    ['dsv41flash', 'fp4', 'gb200', 'dynamo-vllm', '2026-11-13', '43142466340'],
    ['glm5.3flash', 'fp8', 'h200', 'sglang', '2026-11-06', '42052004518'],
    ['glm5.3flash', 'fp8', 'b200', 'sglang', '2026-11-06', '42051031914'],
  ] as const
).map(([model, precision, hardware, framework, date, runId]) => ({
  model,
  precision,
  hardware,
  framework,
  date,
  runId,
}));
type Series = (typeof SERIES)[number];

const runUrl = (runId: string) =>
  `https://github.com/SemiAnalysisAI/InferenceX/actions/runs/${runId}/attempts/1`;

/** [concurrency, P90 tok/s/user, W per GPU, output tok/s per GPU], from light to loaded. */
const POINTS: [number, number, number, number][] = [
  [1, 340, 210, 20],
  [8, 200, 300, 55],
  [64, 45, 550, 280],
];

let pinnedRowId = 970000;
function pinnedRows(series: Series, gpus: number, disagg = false) {
  // A narrower topology of the same chip is slower per user, so the two never share a point.
  const speed = gpus === 8 ? 1 : 0.9;
  return POINTS.map(([conc, intvty, watts, outputTput]) => ({
    id: pinnedRowId++,
    hardware: series.hardware,
    framework: series.framework,
    model: series.model,
    precision: series.precision,
    spec_method: 'mtp',
    disagg,
    is_multinode: disagg,
    prefill_tp: gpus,
    prefill_ep: 1,
    prefill_dp_attention: false,
    prefill_num_workers: disagg ? 1 : 0,
    decode_tp: gpus,
    decode_ep: 1,
    decode_dp_attention: false,
    decode_num_workers: disagg ? 1 : 0,
    num_prefill_gpu: gpus,
    num_decode_gpu: gpus,
    benchmark_type: 'agentic_traces',
    offload_mode: 'off',
    isl: null,
    osl: null,
    conc,
    metrics: {
      pp: 1,
      dcp_size: 1,
      pcp_size: 1,
      p90_intvty: intvty * speed,
      p90_itl: 1 / (intvty * speed),
      tput_per_gpu: outputTput * 100,
      output_tput_per_gpu: outputTput,
      input_tput_per_gpu: outputTput * 99,
      power_valid: 1,
      power_metric_schema_version: 2,
      avg_power_w: watts,
      p90_power_w: watts * 1.3,
      avg_total_gpu_power_w: watts * gpus * (disagg ? 2 : 1),
      joules_per_output_token: watts / outputTput,
      ...(disagg
        ? {
            prefill_pp: 1,
            decode_pp: 1,
            prefill_avg_power_w: watts * 1.1,
            decode_avg_power_w: watts * 0.9,
          }
        : {}),
    },
    date: series.date,
    run_url: runUrl(series.runId),
  }));
}

const ALL_ROWS = SERIES.flatMap((series) => {
  if (series.framework === 'dynamo-vllm') return pinnedRows(series, 4, true);
  // An NVL72 tray holds four GPUs and a chassis eight; the H200 run also has a four-GPU topology.
  if (series.hardware.startsWith('gb')) return pinnedRows(series, 4);
  return series.hardware === 'h200' && series.framework === 'vllm'
    ? [...pinnedRows(series, 8), ...pinnedRows(series, 4)]
    : pinnedRows(series, 8);
});

const DB_MODEL: Record<string, Series['model']> = {
  'DeepSeek-V4.1-Flash': 'dsv41flash',
  'GLM-5.3-Flash': 'glm5.3flash',
};

function interceptPinnedRuns() {
  cy.intercept('GET', '/api/v1/availability/compact', {
    body: availabilityBody(ALL_ROWS),
  }).as('availability');
  // Like the API, a date returns each config's rows up to that day.
  cy.intercept('GET', '/api/v1/benchmarks*', (request) => {
    const { model, date } = request.query;
    request.reply(
      ALL_ROWS.filter(
        (row) => row.model === DB_MODEL[String(model)] && (!date || row.date <= String(date)),
      ),
    );
  }).as('benchmarks');
  cy.intercept('GET', '/api/v1/workflow-info*', (request) => {
    const runs = SERIES.filter((series) => series.date === request.query.date);
    request.reply({
      runs: runs.map((series) => ({
        github_run_id: series.runId,
        name: `Run Sweep - ${series.hardware} ${series.framework}`,
        conclusion: 'success',
        run_attempt: 1,
        html_url: runUrl(series.runId),
        created_at: `${series.date}T${String(SERIES.indexOf(series)).padStart(2, '0')}:00:00Z`,
        date: series.date,
      })),
      changelogs: runs.map((series) => ({
        workflow_run_id: series.runId,
        date: series.date,
        config_keys: [
          `${series.model}-${series.precision}-${series.hardware}-${series.framework}-agentic`,
        ],
        description: 'Retuned the search space.',
      })),
      configs: [],
      runConfigs: [],
    });
  });
  cy.intercept('GET', '/api/v1/workflow-changelogs*', { body: { dates: [] } });
  cy.intercept('GET', '/api/v1/resident-sequence-lengths*', { body: {} });
  interceptBenchmarkPresence();
}

const DSV41 = 'g_model=DeepSeek-V4.1-Flash&i_seq=agentic-traces&i_prec=fp4';
const EIGHT_GPU = 'Single|GPU=8|DP=?|TP=8|EP=1|PP=?|DCP=1|PCP=1|DPA=0|offload=off';
const EIGHT_GPU_PARAM = encodeURIComponent(EIGHT_GPU);
const NINE_VLLM = SERIES.filter((series) => series.framework === 'vllm').map(
  (series) => `${series.hardware}_vllm`,
);
const BOUNDARY_LINES = [
  '',
  '-v-gpu-provisioned',
  '-v-utility-provisioned',
  '-v-it-modeled',
  '-v-utility-modeled',
];

interface PinnedLink {
  /** The view the link was copied from. */
  opens: string;
  query: string;
  tab: 'energy' | 'power' | 'breakdown';
  /** Chart Config options that are selected once the page settles. */
  pressed: string[];
  /** Series checked in the legend, and no other. */
  series?: string[];
  /** Lines drawn, as `<series>_<precision>` plus the boundary or GPU role suffix. */
  lines?: string[];
  optimalOnly?: boolean;
  updated: string;
  /** Parameters the Share button still writes, so a re-shared link opens the same view. */
  share: Record<string, string>;
  also?: () => void;
}

const fiveBoundaries = (hardware: string, date: string, runId: string, updated: string) =>
  ({
    opens: `all five power boundaries of energy per output token for ${hardware}`,
    query: `${DSV41}&i_gpus=${hardware}_vllm&i_metric=y_measuredJPerOutputToken&i_pcompare=all&i_optimal=0&g_rundate=${date}&g_runid=${runId}`,
    tab: 'energy',
    pressed: [
      'powerx-boundary-both',
      'powerx-energy-per-output',
      'powerx-compare-boundaries-provisioned',
    ],
    series: [`${hardware}_vllm`],
    lines: BOUNDARY_LINES.map((suffix) => `${hardware}_vllm_fp4${suffix}`),
    optimalOnly: false,
    updated,
    share: { i_pcompare: 'all', i_optimal: '0', g_rundate: date, g_runid: runId },
  }) satisfies PinnedLink;

const headroomBands = (count: number) => () => {
  cy.get('[data-testid="scatter-graph"] .headroom-band').should('have.length', count);
  cy.get('[data-testid="powerx-headroom-table"] tbody tr').should('have.length', count);
};

const LINKS: PinnedLink[] = [
  fiveBoundaries('gb300', '2026-11-10', '42241164555', 'Nov 10, 2026'),
  {
    opens: 'the power breakdown bars pinned to the fastest point of one topology',
    query: `${DSV41}&i_metric=y_measuredAvgPower&i_pcompare=breakdown&i_active=h200_vllm&i_topology=${EIGHT_GPU_PARAM}&i_pbview=bars&i_pbpoint=h200_vllm%7Cfp4:1&g_rundate=2026-11-09&g_runid=42341901521`,
    tab: 'breakdown',
    pressed: ['power-breakdown-view-bars'],
    updated: 'Nov 9, 2026',
    share: {
      i_pcompare: 'breakdown',
      i_pbpoint: 'h200_vllm|fp4:1',
      i_topology: EIGHT_GPU,
      g_runid: '42341901521',
    },
    also: () => {
      // Without the pin the bars sit at Compare At (80 tok/s/user); the four-GPU topology's
      // concurrency 1 runs at 306 tok/s/user.
      cy.get('[data-testid="power-chip-compare-row"][aria-pressed="true"]')
        .should('have.length', 1)
        .and('contain.text', 'H200 (vLLM) FP4')
        .and('contain.text', 'c1 · 340 tok/s/user');
    },
  },
  fiveBoundaries('h200', '2026-11-09', '42341901521', 'Nov 9, 2026'),
  {
    opens: 'power as a share of TDP with the headroom band for one topology',
    query: `${DSV41}&i_gpus=h200_vllm&i_metric=y_measuredPowerPercentTdp&i_topology=${EIGHT_GPU_PARAM}&i_optimal=0&g_rundate=2026-11-09&g_runid=42341901521`,
    tab: 'power',
    pressed: ['powerx-boundary-gpu', 'powerx-unit-tdp'],
    series: ['h200_vllm'],
    lines: ['h200_vllm_fp4'],
    optimalOnly: false,
    updated: 'Nov 9, 2026',
    share: { i_topology: EIGHT_GPU, i_optimal: '0', g_runid: '42341901521' },
    also: () => {
      headroomBands(1)();
      // Every point of the eight-GPU topology and none of the four-GPU one.
      cy.scatterPoints().should((points) => {
        expect(points.map((point) => point.datum.x).toSorted((a, b) => a - b)).to.deep.equal([
          45, 200, 340,
        ]);
      });
    },
  },
  {
    opens: 'energy per output token for nine single-node vLLM series on one day',
    query: `${DSV41}&i_metric=y_measuredJPerOutputToken&i_xmode=interactivity&i_fw=vllm&i_disagg=single-node&i_active=${NINE_VLLM.join(',')}&g_rundate=2026-11-21`,
    tab: 'energy',
    pressed: ['powerx-boundary-gpu', 'powerx-energy-per-output', 'powerx-compare-boundaries-off'],
    series: NINE_VLLM,
    lines: NINE_VLLM.map((series) => `${series}_fp4`),
    optimalOnly: true,
    updated: 'Nov 21, 2026',
    share: { i_fw: 'vllm', i_disagg: 'single-node', g_rundate: '2026-11-21' },
    // The quick filters leave the multi-node series out of the legend altogether.
    also: () => cy.get('#checkbox-gb200_dynamo-vllm').should('not.exist'),
  },
  {
    opens: 'power as a share of TDP with a headroom band for each of two GPUs',
    query: `${DSV41}&i_gpus=b200_vllm,mi355x_vllm&i_metric=y_measuredPowerPercentTdp&i_best=0&i_optimal=0&g_rundate=2026-11-21`,
    tab: 'power',
    pressed: ['powerx-boundary-gpu', 'powerx-unit-tdp'],
    series: ['b200_vllm', 'mi355x_vllm'],
    lines: ['b200_vllm_fp4', 'mi355x_vllm_fp4'],
    optimalOnly: false,
    updated: 'Nov 21, 2026',
    share: { i_gpus: 'b200_vllm,mi355x_vllm', i_optimal: '0', g_rundate: '2026-11-21' },
    also: headroomBands(2),
  },
  {
    opens: 'energy per output token for two GPUs',
    query: `${DSV41}&i_gpus=b200_vllm,mi355x_vllm&i_metric=y_measuredJPerOutputToken&i_best=0&i_optimal=0&g_rundate=2026-11-21`,
    tab: 'energy',
    pressed: ['powerx-boundary-gpu', 'powerx-energy-per-output', 'powerx-compare-boundaries-off'],
    series: ['b200_vllm', 'mi355x_vllm'],
    lines: ['b200_vllm_fp4', 'mi355x_vllm_fp4'],
    optimalOnly: false,
    updated: 'Nov 21, 2026',
    share: { i_gpus: 'b200_vllm,mi355x_vllm', i_optimal: '0', g_rundate: '2026-11-21' },
    also: () => {
      cy.viewport(365, 854);
      cy.get('#scatter-gradient-labels').click();
      // Both GPUs have the same segment midpoints.
      cy.get('.parallelism-label, .line-label').should(($groups) => {
        const labels = [...$groups].filter((group) => group.style.opacity !== '0');
        expect(
          labels.some((group) => group.matches('.parallelism-label')),
          'visible caption',
        ).to.eq(true);
        const boxes = labels.map((group) => group.querySelector('rect')!.getBoundingClientRect());
        for (const [index, a] of boxes.entries()) {
          for (const b of boxes.slice(index + 1)) {
            expect(
              a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top,
              'separate labels',
            ).to.eq(true);
          }
        }
      });
    },
  },
  {
    opens: 'prefill and decode power per GPU on Power Draw for a disaggregated series',
    query: `${DSV41}&i_active=gb200_dynamo-vllm&i_disagg=disagg&i_metric=y_measuredAvgPower&i_role=split&i_optimal=0&g_rundate=2026-11-13&g_runid=43142466340`,
    tab: 'power',
    pressed: ['powerx-boundary-gpu', 'powerx-unit-watts', 'powerx-role-split'],
    series: ['gb200_dynamo-vllm'],
    // One line per pool and no all-GPU line.
    lines: ['gb200_dynamo-vllm_fp4-v-prefill', 'gb200_dynamo-vllm_fp4-v-decode'],
    optimalOnly: false,
    updated: 'Nov 13, 2026',
    share: { i_role: 'split', i_disagg: 'disagg', i_optimal: '0', g_runid: '43142466340' },
  },
  {
    opens: 'one series of a run that a later run of the same day followed',
    query: `${DSV41}&i_metric=y_measuredJPerOutputToken&g_rundate=2026-11-10&g_runid=42108214901&i_active=b300_vllm`,
    tab: 'energy',
    pressed: ['powerx-boundary-gpu', 'powerx-energy-per-output', 'powerx-compare-boundaries-off'],
    series: ['b300_vllm'],
    lines: ['b300_vllm_fp4'],
    optimalOnly: true,
    updated: 'Nov 10, 2026',
    share: { i_active: 'b300_vllm', g_rundate: '2026-11-10', g_runid: '42108214901' },
    also: () => {
      // The day's later run must not replace the linked one: the rows are read as of it.
      cy.get('@benchmarks.all').should((calls) => {
        const runIds = (calls as unknown as { request: { query: { runId?: string } } }[]).map(
          (call) => call.request.query.runId,
        );
        expect(runIds).to.include('42108214901');
      });
    },
  },
  {
    opens: 'one series of a run for a second model and precision',
    query: `g_model=GLM-5.3-Flash&i_seq=agentic-traces&i_prec=fp8&i_metric=y_measuredJPerOutputToken&g_rundate=2026-11-06&g_runid=42052004518&i_active=h200_sglang`,
    tab: 'energy',
    pressed: ['powerx-boundary-gpu', 'powerx-energy-per-output', 'powerx-compare-boundaries-off'],
    series: ['h200_sglang'],
    lines: ['h200_sglang_fp8'],
    optimalOnly: true,
    updated: 'Nov 6, 2026',
    share: { i_active: 'h200_sglang', g_rundate: '2026-11-06', g_runid: '42052004518' },
  },
];

describe('PowerX pinned share links', () => {
  beforeEach(() => {
    cy.viewport(1440, 900);
    interceptPinnedRuns();
  });

  for (const link of LINKS) {
    it(`opens ${link.opens}`, () => {
      cy.visit(`/pwx?${link.query}`, {
        onBeforeLoad(win) {
          win.localStorage.setItem('inferencex-star-modal-dismissed', String(Date.now()));
          win.localStorage.setItem('inferencex-feature-gate-konami-v1', '1');
        },
      });
      cy.wait(['@availability', '@benchmarks']);
      cy.location('pathname').should('eq', '/pwx');
      expectTab(link.tab);
      cy.get('[data-testid="powerx-advanced-toggle"]').then(($button) => {
        if ($button.attr('aria-expanded') === 'false') cy.wrap($button).click();
      });
      for (const testId of link.pressed) {
        cy.get(`[data-testid="${testId}"]`).should('have.attr', 'aria-pressed', 'true');
      }
      cy.get('[data-testid="result-context"]').should('contain.text', `Updated ${link.updated}`);
      if (link.series) {
        cy.get('[data-testid="chart-legend"] input[id^="checkbox-"]').should(($boxes) => {
          const checked = [...$boxes]
            .filter((box) => (box as HTMLInputElement).checked)
            .map((box) => box.id.replace('checkbox-', ''))
            .filter((id) => !id.startsWith('power-variant:'));
          expect(checked).to.have.members(link.series!);
        });
      }
      if (link.lines) {
        cy.get('[data-testid="scatter-graph"] path.roofline-path').should(($paths) => {
          const drawn = [...$paths]
            .filter((path) => getComputedStyle(path).opacity !== '0')
            .map((path) => path.classList[1]!.replace('roofline-', ''));
          expect(drawn).to.have.members(link.lines!);
        });
      }
      if (link.optimalOnly !== undefined) {
        cy.get('[data-testid="scatter-hide-non-optimal"]').should(
          'have.attr',
          'aria-checked',
          String(link.optimalOnly),
        );
      }
      link.also?.();
      assertShareLinkParams(link.share);
    });
  }
});
