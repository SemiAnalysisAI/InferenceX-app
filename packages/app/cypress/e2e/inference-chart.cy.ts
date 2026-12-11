import type { AvailabilityRow } from '@/lib/api/api';
import { buildStagedChartLinks } from '../../src/lib/benchmarks/staged-chart-links';
import type { InferenceData } from '@/components/inference/types';
import { interceptOpenRouterPricing } from '../support/profit-estimator';
import {
  interceptVrPublicationData,
  VR_FIXTURE_DATE,
  VR_LATEST_FIXTURE_DATE,
  VR_LATEST_FIXTURE_RUN,
} from '../support/vr-publication-fixtures';
import {
  availabilityBody,
  expectNoPageOverflow,
  fastForwardQueryRetry,
  unlockAgenticGate,
  interceptBenchmarkPresence,
  interceptDerivedAgenticMetrics,
  selectXAxisMode,
} from '../support/e2e';
import {
  interceptOverlayRun,
  AGENTIC_DATE,
  OVERLAY_RUN_ID,
  OVERLAY_RUN_URL,
  SINGLE_TURN_DATE,
  b300Rows,
  singleTurnRows,
} from '../support/overlay-fixtures';
import { captureCsvDownloads, readCapturedCsv } from '../support/csv-download';
import { clickScatterPoint, pointsIn } from '../support/scatter-points';

function openYAxisHelp(metric: string) {
  cy.get('[data-testid="inference-secondary-controls"] > button').then(($toggle) => {
    if ($toggle.is(':visible') && $toggle.attr('aria-expanded') === 'false') {
      cy.wrap($toggle).click();
    }
  });
  cy.get('[data-testid="yaxis-metric-selector"]').click('right');
  cy.get(`[data-testid="option-help-${metric}"]`).scrollIntoView().click();
}

function assertContextBelowPlot(root: Element) {
  const plot = root.querySelector('[data-testid="d3-chart-svg"]')!;
  const context = root.querySelector('[data-testid="result-context"]')!;
  const legend = root.querySelector('[data-slot="chart-legend-wrapper"]');
  expect(context.getBoundingClientRect().top, 'context below plot').to.be.at.least(
    plot.getBoundingClientRect().bottom,
  );
  if (legend) {
    expect(context.getBoundingClientRect().top, 'context below legend').to.be.at.least(
      legend.getBoundingClientRect().bottom,
    );
  }
  // Firefox can round touching layout edges to slightly different subpixel coordinates.
  expect(
    root.querySelector('h2')!.getBoundingClientRect().bottom,
    'heading above plot',
  ).to.be.at.most(plot.getBoundingClientRect().top + 0.01);
}

const measuredRows = (runUrl: string | null) =>
  singleTurnRows(runUrl).map((row, index) => ({
    ...row,
    metrics: {
      ...row.metrics,
      power_valid: 1,
      power_metric_schema_version: 2,
      avg_power_w: 450 + index * 10,
      p75_power_w: (runUrl ? 550 : 500) + index * 10,
      joules_per_output_token: (runUrl ? 3 : 2) + index,
      joules_per_total_token: (runUrl ? 3 : 2) + index,
    },
  }));

const boundaryRows = (runUrl: string | null) =>
  measuredRows(runUrl).map((row, index) => ({
    ...row,
    metrics: {
      ...row.metrics,
      avg_power_w: [900, 200, 700, 650][index] + (runUrl ? 50 : 0),
      joules_per_output_token: [2, 4.5, 4, 5][index] + (runUrl ? 1 : 0),
      joules_per_total_token: [2, 4.5, 4, 5][index] + (runUrl ? 1 : 0),
    },
  }));

function interceptMeasuredComparison(
  official: AvailabilityRow[] = measuredRows(null),
  overlay: object[] = measuredRows(OVERLAY_RUN_URL),
) {
  cy.intercept('GET', '/api/v1/availability/compact', {
    body: availabilityBody(official.slice(0, 1)),
  });
  cy.intercept('GET', '/api/v1/benchmarks*', { body: official });
  cy.intercept('GET', '/api/v1/workflow-info*', {
    body: { runs: [], changelogs: [], configs: [] },
  });
  cy.intercept('GET', '/api/v1/workflow-changelogs*', { body: { dates: [] } });
  cy.intercept('GET', '/api/unofficial-run*', {
    body: {
      runInfos: [
        {
          id: OVERLAY_RUN_ID,
          name: 'measured-comparison',
          branch: 'measured-comparison',
          sha: 'abc000',
          createdAt: `${SINGLE_TURN_DATE}T00:00:00Z`,
          url: OVERLAY_RUN_URL,
          conclusion: 'success',
          status: 'completed',
          isNonMainBranch: true,
        },
      ],
      benchmarks: overlay,
      evaluations: [],
    },
  }).as('measuredOverlay');
}

const CHART_DISPLAY = '[data-testid="inference-chart-display"]';

type PointSource = 'scatter' | '.dot-group' | '.unofficial-overlay-pt';
type BoundPoint = HTMLElement & { __data__: { y: number } };

function measuredValues($display: JQuery<HTMLElement>, source: PointSource): number[] {
  if (source === 'scatter') {
    return pointsIn($display)
      .map((point) => point.datum.y)
      .sort((a, b) => a - b);
  }
  const elements = $display.find(`svg ${source}`).toArray() as BoundPoint[];
  return elements.map((element) => element.__data__.y).sort((a, b) => a - b);
}

function assertMeasuredValues(source: PointSource, expected: number[]) {
  cy.get(CHART_DISPLAY).should(($display) => {
    expect(measuredValues($display, source)).to.deep.equal(expected);
  });
}

