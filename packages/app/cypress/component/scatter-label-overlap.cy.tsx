import ScatterGraph from '@/components/inference/ui/ScatterGraph';
import { Precision } from '@/lib/catalog/data-mappings';

import {
  createMockChartDefinition,
  createMockHardwareConfig,
  createMockInferenceData,
} from '../support/mock-data';
import { mountWithProviders } from '../support/test-utils';

const hwConfig = createMockHardwareConfig();

const CHART_ID = 'test-scatter-label-overlap';

interface Box {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

function overlap(a: Box, b: Box): { x: number; y: number } {
  return {
    x: Math.min(a.right, b.right) - Math.max(a.left, b.left),
    y: Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top),
  };
}

const TOLERANCE_PX = 1;

function curve(hwKey: string, ys: number[]) {
  return ys.map((y, i) =>
    createMockInferenceData({
      hwKey,
      x: 2 ** (i + 3),
      y,
      conc: 2 ** (i + 3),
      precision: Precision.FP4,
      disagg: true,
      dp_attention: true,
      prefill_tp: 8,
      prefill_ep: 8,
      prefill_dp_attention: true,
      prefill_num_workers: 2,
      decode_tp: 16,
      decode_ep: 16,
      decode_dp_attention: true,
      decode_num_workers: 1,
    }),
  );
}

const CURVES = {
  h100: [240, 232, 210, 180, 150, 118],
  b200_trt: [330, 315, 288, 250, 205, 160],
};

function mountChart(useAdvancedLabels: boolean, curves: Record<string, number[]> = CURVES) {
  const hwTypes = new Set(Object.keys(curves));
  mountWithProviders(
    <div style={{ width: 900, height: 600 }}>
      <ScatterGraph
        chartId={CHART_ID}
        modelLabel="DeepSeek R1"
        data={Object.entries(curves).flatMap(([hwKey, ys]) => curve(hwKey, ys))}
        xLabel="Concurrency"
        yLabel="Throughput / Chip (tok/s)"
        chartDefinition={createMockChartDefinition({
          chartType: 'interactivity',
          y_tpPerGpu_roofline: 'upper_left',
        })}
      />
    </div>,
    {
      inference: {
        hardwareConfig: hwConfig,
        activeHwTypes: hwTypes,
        hwTypesWithData: hwTypes,
        selectedPrecisions: [Precision.FP4],
        showLineLabels: true,
        showPointLabels: true,
        useAdvancedLabels,
      },
      unofficial: {},
    },
  );
}

function expectNoPillOverlap() {
  cy.get(`#${CHART_ID} svg .ll-bg`).should('exist');

  cy.get(`#${CHART_ID} svg`).then(($svg) => {
    const svg = $svg[0];

    const pills = [...svg.querySelectorAll<SVGGElement>('.line-label, .parallelism-label')]
      .filter((group) => group.style.opacity !== '0')
      .map((group) => ({
        label: group.textContent ?? '',
        box: (group.querySelector('.ll-bg, .pl-bg') as SVGRectElement).getBoundingClientRect(),
      }));

    const points = [...svg.querySelectorAll<SVGTextElement>('.point-label')]
      .filter((text) => {
        const group = text.closest<SVGGElement>('.dot-group');
        return text.style.opacity !== '0' && group?.style.opacity !== '0';
      })
      .map((text) => ({ label: text.textContent ?? '', box: text.getBoundingClientRect() }));

    expect(pills.length, 'visible run-name pills').to.be.greaterThan(0);
    expect(points.length, 'visible point labels').to.be.greaterThan(3);

    const collisions: string[] = [];
    for (const pill of pills) {
      for (const point of points) {
        const { x, y } = overlap(pill.box, point.box);
        if (x > TOLERANCE_PX && y > TOLERANCE_PX) {
          collisions.push(
            `"${point.label}" overlaps pill "${pill.label}" by ${x.toFixed(1)}x${y.toFixed(1)}px`,
          );
        }
      }
    }

    expect(collisions, collisions.join('; ')).to.have.length(0);
  });
}

/** Small boxes along a notice's arrow, on screen. */
function arrowBoxes(path: SVGPathElement): Box[] {
  const toScreen = path.getScreenCTM()!;
  return Array.from({ length: 41 }, (_, i) => {
    const { x, y } = path
      .getPointAtLength((path.getTotalLength() * i) / 40)
      .matrixTransform(toScreen);
    return { left: x - 1, right: x + 1, top: y - 1, bottom: y + 1 };
  });
}

describe('Scatter label overlap', () => {
  it('draws both label kinds (guards the overlap assertions below)', () => {
    mountChart(false);
    cy.get(`#${CHART_ID} svg .line-label`).should('have.length.greaterThan', 0);
    cy.get(`#${CHART_ID} svg .point-label`).should('have.length.greaterThan', 3);
  });

  it('keeps point labels clear of the run-name pills', () => {
    mountChart(false);
    expectNoPillOverlap();
  });

  it('keeps the wider parallelism labels clear of the run-name pills', () => {
    mountChart(true);
    expectNoPillOverlap();
  });

  for (const [selector, ys] of [
    ['.known-issue-arrow', [325, 300, 262, 214, 171, 140]],
    ['.better-corner-chip rect', [60, 100, 140, 180, 214, 240]],
  ] as const) {
    it(`keeps the run-name pill of a preview off ${selector}`, () => {
      mountChart(false, { tpuv7_sglang: [...ys] });
      cy.get(`#${CHART_ID} svg .line-label .ll-bg`)
        .should('have.length', 1)
        .then(($pill) => {
          const pill = $pill[0].getBoundingClientRect();
          const nodes = [...$pill[0].closest('svg')!.querySelectorAll(selector)];
          const boxes = nodes.flatMap((node) =>
            node instanceof SVGPathElement ? arrowBoxes(node) : [node.getBoundingClientRect()],
          );
          expect(boxes, selector).to.have.length.greaterThan(0);
          const covered = boxes.filter((box) => {
            const { x, y } = overlap(pill, box);
            return x > 0 && y > 0;
          });
          expect(covered, 'covered by the pill').to.deep.equal([]);
        });
    });
  }
});
