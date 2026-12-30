// @test-environment jsdom
import { act, memo, useEffect, useState } from 'react';
import { createRoot, hydrateRoot, type Root } from 'react-dom/client';
import { renderToString } from 'react-dom/server';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi, mock } from 'bun:test';

import type { AvailabilityRow } from '@/lib/api/api';
import { type AvailabilityIndex, indexAvailability } from '@/lib/benchmarks/availability-index';
import { compactAvailability } from '@/lib/benchmarks/compact-availability';
import { Model, Precision, Scenario } from '@/lib/catalog/data-mappings';
import { useFeatureGatedModel } from '@/lib/testing/feature-gated-model';
import { loadVideoPowerX } from '@/lib/power/use-video-powerx-module';
import fixture from '../../cypress/fixtures/api/video-history.json';
import type { VideoHistoryPage } from '@/components/video-benchmark/history';
import type { VideoPoint } from '@/components/video-benchmark/metrics';
import { videoPoints } from '@/components/video-benchmark/points';
import { refreshUrlParams } from '@/lib/routing/url-state';

const indexRows = (rows: readonly object[]) =>
  indexAvailability(compactAvailability(rows as AvailabilityRow[]));

const mocks = {
  featureGateUnlocked: false,
  featureGateHydratesUnlocked: false,
  availability: {
    data: undefined as AvailabilityIndex | undefined,
    error: null as Error | null,
    isError: false,
    isPending: false,
    isSuccess: true,
    refetch: vi.fn(),
  },
  workflow: {
    data: undefined as
      | {
          runs: Record<string, unknown>[];
          changelogs: Record<string, unknown>[];
          configs: unknown[];
          runConfigs: unknown[];
        }
      | undefined,
    isLoading: false,
    error: null as Error | null,
  },
  unofficialAvailable: [] as { model: string; sequence: string; precision: string }[],
  getUrlParam: vi.fn<(key: string) => string | undefined>(() => undefined),
  setUrlParams: vi.fn(),
  setNavigationModel: vi.fn(),
  workflowDates: vi.fn(),
  pathname: null as string | null,
  videoHistory: undefined as VideoPoint[] | undefined,
  videoHistoryEnabled: vi.fn<(enabled: boolean) => void>(),
  /** Mount `VideoPowerXOffers`, as PowerX's page does. */
  powerXPage: false,
};

mock.module('@/lib/runtime/use-feature-gate', async () => {
  const react = await import('react');
  return {
    useFeatureGate: () => {
      const [hydrated, setHydrated] = react.useState(false);
      const hydrateUnlocked = mocks.featureGateHydratesUnlocked;
      react.useEffect(() => {
        if (hydrateUnlocked) setHydrated(true);
      }, [hydrateUnlocked]);
      return mocks.featureGateUnlocked || (hydrateUnlocked && hydrated);
    },
  };
});

mock.module('@/hooks/api/use-availability', () => ({
  useAvailability: () => mocks.availability,
}));
mock.module('@/hooks/api/use-workflow-info', () => ({
  useWorkflowInfo: (date: string) => {
    mocks.workflowDates(date);
    return mocks.workflow;
  },
}));
mock.module('@/hooks/api/use-video-history', () => ({
  useVideoHistoryPoints: (enabled = true) => {
    mocks.videoHistoryEnabled(enabled);
    return { data: enabled ? mocks.videoHistory : undefined };
  },
}));
mock.module('next/navigation', () => ({ usePathname: () => mocks.pathname }));
mock.module('@/lib/routing/inference-navigation-state', () => ({
  setInferenceNavigationModel: mocks.setNavigationModel,
}));
mock.module('@/hooks/useUrlState', () => ({
  useUrlState: () => ({ getUrlParam: mocks.getUrlParam, setUrlParams: mocks.setUrlParams }),
}));
mock.module('@/providers/unofficial-run-provider', () => ({
  useUnofficialRun: () => ({ availableModelsAndScenarios: mocks.unofficialAvailable }),
}));