describe('Inference Chart', () => {
  before(() => {
    cy.intercept('GET', '/api/v1/availability/compact').as('chartAvailability');
    cy.intercept('GET', '/api/v1/benchmarks*').as('chartBenchmarks');
    cy.viewport(1440, 900);
    cy.window().then((win) => {
      win.localStorage.setItem('inferencex-star-modal-dismissed', String(Date.now()));
    });
    cy.visit('/infx/inference?g_model=DeepSeek-V4-Pro');
    cy.wait(['@chartAvailability', '@chartBenchmarks']);
  });

  it('hides the logo watermark on unofficial domains', () => {
    cy.get('[data-testid="inference-chart-display"] pattern[id^="logo-pattern-"]').should(
      'not.exist',
    );
  });

  it('leads the chart heading with the model and workload, without the cost tier', () => {
    cy.get('[data-testid="chart-figure"]')
      .first()
      .find('h2')
      .should('contain.text', 'Total Tokens per $1 TCO vs.')
      .and('contain.text', 'Interactivity')
      .and('not.contain.text', '(Owning');
    cy.get('[data-testid="chart-figure"]')
      .first()
      .find('h2')
      .invoke('text')
      .then((heading) => {
        cy.get('[data-testid="model-selector"]')
          .invoke('text')
          .then((model) => {
            expect(heading.trim().startsWith(model.trim())).to.equal(true);
          });
      });

    cy.get('[data-testid="chart-figure"]')
      .first()
      .find(
        '[data-testid="inference-tco-badges"] tbody th [data-testid="result-context-cost-tier"]',
      )
      .should('contain.text', 'Owning at Large Hyperscaler Volume');
    cy.get('[data-testid="chart-figure"]')
      .first()
      .find('[data-testid="result-context"]')
      .should('not.contain.text', 'Cost Tier:')
      .and(($ctx) => expect($ctx.text()).to.match(/Updated [A-Z][a-z]{2} \d{1,2}, \d{4}/))
      .and('contain.text', 'SemiAnalysis InferenceX')
      .and('not.contain.text', 'Model:')
      .and('not.contain.text', 'Workload:')
      .and('not.contain.text', 'Precision:')
      .and('not.contain.text', 'Metric:');
    cy.get('#chart-0').should(($chart) => assertContextBelowPlot($chart[0]!));
  });

  it('plots OpenRouter-priced token revenue for official and unofficial runs', () => {
    interceptOpenRouterPricing({
      data: [
        {
          id: 'deepseek/deepseek-v4-pro-0813',
          pricing: {
            prompt: '0.000001122',
            input_cache_read: '0.00000008',
            completion: '0.000003366',
          },
        },
      ],
    }).as('openRouterPricing');
    interceptOverlayRun();
    cy.visit(
      `/infx/inference?unofficialrun=${OVERLAY_RUN_ID}&i_seq=agentic-traces&i_pctl=p90&i_metric=y_tokenRevenuePerGpuHour&i_revenue=openrouter`,
      {
        onBeforeLoad(win) {
          win.localStorage.setItem('inferencex-star-modal-dismissed', String(Date.now()));
          unlockAgenticGate(win);
        },
      },
    );
    cy.wait('@unofficialRun');
    cy.wait('@openRouterPricing');

    cy.get('[data-testid="yaxis-metric-selector"]').should(
      'contain.text',
      'Token Revenue per GPU Hour',
    );
    cy.get('[data-testid="token-revenue-price-source"]').should(
      'contain.text',
      'OpenRouter current pricing',
    );
    cy.get('[data-testid="openrouter-price-summary"]')
      .should('contain.text', 'Uncached input $1.122/M tok')
      .and('contain.text', 'Cached input $0.08/M tok')
      .and('contain.text', 'Output $3.366/M tok');
    cy.get('[data-testid="chart-figure"]')
      .first()
      .find('[data-testid="token-revenue-subtitle-prices"]')
      .should('have.text', 'Uncached $1.122/M tok · Cached $0.08/M tok · Output $3.366/M tok')
      .closest('[data-testid="result-context"]')
      .should('contain.text', 'Cost basis:')
      .and(($ctx) => expect($ctx.text()).to.match(/Updated [A-Z][a-z]{2} \d{1,2}, \d{4}/));
    cy.get('[data-testid="openrouter-pricing-link"]').should(
      'have.attr',
      'href',
      'https://openrouter.ai/deepseek/deepseek-v4-pro-0813',
    );
    cy.get('[data-testid="chart-figure"]')
      .first()
      .find('h2')
      .should('contain.text', 'Token Revenue per GPU Hour at OpenRouter Pricing');
    cy.scatterPoints(CHART_DISPLAY).should('have.length.greaterThan', 0);
    cy.get('[data-testid="inference-chart-display"] svg .unofficial-overlay-pt').should(
      'have.length.greaterThan',
      0,
    );
    openYAxisHelp('y_tokenRevenuePerGpuHour');
    cy.get('[data-testid="option-help-content-y_tokenRevenuePerGpuHour"]')
      .should('contain.text', 'OpenRouter')
      .and('contain.text', 'Agentic cache hit combines GPU and external cache')
      .and('contain.text', 'A partially measured cache frontier receives no cache discount.')
      .and('contain.text', '$/GPU/hr =')
      .and(($body) => {
        expect($body.text()).not.to.include('—');
      });
  });

  it('keeps cost controls below the plot when changing tiers on mobile', () => {
    cy.viewport(375, 900);
    cy.visit('/infx/inference?g_model=DeepSeek-V4-Pro&i_metric=tokensPerDollarH');
    cy.scatterPoints('#chart-0').should('have.length.greaterThan', 0);
    cy.get('#chart-0').should(($chart) => assertContextBelowPlot($chart[0]!));
    cy.get('#chart-0 [data-testid="cost-tier-selector"]').click();
    cy.get('[data-testid="cost-tier-rental"]').click();
    cy.get('#chart-0 input[aria-label="B200 $/chip/hr"]').should('have.value', '3.70');
    cy.get('#chart-0 [data-testid="cost-tier-selector"]').should(
      'contain.text',
      'Rent – 3-Year Commit',
    );
    cy.get('#chart-0').should(($chart) => assertContextBelowPlot($chart[0]!));
    expectNoPageOverflow();
  });

  it('plots infrastructure total tokens per dollar for official and unofficial runs', () => {
    interceptOverlayRun();
    cy.visit(
      `/infx/inference?unofficialrun=${OVERLAY_RUN_ID}&i_seq=agentic-traces&i_pctl=p90&i_metric=y_tokensPerDollarH`,
      {
        onBeforeLoad(win) {
          win.localStorage.setItem('inferencex-star-modal-dismissed', String(Date.now()));
          unlockAgenticGate(win);
        },
      },
    );
    cy.wait('@unofficialRun');

    cy.get('[data-testid="yaxis-metric-selector"]')
      .should('contain.text', 'Total Tokens per $1 TCO')
      .and('not.contain.text', '(Owning');
    cy.get('[data-testid="inference-chart-configuration"]')
      .find('[data-testid="cost-tier-selector"]')
      .should('not.exist');
    cy.get('[data-testid="token-revenue-price-source"]').should('not.exist');
    cy.get('[data-testid="chart-figure"]')
      .first()
      .find('h2')
      .should('contain.text', 'Total Tokens per $1 TCO')
      .and('not.contain.text', '(Owning');
    cy.get('[data-testid="chart-figure"]')
      .first()
      .find('[data-testid="result-context-cost-tier"]')
      .should('contain.text', 'Owning at Large Hyperscaler Volume')
      .find('[data-testid="cost-tier-selector"]')
      .should('be.visible');
    cy.scatterPoints(CHART_DISPLAY).should('have.length.greaterThan', 0);
    cy.get('[data-testid="inference-chart-display"] svg .unofficial-overlay-pt').should(
      'have.length.greaterThan',
      0,
    );
    openYAxisHelp('y_tokensPerDollarH');
    cy.get('[data-testid="option-help-content-y_tokensPerDollarH"]')
      .should('contain.text', 'infrastructure spend')
      .and('contain.text', 'large hyperscaler purchasing volume')
      .and('contain.text', 'all-in cost per chip-hour');
  });

  it('shows an inline retryable error instead of the error page when availability fails', () => {
    cy.intercept('GET', '/api/v1/availability/compact', { statusCode: 403, body: {} }).as(
      'availabilityFailure',
    );
    fastForwardQueryRetry('[data-testid="inference-query-error"]', () => {
      cy.visit('/infx/inference');
    });
    cy.wait('@availabilityFailure');
    cy.get('[data-testid="inference-query-error"]')
      .should('be.visible')
      .and('contain.text', 'Failed to load benchmark data');
    cy.contains('h2', /something went wrong/i).should('not.exist');
    cy.intercept('GET', '/api/v1/availability/compact').as('availabilityRetry');
    cy.get('[data-testid="inference-query-error"]').contains('button', 'Retry').click();
    cy.wait('@availabilityRetry');
    cy.get('[data-testid="inference-query-error"]').should('not.exist');
  });
});

