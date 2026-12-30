// @test-environment jsdom
import { afterEach, describe, expect, it, mock } from 'bun:test';
import { act } from 'react';

const timeline = { dates: ['2026-01-01', '2026-02-01', '2026-03-01'], configs: [] };
const rows: unknown[] = [];

mock.module('@/components/inference/InferenceContext', () => ({
  useInferenceFilters: () => ({
    selectedModel: 'DeepSeek-R1-0528',
    selectedScenario: '1k/1k',
    selectedPrecisions: ['fp8'],
    activeHwTypes: new Set<string>(),
  }),
  useInferenceDisplay: () => ({
    selectedE2eXAxisMetric: null,
    selectedXAxisMetric: 'x',
    selectedYAxisMetric: 'y',
  }),
}));
mock.module('@/components/inference/ui/ScatterGraph', () => ({ default: () => <svg /> }));
mock.module('@/hooks/api/use-benchmark-history', () => ({
  useBenchmarkHistory: () => ({ data: rows, isLoading: false, isError: false, refetch: () => {} }),
}));
mock.module('@/providers/GlobalFilterContext', () => ({
  useGlobalFilterSelection: () => ({ selectedDrafter: null }),
}));
mock.module('@/lib/i18n/use-locale', () => ({ useLocale: () => 'en' }));
mock.module('../buildReplayTimeline', () => ({
  buildReplayTimeline: () => timeline,
  computeFullRunDomain: () => ({ x: [0, 1], y: [0, 1] }),
}));
mock.module('../replayFrameData', () => ({
  buildFrameData: () => [],
  dateAtFraction: (_timeline: unknown, fraction: number) => String(fraction),
  shouldCommitFraction: (prev: number, next: number) => prev !== next,
  spanMs: () => 2000,
}));

interface ExportCall {
  signal: AbortSignal;
  renderFrame: (fraction: number) => Promise<void>;
  reject: (error: Error) => void;
}
const exports: ExportCall[] = [];
mock.module('../exportMp4', () => ({
  isMp4ExportError: () => false,
  // An export that has not finished yet, as while frames are being captured.
  exportReplayMp4: (options: Omit<ExportCall, 'reject'>) => {
    const { promise, reject } = Promise.withResolvers<void>();
    exports.push({ ...options, reject });
    return promise;
  },
}));
(globalThis as Record<string, unknown>).VideoEncoder = class {
  close() {}
};

// The mocks must be registered before the panel module loads, so it is imported after them.
const { default: ReplayPanel } = await import('../ReplayPanel');
const { eventually, get, render } = await import('@/test/dom');

const controls = () => [
  get<HTMLButtonElement>('[data-testid="replay-play-pause"]'),
  get<HTMLButtonElement>('[data-testid="replay-reset"]'),
  get<HTMLInputElement>('[data-testid="replay-scrubber"]'),
  get<HTMLButtonElement>('[data-testid="replay-speed-select"]'),
  get<HTMLButtonElement>('[data-testid="replay-fixed-axes"]'),
];

const panel = () => (
  <ReplayPanel
    parentChartId="chart"
    chartDefinition={{ chartType: 'interactivity' } as never}
    yLabel="y"
    xLabel="x"
  />
);

afterEach(() => {
  exports.length = 0;
});

describe('ReplayPanel MP4 export', () => {
  it('aborts a running export when the panel closes', async () => {
    const view = render(panel());
    act(() => get<HTMLButtonElement>('[data-testid="replay-export-mp4"]').click());
    await eventually(() => expect(exports).toHaveLength(1));
    view.unmount();
    expect(exports[0].signal.aborted).toBe(true);
  });

  it('stops the earlier export before a reopened panel starts another', async () => {
    render(panel());
    act(() => get<HTMLButtonElement>('[data-testid="replay-export-mp4"]').click());
    await eventually(() => expect(exports).toHaveLength(1));
    render(panel());
    act(() => get<HTMLButtonElement>('[data-testid="replay-export-mp4"]').click());
    await eventually(() => expect(exports).toHaveLength(2));
    expect(exports[0].signal.aborted).toBe(true);
    expect(exports[1].signal.aborted).toBe(false);
  });

  it('disables playback controls during an export so frames keep their fraction', async () => {
    render(panel());
    act(() => get<HTMLButtonElement>('[data-testid="replay-export-mp4"]').click());
    await eventually(() => expect(exports).toHaveLength(1));
    expect(controls().map((control) => control.disabled)).toEqual([true, true, true, true, true]);
  });

  it('enables the controls again once a cancelled export settles', async () => {
    render(panel());
    expect(controls().map((control) => control.disabled)).toEqual([
      false,
      false,
      false,
      false,
      false,
    ]);
    act(() => get<HTMLButtonElement>('[data-testid="replay-export-mp4"]').click());
    await eventually(() => expect(exports).toHaveLength(1));
    act(() => get<HTMLButtonElement>('[data-testid="replay-export-cancel"]').click());
    const abort = new Error('Export cancelled');
    abort.name = 'AbortError';
    act(() => exports[0].reject(abort));
    await eventually(() =>
      expect(controls().map((control) => control.disabled)).toEqual([
        false,
        false,
        false,
        false,
        false,
      ]),
    );
    expect(get<HTMLButtonElement>('[data-testid="replay-export-mp4"]').disabled).toBe(false);
  });
});