import { VideoPowerXOffers } from '@/components/inference/powerx/VideoPowerXOffers';
import {
  GlobalFilterProvider,
  useGlobalFilterActions,
  useGlobalFilterAvailability,
  useGlobalFilterSelection,
  useGlobalFilterWorkflow,
  useSelectedDrafter,
  useSetSelectedModelDrafter,
  type GlobalFilterActionsContextType,
  type GlobalFilterAvailabilityContextType,
  type GlobalFilterSelectionContextType,
} from './GlobalFilterContext';

let root: Root | undefined;
let container: HTMLDivElement | undefined;
let rerenderProvider: (() => void) | undefined;
let selectModel: ((model: Model) => void) | undefined;
let selectionRenders = 0;
let actionRenders = 0;
let workflowRenders = 0;
const consumerModels: Model[] = [];
const consumerRequestModels: Model[] = [];
const actionSnapshots: GlobalFilterActionsContextType[] = [];
let availabilitySnapshot: GlobalFilterAvailabilityContextType | undefined;
let selectionSnapshot: GlobalFilterSelectionContextType | undefined;

const SelectionProbe = memo(() => {
  selectionSnapshot = useGlobalFilterSelection();
  const model = selectionSnapshot.selectedModel;
  consumerModels.push(model);
  useEffect(() => {
    consumerRequestModels.push(model);
  }, [model]);
  selectionRenders += 1;
  return null;
});

const ActionProbe = memo(() => {
  const actions = useGlobalFilterActions();
  selectModel = actions.setSelectedModel;
  actionRenders += 1;
  return null;
});

const WorkflowProbe = memo(() => {
  useGlobalFilterWorkflow();
  workflowRenders += 1;
  return null;
});

const AvailabilityProbe = memo(() => {
  availabilitySnapshot = useGlobalFilterAvailability();
  return null;
});

const ActionIdentityProbe = memo(() => {
  useGlobalFilterSelection();
  actionSnapshots.push(useGlobalFilterActions());
  return null;
});

function ProviderHarness({
  initialModel = Model.DeepSeek_V4_Pro,
  initialRunDate,
  initialScenario = Scenario.EightK_OneK,
}: {
  initialModel?: Model;
  initialRunDate?: string;
  initialScenario?: Scenario | null;
}) {
  const [, setRevision] = useState(0);
  rerenderProvider = () => setRevision((revision) => revision + 1);
  return (
    <GlobalFilterProvider
      initialModel={initialModel}
      initialRunDate={initialRunDate}
      initialScenario={initialScenario ?? undefined}
      initialPrecisions={[Precision.FP4]}
    >
      <SelectionProbe />
      <ActionProbe />
      <WorkflowProbe />
      <AvailabilityProbe />
      <ActionIdentityProbe />
      {mocks.powerXPage && <VideoPowerXOffers />}
    </GlobalFilterProvider>
  );
}

function mountProvider(
  initialModel?: Model,
  initialRunDate?: string,
  initialScenario?: Scenario | null,
): void {
  container = document.createElement('div');
  root = createRoot(container);
  act(() =>
    root?.render(
      <ProviderHarness
        initialModel={initialModel}
        initialRunDate={initialRunDate}
        initialScenario={initialScenario}
      />,
    ),
  );
}

beforeEach(() => {
  mocks.featureGateUnlocked = false;
  mocks.featureGateHydratesUnlocked = false;
  consumerModels.length = 0;
  consumerRequestModels.length = 0;
  mocks.setNavigationModel.mockClear();
  mocks.workflowDates.mockClear();
  mocks.availability.data = indexRows([]);
  mocks.availability.error = null;
  mocks.availability.isError = false;
  mocks.availability.isPending = false;
  mocks.availability.refetch.mockReset();
  mocks.workflow.data = undefined;
  mocks.workflow.isLoading = false;
  mocks.workflow.error = null;
  mocks.unofficialAvailable = [];
  mocks.pathname = null;
  mocks.videoHistory = undefined;
  mocks.videoHistoryEnabled.mockClear();
  mocks.powerXPage = false;
  mocks.getUrlParam.mockReset();
  mocks.getUrlParam.mockReturnValue(undefined);
  mocks.setUrlParams.mockReset();
  rerenderProvider = undefined;
  selectModel = undefined;
  selectionRenders = 0;
  actionRenders = 0;
  workflowRenders = 0;
  actionSnapshots.length = 0;
  availabilitySnapshot = undefined;
  selectionSnapshot = undefined;
});

