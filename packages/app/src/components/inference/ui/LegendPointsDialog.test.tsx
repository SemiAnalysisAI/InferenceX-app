// @test-environment jsdom
import { describe, expect, it } from 'bun:test';

import { $$, click, get, render } from '@/test/dom';
import { createMockInferenceData } from '@/test/mock-providers';
import { buildLegendPointsRows } from '@/components/inference/utils/legend-points-table';

import LegendPointsDialog from './LegendPointsDialog';

const rows = buildLegendPointsRows(
  [
    createMockInferenceData({ conc: 16, x: 490.196, y: 61_407_950, actualDate: '2026-12-23' }),
    createMockInferenceData({ conc: 24, x: 396.825, y: 98_321_000, actualDate: '2026-12-23' }),
  ],
  false,
);

const props = {
  open: true,
  onOpenChange: () => {},
  title: 'B200',
  subtitle: 'DeepSeek V4.1 Flash 552B',
  accentColor: '#212327',
  rows,
  isOverlay: false,
};

const cells = (column: string) => $$(`[data-column="${column}"]`).map((el) => el.textContent);

describe('Inference results by series', () => {
  it('shows and sorts the plotted metric without duplicating the active latency field', () => {
    render(
      <LegendPointsDialog
        {...props}
        axes={{
          xField: 'p90_intvty',
          xLabel: 'P90 Interactivity (tok/s/user)',
          yMetric: 'y_tokensPerDollarH',
          yLabel: 'Total Tokens per $1 TCO (tok/$)',
        }}
      />,
    );
    expect(get('[role="dialog"]').textContent).toContain('Test date · 2026-12-23');
    expect($$('[data-metric="precision"],[data-column="precision"]')).toHaveLength(0);
    expect($$('[data-column="p90Intvty"]')).toHaveLength(0);
    expect(cells('plotX')).toEqual(['490.196', '396.825']);
    expect(cells('plotY')).toEqual(['61.408M', '98.321M']);
    const sort = $$('[role="columnheader"] button').find((el) =>
      el.textContent?.includes('tok/$'),
    )!;
    click(sort);
    expect(sort.closest('[role="columnheader"]')?.getAttribute('aria-sort')).toBe('ascending');
    click(sort);
    expect(sort.closest('[role="columnheader"]')?.getAttribute('aria-sort')).toBe('descending');
    expect(cells('plotY')).toEqual(['98.321M', '61.408M']);
    expect(cells('plotX')).toEqual(['396.825', '490.196']);
  });

  it('keeps each precision with its measurements and trace when sorted', () => {
    render(
      <LegendPointsDialog
        {...props}
        rows={[
          { ...rows[0], precision: 'fp8', href: '/infx/inference/agentic/10' },
          { ...rows[1], precision: 'fp4', href: '/infx/inference/agentic/11' },
        ]}
        axes={{
          xField: 'p90_intvty',
          xLabel: 'P90 Interactivity (tok/s/user)',
          yMetric: 'y_tokensPerDollarH',
          yLabel: 'Total Tokens per $1 TCO (tok/$)',
        }}
      />,
    );
    expect(
      $$('[data-metric]')
        .slice(0, 4)
        .map((el) => el.dataset.metric),
    ).toEqual(['conc', 'plotX', 'plotY', 'precision']);
    expect(cells('precision')).toEqual(['FP8', 'FP4']);
    const sort = get('[data-metric="precision"] button');
    click(sort);
    expect(cells('precision')).toEqual(['FP4', 'FP8']);
    expect(cells('plotY')).toEqual(['98.321M', '61.408M']);
    const links = $$('[data-testid="legend-points-row"] a');
    expect(links[0].getAttribute('href')).toBe('/infx/inference/agentic/11');
    expect(links[0].getAttribute('aria-label')).toContain('Precision FP4');
    expect(links[1].getAttribute('aria-label')).toContain('Precision FP8');
    click(sort);
    expect(cells('precision')).toEqual(['FP8', 'FP4']);
  });

  it('keeps different test dates with their own runs and avoids duplicate throughput columns', () => {
    render(
      <LegendPointsDialog
        {...props}
        rows={[rows[0], { ...rows[1], testDate: '2026-12-21' }]}
        axes={{
          xField: 'p90_ttft',
          xLabel: 'P90 TTFT (s)',
          yMetric: 'y_tpPerGpu',
          yLabel: 'Token Throughput per Chip (tok/s/chip)',
        }}
      />,
    );
    expect($$('[data-column="testDate"]').map((el) => el.textContent)).toEqual([
      '2026-12-23',
      '2026-12-21',
    ]);
    expect($$('[data-column="tputPerGpu"],[data-column="p90Ttft"]')).toHaveLength(0);
    expect($$('[data-column="p90Intvty"]')).toHaveLength(2);
  });
});
