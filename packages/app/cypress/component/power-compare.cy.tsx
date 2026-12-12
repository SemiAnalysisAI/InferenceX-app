import { PathnameContext } from 'next/dist/shared/lib/hooks-client-context.shared-runtime';

import ScatterGraph from '@/components/inference/ui/ScatterGraph';
import type { InferenceData } from '@/components/inference/types';
import type { PowerXRole } from '@/components/inference/powerx/powerx-role';
import { PowerXSurfaceProvider } from '@/components/inference/ui/powerx-surface-provider';
import { expandPowerCompareSeries } from '@/components/inference/utils/power-compare';
import { Precision } from '@/lib/catalog/data-mappings';
import { overlayRunColor } from '@/lib/charts/overlay-run-style';
import {
  SYSTEM_POWER_MODEL_REVISION,
  SYSTEM_POWER_MODEL_SOURCE_URL,
} from '@/lib/power/system-power-categories';

import {
  createMockChartDefinition,
  createMockHardwareConfig,
  createMockInferenceData,
} from '../support/mock-data';
import { clickScatterPoint } from '../support/scatter-points';
import { mountWithProviders } from '../support/test-utils';

const OVERLAY_RUN_ID = 31415926535;
const OVERLAY_RUN_URL = `https://github.com/SemiAnalysisAI/InferenceX/actions/runs/${OVERLAY_RUN_ID}`;
const hwConfig = createMockHardwareConfig();
const chartDefinition = createMockChartDefinition({
  chartType: 'interactivity',
  y_measuredAvgPower: 'measuredAvgPower.y',
  y_measuredAvgPower_roofline: 'lower_right',
});

const metric = (y: number) => ({ y, roof: false });

function measuredCurve(hwKey: string, run_url?: string): InferenceData[] {
  return [
    [8, 700, 840, 500],
    [16, 600, 820, 450],
    [32, 500, 800, 400],
  ].map(([x, measured, prefill, decode]) =>
    createMockInferenceData({
      hwKey,
      x,
      conc: x,
      y: measured,
      precision: Precision.FP4,
      run_url,
      disagg: true,
      measuredAvgPower: metric(measured),
      measuredPrefillAvgPower: metric(prefill),
      measuredDecodeAvgPower: metric(decode),
    }),
  );
}

function mountCompare(
  data: InferenceData[],
  overlay: InferenceData[],
  {
    locale = 'en',
    width = 1000,
    powerRole,
  }: { locale?: 'en' | 'zh'; width?: number; powerRole?: PowerXRole } = {},
) {
  const graph = (
    <PathnameContext.Provider value={locale === 'zh' ? '/zh/infx/inference' : '/infx/inference'}>
      <div style={{ width, height: 640 }}>
        <ScatterGraph
          chartId="power-compare-test"
          modelLabel="DeepSeek V4 Pro"
          data={data}
          xLabel="Interactivity (tok/s/user)"
          yLabel="Measured Power per Chip (W)"
          chartDefinition={chartDefinition}
          overlayData={{
            data: overlay,
            hardwareConfig: hwConfig,
            label: 'powerx-compare',
            runUrl: OVERLAY_RUN_URL,
          }}
        />
      </div>
    </PathnameContext.Provider>
  );
  mountWithProviders(
    // The GPU role only applies on the PowerX surface.
    powerRole ? <PowerXSurfaceProvider>{graph}</PowerXSurfaceProvider> : graph,
    {
      inference: {
        selectedYAxisMetric: 'y_measuredAvgPower',
        hardwareConfig: hwConfig,
        activeHwTypes: new Set(['b200', 'h100']),
        hwTypesWithData: new Set(['b200', 'h100']),
        selectedPrecisions: [Precision.FP4],
        hideNonOptimal: false,
        showLineLabels: powerRole !== undefined,
        ...(powerRole && { powerRole }),
      },
      unofficial: {
        isUnofficialRun: true,
        activeOverlayHwTypes: new Set(['h100']),
        allOverlayHwTypes: new Set(['h100']),
        runIndexByUrl: { [OVERLAY_RUN_URL]: 0, [String(OVERLAY_RUN_ID)]: 0 },
        unofficialRunInfos: [
          {
            id: OVERLAY_RUN_ID,
            name: 'powerx-compare',
            branch: 'powerx-compare',
            sha: 'abc000',
            createdAt: '2026-09-01T00:00:00Z',
            url: OVERLAY_RUN_URL,
            conclusion: 'success',
            status: 'completed',
            isNonMainBranch: true,
          },
        ],
      },
    },
  );
}