afterEach(() => {
  if (root) act(() => root?.unmount());
  container?.remove();
  root = undefined;
  container = undefined;
});

describe('GlobalFilterProvider context isolation', () => {
  // The Flash cases below exercise the model gate.
  useFeatureGatedModel(Model.GLM_5_3_Flash);

  it.each([false, true])(
    'never mounts fallback consumers while Flash hydrates (saved=%s)',
    (saved) => {
      mocks.featureGateHydratesUnlocked = true;
      if (saved) {
        // The proxy canonicalizes the saved query before SSR; both initialModel
        // and the still-preserved URL selection therefore name Flash.
        window.history.replaceState({}, '', '/infx/inference/glm-5-3-flash?g_model=GLM-5.3-Flash');
        mocks.getUrlParam.mockImplementation((key) =>
          key === 'g_model' ? Model.GLM_5_3_Flash : undefined,
        );
      }
      mountProvider(Model.GLM_5_3_Flash, '2026-10-21');
      expect(consumerModels.length).toBeGreaterThan(0);
      expect({
        renders: new Set(consumerModels),
        requestEffects: new Set(consumerRequestModels),
        navigationModels: new Set(mocks.setNavigationModel.mock.calls.map(([model]) => model)),
        initialWorkflowDate: mocks.workflowDates.mock.calls[0]?.[0],
      }).toEqual({
        renders: new Set([Model.GLM_5_3_Flash]),
        requestEffects: new Set([Model.GLM_5_3_Flash]),
        navigationModels: new Set([Model.GLM_5_3_Flash]),
        initialWorkflowDate: '',
      });
      expect(mocks.workflowDates).toHaveBeenLastCalledWith('2026-10-21');
    },
  );

  it('does not delay public model consumers or their workflow query', () => {
    mountProvider(Model.Kimi_K3, '2026-10-21');
    expect(consumerModels[0]).toBe(Model.Kimi_K3);
    expect(mocks.workflowDates).toHaveBeenNthCalledWith(1, '2026-10-21');
  });

  it('preserves public SSR content while withholding gated model consumers', () => {
    const content = <span>public dashboard</span>;
    expect(
      renderToString(
        <GlobalFilterProvider initialModel={Model.Kimi_K3}>{content}</GlobalFilterProvider>,
      ),
    ).toContain('public dashboard');
    expect(
      renderToString(
        <GlobalFilterProvider initialModel={Model.GLM_5_3_Flash}>{content}</GlobalFilterProvider>,
      ),
    ).toBe('');
  });

  it('does not notify selection or action consumers when workflow data changes', () => {
    mountProvider();

    act(() => {
      mocks.workflow.data = {
        runs: [
          {
            github_run_id: 42,
            name: 'run',
            conclusion: 'success',
            run_attempt: 1,
            html_url: 'https://example.test/runs/42',
            created_at: '2026-08-20T00:00:00Z',
            date: '2026-08-20',
          },
        ],
        changelogs: [],
        configs: [],
        runConfigs: [],
      };
      rerenderProvider?.();
    });

    expect(workflowRenders).toBe(2);
    expect(selectionRenders).toBe(1);
    expect(actionRenders).toBe(1);
  });

  it('does not notify workflow-only consumers when selection changes', () => {
    mountProvider();

    act(() => selectModel?.(Model.DeepSeek_R1));

    expect(selectionRenders).toBe(2);
    expect(workflowRenders).toBe(1);
  });

  it('keeps every action identity stable across selection updates', () => {
    mountProvider();
    const initialActions = actionSnapshots[0];

    act(() => selectModel?.(Model.DeepSeek_R1));

    expect(actionSnapshots).toHaveLength(2);
    expect(actionSnapshots[1]).toBe(initialActions);
    expect(actionSnapshots[1].setSelectedModel).toBe(initialActions.setSelectedModel);
    expect(actionSnapshots[1].setSelectedScenario).toBe(initialActions.setSelectedScenario);
    expect(actionSnapshots[1].setSelectedPrecisions).toBe(initialActions.setSelectedPrecisions);
    expect(actionSnapshots[1].setSelectedRunDate).toBe(initialActions.setSelectedRunDate);
    expect(actionSnapshots[1].setSelectedRunId).toBe(initialActions.setSelectedRunId);
  });

  it('exposes availability failure state and the matching refetch callback', () => {
    mountProvider();

    act(() => {
      mocks.availability.error = new Error('availability failed');
      mocks.availability.isError = true;
      rerenderProvider?.();
    });

    expect(availabilitySnapshot?.availabilityIsError).toBe(true);
    availabilitySnapshot?.retryAvailability();
    expect(mocks.availability.refetch).toHaveBeenCalledOnce();
  });

  it('does not offer Muse in shared selectors without its measurements', () => {
    mocks.availability.data = indexRows([
      { model: 'kimik3', precision: 'fp4', sequence: 'agentic-traces' },
    ]);
    mountProvider();

    expect(availabilitySnapshot?.availableModels).not.toContain(Model.Muse_Spark_Open);
    expect(availabilitySnapshot?.availableModels).not.toContain(Model.GLM_5_3_Flash);
    expect(availabilitySnapshot?.availableModels).toContain(Model.Kimi_K3);
    expect(availabilitySnapshot?.availableModels).not.toContain(Model.DeepSeek_V4_Pro);
  });

  it('offers Muse in shared selectors once measurements exist', () => {
    mocks.availability.data = indexRows([
      { model: 'musespark', precision: 'fp4', sequence: 'agentic-traces' },
    ]);
    mountProvider();

    expect(availabilitySnapshot?.availableModels).toContain(Model.Muse_Spark_Open);
  });

  it('offers Muse from an unofficial AgentX run without a special selector exception', () => {
    mocks.unofficialAvailable = [
      { model: Model.Muse_Spark_Open, sequence: Scenario.AgenticTraces, precision: Precision.FP4 },
    ];
    mountProvider();
    act(() => selectModel?.(Model.Muse_Spark_Open));

    expect(availabilitySnapshot?.availableModels).toContain(Model.Muse_Spark_Open);
    expect(availabilitySnapshot?.availableScenarios).toEqual([Scenario.AgenticTraces]);
    expect(selectionSnapshot?.effectiveScenario).toBe(Scenario.AgenticTraces);
    expect(selectionSnapshot?.scenarioResolved).toBe(true);
  });

  it('keeps the no-data Muse sequence fallback AgentX-only', () => {
    mountProvider();
    act(() => selectModel?.(Model.Muse_Spark_Open));
    expect(availabilitySnapshot?.availableScenarios).toEqual([Scenario.AgenticTraces]);
  });

  it('keeps Flash out of shared selectors while availability is loading or failed', () => {
    mocks.featureGateUnlocked = true;
    mocks.availability.data = undefined;
    mountProvider();
    expect(availabilitySnapshot?.availableModels).not.toContain(Model.GLM_5_3_Flash);
    act(() => {
      mocks.availability.isError = true;
      rerenderProvider?.();
    });
    expect(availabilitySnapshot?.availableModels).not.toContain(Model.GLM_5_3_Flash);
    act(() => selectModel?.(Model.GLM_5_3_Flash));
    expect(availabilitySnapshot?.availableScenarios).toEqual([
      Scenario.EightK_OneK,
      Scenario.AgenticTraces,
    ]);
  });

  it('offers Flash once its own database observations exist', () => {
    mocks.featureGateUnlocked = true;
    mocks.availability.data = indexRows([
      {
        model: 'glm5.3flash',
        precision: 'fp8',
        benchmark_type: 'agentic_traces',
        isl: null,
        osl: null,
      },
    ]);
    mountProvider();
    expect(availabilitySnapshot?.availableModels).toContain(Model.GLM_5_3_Flash);
    expect(availabilitySnapshot?.availableModels).not.toContain(Model.GLM_5_2);
  });

  it.each([Scenario.EightK_OneK, Scenario.AgenticTraces])(
    'offers an unofficial Flash %s run while published availability is still loading',
    (scenario) => {
      mocks.featureGateUnlocked = true;
      mocks.availability.data = undefined;
      mocks.unofficialAvailable = [
        { model: Model.GLM_5_3_Flash, sequence: scenario, precision: Precision.FP8 },
      ];
      mountProvider();
      act(() => selectModel?.(Model.GLM_5_3_Flash));
      expect(availabilitySnapshot?.availableModels).toContain(Model.GLM_5_3_Flash);
      expect(availabilitySnapshot?.availableScenarios).toEqual([scenario]);
      expect(selectionSnapshot?.effectiveScenario).toBe(scenario);
    },
  );

  it('does not unlock Flash from observations, an unofficial run, or an explicit selection', () => {
    mocks.availability.data = indexRows([
      { model: 'glm5.3flash', precision: 'fp8', sequence: 'agentic-traces' },
    ]);
    mocks.unofficialAvailable = [
      { model: Model.GLM_5_3_Flash, sequence: Scenario.AgenticTraces, precision: Precision.FP8 },
    ];
    mountProvider();
    act(() => selectModel?.(Model.GLM_5_3_Flash));
    expect(availabilitySnapshot?.availableModels).not.toContain(Model.GLM_5_3_Flash);
    expect(selectionSnapshot?.selectedModel).not.toBe(Model.GLM_5_3_Flash);
  });

  it('removes the active Flash selection and availability immediately on relock', () => {
    mocks.featureGateUnlocked = true;
    mocks.unofficialAvailable = [
      { model: Model.GLM_5_3_Flash, sequence: Scenario.AgenticTraces, precision: Precision.FP8 },
    ];
    mountProvider();
    act(() => selectModel?.(Model.GLM_5_3_Flash));
    expect(selectionSnapshot?.selectedModel).toBe(Model.GLM_5_3_Flash);
    act(() => {
      mocks.featureGateUnlocked = false;
      rerenderProvider?.();
    });
    expect(selectionSnapshot?.selectedModel).toBe(Model.DeepSeek_V4_1_Flash);
    expect(availabilitySnapshot?.availableModels).not.toContain(Model.GLM_5_3_Flash);
  });

  it('auto-selects a previously locked unofficial Flash run when the gate is enabled', () => {
    mocks.unofficialAvailable = [
      { model: Model.GLM_5_3_Flash, sequence: Scenario.AgenticTraces, precision: Precision.FP8 },
    ];
    mountProvider();
    expect(selectionSnapshot?.selectedModel).not.toBe(Model.GLM_5_3_Flash);
    act(() => {
      mocks.featureGateUnlocked = true;
      rerenderProvider?.();
    });
    expect(selectionSnapshot?.selectedModel).toBe(Model.GLM_5_3_Flash);
    expect(selectionSnapshot?.effectiveScenario).toBe(Scenario.AgenticTraces);
  });
});