describe('Deprecated model source attribution', () => {
  it('marks every deprecated model in the source, without a background watermark', () => {
    cy.viewport(1280, 900);
    for (const [display, dbKey, deprecated] of [
      ['MiniMax-M3', 'minimaxm3', true],
      ['MiniMax-M2.5', 'minimaxm2.5', true],
      ['Kimi-K2.5', 'kimik2.5', true],
      ['GLM-5', 'glm5', true],
      ['gpt-oss-120b', 'gptoss120b', true],
      ['Llama-3.3-70B-Instruct-FP8', 'llama70b', true],
      ['MiniMax-M3.1-Flash', 'minimaxm31flash', false],
    ] as const) {
      const rows = b300Rows(null).map((row) => ({ ...row, model: dbKey }));
      cy.intercept('GET', '/api/v1/availability/compact', {
        body: availabilityBody(rows.map(({ metrics: _metrics, ...row }) => row)),
      });
      cy.intercept('GET', '/api/v1/benchmarks*', { body: rows });
      cy.visit(`/infx/inference?g_model=${display}&i_seq=agentic-traces`, {
        onBeforeLoad: unlockAgenticGate,
      });
      cy.get('#chart-0 svg[data-testid="d3-chart-svg"]').should('be.visible');
      cy.get('#chart-0 [data-testid="result-context"]')
        .should('contain.text', 'SemiAnalysis InferenceX™')
        .and(deprecated ? 'contain.text' : 'not.contain.text', '(Deprecated)');
      cy.get('.deprecated-watermark').should('not.exist');
    }
  });

  it('keeps the suffix in PNG exports, overlays, and the Chinese mobile chart', () => {
    const model = 'minimaxm3';
    const officialRows = b300Rows(null).map((row) => ({ ...row, model }));
    const overlayRows = b300Rows(OVERLAY_RUN_URL).map((row) => ({ ...row, model }));
    cy.intercept('GET', '/api/v1/availability/compact', {
      body: availabilityBody(officialRows.map(({ metrics: _metrics, ...row }) => row)),
    });
    cy.intercept('GET', '/api/v1/benchmarks*', { body: officialRows });
    cy.intercept('GET', '/api/unofficial-run*', {
      body: {
        runInfos: [
          {
            id: OVERLAY_RUN_ID,
            name: 'historical-m3-overlay',
            branch: 'historical-m3-overlay',
            sha: 'abc000',
            createdAt: `${AGENTIC_DATE}T00:00:00Z`,
            url: OVERLAY_RUN_URL,
            conclusion: 'success',
            status: 'completed',
            isNonMainBranch: true,
          },
        ],
        benchmarks: overlayRows,
        evaluations: [],
      },
    }).as('historicalM3Overlay');

    cy.visit('/infx/inference/minimax-m3?i_seq=agentic-traces', {
      onBeforeLoad: unlockAgenticGate,
    });
    cy.get('#chart-0 [data-testid="result-context"]').should(
      'contain.text',
      'SemiAnalysis InferenceX™ (Deprecated)',
    );
    let exportedPng = '';
    let exportedCaption = '';
    cy.window().then((win) => {
      win.HTMLAnchorElement.prototype.click = function () {
        if (this.download.endsWith('.png')) {
          exportedPng = this.href;
          exportedCaption =
            win.document.querySelector('#chart-0-export [data-testid="result-context"]')
              ?.textContent ?? '';
          expect(win.document.querySelector('#chart-0-export .deprecated-watermark')).to.equal(
            null,
          );
          assertContextBelowPlot(win.document.querySelector('#chart-0-export')!);
        }
      };
    });
    cy.get('[data-testid="chart-figure"] [data-testid="export-button"]').first().click();
    cy.get('[data-testid="export-png-button"]').click();
    cy.window().should(() => {
      expect(exportedPng).to.match(/^data:image\/png;base64,/u);
      expect(exportedCaption).to.contain('SemiAnalysis InferenceX™ (Deprecated)');
    });

    cy.visit(`/infx/inference/minimax-m3?i_seq=agentic-traces&unofficialrun=${OVERLAY_RUN_ID}`, {
      onBeforeLoad: unlockAgenticGate,
    });
    cy.wait('@historicalM3Overlay');
    cy.get('#chart-0 .unofficial-overlay-pt').should('have.length.greaterThan', 0);
    cy.get('#chart-0').should(($chart) => assertContextBelowPlot($chart[0]!));
    cy.get('#chart-0 [data-testid="result-context"]').should(
      'contain.text',
      'SemiAnalysis InferenceX™ + unofficial overlays (Deprecated)',
    );
    cy.get('#chart-0 .unofficial-watermark-image').should('exist');
    cy.get('.deprecated-watermark').should('not.exist');
    cy.get('[aria-label="Dismiss historical-m3-overlay"]').click();
    cy.get('#chart-0 .unofficial-overlay-pt').should('not.exist');
    cy.get('#chart-0 [data-testid="result-context"]').should(
      'contain.text',
      'SemiAnalysis InferenceX™ (Deprecated)',
    );

    cy.viewport(375, 900);
    cy.visit(`/zh/infx/inference/minimax-m3?i_seq=agentic-traces&unofficialrun=${OVERLAY_RUN_ID}`, {
      onBeforeLoad: unlockAgenticGate,
    });
    cy.wait('@historicalM3Overlay');
    cy.get('#chart-0 [data-testid="result-context"]').should(
      'contain.text',
      'SemiAnalysis InferenceX™ + 非官方 overlays (已弃用)',
    );
    cy.get('.deprecated-watermark').should('not.exist');
    cy.get('#chart-0').should(($chart) => assertContextBelowPlot($chart[0]!));
    expectNoPageOverflow();
  });
});

describe('Inference Chart — Simplified Chinese mobile path', () => {
  beforeEach(() => {
    cy.viewport(375, 900);
    cy.visit('/zh/infx/inference?g_model=DeepSeek-R1-0528', {
      onBeforeLoad(win) {
        win.localStorage.setItem('inferencex-star-modal-dismissed', String(Date.now()));
      },
    });
    cy.get('[data-testid="inference-chart-display"]').should('be.visible');
  });

  it('keeps chart controls reachable and localizes the complete table click path', () => {
    cy.contains('h2', '推理性能').should('be.visible');
    cy.get('[data-testid="inference-run-context"]').should('have.length', 1).and('not.be.visible');
    cy.get('#chart-0 [data-testid="result-context"] #scenario-select')
      .should('be.visible')
      .closest('[data-testid="result-context"]')
      .should('contain.text', '场景:');
    cy.get('#precision-select').should('have.length', 1).and('be.visible');
    cy.get('[data-testid="inference-secondary-controls"] > button').click();
    cy.get('[data-testid="inference-secondary-controls"]').within(() => {
      cy.get('[data-testid="scenario-selector"]').should('not.exist');
      cy.get('#precision-select').should('not.exist');
    });
    cy.get('[data-testid="inference-secondary-controls"]')
      .find('[data-testid="inference-run-context"]')
      .should('be.visible')
      .and('contain.text', '运行信息');
    cy.get('label[for="x-axis-mode-select"]').should('have.text', 'X 轴指标');
    cy.get('[data-testid="x-axis-mode-selector"]').click('right', { scrollBehavior: 'center' });
    cy.get('[data-testid="x-axis-mode-e2e"]').should('have.text', '端到端延迟').click();
    cy.get('[data-testid="x-axis-mode-selector"]')
      .should('contain.text', '端到端延迟')
      .and('have.attr', 'aria-expanded', 'false');
    cy.get('[data-testid="chart-figure"] h2').should('contain.text', '端到端延迟');
    cy.get('[data-testid="share-button"]')
      .should('be.visible')
      .and('have.attr', 'title', '分享当前视图');
    cy.get('[data-testid="inference-view-toggle-0"]').should('be.visible').contains('表格').click();
    cy.get('[data-testid="inference-results-table"]')
      .should('contain.text', '芯片')
      .and('contain.text', '精度')
      .and('contain.text', '精度');
    cy.get('[data-testid="data-table-preset-all"]').click();
    cy.get('[data-testid="inference-results-table"]').should('contain.text', '并发数');
    cy.get('[data-testid="export-button"]')
      .should('be.visible')
      .and('have.attr', 'aria-label', '下载图表');
    expectNoPageOverflow();
  });
});

