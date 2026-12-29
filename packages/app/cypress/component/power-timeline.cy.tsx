import { PathnameContext } from 'next/dist/shared/lib/hooks-client-context.shared-runtime';
import { useState } from 'react';

import type { GpuPowerSeries, GpuPowerSeriesResponse } from '@/components/gpu-power/power-series';
import { InferenceContextsProvider } from '@/components/inference/InferenceContext';
import PowerTimeline from '@/components/inference/ui/PowerTimelineLoader';
import { PowerXSurfaceProvider } from '@/components/inference/ui/powerx-surface-provider';
import type { InferenceData } from '@/components/inference/types';
import { traceKeyForPoint } from '@/components/inference/utils/powerTimeline';
import { Model, Precision, Scenario } from '@/lib/catalog/data-mappings';
import { overlayRunColor } from '@/lib/charts/overlay-run-style';
import { computeToggle } from '@/lib/shared/toggle-set';

import {
  createMockHardwareConfig,
  createMockInferenceContextValues,
  createMockInferenceData,
  createMockUnofficialRunContext,
} from '../support/mock-data';
import { clickScatterPoint } from '../support/scatter-points';
import { mountWithProviders } from '../support/test-utils';

const RUN_ID = '34716669498';
const RUN_URL = `https://github.com/SemiAnalysisAI/InferenceX/actions/runs/${RUN_ID}`;
const OVERLAY_RUN_ID = '31415926535';
const OVERLAY_RUN_URL = `https://github.com/SemiAnalysisAI/InferenceX/actions/runs/${OVERLAY_RUN_ID}`;
const SECOND_RUN_ID = '34716669499';
const SECOND_RUN_URL = `https://github.com/SemiAnalysisAI/InferenceX/actions/runs/${SECOND_RUN_ID}`;
const START_MS = Date.UTC(2026, 8, 12, 20, 20, 0);
const hwConfig = createMockHardwareConfig();
const HW_TYPES = new Set(['b200', 'h100']);

const resultName = (hardware: string, conc: number) =>
  `dsv4_8k1k_fp4_sglang_tp8-pp1-dcp1-pcp1-ep1-dpafalse_disagg-false_spec-none_conc${conc}_${hardware}-host-0123456789abcdef0123`;
const WINDOW = {
  window_start_unix: (START_MS + 40_000) / 1000,
  window_end_unix: (START_MS + 60_000) / 1000,
};

function measuredPoint(
  hwKey: string,
  conc: number,
  watts: number,
  overrides: Partial<InferenceData> = {},
): InferenceData {
  return createMockInferenceData({
    hwKey,
    conc,
    tp: 8,
    x: conc,
    y: watts,
    precision: Precision.FP4,
    run_url: RUN_URL,
    measuredAvgPower: { y: watts, roof: true },
    measuredPowerTimeline: { y: watts, roof: true },
    power_audit: {
      source: `power_validation_${resultName(hwKey.split('_')[0], conc)}.json`,
      ...WINDOW,
    },
    ...overrides,
  });
}

function series(hwKey: string, conc: number, peak: number, gpus = [0, 1]): GpuPowerSeries {
  const t = Array.from({ length: 61 }, (_, i) => i);
  return {
    artifact: `gpu_metrics_${resultName(hwKey.split('_')[0], conc)}`,
    startMs: START_MS,
    bucketSeconds: 1,
    gpus,
    t,
    power: gpus.map((gpu) => t.map((second) => (second >= 40 ? peak + gpu * 10 : 200 + gpu))),
  };
}

const response: GpuPowerSeriesResponse = {
  runInfo: {
    id: Number(RUN_ID),
    name: 'Run Sweep',
    branch: 'main',
    sha: 'abc123',
    createdAt: '2026-09-12T20:00:00Z',
    url: RUN_URL,
    conclusion: 'success',
    status: 'completed',
  },
  series: [series('b200', 16, 700), series('b200', 64, 900)],
};

function providerOverrides(
  unofficial: Parameters<typeof createMockUnofficialRunContext>[0] = {},
  activeHwTypes?: readonly string[],
): Parameters<typeof mountWithProviders>[1] {
  return {
    inference: {
      selectedModel: Model.DeepSeek_V4_Pro,
      selectedScenario: Scenario.EightK_OneK,
      selectedYAxisMetric: 'y_measuredPowerTimeline',
      hardwareConfig: hwConfig,
      activeHwTypes: new Set(activeHwTypes ?? HW_TYPES),
      hwTypesWithData: new Set(HW_TYPES),
    },
    unofficial,
  };
}