function EngineSplitProbe() {
  const drafter = useSelectedDrafter();
  const setter = useSetSelectedModelDrafter();
  return <span>{`${drafter?.id ?? 'none'}|${setter ? 'split' : 'single'}`}</span>;
}

const videoHistory = () => videoPoints([fixture as unknown as VideoHistoryPage]);

describe('GlobalFilterProvider video models', () => {
  const H3 = 'MiniMaxAI/MiniMax-H3' as Model;

  beforeAll(() => loadVideoPowerX());

  it('offers VideoGenX models only while PowerX offers them, under the video scenario', () => {
    mocks.videoHistory = videoHistory();
    mocks.pathname = '/infx/inference';
    mountProvider();
    expect(mocks.videoHistoryEnabled).not.toHaveBeenCalled();
    expect(availabilitySnapshot?.availableModels).not.toContain(H3);
    act(() => root?.unmount());
    root = undefined;

    mocks.pathname = '/zh/pwx';
    mocks.powerXPage = true;
    mountProvider();
    expect(mocks.videoHistoryEnabled).toHaveBeenLastCalledWith(true);
    expect(availabilitySnapshot?.availableModels).toContain(H3);

    mocks.powerXPage = false;
    act(() => rerenderProvider?.());
    expect(availabilitySnapshot?.availableModels).not.toContain(H3);
  });

  it('moves onto the video scenario and back when a video, then a token model is picked', () => {
    mocks.videoHistory = videoHistory();
    mocks.pathname = '/pwx';
    mocks.powerXPage = true;
    mountProvider();
    act(() => selectModel?.(H3));
    expect(selectionSnapshot?.selectedModel).toBe(H3);
    expect(selectionSnapshot?.effectiveScenario).toBe(Scenario.VideoClip);
    expect(selectionSnapshot?.effectivePrecisions).toEqual(['bf16']);
    expect(availabilitySnapshot?.availableScenarios).toEqual([Scenario.VideoClip]);
    act(() => selectModel?.(Model.DeepSeek_V4_Pro));
    expect(selectionSnapshot?.effectiveScenario).not.toBe(Scenario.VideoClip);
  });
});