describe('AgentX replaces a complete curve while preserving an unofficial comparison', () => {
  it('shows only the six new disagg points and keeps the overlay independently dismissible', () => {
    const runId = '34413290524';
    const runUrl = `https://github.com/SemiAnalysisAI/InferenceX/actions/runs/${runId}`;
    const date = '2026-09-11';
    const current = b300Rows(runUrl, 'gb300', [
      [1, 130, 2600, 25],
      [20, 100, 5000, 30],
      [30, 80, 7500, 40],
      [60, 60, 10000, 50],
      [227, 30, 15000, 80],
      [260, 20, 18000, 100],
    ]).map((row, i) => ({
      ...row,
      id: 441595 + i,
      model: 'glm5.2',
      framework: 'dynamo-trt',
      disagg: true,
      spec_method: 'mtp',
      prefill_tp: 4,
      num_prefill_gpu: 4,
      date,
      workflow_run_id: 2437,
      run_started_at: `${date}T17:00:36Z`,
    }));
    const old = {
      ...current[0],
      id: 440948,
      disagg: false,
      prefill_tp: 8,
      num_prefill_gpu: 8,
      offload_mode: 'off',
      date: '2026-09-01',
      workflow_run_id: 2396,
      run_started_at: '2026-09-01T21:32:27Z',
      run_url: 'https://github.com/SemiAnalysisAI/InferenceX/actions/runs/33219706372/attempts/2',
    };
    cy.intercept('GET', '/api/v1/availability/compact', {
      body: availabilityBody(current.slice(0, 1)),
    });
    cy.intercept('GET', '/api/v1/benchmarks*', { body: [old, ...current] });
    cy.intercept('GET', '/api/v1/workflow-info*', {
      body: { runs: [], changelogs: [], configs: [] },
    });
    cy.intercept('GET', '/api/v1/workflow-changelogs*', { body: { dates: [] } });
    cy.intercept('GET', '/api/unofficial-run*', {
      body: {
        runInfos: [
          {
            id: runId,
            name: 'disagg-replacement',
            branch: 'disagg-replacement',
            sha: 'abc000',
            createdAt: `${date}T17:00:36Z`,
            url: runUrl,
            conclusion: 'success',
            status: 'completed',
            isNonMainBranch: true,
          },
        ],
        benchmarks: current.map((row) => ({ ...row, id: 0 })),
        evaluations: [],
      },
    }).as('replacementOverlay');
    interceptDerivedAgenticMetrics();
    cy.viewport(1440, 900);
    cy.visit(
      `/infx/inference?g_model=GLM-5.2&unofficialrun=${runId}&i_seq=agentic-traces&i_pctl=p90&i_metric=y_tpPerGpu`,
      {
        onBeforeLoad(win) {
          win.localStorage.setItem('inferencex-star-modal-dismissed', String(Date.now()));
          unlockAgenticGate(win);
        },
      },
    );
    cy.wait('@replacementOverlay');
    selectXAxisMode('interactivity');
    cy.get('#scatter-hide-non-optimal').then(($toggle) => {
      if ($toggle.attr('data-state') === 'checked') cy.wrap($toggle).click();
    });
    cy.scatterPoints(CHART_DISPLAY).should('have.length', 6);
    cy.get('[data-testid="inference-chart-display"] svg .unofficial-overlay-pt').should(
      'have.length',
      6,
    );
    cy.get('[aria-label="Dismiss disagg-replacement"]').click();
    cy.get('[data-testid="inference-chart-display"] svg .unofficial-overlay-pt').should(
      'not.exist',
    );
    cy.scatterPoints(CHART_DISPLAY).should('have.length', 6);
  });
});

it('opens an old Inference power link on PowerX with the same metric', () => {
  cy.intercept('GET', '/api/v1/availability/compact').as('powerLinkAvailability');
  cy.intercept('GET', '/api/v1/benchmarks*').as('powerLinkBenchmarks');
  cy.viewport(1440, 900);
  cy.visit('/infx/inference/qwen-3-5?i_seq=8k%2F1k&i_prec=fp8&i_metric=y_measuredPowerPercentTdp', {
    onBeforeLoad(win) {
      win.localStorage.setItem('inferencex-star-modal-dismissed', String(Date.now()));
      unlockAgenticGate(win);
      cy.spy(win.console, 'error').as('powerLinkConsoleErrors');
    },
  });
  cy.wait(['@powerLinkAvailability', '@powerLinkBenchmarks']);
  cy.location('pathname').should('eq', '/pwx');
  cy.contains('[data-testid="powerx-unit"] button', 'TDP').should(
    'have.attr',
    'aria-pressed',
    'true',
  );
  cy.get('[data-testid="powerx-more-views-toggle"]').should('not.exist');
  cy.get('[data-testid="measured-power-display"]').should('not.exist');
  cy.get('[data-testid="measured-power-statistic-average"]').should(
    'have.attr',
    'aria-pressed',
    'true',
  );
  cy.get('@powerLinkConsoleErrors').should('not.be.calledWithMatch', /hydrat/i);
});

it('replots measured settings for official and unofficial data and preserves overlay dismissal', () => {
  interceptMeasuredComparison();
  cy.viewport(1440, 900);
  cy.visit(
    `/pwx?g_model=DeepSeek-V4-Pro&unofficialrun=${OVERLAY_RUN_ID}&i_seq=1k%2F1k&i_prec=fp4&i_metric=y_measuredAvgPower`,
    { onBeforeLoad: unlockAgenticGate },
  );
  cy.wait('@measuredOverlay');
  cy.get('#scatter-hide-non-optimal').then(($toggle) => {
    if ($toggle.attr('data-state') === 'checked') cy.wrap($toggle).click();
  });
  cy.get('[data-testid="measured-power-statistic-p75"]').click();
  cy.get('[data-testid="chart-figure"] h2').should('contain', 'Measured P75 Fleet Power per GPU');
  assertMeasuredValues('scatter', [500, 510, 520, 530]);
  assertMeasuredValues('.unofficial-overlay-pt', [550, 560, 570, 580]);
  cy.get('[data-testid="powerx-tab-energy"]').click();
  cy.get('[data-testid="chart-figure"] h2').should('contain', 'Measured Joules per Token');
  assertMeasuredValues('scatter', [2, 3, 4, 5]);
  assertMeasuredValues('.unofficial-overlay-pt', [3, 4, 5, 6]);
  cy.get('[aria-label="Dismiss measured-comparison"]').click();
  cy.get('[data-testid="inference-chart-display"] svg .unofficial-overlay-pt').should('not.exist');
  assertMeasuredValues('scatter', [2, 3, 4, 5]);
});