function mountTimeline(
  data: InferenceData[],
  options: {
    overlay?: Parameters<typeof PowerTimeline>[0]['overlayData'];
    unofficial?: Parameters<typeof createMockUnofficialRunContext>[0];
    activeHwTypes?: readonly string[];
    /** Container width; phone tests pass `'100%'` after setting the viewport. */
    width?: number | string;
    /** Render on the PowerX surface (load-swing stats, validated-window summary). */
    powerx?: boolean;
  } = {},
) {
  const timeline = (
    <div style={{ width: options.width ?? 1100, height: 700 }}>
      <PowerTimeline chartId="power-timeline-test" data={data} overlayData={options.overlay} />
    </div>
  );
  mountWithProviders(
    <PathnameContext.Provider value={options.powerx ? '/pwx' : '/infx/inference'}>
      {options.powerx ? <PowerXSurfaceProvider>{timeline}</PowerXSurfaceProvider> : timeline}
    </PathnameContext.Provider>,
    providerOverrides(options.unofficial, options.activeHwTypes),
  );
}

function GrowingTimeline() {
  const [data, setData] = useState(() => [measuredPoint('b200', 16, 700)]);
  return (
    <PathnameContext.Provider value="/infx/inference">
      <button
        type="button"
        data-testid="add-run"
        onClick={() =>
          setData((prev) => [...prev, measuredPoint('h100', 16, 500, { run_url: SECOND_RUN_URL })])
        }
      >
        add run
      </button>
      <div style={{ width: 1100, height: 700 }}>
        <PowerTimeline chartId="power-timeline-test" data={data} />
      </div>
    </PathnameContext.Provider>
  );
}

const overlayResponse = (traces: GpuPowerSeries[]): GpuPowerSeriesResponse => ({
  runInfo: {
    ...response.runInfo,
    id: Number(OVERLAY_RUN_ID),
    url: OVERLAY_RUN_URL,
  },
  series: traces,
});

const overlayData = (data: InferenceData[]) => ({
  data,
  hardwareConfig: hwConfig,
  label: 'powerx-timeline',
  runUrl: OVERLAY_RUN_URL,
});

function overlayRun(hw: string): Parameters<typeof createMockUnofficialRunContext>[0] {
  return {
    isUnofficialRun: true,
    unofficialRunInfos: [
      {
        id: Number(OVERLAY_RUN_ID),
        name: 'powerx-timeline',
        branch: 'powerx-timeline',
        sha: 'abc000',
        createdAt: '2026-09-12T00:00:00Z',
        url: OVERLAY_RUN_URL,
        conclusion: 'success',
        status: 'completed',
        isNonMainBranch: true,
      },
    ],
    runIndexByUrl: { [OVERLAY_RUN_URL]: 0, [OVERLAY_RUN_ID]: 0 },
    activeOverlayHwTypes: new Set([hw]),
  };
}

const svg = () => cy.get('[data-testid="power-timeline-chart-svg"]');

const status = () => cy.get('[data-testid="power-timeline-empty"]');
const plotSvg = () =>
  cy.get('[data-testid="power-timeline-chart-svg"] svg[data-testid="d3-chart-svg"]');