describe('GlobalFilterProvider engine split', () => {
  it('lists Kimi K3.1 Pro per engine on the dashboard and once on compare pages', () => {
    expect(
      renderToString(
        <GlobalFilterProvider initialModel={Model.Kimi_K3_1_Pro}>
          <EngineSplitProbe />
        </GlobalFilterProvider>,
      ),
    ).toContain('sglang|split');
    expect(
      renderToString(
        <GlobalFilterProvider initialModel={Model.Kimi_K3_1_Pro} engineSplit={false}>
          <EngineSplitProbe />
        </GlobalFilterProvider>,
      ),
    ).toContain('none|single');
  });
});

const lastUrlWrite = () => mocks.setUrlParams.mock.lastCall?.[0] as Record<string, unknown>;

describe('GlobalFilterProvider URL defaults', () => {
  beforeEach(() => {
    mocks.featureGateUnlocked = true;
    mocks.pathname = '/pwx';
    mocks.availability.data = indexRows([
      { model: 'kimik3', precision: 'fp4', sequence: 'agentic-traces' },
      { model: 'kimik3', precision: 'fp4', isl: 8192, osl: 1024 },
      { model: 'dsv4', precision: 'fp4', sequence: 'agentic-traces' },
    ]);
  });

  it('leaves the default engine and scenario out of the URL', () => {
    mountProvider(Model.Kimi_K3_1_Pro, undefined, null);
    act(() => selectModel?.(Model.DeepSeek_V4_Pro));
    act(() => selectModel?.(Model.Kimi_K3_1_Pro));
    expect(selectionSnapshot?.effectiveScenario).toBe(Scenario.AgenticTraces);
    expect(lastUrlWrite()).toMatchObject({ g_engine: undefined, i_seq: undefined });
  });

  it('keeps a scenario the visitor asked for', () => {
    mountProvider(Model.Kimi_K3_1_Pro, undefined, Scenario.EightK_OneK);
    act(() => selectModel?.(Model.DeepSeek_V4_Pro));
    act(() => selectModel?.(Model.Kimi_K3_1_Pro));
    expect(lastUrlWrite()).toMatchObject({ i_seq: Scenario.EightK_OneK });
  });
});