const svg = '#power-compare-test svg';
const legend = '#power-compare-test [data-testid="chart-legend"]';

describe('ScatterGraph power comparison series', () => {
  beforeEach(() => {
    cy.on('uncaught:exception', (error) => {
      if (error.message.includes('ResizeObserver loop')) return false;
    });
  });

  it('draws role siblings for ?unofficialrun= overlays in the run colour with the role dash', () => {
    const official = expandPowerCompareSeries(measuredCurve('b200'), 'y_measuredAvgPower', 'roles');
    const overlay = expandPowerCompareSeries(
      measuredCurve('h100', OVERLAY_RUN_URL),
      'y_measuredAvgPower',
      'roles',
    );
    mountCompare(official, overlay);

    cy.get(`${svg} .roofline-path[data-power-variant="prefill"]`).should(
      'have.attr',
      'stroke-dasharray',
      '7 3',
    );
    cy.get(`${svg} .unofficial-overlay-pt`).should('have.length', 9);
    cy.get(`${svg} .overlay-roofline-path[data-power-variant="decode"]`)
      .should('have.length', 1)
      .and('have.attr', 'stroke', overlayRunColor(0))
      .and('have.attr', 'stroke-dasharray', '2 3');
    cy.get(`${svg} .overlay-roofline-path:not([data-power-variant])`).should('have.length', 1);
    cy.get(legend).within(() => {
      cy.contains('All GPUs').should('exist');
      cy.contains('Prefill GPUs').should('exist');
      cy.contains('Decode GPUs').click();
    });
    cy.get(`${svg} .overlay-roofline-path[data-power-variant="decode"]`).should(
      'have.css',
      'opacity',
      '0',
    );
    cy.get(`${svg} .unofficial-overlay-pt`).then(($points) => {
      const hidden = [...$points].filter((point) => getComputedStyle(point).opacity === '0');
      expect(hidden).to.have.length(3);
    });
  });

  it('keeps the base series lit when its legend row is hovered', () => {
    const official = expandPowerCompareSeries(measuredCurve('b200'), 'y_measuredAvgPower', 'roles');
    const overlay = expandPowerCompareSeries(
      measuredCurve('h100', OVERLAY_RUN_URL),
      'y_measuredAvgPower',
      'roles',
    );
    mountCompare(official, overlay);

    cy.get(`${svg} .roofline-path[data-power-variant="prefill"]`).should('exist');
    cy.get(legend).contains('label', 'All GPUs').trigger('mouseover');
    cy.get(`${svg} .roofline-path[data-power-variant="prefill"]`).should(
      'have.css',
      'opacity',
      '0.15',
    );
    cy.get(`${svg} .roofline-path:not([data-power-variant])`).should('have.css', 'opacity', '1');
    cy.get(legend).contains('label', 'All GPUs').trigger('mouseout');
    cy.get(`${svg} .roofline-path[data-power-variant="prefill"]`).should(
      'have.css',
      'opacity',
      '1',
    );
  });

  it('names each chip once, on its prefill line, under the PowerX Prefill vs decode role', () => {
    const official = expandPowerCompareSeries(measuredCurve('b200'), 'y_measuredAvgPower', 'roles');
    const overlay = expandPowerCompareSeries(
      measuredCurve('h100', OVERLAY_RUN_URL),
      'y_measuredAvgPower',
      'roles',
    );
    mountCompare(official, overlay, { powerRole: 'split' });

    cy.get(`${svg} .roofline-path[data-power-variant="decode"]`).should('have.css', 'opacity', '1');
    cy.get(`${svg} .line-label[data-visible="1"]`).should(($pills) => {
      const lines = [...$pills].map((pill) => `${pill.dataset.hwKey}:${pill.dataset.powerVariant}`);
      expect(lines.toSorted()).to.deep.equal(['b200:prefill', 'h100:prefill']);
    });
    cy.get(`${svg} .line-label[data-line-key^="overlay-"] .ll-bg`).should(
      'have.attr',
      'fill',
      overlayRunColor(0),
    );
  });
});