it('says when chosen GPU configs report no measured power, and plots them on other metrics', () => {
  interceptMeasuredComparison(singleTurnRows(null), []);
  cy.viewport(1440, 900);
  cy.visit(
    '/pwx?g_model=DeepSeek-V4-Pro&i_seq=1k%2F1k&i_prec=fp4&i_metric=y_measuredAvgPower&i_gpus=b300_sglang',
    { onBeforeLoad: unlockAgenticGate },
  );
  cy.get('[data-testid="gpu-multiselect"]').should('contain', 'B300 (SGLang)');
  cy.get('[data-testid="scatter-empty-state"]')
    .should('have.attr', 'data-reason', 'selection')
    .and('contain', 'No measured GPU power is reported for this selection.');
  cy.visit(
    '/infx/inference?g_model=DeepSeek-V4-Pro&i_seq=1k%2F1k&i_prec=fp4&i_metric=y_tpPerGpu&i_gpus=b300_sglang',
    { onBeforeLoad: unlockAgenticGate },
  );
  cy.get('[data-testid="scatter-empty-state"]').should('not.exist');
  cy.scatterPoints(CHART_DISPLAY).should('have.length.at.least', 1);
});

const showAllPoints = () =>
  cy.get('#scatter-hide-non-optimal').then(($toggle) => {
    if ($toggle.attr('data-state') === 'checked') cy.wrap($toggle).click();
  });
const typeUtilization = (value: string) =>
  cy.get('[data-testid="utilization-value"]').clear().type(`${value}{enter}`);
// Phones fold Chart Config under a toggle whose label counts the changed controls.
const SECONDARY_CONTROLS_TOGGLE = '[data-testid="inference-secondary-controls"] > button';
const changedCount = (label: string) => Number(/\d+/u.exec(label)?.[0] ?? 0);

describe('PowerX utilization', () => {
  // Two of four configs carry an idle window at a quarter of their serving watts.
  const idleRows = measuredRows(null).map((row, index) => ({
    ...row,
    metrics: {
      ...row.metrics,
      avg_total_gpu_power_w: row.metrics.avg_power_w * 8,
      ...(index < 2
        ? {
            idle_power_valid: 1,
            idle_avg_power_w: row.metrics.avg_power_w / 4,
            idle_avg_total_gpu_power_w: row.metrics.avg_power_w * 2,
          }
        : {}),
    },
  }));
  const query =
    'g_model=DeepSeek-V4-Pro&i_seq=1k%2F1k&i_prec=fp4&i_metric=y_measuredJPerOutputToken';

  for (const [locale, width] of [
    ['en', 1440],
    ['zh', 390],
  ] as const) {
    it(`scales energy per token and names the points without an idle window at ${locale} ${width}px`, () => {
      interceptMeasuredComparison(idleRows, []);
      cy.viewport(width, 900);
      cy.visit(`${locale === 'zh' ? '/zh' : ''}/pwx?${query}&i_putil=50`, {
        onBeforeLoad: (win) => {
          unlockAgenticGate(win);
          captureCsvDownloads(win);
        },
      });
      if (width < 768) {
        cy.get(SECONDARY_CONTROLS_TOGGLE)
          .click()
          .invoke('text')
          .then(changedCount)
          .as('changedAt50');
      }
      showAllPoints();
      cy.get('[data-testid="utilization-value"]').should('have.value', '50');
      // The link opens Advanced on Utilization, and the chart title names it.
      cy.get('[data-testid="powerx-advanced"] [data-testid="powerx-utilization"]').should('exist');
      cy.get('[data-testid="chart-utilization-qualifier"]')
        .first()
        .should(
          'have.text',
          locale === 'en' ? ' at an assumed 50% utilization' : '（假设服务时长占比 50%）',
        );
      // Each slider label clears its neighbour in the narrow Chart Config cell.
      cy.get('[data-testid="powerx-utilization"] .tabular-nums span:visible').should(($labels) => {
        const boxes = $labels.toArray().map((label) => label.getBoundingClientRect());
        expect(boxes.length).to.be.at.least(3);
        for (let index = 1; index < boxes.length; index++) {
          expect(boxes[index].left, 'label clears its left neighbour').to.be.at.least(
            boxes[index - 1].right + 2,
          );
        }
      });
      // 2 and 3 J × [1 + (50 / 50) × 1/4]; the configs without a window are named, not drawn.
      assertMeasuredValues('scatter', [2.5, 3.75]);
      cy.get('[data-testid="utilization-hidden-note"]').should(
        'have.text',
        locale === 'en'
          ? 'Not drawn at 50% utilization: 2 points have no valid idle window.'
          : '服务时长占比为 50% 时未绘制 2 个点：这些点缺少有效的空闲窗口。',
      );
      expectNoPageOverflow();
      // The CSV states the assumed utilization and the points it leaves without a value.
      cy.get('[data-testid="export-button"]').first().click();
      cy.get('[data-testid="export-csv-button"]').should('be.visible').click();
      readCapturedCsv().should(
        'contain',
        locale === 'en'
          ? 'Energy is scaled to 50% utilization (Assumed): each value adds the idle power between requests. 2 points have no valid idle window and no value at this utilization.'
          : '能耗按服务时长占比 50%（假设值）换算：每个数值计入请求间隙的空闲功耗。2 个点缺少有效的空闲窗口，在此服务时长占比下没有数值。',
      );
      // The pinned card's idle table keeps each row label and the short headers on one line
      // beside the energy column, whose header may wrap.
      cy.get(CHART_DISPLAY).then(($display) => {
        const point = pointsIn($display).find(({ datum }) => datum.y === 2.5);
        if (!point) throw new Error('no point at 2.5 J');
        clickScatterPoint(point);
      });
      const idleTable = '[data-testid="point-details-panel"] [data-testid="tooltip-idle-power"]';
      cy.get(
        `${idleTable} tbody td:first-child, ${idleTable} thead th:not(.pinned-idle-energy)`,
      ).should(($labels) => {
        expect($labels).to.have.length.at.least(1);
        for (const label of $labels) {
          // The text's own box, since a header cell stretches to the wrapped energy header.
          const text = label.ownerDocument.createRange();
          text.selectNodeContents(label);
          const lineHeight = Number.parseFloat(getComputedStyle(label).lineHeight);
          expect(text.getBoundingClientRect().height, label.textContent ?? '').to.be.below(
            1.5 * lineHeight,
          );
        }
      });
      cy.get('[data-testid="point-details-close"]').click();

      typeUtilization('5');
      cy.get('[data-testid="utilization-value"]').should('have.value', '10');
      cy.location('search').should('contain', 'i_putil=10');
      assertMeasuredValues('scatter', [6.5, 9.75]);

      typeUtilization('100');
      cy.location('search').should('not.contain', 'i_putil');
      assertMeasuredValues('scatter', [2, 3, 4, 5]);
      cy.get('[data-testid="utilization-hidden-note"]').should('not.exist');
      cy.get('[data-testid="chart-utilization-qualifier"]').should('not.exist');
      if (width < 768) {
        cy.get('@changedAt50').then((changedAt50) => {
          cy.get(SECONDARY_CONTROLS_TOGGLE).should(($toggle) => {
            expect(changedCount($toggle.text())).to.equal(Number(changedAt50) - 1);
          });
        });
      }
    });
  }

  it('leaves GPU-role views as measured', () => {
    // Disaggregated rows with pool telemetry; only two carry an idle window.
    const roleRows = idleRows.map((row) => ({
      ...row,
      disagg: true,
      is_multinode: true,
      num_prefill_gpu: 4,
      num_decode_gpu: 4,
      metrics: {
        ...row.metrics,
        prefill_avg_power_w: 500,
        decode_avg_power_w: 400,
        prefill_joules_per_input_token: 0.1,
        decode_joules_per_output_token: 1,
      },
    }));
    interceptMeasuredComparison(roleRows, []);
    cy.viewport(1440, 900);
    cy.visit(`/pwx?${query}&i_putil=50&i_role=decode`, { onBeforeLoad: unlockAgenticGate });
    showAllPoints();
    assertMeasuredValues('scatter', [1, 1, 1, 1]);
    cy.get('[data-testid="utilization-value"]').should('not.exist');
    cy.get('[data-testid="utilization-hidden-note"]').should('not.exist');
  });

  it('blames the idle window for an empty chart only when utilization hid its points', () => {
    const description = '[data-testid="scatter-empty-state"]';
    interceptMeasuredComparison(
      idleRows.map((row) => ({ ...row, metrics: { ...measuredRows(null)[0].metrics } })),
      [],
    );
    cy.viewport(1440, 900);
    cy.visit(`/pwx?${query}&i_putil=50`, { onBeforeLoad: unlockAgenticGate });
    cy.get(description).should('contain', 'No point in this selection has a valid idle window');
    // No measured power at all: the chart is empty at 100% too, so it says that instead.
    interceptMeasuredComparison(singleTurnRows(null), []);
    cy.visit(`/pwx?${query}&i_putil=50`, { onBeforeLoad: unlockAgenticGate });
    cy.get(description)
      .should('contain', 'No measured GPU power is reported for this selection.')
      .and('not.contain', 'idle window');
  });

  it('shows no Utilization input off PowerX', () => {
    // Energy metrics open PowerX, so Inference Performance keeps its default metric here.
    interceptMeasuredComparison(idleRows, []);
    cy.viewport(1440, 900);
    cy.visit('/infx/inference?g_model=DeepSeek-V4-Pro&i_seq=1k%2F1k&i_prec=fp4&i_putil=50', {
      onBeforeLoad: unlockAgenticGate,
    });
    cy.location('pathname').should('eq', '/infx/inference');
    cy.scatterPoints(CHART_DISPLAY).should('have.length.at.least', 1);
    cy.get('[data-testid="utilization-value"]').should('not.exist');
  });
});