const kimiOverlay = (framework: string, specMethod: string) => ({
  model: Model.Kimi_K3_1_Pro,
  sequence: Scenario.AgenticTraces,
  precision: Precision.FP4,
  precisions: ['fp4'],
  engines: [{ framework, specMethod }],
});

let drafterId: string | undefined;
let setModelDrafter: ((model: Model, drafter: string | null) => void) | null | undefined;
function DrafterProbe() {
  drafterId = useSelectedDrafter()?.id;
  setModelDrafter = useSetSelectedModelDrafter();
  return null;
}

function mountWithDrafterProbe(initialModel: Model) {
  container = document.createElement('div');
  root = createRoot(container);
  act(() =>
    root?.render(
      <GlobalFilterProvider initialModel={initialModel} initialPrecisions={[Precision.FP4]}>
        <SelectionProbe />
        <ActionProbe />
        <DrafterProbe />
      </GlobalFilterProvider>,
    ),
  );
}

const settledModels: Model[] = [];
function SettledProbe() {
  const { selectedModel } = useGlobalFilterSelection();
  const { availabilitySettled } = useGlobalFilterAvailability();
  useEffect(() => {
    if (availabilitySettled) settledModels.push(selectedModel);
  });
  return null;
}

describe('GlobalFilterProvider hydrating a shared link', () => {
  afterEach(() => {
    window.history.replaceState(null, '', '/');
    refreshUrlParams();
  });

  it('settles availability only for the model the link names', () => {
    settledModels.length = 0;
    mocks.pathname = '/infx/inference';
    mocks.availability.data = indexRows([
      { model: 'kimik3', precision: 'fp4', sequence: 'agentic-traces' },
      { model: 'dsv4', precision: 'fp4', sequence: 'agentic-traces' },
    ]);
    mocks.getUrlParam.mockImplementation((key) => (key === 'g_model' ? Model.Kimi_K3 : undefined));
    window.history.replaceState(null, '', `/infx/inference?g_model=${Model.Kimi_K3}`);
    refreshUrlParams();
    const page = (
      <GlobalFilterProvider>
        <SettledProbe />
      </GlobalFilterProvider>
    );
    const html = document.createElement('div');
    html.innerHTML = renderToString(page);
    container = html;
    act(() => {
      root = hydrateRoot(html, page);
    });
    expect(new Set(settledModels)).toEqual(new Set([Model.Kimi_K3]));
  });
});