describe('Modeled power source links', () => {
  for (const width of [1280, 390]) {
    const overlay = width === 390;
    const modeledCurve = (hwKey: string, runUrl?: string) =>
      measuredCurve(hwKey, runUrl).map((point) =>
        createMockInferenceData({
          ...point,
          disagg: false,
          modeledSystemPower: {
            status: 'supported',
            unit: 'chassis',
            hardware: hwKey,
            modelRevision: SYSTEM_POWER_MODEL_REVISION,
            operatingState: { workload: 'fixed-seq-len', scaleOut: false },
            gpuCount: 8,
            chassisCount: 1,
            modeledGpuCount: 8,
            measuredGpuWattsPerGpu: 600,
            itWatts: 6400,
            itWattsPerGpu: 800,
            facilityWatts: 8320,
            deploymentItWatts: 6400,
            deploymentFacilityWatts: 8320,
            deploymentBreakdownWatts: {
              gpu: 4800,
              measuredCpu: 0,
              cpu: 375,
              memory: 150,
              nic: 250,
              nvswitch: 125,
              storage: 60,
              other: 40,
              fans: 200,
              psuLoss: 200,
              network: 200,
              facility: 1920,
            },
            pue: 1.3,
            topologyBasis: 'single-node',
            chassisBasis: 'full',
            telemetryBasis: 'validated-v2',
            cpuBasis: 'modeled',
            measuredCpuSocketWatts: null,
            idle: null,
          },
        }),
      );

    it(`links to the pinned power model from a en ${overlay ? 'mobile overlay' : 'desktop official'} tooltip`, () => {
      cy.viewport(width, 720);
      mountCompare(modeledCurve('b200'), modeledCurve('h100', OVERLAY_RUN_URL), {
        locale: 'en',
        width: Math.min(1000, width - 32),
      });
      if (overlay) {
        cy.get(`${svg} .unofficial-overlay-pt`).eq(1).click({ force: true });
      } else {
        cy.scatterPoints('#power-compare-test')
          .should((points) => expect(points).to.have.length.at.least(2))
          .then((points) => clickScatterPoint(points[1]));
      }
      cy.get('[data-testid="point-details-panel"]').within(() => {
        if (overlay) cy.contains('powerx-compare').should('exist');
        cy.get('[data-testid="tooltip-power-details"] > summary').click();
        cy.get('[data-testid="tooltip-modeled-system-power"]').within(() => {
          cy.get(`a[href="${SYSTEM_POWER_MODEL_SOURCE_URL}"]`)
            .should('have.attr', 'target', '_blank')
            .and('have.attr', 'rel', 'noopener noreferrer')
            .then(($link) => {
              $link[0].scrollIntoView({ block: 'center' });
            })
            .should('be.visible')
            .then(($link) => {
              const bounds = $link[0].getBoundingClientRect();
              expect(bounds.left).to.be.at.least(0);
              expect(bounds.right).to.be.at.most(width);
              const shell = $link.closest('[data-testid="point-details-panel"]')[0];
              const frame = shell.getBoundingClientRect();
              expect(bounds.top).to.be.at.least(frame.top);
              expect(bounds.bottom).to.be.at.most(frame.bottom);
            });
        });
      });
    });
  }
});