describe('PowerTimeline', () => {
  beforeEach(() => {
    cy.on('uncaught:exception', (error) => {
      if (error.message.includes('ResizeObserver loop')) return false;
    });
  });

  it('colours overlay-run traces by run and honours the overlay hardware filter', () => {
    const overlayPoint = measuredPoint('h200', 16, 500, {
      run_url: OVERLAY_RUN_URL,
    });
    cy.intercept('POST', `/api/gpu-metrics?runId=${RUN_ID}*`, {
      body: response,
    }).as('official');
    cy.intercept('POST', `/api/gpu-metrics?runId=${OVERLAY_RUN_ID}*`, {
      body: overlayResponse([series('h200', 16, 500)]),
    }).as('overlay');
    mountTimeline([measuredPoint('b200', 16, 700)], {
      overlay: overlayData([overlayPoint]),
      unofficial: createMockUnofficialRunContext(overlayRun('h200')),
    });
    cy.wait(['@official', '@overlay']);

    svg().within(() => {
      cy.get('path.power-trace[data-run-index="0"][data-segment="window"]')
        .should('have.length', 1)
        .and('have.attr', 'stroke', overlayRunColor(0));
      cy.get('path.power-trace[data-hw="b200"][data-segment="window"]').should('have.length', 1);
      cy.get('text').contains('Time since telemetry start').should('exist');
      cy.get('.power-reference[data-reference="tdp"]').should('have.length', 2);
    });
    cy.get('[data-testid="chart-legend"]').should('contain.text', '✕ powerx-timeline');
    cy.get('[data-testid="power-timeline-utility"]').click();
    svg()
      .find('.power-reference[data-reference="utility"]')
      .should(($lines) => {
        const watts = [...$lines].map((line) => Math.round(Number(line.dataset.watts)));
        expect(watts.toSorted((a, b) => a - b)).to.deep.equal([1370, 1710]);
      });
  });

  it('joins a run that arrives after mount without a hook-shape warning', () => {
    const secondResponse: GpuPowerSeriesResponse = {
      runInfo: {
        ...response.runInfo,
        id: Number(SECOND_RUN_ID),
        url: SECOND_RUN_URL,
      },
      series: [series('h100', 16, 500)],
    };
    cy.intercept('POST', `/api/gpu-metrics?runId=${RUN_ID}*`, {
      body: response,
    }).as('first');
    cy.intercept('POST', `/api/gpu-metrics?runId=${SECOND_RUN_ID}*`, {
      body: secondResponse,
    }).as('second');
    cy.stub(console, 'error').as('consoleError');
    mountWithProviders(<GrowingTimeline />, providerOverrides());
    cy.wait('@first');
    svg().find('path.power-trace[data-segment="window"]').should('have.length', 1);

    cy.get('[data-testid="add-run"]').click();
    cy.wait('@second');
    svg().find('path.power-trace[data-segment="window"]').should('have.length', 2);
    cy.get('@consoleError').then((stub) => {
      const calls = (stub as unknown as { args: unknown[][] }).args;
      const shapeWarnings = calls.filter((args) =>
        args.some((a) => typeof a === 'string' && a.includes('changed size between renders')),
      );
      expect(shapeWarnings, JSON.stringify(shapeWarnings)).to.have.length(0);
    });
  });

  it('requests only the visible PowerX sources at the default load until All is selected', () => {
    const b16 = measuredPoint('b200', 16, 700);
    const b64 = measuredPoint('b200', 64, 900);
    cy.intercept('POST', `/api/gpu-metrics?runId=${RUN_ID}*`, { body: response }).as('series');
    mountTimeline([b16, b64, measuredPoint('h100', 16, 500)], {
      activeHwTypes: ['b200'],
      powerx: true,
    });
    cy.wait('@series').its('request.body.sources').should('deep.equal', [b16.power_audit?.source]);
    svg().find('path.power-trace[data-segment="window"]').should('have.length', 1);
    cy.scatterPoints('[data-testid="power-timeline-chart-svg"]')
      .should('have.length', 61)
      .then((points) => {
        // At serving start the 30-second line averages the idle and loaded samples.
        const start = points.find((p) => p.key.endsWith(':40'))!;
        expect(start.datum.y).to.be.lessThan(705);
        clickScatterPoint(start);
      });
    cy.get('[data-testid="point-details-panel"]').should('contain.text', '705.0');
    cy.get('[data-testid="chart-pin-ring"]').should('exist');
    cy.get('[data-testid="point-details-close"]').click();
    cy.get('[data-testid="power-timeline-concurrency"]').should('have.value', '16').select('All');
    cy.wait('@series')
      .its('request.body.sources')
      .should('deep.equal', [b16.power_audit?.source, b64.power_audit?.source]);
    svg().find('path.power-trace[data-segment="window"]').should('have.length', 2);
  });

  it('marks overlay traces in the same-load summary with their run colour', () => {
    const overlayPoint = measuredPoint('h200', 16, 500, {
      run_url: OVERLAY_RUN_URL,
    });
    cy.intercept('POST', `/api/gpu-metrics?runId=${RUN_ID}*`, {
      body: response,
    }).as('official');
    cy.intercept('POST', `/api/gpu-metrics?runId=${OVERLAY_RUN_ID}*`, {
      body: overlayResponse([series('h200', 16, 500)]),
    }).as('overlay');
    mountTimeline([measuredPoint('b200', 16, 700)], {
      overlay: overlayData([overlayPoint]),
      unofficial: createMockUnofficialRunContext(overlayRun('h200')),
    });
    cy.wait(['@official', '@overlay']);
    cy.get(
      `[data-testid="power-timeline-summary-trace"][data-trace="${traceKeyForPoint(overlayPoint)}"]`,
    )
      .should('contain.text', 'unofficial')
      .find('td > span')
      .first()
      .should('have.attr', 'style')
      .and('contain', overlayRunColor(0));
  });

  it('follows the date comparison series: colours, legend toggles and labels', () => {
    const EARLIER_RUN_ID = '34600000001';
    const EARLIER_RUN_URL = `https://github.com/SemiAnalysisAI/InferenceX/actions/runs/${EARLIER_RUN_ID}`;
    const DATES = ['2026-09-11', '2026-09-12'];
    const ALL_SERIES = new Set(DATES.map((date) => `${date}_b200`));
    cy.intercept('POST', `/api/gpu-metrics?runId=${EARLIER_RUN_ID}*`, {
      body: {
        runInfo: {
          ...response.runInfo,
          id: Number(EARLIER_RUN_ID),
          url: EARLIER_RUN_URL,
        },
        series: [series('b200', 16, 600)],
      },
    }).as('earlier');
    cy.intercept('POST', `/api/gpu-metrics?runId=${RUN_ID}*`, {
      body: response,
    }).as('later');

    function DateComparison() {
      const [activeDates, setActiveDates] = useState(new Set(ALL_SERIES));
      const value = createMockInferenceContextValues({
        selectedModel: Model.DeepSeek_V4_Pro,
        selectedScenario: Scenario.EightK_OneK,
        selectedYAxisMetric: 'y_measuredPowerTimeline',
        hardwareConfig: hwConfig,
        activeHwTypes: new Set(HW_TYPES),
        hwTypesWithData: new Set(HW_TYPES),
        selectedGPUs: ['b200'],
        selectedDates: DATES,
        selectedDateRange: { startDate: '', endDate: '' },
        activeDates,
        toggleActiveDate: (id: string) =>
          setActiveDates((prev) => computeToggle(prev, id, ALL_SERIES)),
        removeActiveDate: (id: string) =>
          setActiveDates((prev) => new Set([...prev].filter((date) => date !== id))),
      });
      return (
        <InferenceContextsProvider data={value} filters={value} display={value} actions={value}>
          <div style={{ width: 1100, height: 700 }}>
            <PowerTimeline
              chartId="power-timeline-test"
              comparison
              data={[
                measuredPoint('b200', 16, 600, {
                  date: DATES[0],
                  run_url: EARLIER_RUN_URL,
                }),
                measuredPoint('b200', 16, 700, { date: DATES[1] }),
              ]}
            />
          </div>
        </InferenceContextsProvider>
      );
    }
    mountWithProviders(
      <PathnameContext.Provider value="/infx/inference">
        <DateComparison />
      </PathnameContext.Provider>,
      { unofficial: {} },
    );
    cy.wait(['@earlier', '@later']);

    cy.get('[data-testid="chart-legend"] .gpu-legend-title').should('have.text', 'B200');
    cy.get('[data-testid="chart-legend"] label').should(($labels) => {
      const rows = $labels.toArray().map((label) => label.textContent?.trim());
      expect(rows).to.include.members(DATES);
    });
    svg().within(() => {
      // Each date's trace draws when its own telemetry response lands, so wait for both.
      cy.get('path.power-trace[data-segment="window"]').should(($paths) => {
        expect($paths).to.have.length(2);
        const strokes = new Set($paths.toArray().map((path) => path.getAttribute('stroke')));
        expect(strokes.size, 'each date has its own colour').to.equal(2);
      });
      cy.get('text.power-trace-label').should(($labels) => {
        expect($labels.toArray().map((label) => label.textContent)).to.have.members(
          DATES.map((date) => `${date} c16`),
        );
      });
    });

    cy.get('[data-testid="chart-legend"] label').contains(DATES[1]).click();
    svg().within(() => {
      cy.get('path.power-trace[data-segment="window"]')
        .should('have.length', 1)
        .and('have.attr', 'data-trace-key', `${RUN_ID}:${resultName('b200', 16)}`);
      cy.get('text.power-trace-label').should('have.length', 1).and('have.text', 'c16');
    });

    cy.get('[data-testid="chart-legend"] label').contains(DATES[0]).click();
    cy.get(`button[aria-label="Hide ${DATES[1]}"]`).click({ force: true });
    svg()
      .find('path.power-trace[data-segment="window"]')
      .should('have.length', 1)
      .and('have.attr', 'data-trace-key', `${EARLIER_RUN_ID}:${resultName('b200', 16)}`);
  });

  it('follows dates-only range comparison (i_dstart/i_dend, no ~r runs)', () => {
    const EARLIER_RUN_ID = '34600000002';
    const EARLIER_RUN_URL = `https://github.com/SemiAnalysisAI/InferenceX/actions/runs/${EARLIER_RUN_ID}`;
    const DATES = ['2026-09-01', '2026-09-09'] as const;
    const ALL_SERIES = new Set(DATES.map((date) => `${date}_b200`));
    cy.intercept('POST', `/api/gpu-metrics?runId=${EARLIER_RUN_ID}*`, {
      body: {
        runInfo: { ...response.runInfo, id: Number(EARLIER_RUN_ID), url: EARLIER_RUN_URL },
        series: [series('b200', 16, 600)],
      },
    }).as('range-earlier');
    cy.intercept('POST', `/api/gpu-metrics?runId=${RUN_ID}*`, { body: response }).as('range-later');

    function DatesOnlyRange() {
      const [activeDates, setActiveDates] = useState(new Set(ALL_SERIES));
      const value = createMockInferenceContextValues({
        selectedModel: Model.DeepSeek_V4_Pro,
        selectedScenario: Scenario.EightK_OneK,
        selectedYAxisMetric: 'y_measuredPowerTimeline',
        hardwareConfig: hwConfig,
        activeHwTypes: new Set(HW_TYPES),
        hwTypesWithData: new Set(HW_TYPES),
        selectedGPUs: ['b200'],
        selectedDates: [],
        selectedDateRange: { startDate: DATES[0], endDate: DATES[1] },
        activeDates,
        toggleActiveDate: (id: string) =>
          setActiveDates((prev) => computeToggle(prev, id, ALL_SERIES)),
      });
      return (
        <InferenceContextsProvider data={value} filters={value} display={value} actions={value}>
          <div style={{ width: 1100, height: 700 }}>
            <PowerTimeline
              chartId="power-timeline-dates-only"
              comparison
              data={[
                measuredPoint('b200', 16, 600, { date: DATES[0], run_url: EARLIER_RUN_URL }),
                measuredPoint('b200', 16, 700, { date: DATES[1] }),
              ]}
            />
          </div>
        </InferenceContextsProvider>
      );
    }
    mountWithProviders(
      <PathnameContext.Provider value="/infx/inference">
        <DatesOnlyRange />
      </PathnameContext.Provider>,
      { unofficial: {} },
    );
    cy.wait(['@range-earlier', '@range-later']);

    cy.get('[data-testid="chart-legend"] label').should(($labels) => {
      const rows = $labels.toArray().map((label) => label.textContent?.trim());
      expect(rows).to.include.members([...DATES]);
      expect(rows.join(' ')).not.to.match(/#\d/u);
    });
    svg().within(() => {
      cy.get('path.power-trace[data-segment="window"]').should('have.length', 2);
      cy.get('text.power-trace-label').should(($labels) => {
        expect($labels.toArray().map((label) => label.textContent)).to.have.members([
          `${DATES[0]} c16`,
          `${DATES[1]} c16`,
        ]);
      });
    });
    cy.get('[data-testid="chart-legend"] label').contains(DATES[0]).click();
    svg().within(() => {
      cy.get('path.power-trace[data-segment="window"]').should('have.length', 1);
      cy.get('text.power-trace-label').should('have.text', 'c16');
    });
  });
  describe('layout and status states', () => {
    const PHONE = 361;
    it('stacks the toolbar on a phone with the time axis as one select inside the card', () => {
      cy.viewport(PHONE, 800);
      cy.intercept('POST', `/api/gpu-metrics?runId=${RUN_ID}*`, { body: response }).as('series');
      mountTimeline([measuredPoint('b200', 16, 700), measuredPoint('b200', 64, 900)], {
        width: '100%',
      });
      cy.wait('@series');
      cy.get('select[data-testid="power-timeline-axis"]').should('be.visible').select('elapsed');
      cy.get('.x-axis-label').should('have.text', 'Time since telemetry start (m:ss)');
      cy.get('[data-testid="power-timeline-toolbar"]').then(($toolbar) => {
        const toolbar = $toolbar[0].getBoundingClientRect();
        const controls = $toolbar.find('select').toArray();
        // Concurrency, highlight and time axis: one full-width row each, none past the edge.
        expect(controls).to.have.length(3);
        const rects = controls.map((control) => control.getBoundingClientRect());
        for (const rect of rects) {
          expect(rect.right).to.be.at.most(toolbar.right + 0.5);
          expect(rect.height).to.be.at.least(44);
        }
        expect(rects[1].top).to.be.greaterThan(rects[0].bottom);
        expect(rects[2].top).to.be.greaterThan(rects[1].bottom);
      });
      cy.get<SVGTextElement>('.y-axis-label').then(($label) => {
        const label = $label[0].getBoundingClientRect();
        const svgRect = $label[0].closest('svg')!.getBoundingClientRect();
        expect(label.left).to.be.at.least(svgRect.left);
        expect(label.top).to.be.at.least(svgRect.top);
        expect(label.bottom).to.be.at.most(svgRect.bottom);
      });
    });

    it('keeps the time axis segments on one row on desktop', () => {
      cy.intercept('POST', `/api/gpu-metrics?runId=${RUN_ID}*`, { body: response }).as('series');
      mountTimeline([measuredPoint('b200', 16, 700)]);
      cy.wait('@series');
      cy.get('[data-testid="power-timeline-axis"] button').then(($buttons) => {
        const tops = $buttons.toArray().map((button) => button.getBoundingClientRect().top);
        expect(tops).to.have.length(3);
        expect(new Set(tops).size).to.equal(1);
      });
    });

    it('names the y axis for the drawn line mode', () => {
      cy.intercept('POST', `/api/gpu-metrics?runId=${RUN_ID}*`, { body: response }).as('series');
      mountTimeline([measuredPoint('b200', 16, 700)]);
      cy.wait('@series');
      cy.get('.y-axis-label').should('have.text', 'Mean power per GPU (W)');
      cy.get('[data-testid="power-timeline-per-gpu"]').click();
      cy.get('.y-axis-label').should('have.text', 'Power per GPU (W)');
    });

    it('replaces the placeholder axes with a loading panel until telemetry arrives', () => {
      cy.viewport(PHONE, 800);
      const held = Promise.withResolvers<void>();
      cy.intercept('POST', `/api/gpu-metrics?runId=${RUN_ID}*`, (request) =>
        held.promise.then(() => request.reply({ body: response })),
      ).as('series');
      mountTimeline([measuredPoint('b200', 16, 700)], { width: '100%' });
      status()
        .should('have.attr', 'data-status', 'loading')
        .and('have.attr', 'role', 'status')
        .and('be.visible')
        .and('contain.text', 'Loading GPU telemetry');
      // No fake 0–100 W scale, gridlines or watermark behind the panel.
      plotSvg().should('have.css', 'visibility', 'hidden');
      cy.then(() => held.resolve());
      cy.wait('@series');
      status().should('not.exist');
      plotSvg().should('have.css', 'visibility', 'visible');
      cy.get('path.power-trace').should('exist');
    });

    it('keeps drawn runs visible while another run is still loading', () => {
      cy.intercept('POST', `/api/gpu-metrics?runId=${RUN_ID}*`, { body: response }).as('first');
      const held = Promise.withResolvers<void>();
      const body = { ...response, series: [series('h100', 16, 500)] };
      cy.intercept('POST', `/api/gpu-metrics?runId=${SECOND_RUN_ID}*`, (request) =>
        held.promise.then(() => request.reply({ body })),
      ).as('second');
      mountTimeline([
        measuredPoint('b200', 16, 700),
        measuredPoint('h100', 16, 500, { run_url: SECOND_RUN_URL }),
      ]);
      cy.wait('@first');
      status().should('have.attr', 'data-status', 'loading').and('contain.text', '1 more run');
      plotSvg().should('have.css', 'visibility', 'visible');
      cy.get('path.power-trace[data-hw="b200"]').should('exist');
      cy.then(() => held.resolve());
      cy.wait('@second');
      status().should('not.exist');
    });

    it('shows a failure panel, not the empty-legend hint, when every run fails', () => {
      cy.intercept('POST', `/api/gpu-metrics?runId=${RUN_ID}*`, {
        statusCode: 502,
        body: { error: 'artifact download failed' },
      }).as('series');
      mountTimeline([measuredPoint('b200', 16, 700)]);
      status().should('have.attr', 'data-status', 'error').and('have.attr', 'role', 'alert');
      plotSvg().should('have.css', 'visibility', 'hidden');
      cy.get('[data-testid="power-timeline-status"] [role="alert"]').should(
        'contain.text',
        'artifact download failed',
      );
    });

    it('explains points without telemetry artifacts in the same panel', () => {
      mountTimeline([measuredPoint('b200', 16, 700, { power_audit: undefined })]);
      status().should('have.attr', 'data-status', 'empty').and('contain.text', 'predate');
      plotSvg().should('have.css', 'visibility', 'hidden');
    });
    it('gives the plot the card width on a phone and names traces in the legend', () => {
      cy.viewport(PHONE, 800);
      cy.intercept('POST', `/api/gpu-metrics?runId=${RUN_ID}*`, {
        body: { ...response, series: [series('b200', 16, 700), series('h100', 16, 500)] },
      }).as('series');
      mountTimeline([measuredPoint('b200', 16, 700), measuredPoint('h100', 16, 500)], {
        width: '100%',
      });
      cy.wait('@series');
      cy.get('[data-testid="chart-legend"] [data-testid="legend-section-heading"]').should(
        'have.text',
        'Traces',
      );
      cy.get('[data-testid="chart-legend"] input[id^="checkbox-power-trace-key:"]').should(
        'have.length',
        2,
      );
      cy.get('[data-testid="chart-legend"] label[for^="checkbox-power-trace-key:"]')
        .contains('B200')
        .should('be.visible');
      cy.get('text.power-trace-label').should('not.exist');
      cy.get('[data-testid="power-timeline-chart-svg"] svg[data-testid="d3-chart-svg"]').then(
        ($svg) => {
          const svgBox = $svg[0].getBoundingClientRect();
          const grid = $svg[0].querySelector('.y-axis')!.getBoundingClientRect();
          const xTicks = [...$svg[0].querySelectorAll('.x-axis .tick text')];
          // Without the label gutter the plot spans all but the y axis and a small end margin.
          expect(svgBox.right - grid.right).to.be.greaterThan(svgBox.width * 0.7);
          expect(xTicks.length).to.be.at.least(3);
          const last = xTicks.at(-1)!.getBoundingClientRect();
          expect(last.right).to.be.at.most(svgBox.right + 0.5);
        },
      );
    });

    for (const overlay of [false, true]) {
      it(`hides only the hardware whose Hide button is clicked${overlay ? ' next to an unofficial run' : ''}`, () => {
        cy.intercept('POST', `/api/gpu-metrics?runId=${RUN_ID}*`, {
          body: { ...response, series: [series('b200', 16, 700), series('h100', 16, 500)] },
        });
        cy.intercept('POST', `/api/gpu-metrics?runId=${OVERLAY_RUN_ID}*`, {
          body: overlayResponse([series('h200', 16, 500)]),
        });
        mountTimeline(
          [measuredPoint('b200', 16, 700), measuredPoint('h100', 16, 500)],
          overlay
            ? {
                overlay: overlayData([
                  measuredPoint('h200', 16, 500, { run_url: OVERLAY_RUN_URL }),
                ]),
                unofficial: overlayRun('h200'),
              }
            : {},
        );
        cy.get('label[for="checkbox-b200"]')
          .siblings('[data-legend-remove]')
          .click({ force: true });
        if (overlay) {
          cy.get('@setUnifiedOverlaySelection').should((stub) => {
            const [official] = (stub as unknown as sinon.SinonStub).lastCall.args as [Set<string>];
            expect([...official]).to.deep.equal(['h100']);
          });
        } else {
          cy.get('@removeHwType').should('have.been.calledOnceWith', 'b200');
        }
      });
    }

    it('enables the shared Reset filter legend action while hardware is filtered out', () => {
      cy.intercept('POST', `/api/gpu-metrics?runId=${RUN_ID}*`, {
        body: { ...response, series: [series('b200', 16, 700), series('h100', 16, 500)] },
      }).as('series');
      mountTimeline([measuredPoint('b200', 16, 700), measuredPoint('h100', 16, 500)], {
        activeHwTypes: ['b200'],
      });
      cy.wait('@series');
      cy.get('[data-testid="chart-legend"]').contains('button', 'Reset filter').click();
      cy.get('@selectAllHwTypes').should('have.been.calledOnce');
    });

    it('restores hidden overlay hardware and the page selection on Reset filter', () => {
      const overlayPoint = measuredPoint('h200', 16, 500, { run_url: OVERLAY_RUN_URL });
      cy.intercept('POST', `/api/gpu-metrics?runId=${RUN_ID}*`, { body: response }).as('official');
      cy.intercept('POST', `/api/gpu-metrics?runId=${OVERLAY_RUN_ID}*`, {
        body: overlayResponse([series('h200', 16, 500)]),
      }).as('overlay');
      mountTimeline([measuredPoint('b200', 16, 700)], {
        overlay: overlayData([overlayPoint]),
        unofficial: { ...overlayRun('h200'), activeOverlayHwTypes: new Set<string>() },
      });
      cy.wait('@official');
      cy.get('[data-testid="chart-legend"]').contains('button', 'Reset filter').click();
      cy.get('@selectAllHwTypes').should('have.been.calledOnce');
      cy.get('@setUnifiedOverlaySelection').should('have.been.calledOnce');
      cy.get('@setUnifiedOverlaySelection').then((stub) => {
        const [official, overlay] = (stub as unknown as sinon.SinonStub).firstCall.args as [
          Set<string>,
          Set<string>,
        ];
        expect([...official]).to.include('b200');
        expect([...overlay]).to.deep.equal(['h200']);
      });
    });

    it('keeps Reset filter in the legend header but disabled when every hardware type is shown', () => {
      cy.intercept('POST', `/api/gpu-metrics?runId=${RUN_ID}*`, { body: response }).as('series');
      mountTimeline([measuredPoint('b200', 16, 700)]);
      cy.wait('@series');
      cy.get('[data-testid="legend-toolbar"] [data-testid="power-timeline-reset-filter"]')
        .should('have.text', 'Reset filter')
        .and('be.disabled');
    });

    it('keeps the end-of-line labels in the gutter on desktop', () => {
      cy.intercept('POST', `/api/gpu-metrics?runId=${RUN_ID}*`, { body: response }).as('series');
      mountTimeline([measuredPoint('b200', 16, 700)]);
      cy.wait('@series');
      cy.get('text.power-trace-label').should('have.length', 1);
      cy.get('[data-testid="legend-section-heading"]').should('not.exist');
    });

    it('lays the PowerX stats out as cards on a phone, below the chart, without clipping', () => {
      cy.viewport(PHONE, 800);
      cy.intercept('POST', `/api/gpu-metrics?runId=${RUN_ID}*`, { body: response }).as('series');
      mountTimeline([measuredPoint('b200', 16, 1237)], { width: '100%', powerx: true });
      cy.wait('@series');
      cy.get('[data-testid="powerx-load-swings-table"]').should('not.exist');
      cy.get('[data-testid="powerx-load-swings-row"]').should('have.length', 1);
      cy.get('[data-testid="powerx-load-swings-unit"] [data-testid="power-basis-pill"]').should(
        'have.attr',
        'data-basis',
        'gpu',
      );
      cy.get('[data-testid="power-timeline-chart-svg"]').then(($chart) => {
        cy.get('[data-testid="powerx-load-swings"]').should(($swings) => {
          expect($swings[0].getBoundingClientRect().top).to.be.greaterThan(
            $chart[0].getBoundingClientRect().bottom,
          );
        });
      });
      for (const card of ['powerx-load-swings-row', 'power-timeline-summary-trace']) {
        cy.get(`[data-testid="${card}"]`).each(($card) => {
          const box = $card[0].getBoundingClientRect();
          for (const value of $card[0].querySelectorAll('dd')) {
            const rect = value.getBoundingClientRect();
            expect(rect.right, value.textContent ?? '').to.be.at.most(box.right + 0.5);
            // One line: values like "1,237 W" must not wrap the unit onto its own line.
            expect(rect.height, value.textContent ?? '').to.be.lessThan(24);
          }
        });
      }
    });

    it('keeps the PowerX stats table on desktop with single-line values', () => {
      cy.intercept('POST', `/api/gpu-metrics?runId=${RUN_ID}*`, { body: response }).as('series');
      mountTimeline([measuredPoint('b200', 16, 1237)], { powerx: true });
      cy.wait('@series');
      cy.get('[data-testid="powerx-load-swings-table"] td').each(($cell) => {
        expect($cell.css('white-space')).to.equal('nowrap');
      });
    });

    it('scales the y axis and the load swings to kW per NVL72 rack from the legend switch', () => {
      cy.intercept('POST', `/api/gpu-metrics?runId=${RUN_ID}*`, { body: response }).as('series');
      mountTimeline([measuredPoint('b200', 16, 1237)], { powerx: true });
      cy.wait('@series');
      cy.get('[data-testid="powerx-load-swings-table"]').should('contain.text', ' W');
      cy.get('[data-testid="power-timeline-rack"]').click();
      cy.get('[data-testid="power-timeline-rack"]').should('have.attr', 'aria-checked', 'true');
      cy.get('[data-testid="power-timeline-chart-svg"]').should(
        'contain.text',
        'Power per GPU × 72 (kW)',
      );
      cy.get('[data-testid="powerx-load-swings-table"]').should('contain.text', ' kW');
      cy.get('[data-testid="powerx-load-swings"]').should('contain.text', 'kW per NVL72 rack');
    });
  });
});