describe('GlobalFilterProvider unofficial run overlay picks', () => {
  beforeEach(() => {
    mocks.featureGateUnlocked = true;
    mocks.availability.data = indexRows([
      { model: 'kimik3.1', precision: 'fp4', sequence: 'agentic-traces' },
      { model: 'dsv4', precision: 'fp4', sequence: 'agentic-traces' },
    ]);
    window.history.replaceState(null, '', '/infx/inference');
    refreshUrlParams();
  });

  afterEach(() => {
    window.history.replaceState(null, '', '/');
    refreshUrlParams();
  });

  it('opens the engine of a one-engine run, then keeps the engine a reader picks with the model', () => {
    mocks.unofficialAvailable = [kimiOverlay('vllm', 'mtp')];
    mountWithDrafterProbe(Model.DeepSeek_V4_Pro);
    expect(selectionSnapshot?.selectedModel).toBe(Model.Kimi_K3_1_Pro);
    expect(drafterId).toBe('vllm');
    act(() => selectModel?.(Model.DeepSeek_V4_Pro));
    act(() => setModelDrafter?.(Model.Kimi_K3_1_Pro, 'sglang'));
    expect(selectionSnapshot?.selectedModel).toBe(Model.Kimi_K3_1_Pro);
    expect(drafterId).toBe('sglang');
  });

  it('lets a reader leave the overlay model a g_model link pinned', () => {
    window.history.replaceState(null, '', `/infx/inference?g_model=${Model.Kimi_K3_1_Pro}`);
    refreshUrlParams();
    mocks.getUrlParam.mockImplementation((key: string) =>
      key === 'g_model' ? Model.Kimi_K3_1_Pro : undefined,
    );
    mocks.unofficialAvailable = [kimiOverlay('vllm', 'mtp')];
    mountWithDrafterProbe(Model.Kimi_K3_1_Pro);
    expect(selectionSnapshot?.selectedModel).toBe(Model.Kimi_K3_1_Pro);
    act(() => selectModel?.(Model.DeepSeek_V4_Pro));
    expect(selectionSnapshot?.selectedModel).toBe(Model.DeepSeek_V4_Pro);
  });
});