describe('VR publication data compatibility', () => {
  it('renders September TRTLLM data and cache metrics under /en', () => {
    interceptVrPublicationData();
    cy.visit('/infx/inference/deepseek-v4?i_metric=y_tpPerGpu');
    cy.scatterPoints(CHART_DISPLAY).should((scatter) => {
      const points = scatter.map((point) => point.datum);
      const vr = points.filter((point) => point.hwKey.startsWith('vr200_'));
      expect(new Set(vr.map((point) => Number(point.id))).size).to.equal(4);
      for (const point of vr) {
        expect(point.actualDate).to.equal(VR_FIXTURE_DATE);
        expect(point.server_gpu_cache_hit_rate).to.equal(0.95);
        expect(point.theoretical_cache_hit_rate).to.equal(0.97);
      }
      expect(points.some((point) => point.hwKey.startsWith('gb300_'))).to.equal(true);
    });
    cy.get('[data-testid="chart-legend"]').should('contain.text', 'Vera Rubin NVL72');
    cy.get('[data-testid="vera-rubin-official-preview-notice"]')
      .should('contain.text', 'Vera Rubin NVL72')
      .and('not.contain.text', 'July');
  });
});

function assertVrDate(expectedDate: string) {
  cy.scatterPoints(CHART_DISPLAY).should((scatter) => {
    const points = scatter.map((point) => point.datum);
    const vr = points.filter((point) => point.hwKey.startsWith('vr200_'));
    const latest = expectedDate === VR_LATEST_FIXTURE_DATE;
    expect(new Set(vr.map((point) => Number(point.id))).size).to.equal(4);
    for (const point of vr) {
      expect(point.actualDate).to.equal(expectedDate);
      expect(point.server_gpu_cache_hit_rate).to.equal(latest ? 0.9 : 0.95);
      expect(point.physicalChips).to.equal(latest ? 16 : 32);
      expect(Number(point.id)).to.be.within(latest ? 980200 : 980000, latest ? 980203 : 980003);
    }
    const gb = points.filter((point) => point.hwKey.startsWith('gb300_'));
    expect(gb.length).to.be.greaterThan(0);
    expect(gb.every((point) => point.actualDate === VR_LATEST_FIXTURE_DATE)).to.equal(true);
  });
}

describe('VR default date preference', () => {
  it('defaults only VR to September 9 under /en', () => {
    interceptVrPublicationData(true);
    cy.intercept({
      pathname: '/api/v1/benchmarks',
      query: { date: VR_FIXTURE_DATE, exact: 'true' },
    }).as('preferredSnapshot');
    cy.visit('/infx/inference/deepseek-v4?i_metric=y_tpPerGpu');
    cy.wait('@preferredSnapshot');
    assertVrDate(VR_FIXTURE_DATE);
  });

  for (const query of [`g_rundate=${VR_LATEST_FIXTURE_DATE}`, `g_runid=${VR_LATEST_FIXTURE_RUN}`]) {
    it(`honors explicit ${query} under /en`, () => {
      interceptVrPublicationData(true);
      cy.visit(`/infx/inference/deepseek-v4?i_metric=y_tpPerGpu&${query}`);
      assertVrDate(VR_LATEST_FIXTURE_DATE);
    });
  }

  it('honors a manual selection of the latest date after opening the default', () => {
    interceptVrPublicationData(true);
    cy.visit('/infx/inference/deepseek-v4?i_metric=y_tpPerGpu');
    assertVrDate(VR_FIXTURE_DATE);
    cy.contains('[data-slot="date-field"]', 'Run date').find('button[aria-labelledby]').click();
    cy.get('[role="dialog"]').contains('button', 'Apply').click();
    assertVrDate(VR_LATEST_FIXTURE_DATE);
  });

  it('keeps the latest official snapshot beside an unofficial comparison', () => {
    interceptOverlayRun();
    interceptVrPublicationData(true);
    cy.visit(`/infx/inference/deepseek-v4?i_metric=y_tpPerGpu&unofficialrun=${OVERLAY_RUN_ID}`);
    cy.wait('@unofficialRun');
    assertVrDate(VR_LATEST_FIXTURE_DATE);
  });

  it('falls back to the current curve when September 9 has not been imported', () => {
    interceptVrPublicationData(true);
    cy.intercept(
      { pathname: '/api/v1/benchmarks', query: { date: VR_FIXTURE_DATE, exact: 'true' } },
      { body: [] },
    );
    cy.visit('/infx/inference/deepseek-v4?i_metric=y_tpPerGpu');
    assertVrDate(VR_LATEST_FIXTURE_DATE);
  });
});

