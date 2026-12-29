// @test-environment jsdom

import { describe, expect, it, vi, mock } from 'bun:test';

import type { BenchmarkRow } from '@/lib/api/api';
import { Model } from '@/lib/catalog/data-mappings';
import { buildOverviewModelSummary } from '@/lib/overview/overview-data';
import { render } from '@/test/dom';

mock.module('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }));
mock.module('@/lib/analytics/analytics', () => ({ track: vi.fn() }));

import { DesktopOverviewMatrix, overviewFormatters } from './overview-scorecard';
import { OVERVIEW_STRINGS } from './overview-strings';

/** Two measured points around 100 tok/s/user, so the cell is an estimate. */
const estimatedRows = (model: string) =>
  [
    [140, 20, 4000],
    [90, 30, 7000],
  ].map(([interactivity, latency, throughput], index) => ({
    id: index + 1,
    model,
    hardware: 'b200',
    framework: 'sglang',
    precision: 'fp4',
    spec_method: 'none',
    disagg: true,
    is_multinode: true,
    num_prefill_gpu: 16,
    num_decode_gpu: 8,
    benchmark_type: 'agentic_traces',
    isl: null,
    osl: null,
    conc: index + 1,
    offload_mode: 'on',
    metrics: { p90_itl: 1 / interactivity, p90_ttlt: latency, tput_per_gpu: throughput },
    date: '2026-12-28',
    run_url: null,
  })) as unknown as BenchmarkRow[];

describe('the tooltip of an estimated cell', () => {
  it.each(['en', 'zh'] as const)('names the layouts only when they are public (%s)', (locale) => {
    const strings = OVERVIEW_STRINGS[locale];
    const html = (model: Model, dbKey: string) => {
      const { container, unmount } = render(
        <DesktopOverviewMatrix
          models={[buildOverviewModelSummary(model, estimatedRows(dbKey))]}
          locale={locale}
          formatters={overviewFormatters(locale)}
          strings={strings}
          comparisonMode="hardware"
          referenceHardware="b200"
        />,
      );
      const markup = container.innerHTML;
      unmount();
      return markup;
    };
    expect(html(Model.GLM_5_2, 'glm5.2')).toContain(strings.estimatedTooltip(['16P+8D']));
    const hidden = html(Model.MiniMax_M4, 'minimaxm4');
    expect(hidden).toContain(strings.estimatedTooltip([]));
    expect(hidden).not.toMatch(/16P|8D/u);
  });
});
