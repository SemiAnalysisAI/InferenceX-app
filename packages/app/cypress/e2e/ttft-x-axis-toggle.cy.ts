import {
  availabilityBody,
  unlockAgenticGate,
  openXAxisMenu,
  selectXAxisMode,
} from '../support/e2e';
import { agenticMetrics, measuredPowerMetrics } from '../support/agentic-fixtures';
import { expandLegendAdvanced } from '../support/legend-advanced';
import { previewAvailability } from '../support/preview-snapshot-fixtures';
import { POINT_LABELS, pointsIn } from '../support/scatter-points';

const DEFAULT_MODEL_DB_KEY = 'dsv4';
const AGENTIC_DATE = '2026-06-12';

const agenticGpus = [
  { hardware: 'b200', framework: 'vllm', disagg: false },
  { hardware: 'b300', framework: 'vllm', disagg: false },
];

const agenticAvailability = [
  ...agenticGpus.map((g) => ({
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
  ...agenticGpus.map((g) => ({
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

let benchIdCursor = 900000;
const agenticBenchmarks = agenticGpus.flatMap((g) =>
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
    decode_tp: 8,
    num_prefill_gpu: 8,
    num_decode_gpu: 8,
    isl: null,
    osl: null,
    conc,
    offload_mode: conc === 64 ? 'on' : 'off',
    benchmark_type: 'agentic_traces',
    image: 'vllm/vllm-openai:v0.9.0',
    metrics: agenticMetrics(conc),
    workers: null,
    date: AGENTIC_DATE,
    run_url: null,
  })),
);

const fixedSequenceBenchmarks = agenticBenchmarks.map((row, index) => ({
  ...row,
  id: 910000 + index,
  isl: 8192,
  osl: 1024,
  benchmark_type: 'single_turn',
}));

const interceptAgenticData = () => {
  cy.intercept('GET', '/api/v1/availability/compact', {
    body: availabilityBody(agenticAvailability),
  }).as('availability');
  cy.intercept('GET', '/api/v1/benchmarks*', { body: agenticBenchmarks }).as('benchmarks');
};

const OTHER_MODEL_DB_KEY = 'dsr1';
const otherModelAvailability = agenticAvailability.map((row) => ({
  ...row,
  model: OTHER_MODEL_DB_KEY,
}));
const otherModelBenchmarks = agenticBenchmarks.map((row, index) => ({
  ...row,
  id: 920000 + index,
  model: OTHER_MODEL_DB_KEY,
}));

const interceptFixedSequenceData = () => {
  cy.intercept('GET', '/api/v1/availability/compact', {
    body: availabilityBody(agenticAvailability),
  }).as('availability');
  cy.intercept('GET', '/api/v1/benchmarks*', { body: fixedSequenceBenchmarks }).as('benchmarks');
};

describe('Parallelism labels in standard controls', () => {
  for (const width of [1280, 375]) {
    it(`toggles agentic parallelism labels with Advanced closed at ${width}px`, () => {
      cy.viewport(width, 900);
      interceptAgenticData();
      cy.visit('/infx/inference?g_model=DeepSeek-V4-Pro&i_seq=agentic-traces', {
        onBeforeLoad(win) {
          unlockAgenticGate(win);
          win.localStorage.setItem('inferencex-star-modal-dismissed', String(Date.now()));
        },
      });
      cy.get('[data-testid="scenario-selector"]').should('contain.text', 'Agentic');
      if (width === 375) {
        cy.get('[data-testid="legend-display-toggle"]')
          .should('have.attr', 'aria-expanded', 'false')
          .click();
      }
      cy.get('[data-testid="legend-advanced-toggle"]').should(
        'have.attr',
        'aria-expanded',
        'false',
      );
      cy.get('#scatter-parallelism-labels')
        .should('be.visible')
        .and('have.attr', 'data-state', 'unchecked')
        .click();
      cy.get('#scatter-parallelism-labels').should('have.attr', 'data-state', 'checked');
      cy.get(`[data-testid="scatter-graph"] ${POINT_LABELS}`)
        .filter(':visible')
        .first()
        .find('tspan')
        .should('have.length', 1);
      cy.get('[data-testid="legend-advanced-toggle"]').should(
        'have.attr',
        'aria-expanded',
        'false',
      );
      expandLegendAdvanced();
      cy.get('label[for="scatter-point-labels"]').should('have.text', '# of GPUs Label');
      cy.get('#scatter-point-labels').should('have.attr', 'data-state', 'unchecked').click();
      cy.get(`[data-testid="scatter-graph"] ${POINT_LABELS}`)
        .filter(':visible')
        .first()
        .find('tspan')
        .should('have.length', 2);
      cy.get('#scatter-parallelism-labels').click();
      cy.get('#scatter-point-labels').should('have.attr', 'data-state', 'checked');
      cy.get(`[data-testid="scatter-graph"] ${POINT_LABELS}`)
        .filter(':visible')
        .first()
        .invoke('text')
        .should('match', /^\d+$/);
      cy.get('#scatter-point-labels').click();
      cy.get('#scatter-parallelism-labels').should('have.attr', 'data-state', 'unchecked');
      cy.get(`[data-testid="scatter-graph"] ${POINT_LABELS}:visible`).should('not.exist');
    });
  }

  for (const parallelism of [false, true]) {
    it(`loads independent shared-link settings: GPUs=true, parallelism=${parallelism}`, () => {
      interceptAgenticData();
      cy.visit(
        `/infx/inference?g_model=DeepSeek-V4-Pro&i_seq=agentic-traces&i_label=1&i_advlabel=${Number(parallelism)}`,
        {
          onBeforeLoad(win) {
            unlockAgenticGate(win);
          },
        },
      );
      expandLegendAdvanced();
      cy.get('#scatter-point-labels').should('have.attr', 'data-state', 'checked');
      cy.get('#scatter-parallelism-labels').should(
        'have.attr',
        'data-state',
        parallelism ? 'checked' : 'unchecked',
      );
    });
  }
});

describe('X-Axis Mode Toggle (inference chart)', () => {
  before(() => {
    interceptAgenticData();
    cy.visit('/infx/inference?g_model=DeepSeek-V4-Pro&i_seq=agentic-traces', {
      onBeforeLoad(win) {
        win.localStorage.setItem('inferencex-star-modal-dismissed', String(Date.now()));
        unlockAgenticGate(win);
      },
    });
    cy.get('[data-testid="x-axis-mode-selector"]').should('be.visible');
    cy.get('[data-testid="chart-figure"]').should('have.length.at.least', 1);
  });

  it('defaults to Interactivity and offers every full name in one axis dropdown', () => {
    cy.get('[data-testid="scenario-selector"]').should('contain.text', 'Agentic');
    cy.get('[data-testid="x-axis-mode-selector"]').should('contain.text', 'Interactivity');
    cy.get('[data-testid="x-axis-mode-buttons"]').should('not.exist');
    openXAxisMenu();
    cy.get('[role="grid"] [data-select-option]').should('have.length', 4);
    cy.get('[data-testid="x-axis-mode-e2e-normalized-interactivity"]')
      .should('have.text', 'E2E Normalized Interactivity')
      .and('have.attr', 'aria-pressed', 'false');
    cy.get('[data-testid="x-axis-mode-interactivity"]')
      .should('have.attr', 'aria-pressed', 'true')
      .click();
    cy.get('[data-testid="chart-figure"] h2').should('contain.text', 'Interactivity');
    cy.get('[data-testid="chart-figure"] svg').should(
      'contain.text',
      'P90 Interactivity (tok/s/user)',
    );

    // The agentic view opens like fixed-seq: line labels name each curve,
    // and per-point parallelism chips stay off until the user asks for them.
    expandLegendAdvanced();
    cy.get('#scatter-parallelism-labels').should('have.attr', 'data-state', 'unchecked');
    cy.get('#scatter-point-labels').should('have.attr', 'data-state', 'unchecked');
    cy.get('#scatter-line-labels').should('have.attr', 'data-state', 'checked');
    cy.get('[data-testid="scatter-graph"] svg g.parallelism-label').should(($labels) => {
      const visible = [...$labels].filter((label) => label.style.opacity !== '0');
      expect(visible, 'visible parallelism chips').to.have.length(0);
    });
  });

  it('explains normalized interactivity inside its option without changing the axis', () => {
    openXAxisMenu();
    cy.get('[data-testid="option-help-e2e-normalized-interactivity"]').click();
    cy.get('[role="dialog"] [data-testid="normalized-interactivity-faq-link"]')
      .should('be.visible')
      .and('have.attr', 'href', '/about#faq-normalized-interactivity');
    cy.get('[data-testid="option-help-content-e2e-normalized-interactivity"]').type('{esc}');
    cy.get('[data-testid="x-axis-mode-selector"]').should(
      'have.attr',
      'data-value',
      'interactivity',
    );
    cy.get('[data-testid="option-help-e2e-normalized-interactivity"]').type('{esc}');
    cy.get('#chart-0 [data-testid="normalized-interactivity-faq-link"]').should('not.exist');
  });

  it('defaults offloading labels off and restores the opt-in from share links', () => {
    expandLegendAdvanced();
    cy.get('label[for="scatter-offloading-label"]').should('have.text', 'Offloading Label');
    cy.get('#scatter-offloading-label').should('have.attr', 'data-state', 'unchecked');
    cy.get('[data-testid="offload-halo-key"]').should('not.exist');
    cy.scatterPoints('#chart-0').should((points) => {
      expect(points).to.have.length.at.least(1);
      expect(points.filter((point) => point.halo !== null)).to.have.length(0);
    });
    cy.get('#scatter-offloading-label').click();
    cy.get('#chart-0 [data-testid="result-context-markers"] [data-testid="offload-halo-key"]')
      .should('be.visible')
      .and('contain.text', 'KV offload on');
    cy.scatterPoints('#chart-0').should((points) => {
      const halos = points.filter((point) => point.halo !== null).length;
      expect(halos).to.be.at.least(1);
      expect(halos).to.be.lessThan(points.length);
    });

    cy.get('#scatter-offloading-label').should('have.attr', 'data-state', 'checked');
    cy.get('[data-testid="share-button"]').click();
    cy.get('[data-testid="share-url-input"]')
      .invoke('val')
      .should('contain', 'i_offloadlabel=1')
      .then((url) => {
        interceptAgenticData();
        cy.visit(String(url));
      });
    expandLegendAdvanced();
    cy.scatterPoints('#chart-0').should((points) => {
      expect(points.filter((point) => point.halo !== null)).to.have.length.at.least(1);
    });
    cy.get('#scatter-offloading-label').should('have.attr', 'data-state', 'checked').click();
    cy.scatterPoints('#chart-0').should((points) => {
      expect(points).to.have.length.at.least(1);
      expect(points.filter((point) => point.halo !== null)).to.have.length(0);
    });
    cy.get('[data-testid="offload-halo-key"]').should('not.exist');
    cy.get('[data-testid="share-button"]').click();
    cy.get('[data-testid="share-url-input"]')
      .invoke('val')
      .should('not.contain', 'i_offloadlabel=');
    cy.get('body').type('{esc}');
  });

  it('switches the x-axis to E2E Latency and updates the heading', () => {
    selectXAxisMode('e2e', 'E2E Latency');
    cy.get('[data-testid="chart-figure"] h2').should('contain.text', 'End-to-end Latency');
    cy.get('[data-testid="chart-figure"] svg').should('contain.text', 'P90 End-to-end Latency (s)');
  });

  it('switches back to request-level E2E Normalized Interactivity', () => {
    selectXAxisMode('e2e-normalized-interactivity');
    cy.get('[data-testid="chart-figure"] h2').should(
      'contain.text',
      'P90 E2E Normalized Interactivity',
    );
    cy.get('[data-testid="chart-figure"] svg').should(
      'contain.text',
      'P90 E2E Normalized Interactivity (tok/s/user)',
    );
  });

  it('does not change the chart while browsing options, and Escape cancels', () => {
    selectXAxisMode('ttft', 'TTFT');
    openXAxisMenu();
    cy.get('[data-testid="x-axis-mode-e2e-normalized-interactivity"]').focus();
    cy.get('[data-testid="chart-figure"] h2').should('contain.text', 'Time To First Token');
    cy.get('[data-testid="x-axis-mode-e2e-normalized-interactivity"]').type('{esc}');
    cy.get('[data-testid="x-axis-mode-selector"]')
      .should('have.attr', 'data-value', 'ttft')
      .and('have.focus');
  });
});

describe('X-axis mode URL param', () => {
  it('keeps a URL-restored mode through the agentic sequence resolving', () => {
    interceptAgenticData();
    cy.visit('/infx/inference?g_model=DeepSeek-V4-Pro&i_seq=agentic-traces&i_xmode=ttft', {
      onBeforeLoad(win) {
        win.localStorage.setItem('inferencex-star-modal-dismissed', String(Date.now()));
        unlockAgenticGate(win);
      },
    });
    cy.get('[data-testid="scenario-selector"]').should('contain.text', 'Agentic');
    cy.get('[data-testid="x-axis-mode-selector"]')
      .should('have.attr', 'data-value', 'ttft')
      .and('contain.text', 'TTFT');
    cy.get('[data-testid="chart-figure"] h2').should('contain.text', 'Time To First Token');
  });
});

// Inference serializes the current selection when Share opens.
function expectSharedScenario(scenario: string) {
  cy.get('[data-testid="share-button"]').click({ scrollBehavior: 'center' });
  cy.get('[data-testid="share-url-input"]').should(($input) => {
    const link = new URL(String($input.val()));
    expect(link.searchParams.get('i_seq')).to.equal(scenario);
  });
  cy.press(Cypress.Keyboard.Keys.ESC);
  cy.get('[data-testid="share-url-input"]').should('not.exist');
}

describe('Default scenario', () => {
  for (const width of [1280, 375, 320]) {
    it(`keeps the labeled scenario field discoverable at ${width}px and recovers from empty data`, () => {
      interceptAgenticData();
      cy.viewport(width, 800);
      cy.visit('/infx/inference/deepseek-v4', {
        onBeforeLoad(win) {
          win.localStorage.setItem('inferencex-star-modal-dismissed', String(Date.now()));
        },
      });
      cy.contains('[data-testid="benchmark-full-controls"]', 'Full controls').click({
        scrollBehavior: 'center',
      });
      cy.get('[data-testid="scenario-selector"]').should('contain.text', 'Agentic');
      cy.get('[data-testid="selected-option-help-agentic-traces"]').should('exist');
      cy.get('[data-testid="chart-figure"]').should('have.length.at.least', 1);
      cy.get('[data-testid="chart-figure"] h2').should('contain.text', 'P90');

      interceptAgenticData();
      cy.visit('/infx/inference/deepseek-v4?g_engine=vllm');
      cy.get('[data-testid="inference-workload"] #scenario-select').should('be.visible');
      cy.get('#chart-0 [data-testid="scenario-selector"]').should('not.exist');
      cy.get('#chart-0 h2 .chart-heading-context.export-only').should('contain.text', 'Agentic');
      cy.get('[data-inference-workspace]').should(($workspace) => {
        const plot = $workspace[0]!.querySelector('#chart-0 [data-testid="d3-chart-svg"]')!;
        const selector = $workspace[0]!.querySelector('[data-testid="scenario-selector"]')!;
        expect(selector.getBoundingClientRect().bottom, 'Scenario above plot').to.be.at.most(
          plot.getBoundingClientRect().top,
        );
      });
      cy.get('[data-testid="scenario-selector"]')
        .should('have.length', 1)
        .and('be.visible')
        .and('contain.text', 'Agentic');
      cy.get('[data-testid="scenario-selector"]').should(($selector) => {
        const label = $selector[0]!.querySelector('span')!;
        const helpIcon = $selector[0]!
          .closest('[data-testid="result-context-scenario"]')!
          .querySelector('[data-slot="info-help-icon"]')!;
        expect(
          helpIcon.getBoundingClientRect().left,
          'help does not overlap the label',
        ).to.be.at.least(label.getBoundingClientRect().right);
      });
      // Its label still names the compact picker for assistive technology.
      cy.get('label[for="scenario-select"]')
        .should('have.class', 'sr-only')
        .and('contain.text', 'Scenario');
      cy.get('h2 [data-testid="scenario-selector"]').should('not.exist');
      cy.get('[data-testid="scenario-selector"]').click('right', {
        scrollBehavior: 'center',
      });
      cy.contains('[data-select-option]', '8K / 1K').click();
      cy.contains('No measurements to plot for this selection.').should('be.visible');
      expectSharedScenario('8k/1k');
      cy.get('[data-testid="scenario-selector"]')
        .should('have.length', 1)
        .and('contain.text', '8K / 1K')
        .click('right', { scrollBehavior: 'center' });
      cy.contains('[data-select-option]', 'Agentic').click();
      cy.get('[data-testid="chart-figure"] h2').should('contain.text', 'Agentic');
      cy.get('[data-testid="scenario-selector"]').should('contain.text', 'Agentic');
      expectSharedScenario('agentic-traces');
    });
  }

  it('keeps 8K / 1K when the link asks for it explicitly', () => {
    interceptAgenticData();
    cy.visit('/zh/infx/inference/deepseek-v4?utm_source=research');
    cy.contains('[data-testid="benchmark-full-controls"]', '全部设置').click({
      scrollBehavior: 'center',
    });
    cy.get('label[for="scenario-select"]').should('have.class', 'sr-only').and('have.text', '场景');
    cy.get('[data-testid="inference-workload"] [data-testid="scenario-selector"]').should(
      'be.visible',
    );
    cy.get('[data-testid="result-context"] [data-testid="scenario-selector"]').should('not.exist');
    cy.get('h2 [data-testid="scenario-selector"]').should('not.exist');

    interceptFixedSequenceData();
    cy.visit('/infx/inference?g_model=DeepSeek-V4-Pro&i_seq=8k%2F1k', {
      onBeforeLoad(win) {
        win.localStorage.setItem('inferencex-star-modal-dismissed', String(Date.now()));
      },
    });
    cy.get('[data-testid="scenario-selector"]').should('contain.text', '8K / 1K');
    cy.get('[data-testid="selected-option-help-agentic-traces"]').should('not.exist');
    cy.get('[data-testid="chart-figure"]').should('have.length.at.least', 1);
    cy.get('[data-testid="chart-figure"] svg').should('contain.text', 'Interactivity (tok/s/user)');
    cy.get('[data-testid="chart-figure"] svg').should('not.contain.text', 'P90 Interactivity');

    interceptFixedSequenceData();
    cy.visit('/infx/inference?g_model=DeepSeek-V4-Pro&i_seq=8k%2F1k', {
      onBeforeLoad(win) {
        win.localStorage.setItem('inferencex-star-modal-dismissed', String(Date.now()));
      },
    });
    cy.get('[data-testid="scenario-selector"]').should('contain.text', '8K / 1K');
    expandLegendAdvanced();
    cy.get('#scatter-parallelism-labels').should('have.attr', 'data-state', 'unchecked');
    cy.get('#scatter-point-labels').should('have.attr', 'data-state', 'unchecked');
    cy.get('#scatter-line-labels').should('have.attr', 'data-state', 'checked');
  });

  it('opens the Agentic scenario for another model with corresponding data', () => {
    cy.intercept('GET', '/api/v1/availability/compact', {
      body: availabilityBody(otherModelAvailability),
    }).as('availability');
    cy.intercept('GET', '/api/v1/benchmarks*', { body: otherModelBenchmarks }).as('benchmarks');
    cy.visit('/infx/inference?g_model=DeepSeek-R1-0528', {
      onBeforeLoad(win) {
        win.localStorage.setItem('inferencex-star-modal-dismissed', String(Date.now()));
      },
    });
    cy.get('[data-testid="scenario-selector"]').should('contain.text', 'Agentic');
    cy.get('[data-testid="selected-option-help-agentic-traces"]').should('exist');
  });
});

describe('Label defaults for fixed-sequence scenarios', () => {
  it('offers only the three supported axes for fixed sequences', () => {
    interceptFixedSequenceData();
    cy.visit('/infx/inference?g_model=DeepSeek-V4-Pro&i_seq=8k%2F1k');
    openXAxisMenu();
    cy.get('[role="grid"] [data-select-option]').should('have.length', 3);
    cy.get('[data-testid="x-axis-mode-interactivity"]').should('be.visible');
    cy.get('[data-testid="x-axis-mode-e2e"]').should('be.visible');
    cy.get('[data-testid="x-axis-mode-ttft"]').should('be.visible');
    cy.get('[data-testid="x-axis-mode-e2e-normalized-interactivity"]').should('not.exist');
    cy.get('[data-testid="x-axis-mode-interactivity"]').type('{esc}');
  });
});

const OVERLAY_RUN_ID = 99900000001;
const OVERLAY_RUN_URL = `https://github.com/SemiAnalysisAI/InferenceX/actions/runs/${OVERLAY_RUN_ID}`;

const overlayBenchmarkRow = {
  id: 800000,
  hardware: 'b200',
  framework: 'vllm',
  model: DEFAULT_MODEL_DB_KEY,
  precision: 'fp4',
  spec_method: 'none',
  disagg: false,
  is_multinode: false,
  prefill_tp: 8,
  decode_tp: 8,
  num_prefill_gpu: 8,
  num_decode_gpu: 8,
  isl: null,
  osl: null,
  conc: 32,
  offload_mode: 'on',
  benchmark_type: 'agentic_traces',
  image: 'vllm/vllm-openai:v0.9.0',
  metrics: agenticMetrics(32),
  workers: null,
  date: AGENTIC_DATE,
  run_url: OVERLAY_RUN_URL,
};

const interceptAgenticDataWithOverlay = () => {
  cy.intercept('GET', '/api/v1/availability/compact', {
    body: availabilityBody(agenticAvailability),
  }).as('availability');
  cy.intercept('GET', '/api/v1/benchmarks*', {
    body: agenticBenchmarks.map((row) => ({ ...row, offload_mode: 'off' })),
  }).as('benchmarks');
  cy.intercept('GET', '/api/unofficial-run*', {
    body: {
      runInfos: [
        {
          id: OVERLAY_RUN_ID,
          name: 'Overlay regression fixture',
          branch: 'test/overlay-regression',
          sha: 'abc000',
          createdAt: `${AGENTIC_DATE}T00:00:00Z`,
          url: OVERLAY_RUN_URL,
          conclusion: 'success',
          status: 'completed',
          isNonMainBranch: true,
        },
      ],
      benchmarks: [overlayBenchmarkRow],
      evaluations: [],
    },
  }).as('unofficialRun');
};

type CoordinateSource = 'scatter' | '.unofficial-overlay-pt';
type BoundPoint = SVGGElement & { __data__: { x: number } };

const renderedCoordinates = ($chart: JQuery<HTMLElement>, source: CoordinateSource) => {
  if (source === 'scatter') {
    return pointsIn($chart).map((point) => ({ value: point.datum.x, rendered: point.x }));
  }
  const elements = $chart.find(source).toArray() as unknown as BoundPoint[];
  return elements.map((point) => ({
    value: point.__data__.x,
    rendered: Number(point.getAttribute('transform')?.match(/translate\((?<x>[^,]+),/u)?.groups?.x),
  }));
};

const expectCoordinates = (source: CoordinateSource, expected: number[]) => {
  cy.get('#chart-0').should(($chart) => {
    const coordinates = renderedCoordinates($chart, source);
    expect(coordinates.length).to.equal(expected.length);
    expect(coordinates.map(({ value }) => value).sort((a, b) => a - b)).to.deep.equal(
      [...expected].sort((a, b) => a - b),
    );
    const renderedXs = coordinates.map(({ rendered }) => rendered);
    expect(renderedXs.every(Number.isFinite), 'finite rendered coordinates').to.equal(true);
    expect(new Set(renderedXs).size, 'points spread across x-axis').to.equal(expected.length);
  });
};
const expectInteractivity = () => {
  cy.get('#chart-0 .x-axis-label').should('have.text', 'Median Interactivity (tok/s/user)');
  cy.get('[data-testid="chart-figure"] h2').should('contain.text', 'vs. Median Interactivity');
  expectCoordinates('scatter', [80, 40, 20]);
  expectCoordinates('.unofficial-overlay-pt', [60, 30]);
};

describe('Measured prefill metrics preserve the selected x-axis', () => {
  it('keeps real interactivity and median TTFT coordinates for official and overlay points', () => {
    const powerRows = fixedSequenceBenchmarks.slice(0, 3).map((row, index) => ({
      ...row,
      framework: 'dynamo-sglang',
      disagg: true,
      metrics: {
        ...measuredPowerMetrics(row.conc, { disagg: true }),
        median_intvty: [80, 40, 20][index],
        median_ttft: [0.5, 2, 8][index],
        prefill_avg_power_w: 600 + index * 50,
      },
    }));
    const overlayRows = powerRows.slice(0, 2).map((row, index) => ({
      ...row,
      id: 930000 + index,
      run_url: OVERLAY_RUN_URL,
      metrics: {
        ...row.metrics,
        median_intvty: [60, 30][index],
        median_ttft: [1, 4][index],
      },
    }));
    cy.intercept('GET', '/api/v1/availability/compact', {
      body: availabilityBody([
        { ...agenticAvailability[2], framework: 'dynamo-sglang', disagg: true },
        ...previewAvailability,
      ]),
    });
    cy.intercept('GET', '/api/v1/benchmarks*', { body: powerRows });
    cy.intercept('GET', '/api/unofficial-run*', {
      body: {
        runInfos: [
          {
            id: OVERLAY_RUN_ID,
            url: OVERLAY_RUN_URL,
            name: 'Prefill axis regression',
            branch: 'test/prefill-axis',
            sha: 'abc000',
            createdAt: `${AGENTIC_DATE}T00:00:00Z`,
            conclusion: 'success',
            status: 'completed',
            isNonMainBranch: true,
          },
        ],
        benchmarks: overlayRows,
        evaluations: [],
      },
    }).as('prefillOverlay');
    cy.visit(
      `/pwx?g_model=DeepSeek-V4-Pro&i_seq=8k%2F1k&i_prec=fp4&i_metric=y_measuredPrefillAvgPower&i_xmode=interactivity&i_best=0&i_optimal=0&i_active=b200_dynamo-sglang&unofficialrun=${OVERLAY_RUN_ID}`,
      {
        onBeforeLoad(win) {
          win.localStorage.setItem('inferencex-star-modal-dismissed', String(Date.now()));
          win.localStorage.setItem('inferencex-feature-gate-konami-v1', '1');
        },
      },
    );
    cy.wait('@prefillOverlay');

    expectInteractivity();
    cy.get('[data-testid="powerx-tab-energy"]').click();
    cy.contains('[data-testid="powerx-energy-per"] button', 'Input').click();
    // The legacy prefill metric opened on the Prefill GPU role, which Energy keeps, and the
    // title names the pool the chart draws.
    cy.get('[data-testid="powerx-role-prefill"]').should('have.attr', 'aria-pressed', 'true');
    cy.get('[data-testid="chart-figure"] h2').should(
      'contain.text',
      'Measured Prefill Joules per Input Token',
    );
    expectInteractivity();

    selectXAxisMode('ttft', 'TTFT');
    cy.get('#chart-0 .x-axis-label').should('have.text', 'Median Time To First Token (s)');
    cy.get('[data-testid="chart-figure"] h2').should(
      'contain.text',
      'vs. Median Time To First Token',
    );
    expectCoordinates('scatter', [0.5, 2, 8]);
    expectCoordinates('.unofficial-overlay-pt', [1, 4]);

    selectXAxisMode('interactivity', 'Interactivity');
    expectInteractivity();

    cy.intercept('GET', '/api/v1/benchmarks*', { body: [] }).as('emptyOfficialBenchmarks');
    cy.location('href').then((href) => {
      const url = new URL(href);
      url.searchParams.set('i_xmode', 'ttft');
      url.searchParams.set('i_metric', 'y_measuredPrefillJPerInputToken');
      cy.visit(url.toString());
    });
    cy.wait(['@emptyOfficialBenchmarks', '@prefillOverlay']);
    cy.get('#chart-0 .x-axis-label').should('have.text', 'Median Time To First Token (s)');
    cy.get('[data-testid="chart-figure"] h2').should(
      'contain.text',
      'vs. Median Time To First Token',
    );
    cy.scatterPoints('#chart-0').should('have.length', 0);
    expectCoordinates('.unofficial-overlay-pt', [1, 4]);
  });
});

describe('X-Axis Mode Toggle — overlay path (finding #8 regression guard)', () => {
  before(() => {
    interceptAgenticDataWithOverlay();
    cy.visit(`/infx/inference?unofficialrun=${OVERLAY_RUN_ID}&i_seq=agentic-traces`, {
      onBeforeLoad(win) {
        win.localStorage.setItem('inferencex-star-modal-dismissed', String(Date.now()));
        unlockAgenticGate(win);
      },
    });
    cy.wait('@unofficialRun');
    cy.get('[data-testid="x-axis-mode-selector"]').should('be.visible');
    cy.get('[data-testid="chart-figure"]').should('have.length.at.least', 1);
  });

  it('shows overlay (unofficial-run) watermark SVG when an overlay is loaded', () => {
    selectXAxisMode('interactivity', 'Interactivity');
    cy.get('[data-testid="inference-chart-display"] svg pattern[id^="unofficial-pattern-"]').should(
      'exist',
    );
    cy.get('[data-testid="chart-figure"] svg').should(
      'contain.text',
      'P90 Interactivity (tok/s/user)',
    );
    expandLegendAdvanced();
    cy.get('#scatter-offloading-label').should('have.attr', 'data-state', 'unchecked');
    cy.get('[data-testid="offload-halo-key"]').should('not.exist');
    cy.get('#chart-0 .offload-halo').should('not.exist');
    cy.scatterPoints('#chart-0').should((points) => {
      expect(points.filter((point) => point.halo !== null)).to.have.length(0);
    });
    cy.get('#chart-0 .unofficial-overlay-pt').should('have.length.greaterThan', 0);
    cy.get('#scatter-offloading-label').click();
    cy.get('[data-testid="offload-halo-key"]').should('contain.text', 'KV offload on');
    cy.get('#chart-0 .unofficial-overlay-pt .offload-halo').should('have.length.at.least', 1);
  });

  it('places unofficial-run points at their own E2E Normalized Interactivity', () => {
    selectXAxisMode('e2e-normalized-interactivity');
    cy.get('#chart-0 .x-axis-label').should(
      'have.text',
      'P90 E2E Normalized Interactivity (tok/s/user)',
    );
    cy.get('#chart-0').should(($chart) => {
      expect(
        renderedCoordinates($chart, '.unofficial-overlay-pt').map((point) => point.value),
      ).to.deep.equal([12.5]);
    });
  });
});
