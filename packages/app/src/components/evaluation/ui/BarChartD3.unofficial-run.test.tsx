// @test-environment jsdom
import { DISPLAY_MODEL_TO_DB, scenarioToIslOsl } from '@semianalysisai/inferencex-constants';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import * as NextNavigation from 'next/navigation';
import { expect, it, mock } from 'bun:test';

import { compactEvalRows } from '@/components/evaluation/compact-rows';
import type { EvalRow } from '@/lib/api/api';
import { compactAvailability } from '@/lib/benchmarks/compact-availability';
import { Model, Precision, Scenario } from '@/lib/catalog/data-mappings';
import { refreshUrlParams } from '@/lib/routing/url-state';
import { $$, click, eventually, intercept, render } from '@/test/dom';

const actualNavigation = { ...NextNavigation };
mock.module('next/navigation', () => ({
  ...actualNavigation,
  usePathname: () => '/infx/evaluation',
  useRouter: () => ({ push() {}, replace() {}, prefetch() {} }),
}));
const actualMargins = { ...(await import('@/lib/d3-chart/dynamic-margins')) };
mock.module('@/lib/d3-chart/dynamic-margins', () => ({
  ...actualMargins,
  computeLeftMargin: () => 100,
  measureTextWidth: (text: string) => text.length * 6,
}));
let bars: string[] = [];
const actualChart = { ...(await import('@/lib/d3-chart/D3Chart')) };
mock.module('@/lib/d3-chart/D3Chart', () => ({
  ...actualChart,
  D3Chart: ({ data, legendElement }: { data: { hwKey: string }[]; legendElement: unknown }) => {
    bars = data.map(({ hwKey }) => hwKey.split('_')[0]);
    return legendElement;
  },
}));
const { EvaluationProvider } = await import('@/components/evaluation/EvaluationContext');
const { GlobalFilterProvider } = await import('@/providers/GlobalFilterContext');
const { UnofficialRunProvider } = await import('@/providers/unofficial-run-provider');
const { default: BarChartD3 } = await import('./BarChartD3');

const date = '2026-03-01';
const model = DISPLAY_MODEL_TO_DB[Model.DeepSeek_R1]![0];
const runUrl = 'https://github.com/SemiAnalysisAI/InferenceX/actions/runs/123';
const chips = ['b200', 'h200', 'h100'];
const base = { model, precision: 'fp8', framework: 'sglang', spec_method: 'none', disagg: false };
const evaluation = (id: number, hardware: string, run_url: string | null) =>
  ({
    ...base,
    id,
    config_id: id,
    hardware,
    decode_tp: 8,
    decode_ep: 1,
    num_prefill_gpu: 8,
    num_decode_gpu: 8,
    task: 'gsm8k',
    date,
    conc: 128,
    metrics: { em_strict: 0.9, em_strict_se: 0.01 },
    timestamp: `${date}T00:00:00Z`,
    run_url,
  }) as unknown as EvalRow;

it('hides a chip with × while an unofficial run is loaded', async () => {
  intercept('GET', '/api/v1/availability/compact*', {
    body: compactAvailability(
      chips.map((hardware) => ({
        ...base,
        ...scenarioToIslOsl(Scenario.EightK_OneK)!,
        hardware,
        date,
        benchmark_type: 'fixed',
      })) as never,
    ),
  });
  intercept('GET', '/api/v1/evaluations/compact*', {
    body: compactEvalRows(chips.map((chip, i) => evaluation(i + 1, chip, null))),
  });
  intercept('GET', '/api/v1/workflow-info*', {
    body: { runs: [], changelogs: [], configs: [], runConfigs: [] },
  });
  intercept('GET', '/api/unofficial-run*', {
    body: {
      runInfos: [
        {
          id: 123,
          name: 'run',
          branch: 'my-branch',
          sha: 'a',
          createdAt: date,
          url: runUrl,
          conclusion: 'success',
          status: 'completed',
          isNonMainBranch: true,
        },
      ],
      benchmarks: [],
      evaluations: [evaluation(50, 'b200', runUrl)],
    },
  });
  window.history.replaceState(null, '', '/infx/evaluation?unofficialruns=123');
  refreshUrlParams();
  render(
    <QueryClientProvider client={new QueryClient()}>
      <UnofficialRunProvider showBanner={false}>
        <GlobalFilterProvider
          initialModel={Model.DeepSeek_R1}
          initialScenario={Scenario.EightK_OneK}
          initialPrecisions={[Precision.FP8]}
        >
          <EvaluationProvider>
            <BarChartD3 />
          </EvaluationProvider>
        </GlobalFilterProvider>
      </UnofficialRunProvider>
    </QueryClientProvider>,
  );
  await eventually(() => {
    expect(document.body.textContent).toContain('my-branch');
    expect(bars).toHaveLength(3);
  });

  const hide = $$('[data-legend-remove]');
  expect(hide).toHaveLength(3);
  click(hide[0]);
  await eventually(() => expect(bars).toHaveLength(2));
});