const withTp4 = (rows: ReturnType<typeof boundaryRows>) => [
  ...rows,
  ...rows.map((row) => ({
    ...row,
    id: row.id + 10000,
    prefill_tp: 4,
    decode_tp: 4,
    num_prefill_gpu: 4,
    num_decode_gpu: 4,
  })),
];

const assertVisibleLoads = (expected: number[]) => {
  cy.scatterPoints(CHART_DISPLAY).should((points) => {
    expect(points.map((point) => point.datum.conc).sort((a, b) => a - b)).to.deep.equal(expected);
    for (const point of points) expect(point.opacity).to.equal(1);
  });
  cy.get<SVGElement & { __data__: InferenceData }>(
    `${CHART_DISPLAY} svg .unofficial-overlay-pt`,
  ).should(($points) => {
    expect($points).to.have.length(expected.length);
    expect(
      [...$points].map((element) => element.__data__.conc).sort((a, b) => a - b),
    ).to.deep.equal(expected);
    for (const element of $points) expect(getComputedStyle(element).opacity).to.equal('1');
  });
};

describe('Date comparison with unofficial runs', () => {
  it('keeps ?unofficialrun= overlays on the date comparison', () => {
    interceptMeasuredComparison();
    cy.viewport(1440, 900);
    cy.visit(
      `/pwx?g_model=DeepSeek-V4-Pro&unofficialrun=${OVERLAY_RUN_ID}&i_seq=1k%2F1k&i_prec=fp4&i_metric=y_measuredAvgPower&i_gpus=b300_sglang&i_dstart=${SINGLE_TURN_DATE}&i_dend=${SINGLE_TURN_DATE}&i_optimal=0`,
      { onBeforeLoad: unlockAgenticGate },
    );
    cy.wait('@measuredOverlay');
    cy.get('[data-testid="gpu-graph"]').should('exist');
    cy.get('[data-testid="scatter-graph"]').should('not.exist');
    assertMeasuredValues('.dot-group', [450, 460, 470, 480]);
    assertMeasuredValues('.unofficial-overlay-pt', [450, 460, 470, 480]);
    cy.get('[aria-label="Dismiss measured-comparison"]').click();
    cy.get('[data-testid="gpu-graph"] .unofficial-overlay-pt').should('not.exist');
    assertMeasuredValues('.dot-group', [450, 460, 470, 480]);
  });
});

describe('Exact topology quick filter', () => {
  it('applies the exact-topology filter to official and ?unofficialrun= overlay loads', () => {
    const officialRun = 'https://github.com/SemiAnalysisAI/InferenceX/actions/runs/800001';
    const officialBase = boundaryRows(null).map((row) => ({ ...row, run_url: officialRun }));
    const overlayBase = boundaryRows(OVERLAY_RUN_URL);
    interceptMeasuredComparison(withTp4(officialBase), withTp4(overlayBase));
    cy.viewport(1440, 900);
    cy.visit(
      `/pwx?g_model=DeepSeek-V4-Pro&unofficialrun=${OVERLAY_RUN_ID}&i_seq=1k%2F1k&i_prec=fp4&i_metric=y_measuredAvgPower&i_optimal=0&i_best=0`,
      { onBeforeLoad: unlockAgenticGate },
    );
    cy.wait('@measuredOverlay');
    assertVisibleLoads([1, 1, 2, 2, 8, 8, 48, 48]);
    cy.get('[data-testid="scatter-quick-filters"]').click();
    cy.contains('[data-testid="quick-filter-topology-options"] button', /GPU=?4.*TP=?4/u).click();
    cy.get('body').type('{esc}');
    cy.get('[data-testid="quick-filters-dialog"]').should('not.exist');
    assertVisibleLoads([1, 2, 8, 48]);
  });
});

describe('Staged Pareto deep links', () => {
  it('renders only the requested run line when that run is also selected as the latest run', () => {
    const runId = '9100001';
    const runUrl = `https://github.com/SemiAnalysisAI/InferenceX/actions/runs/${runId}`;
    const stagedRows = b300Rows(runUrl).map((row, index) => ({
      ...row,
      id: 980000 + index,
      workflow_run_id: 42,
    }));
    const otherRows = b300Rows(null, 'b200');
    cy.intercept('GET', '/api/v1/availability/compact', {
      body: availabilityBody([stagedRows[0]!, otherRows[0]!]),
    });
    cy.intercept('GET', '/api/v1/benchmarks*', (request) => {
      if (request.query['exactRun'] === 'true' && request.query['runId'] === runId) {
        request.alias = 'stagedSnapshot';
        request.reply({ body: stagedRows });
      } else {
        request.reply({ body: [...otherRows, ...stagedRows] });
      }
    });
    cy.intercept('GET', '/api/v1/workflow-info*', {
      body: {
        runs: [
          {
            github_run_id: Number(runId),
            run_attempt: 1,
            name: 'Staged sweep',
            conclusion: 'success',
            html_url: runUrl,
            created_at: `${stagedRows[0]!.date}T12:00:00Z`,
            date: stagedRows[0]!.date,
          },
        ],
        changelogs: [],
        configs: [],
        runConfigs: [],
      },
    });
    cy.intercept('GET', '/api/v1/workflow-changelogs*', { body: { dates: [] } });
    interceptBenchmarkPresence();
    const [link] = buildStagedChartLinks('http://localhost:3000', runId, [stagedRows[0]!]);
    const url = new URL(link!.url);
    cy.visit(`${url.pathname}${url.search}`, {
      onBeforeLoad(win) {
        win.localStorage.setItem('inferencex-star-modal-dismissed', String(Date.now()));
      },
    });
    cy.wait('@stagedSnapshot');
    cy.get('[data-testid="gpu-graph"]')
      .first()
      .find('svg .dot-group')
      .should(($points) => {
        expect($points.length).to.be.greaterThan(0);
        for (const element of $points) {
          const point = (
            element as unknown as { __data__: { date: string; hwKey: string; run_url: string } }
          ).__data__;
          expect(point.date).to.equal(`${stagedRows[0]!.date}~r${runId}`);
          expect(point.hwKey).to.equal('b300_sglang');
          expect(point.run_url).to.equal(runUrl);
        }
      });
    cy.get('[data-testid="gpu-graph"]').first().find('.roofline-path').should('have.length', 1);
  });
});

function expectGpuSelection(gpus: string[], checked: boolean) {
  for (const gpu of gpus) {
    cy.get(`[data-testid="chart-legend"] input[id^="checkbox-${gpu}_"]`)
      .should('have.length.at.least', 1)
      .each(($input) => cy.wrap($input).should(checked ? 'be.checked' : 'not.be.checked'));
  }
}

describe('Qwen3.5 chart defaults', () => {
  const olderGpus = ['mi300x', 'mi325x', 'h100', 'h200'];
  const newerGpus = ['mi355x', 'b200'];
  const baseRow = singleTurnRows(null)[0];
  const rows = ['qwen3.5', 'dsr1'].flatMap((model, modelIndex) =>
    [...olderGpus, ...newerGpus].flatMap((hardware, gpuIndex) =>
      [16, 32, 64].map((conc, pointIndex) => ({
        ...baseRow,
        id: 900_000 + modelIndex * 100 + gpuIndex * 10 + pointIndex,
        model,
        hardware,
        framework: 'sglang',
        precision: 'fp8',
        isl: 8192,
        osl: 1024,
        conc,
        spec_method: 'none',
        disagg: false,
        is_multinode: false,
        benchmark_type: 'single_turn',
        offload_mode: 'off',
        metrics: {
          ...baseRow.metrics,
          median_e2el: 10 + pointIndex * 10,
          median_intvty: 100 / (pointIndex + 1),
          tput_per_gpu: 100 * (pointIndex + 1),
          output_tput_per_gpu: 100 * (pointIndex + 1),
        },
      })),
    ),
  );

  beforeEach(() => {
    cy.intercept('GET', '/api/v1/availability/compact', {
      body: availabilityBody(rows.map(({ metrics: _metrics, ...row }) => row)),
    });
    cy.intercept('GET', '/api/v1/benchmarks*', { body: rows });
    interceptBenchmarkPresence();
    cy.intercept('GET', '/api/v1/workflow-info*', {
      body: { runs: [], changelogs: [], configs: [], runConfigs: [] },
    });
    cy.intercept('GET', '/api/v1/workflow-changelogs*', { body: { dates: [] } });
    cy.viewport(1440, 1000);
  });

  it('uses E2EL and newer GPUs, while preserving explicit hardware and axis in shared links', () => {
    cy.visit('/infx/inference/qwen-3-5?i_prec=fp8', { onBeforeLoad: unlockAgenticGate });
    cy.get('[data-testid="x-axis-mode-selector"]').should('have.attr', 'data-value', 'e2e');
    expectGpuSelection(olderGpus, false);
    expectGpuSelection(newerGpus, true);

    cy.get('[data-testid="chart-legend"] label[for^="checkbox-h200_"]').first().click();
    expectGpuSelection(['h200'], true);
    selectXAxisMode('interactivity');
    cy.get('[data-testid="share-button"]').first().click();
    cy.get('[data-testid="share-url-input"]')
      .invoke('val')
      .should('include', 'i_xmode=interactivity')
      .and('include', 'i_active=')
      .then((value) => {
        const shared = new URL(String(value));
        cy.visit(shared.pathname + shared.search, { onBeforeLoad: unlockAgenticGate });
      });
    cy.get('[data-testid="x-axis-mode-selector"]').should(
      'have.attr',
      'data-value',
      'interactivity',
    );
    expectGpuSelection(['h200'], true);
    expectGpuSelection(['mi300x', 'mi325x', 'h100'], false);
  });

  it('switches to E2EL when entering Qwen after a URL axis selection', () => {
    cy.visit('/infx/inference?g_model=DeepSeek-R1-0528&i_prec=fp8&i_xmode=ttft', {
      onBeforeLoad: unlockAgenticGate,
    });
    cy.get('[data-testid="x-axis-mode-selector"]').should('have.attr', 'data-value', 'ttft');
    cy.scrollTo('top');
    cy.get('[data-testid="model-selector"]').click().should('have.attr', 'aria-expanded', 'true');
    cy.contains('[data-slot="select-item"]', 'Qwen3.5 397B').click();
    cy.get('[data-testid="x-axis-mode-selector"]').should('have.attr', 'data-value', 'e2e');
    expectGpuSelection(olderGpus, false);
    expectGpuSelection(newerGpus, true);
  });

  for (const { chart, path, expectedAxis } of [
    { chart: 'Qwen inference', path: '/infx/inference/qwen-3-5', expectedAxis: 'e2e' },
    {
      chart: 'another model',
      path: '/infx/inference?g_model=DeepSeek-R1-0528',
      expectedAxis: 'ttft',
    },
    { chart: 'Qwen comparison', path: '/compare/qwen-3-5-b200-vs-h200', expectedAxis: 'ttft' },
  ]) {
    it(`applies the correct axis when adding and removing precisions on ${chart}`, () => {
      const precisionRows = rows.flatMap((row) => [
        row,
        { ...row, id: row.id + 1000, precision: 'fp4' },
      ]);
      cy.intercept('GET', '/api/v1/availability/compact', {
        body: availabilityBody(precisionRows.map(({ metrics: _metrics, ...row }) => row)),
      });
      cy.intercept('GET', '/api/v1/benchmarks*', { body: precisionRows });
      cy.visit(`${path}${path.includes('?') ? '&' : '?'}i_prec=fp8&i_xmode=ttft`, {
        onBeforeLoad: unlockAgenticGate,
      });
      cy.get('[data-testid="x-axis-mode-selector"]').should('have.attr', 'data-value', 'ttft');
      cy.scrollTo('top');
      cy.get('[data-testid="precision-multiselect"]').should('not.be.disabled').click('right');
      cy.contains('[role="option"]', 'FP4').click();
      cy.get('body').type('{esc}');
      cy.get('[data-testid="precision-multiselect"]')
        .should('contain.text', 'FP4')
        .and('contain.text', 'FP8');
      cy.get('[data-testid="x-axis-mode-selector"]').should(
        'have.attr',
        'data-value',
        expectedAxis,
      );

      selectXAxisMode('ttft');
      cy.scrollTo('top');
      cy.get('[data-testid="precision-multiselect"]').click('right');
      cy.contains('[role="option"]', 'FP8').click();
      cy.get('body').type('{esc}');
      cy.get('[data-testid="precision-multiselect"]')
        .should('contain.text', 'FP4')
        .and('not.contain.text', 'FP8');
      cy.get('[data-testid="x-axis-mode-selector"]').should(
        'have.attr',
        'data-value',
        expectedAxis,
      );
    });
  }

  it('does not count the default E2EL axis as a changed control on mobile', () => {
    cy.viewport(375, 900);
    cy.visit('/infx/inference/qwen-3-5?i_prec=fp8', { onBeforeLoad: unlockAgenticGate });
    cy.get('[data-testid="x-axis-mode-selector"]').should('have.attr', 'data-value', 'e2e');
    cy.contains('button', 'More chart controls').should('not.contain.text', 'changed');
    expectGpuSelection(olderGpus, false);
    cy.document().then((document) => {
      expect(document.documentElement.scrollWidth).to.be.at.most(375);
    });
  });

  it('uses the comparison view default for the mobile changed-control indicator', () => {
    cy.viewport(375, 900);
    cy.visit('/compare/qwen-3-5-b200-vs-h200?i_prec=fp8', {
      onBeforeLoad: unlockAgenticGate,
    });
    cy.get('[data-testid="x-axis-mode-selector"]').should(
      'have.attr',
      'data-value',
      'interactivity',
    );
    cy.contains('button', 'More chart controls').should('not.contain.text', 'changed');
  });
});
