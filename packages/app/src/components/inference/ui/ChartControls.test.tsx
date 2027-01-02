// @test-environment jsdom
import { PathnameContext } from 'next/dist/shared/lib/hooks-client-context.shared-runtime';
import { Suspense, use, useState, type ReactElement } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'bun:test';

import { ResultContext } from '@/components/ui/result-context';
import { NewsAxes } from '@/components/news/news-axes';
import { registerAnalyticsClient } from '@/lib/analytics/analytics';
import { Model, Scenario } from '@/lib/catalog/data-mappings';
import { stubGlobal, useFakeTimers, useRealTimers } from '@/test/helpers';
import {
  $,
  $$,
  click,
  contains,
  dispatch,
  eventually,
  findContaining,
  get,
  isVisible,
  press,
  render,
  setViewport,
  tick,
  type,
} from '@/test/dom';
import { useFeatureGatedModel } from '@/lib/testing/feature-gated-model';
import { stubs, withProviders, type ProviderOverrides } from '@/test/mock-providers';

import InferenceChartControls from './ChartControls';
import { TcoBasisCaption } from './TcoBasisCaption';
import WorkflowInfoDisplay from './WorkflowInfoDisplay';

const FEATURE_GATE = 'inferencex-feature-gate-konami-v1';

function CostControls({ showTcoBasis = false }: { showTcoBasis?: boolean }) {
  return (
    <>
      <InferenceChartControls showXAxisMode />
      <ResultContext
        locale="en"
        costTier="Owning at Large Hyperscaler Volume"
        tcoBasis={
          <TcoBasisCaption
            hardwareKeys={new Set(showTcoBasis ? ['tpuv7_vllm'] : ['b200_sglang'])}
            source="inference"
          />
        }
      />
    </>
  );
}

const mount = (tree: ReactElement, overrides: ProviderOverrides) =>
  render(withProviders(tree, overrides));
const mountControls = () =>
  mount(<InferenceChartControls showXAxisMode />, { inference: {}, unofficial: {} });
const testId = (id: string) => get(`[data-testid="${id}"]`);
const selectItems = () => $$('[data-slot="select-item"]');
const openMenu = async (id: string) => {
  click(testId(id));
  await eventually(() => expect($('[data-slot="select-content"]')).not.toBeNull());
};
const searchInput = () => get<HTMLInputElement>('input[aria-label="Search options"]');
const pointer = (element: Element, kind: 'pointerover' | 'pointerout') =>
  dispatch(element, new PointerEvent(kind, { bubbles: true, pointerType: 'mouse' }));
const expanded = (id: string) => testId(id).getAttribute('aria-expanded');

afterEach(() => {
  localStorage.removeItem(FEATURE_GATE);
  useRealTimers();
});

it('shows just the two axis pickers on fixed-sequence news charts', () => {
  mount(<NewsAxes />, {
    inference: { selectedScenario: Scenario.EightK_OneK },
    unofficial: {},
  });
  expect($('[data-testid="fixed-sequence-statistic-selector"]')).toBeNull();
  const panel = testId('inference-chart-configuration');
  expect(panel.querySelectorAll('[role="combobox"]')).toHaveLength(2);
  expect(panel.matches('fieldset[data-slot="control-panel"]')).toBe(true);
  expect(panel.querySelector('legend')?.textContent).toBe('Chart Config');
  expect(panel.contains(testId('x-axis-mode-selector'))).toBe(true);
  expect(panel.contains(testId('yaxis-metric-selector'))).toBe(true);
  expect($('[data-testid="model-selector"]')).toBeNull();
  expect($('[data-testid="inference-run-context"]')).toBeNull();
  expect($('[data-testid="gpu-multiselect"]')).toBeNull();
  expect(isVisible(testId('x-axis-mode-selector'))).toBe(true);
  expect(isVisible(testId('yaxis-metric-selector'))).toBe(true);
});

const primaryMetrics = [
  'y_tokensPerDollarH',
  'y_tpPerGpu',
  'y_tpPerMw',
  'y_outputTokensPerDollarH',
  'y_outputTputPerGpu',
];

it('labels a saved news metric without adding it to the five choices', async () => {
  mount(<NewsAxes />, { inference: { selectedYAxisMetric: 'y_inputTputPerGpu' }, unofficial: {} });
  expect(get('[data-testid="yaxis-metric-selector"]').textContent).toContain(
    'Input Token Throughput per Chip',
  );
  await openMenu('yaxis-metric-selector');
  expect(selectItems().map((item) => item.dataset.value)).toEqual(primaryMetrics);
});

it('limits news charts to five metrics and keeps the active cost tier', async () => {
  mount(<NewsAxes />, { inference: { selectedYAxisMetric: 'y_tokensPerDollarR' }, unofficial: {} });
  await openMenu('yaxis-metric-selector');
  expect(selectItems().map((item) => item.dataset.value)).toEqual(
    primaryMetrics.map((key) => key.replace(/DollarH$/u, 'DollarR')),
  );
  expect($('[data-slot="select-label"]')).toBeNull();
  expect($('input[aria-label="Search options"]')).toBeNull();
  click(contains('[data-slot="select-item"]', /^Output Tokens per \$1 TCO$/u));
  expect(stubs.setSelectedYAxisMetric).toHaveBeenCalledWith('y_outputTokensPerDollarR');
});

it('associates each Chip Config label with its own chart trigger', () => {
  mount(
    <>
      {[0, 1, 2, 3].map((id) => (
        <InferenceChartControls key={id} showXAxisMode />
      ))}
    </>,
    { inference: {}, unofficial: {} },
  );
  const triggers = $$('[data-testid="gpu-multiselect"] [role="combobox"]');
  expect(triggers).toHaveLength(4);
  expect(new Set(triggers.map((trigger) => trigger.id)).size).toBe(4);
  for (const trigger of triggers) {
    const label = trigger.closest('fieldset')?.querySelector('label');
    expect(label?.textContent).toBe('Chip Config');
    expect(label?.control).toBe(trigger);
  }
});

describe('Inference ChartControls', () => {
  beforeEach(() => {
    mountControls();
  });

  it('lists five metrics in order, followed by searchable Advanced options', async () => {
    await openMenu('yaxis-metric-selector');
    const groups = $$('[role="rowgroup"]');
    expect(groups).toHaveLength(2);
    expect(
      [...groups[0].querySelectorAll<HTMLElement>('[data-select-option]')].map(
        (item) => item.dataset.value,
      ),
    ).toEqual(primaryMetrics);
    expect(groups[1].querySelector('[data-slot="select-label"]')?.textContent).toBe('Advanced');
    const keys = selectItems().map((item) => item.dataset.value);
    expect(new Set(keys).size).toBe(keys.length);
    expect(keys.slice(5)).toContain('y_inputTputPerGpu');
    type(searchInput(), 'Input Token Throughput per Chip');
    click(await eventually(() => get('[data-value="y_inputTputPerGpu"]')));
    expect(stubs.setSelectedYAxisMetric).toHaveBeenCalledWith('y_inputTputPerGpu');
  });

  it('offers no measured power or energy metrics; they live on the PowerX tab', async () => {
    localStorage.setItem(FEATURE_GATE, '1');
    mountControls();
    await openMenu('yaxis-metric-selector');
    expect(findContaining('Throughput')).not.toBeNull();
    expect($('[data-select-option][data-value^="y_measured"]')).toBeNull();
    expect($('[data-select-option][data-value^="y_utilityModeled"]')).toBeNull();
    type(searchInput(), 'Measured');
    await eventually(() => expect($('[data-select-option]')).toBeNull());
    expect($('[data-testid="measured-metric-controls"]')).toBeNull();
  });

  it('lists each tiered metric once in the Y-axis selector, without the tier suffix', async () => {
    await openMenu('yaxis-metric-selector');
    const labels = selectItems().map((item) => item.textContent?.trim() ?? '');
    expect(labels.filter((label) => label.startsWith('Total Tokens per $1 TCO'))).toEqual([
      'Total Tokens per $1 TCO',
    ]);
    expect(labels.filter((label) => label.startsWith('Cost per Million Total Tokens'))).toEqual([
      'Cost per Million Total Tokens',
    ]);
    expect(labels.filter((label) => label.includes('(Custom User Values)'))).toEqual([
      'Token Throughput per All in Utility MW (Custom User Values)',
    ]);
    expect(labels.some((label) => label.includes('Owning at Large Hyperscaler Volume'))).toBe(
      false,
    );
    expect(labels.some((label) => label.includes('Rent – 3-Year Commit'))).toBe(false);
    expect($('[data-testid="locked-tier-badge"]')).toBeNull();
  });

  it('opens tiered metrics on the hyperscaler tier from an untiered metric', async () => {
    await openMenu('yaxis-metric-selector');
    click(contains('[data-slot="select-item"]', /^Cost per Million Total Tokens$/u));
    expect(stubs.setSelectedYAxisMetric).toHaveBeenCalledExactlyOnceWith('y_costh');
  });

  it('reports the metric just picked in inference_filters_changed', async () => {
    const capture = vi.fn();
    registerAnalyticsClient({ capture });
    capture.mockClear();
    await openMenu('yaxis-metric-selector');
    click(contains('[data-slot="select-item"]', /^Output Token Throughput per Chip$/u));
    const combined = await eventually(() => {
      const call = capture.mock.calls.find(([name]) => name === 'inference_filters_changed');
      expect(call).toBeDefined();
      return call![1];
    });
    expect(combined.metric).toBe('y_outputTputPerGpu');
    expect(combined.metric_label).toBe('Output Token Throughput per Chip');
  });

  it('selects an axis through the existing action and closes the menu', async () => {
    await openMenu('x-axis-mode-selector');
    click(testId('x-axis-mode-ttft'));
    expect(stubs.setSelectedXAxisMode).toHaveBeenCalledExactlyOnceWith('ttft');
    await eventually(() => expect(expanded('x-axis-mode-selector')).toBe('false'));
  });

  it('localizes the mobile secondary changed-count label', () => {
    setViewport(390, 844);
    mount(
      <PathnameContext.Provider value="/zh/infx/inference">
        <InferenceChartControls showXAxisMode />
      </PathnameContext.Provider>,
      { inference: {}, unofficial: {} },
    );
    const toggle = get('[data-testid="inference-secondary-controls"] > button').textContent;
    expect(toggle).toContain('更多图表设置');
    expect(toggle).toContain('项已更改');
  });
});

const mountCost = (
  model: Model,
  scenario: Scenario,
  selectedYAxisMetric = 'y_costh',
  showTcoBasis = true,
) =>
  mount(<CostControls showTcoBasis={showTcoBasis} />, {
    unofficial: {},
    inference: { selectedYAxisMetric, selectedModel: model, selectedScenario: scenario },
    globalFilters: { selectedModel: model, effectiveScenario: scenario },
  });

const expectBasisSwitch = () => {
  expect(testId('tco-basis-external').getAttribute('aria-pressed')).toBe('true');
  click(testId('tco-basis-internal'));
  expect(stubs.setTcoBasis_global).toHaveBeenCalledTimes(1);
  expect(stubs.setTcoBasis_global.mock.calls[0]).toEqual(['internal']);
};

const disclosure = () => get('[data-testid="inference-secondary-controls"] > button');
const mountWorkspace = (inference: ProviderOverrides['inference'] = {}) =>
  mount(
    <InferenceChartControls
      workspace
      workspaceHeader={(modelPicker) => <header>{modelPicker}</header>}
      showXAxisMode
      runContext={inference?.selectedGPUs?.length ? undefined : <WorkflowInfoDisplay />}
    />,
    { inference, globalFilters: {}, unofficial: {} },
  );

describe('Standalone inference controls', () => {
  it('keeps model, workload and precision visible while the phone disclosure controls axes and runs', async () => {
    setViewport(320, 700);
    mountWorkspace();
    const trigger = disclosure();
    const panel = document.querySelector(`[id="${trigger.getAttribute('aria-controls')}"]`);
    expect(trigger.textContent).toContain('More chart controls');
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
    for (const id of ['model-selector', 'scenario-selector', 'precision-multiselect']) {
      expect($$(`[data-testid="${id}"]`)).toHaveLength(1);
      expect(isVisible(testId(id))).toBe(true);
      expect(panel?.contains(testId(id))).toBe(false);
    }
    for (const id of ['x-axis-mode-selector', 'yaxis-metric-selector', 'inference-run-context']) {
      expect(panel?.contains(testId(id))).toBe(true);
      expect(isVisible(testId(id))).toBe(false);
    }
    click(trigger);
    expect(isVisible(testId('gpu-multiselect'))).toBe(true);
    expect(isVisible(testId('inference-run-context'))).toBe(true);
    await openMenu('x-axis-mode-selector');
    click(testId('x-axis-mode-ttft'));
    expect(stubs.setSelectedXAxisMode).toHaveBeenCalledExactlyOnceWith('ttft');
    click(trigger);
    expect(isVisible(panel)).toBe(false);
    expect(document.activeElement).toBe(trigger);
  });

  it('selects a workload from the primary row without opening secondary settings', async () => {
    setViewport(375, 812);
    mountWorkspace();
    const picker = testId('scenario-selector');
    expect(testId('inference-workload').contains(picker)).toBe(true);
    expect(picker.textContent).toContain('8K / 1K');
    await openMenu('scenario-selector');
    click(contains('[data-select-option]', '1K / 1K'));
    expect(stubs.setSelectedScenario).toHaveBeenCalledExactlyOnceWith(Scenario.OneK_OneK);
    expect(disclosure().getAttribute('aria-expanded')).toBe('false');
    setViewport(1280, 800);
    expect(testId('scenario-selector')).toBe(picker);
    expect($$('#scenario-select')).toHaveLength(1);
  });

  it('shows the sole workload without suggesting other choices', () => {
    mountWorkspace({
      availableScenarios: [Scenario.AgenticTraces],
      selectedScenario: Scenario.AgenticTraces,
    });
    expect(testId('inference-workload').textContent).toContain('AgentX');
    expect($('[data-testid="scenario-selector"]')).toBeNull();
  });

  it('leaves both axes editable on desktop and retains a pinned run across viewport changes', () => {
    mountWorkspace({ runPinned: true, selectedRunDate: '2025-03-01' });
    const run = testId('inference-run-context');
    expect(disclosure().textContent).toContain('2025-03-01');
    expect(isVisible(run)).toBe(false);
    expect(isVisible(testId('x-axis-mode-selector'))).toBe(true);
    expect(isVisible(testId('yaxis-metric-selector'))).toBe(true);
    click(disclosure());
    setViewport(390, 844);
    expect(disclosure().getAttribute('aria-expanded')).toBe('true');
    expect(testId('inference-run-context')).toBe(run);
    expect(isVisible(run)).toBe(true);
    click(disclosure());
    expect(isVisible(testId('yaxis-metric-selector'))).toBe(false);
    setViewport(1280, 800);
    expect(isVisible(testId('yaxis-metric-selector'))).toBe(true);
    expect($$('#y-axis-select')).toHaveLength(1);
    expect(isVisible(run)).toBe(false);
    expect(stubs.setSelectedRunDate).not.toHaveBeenCalled();
  });

  it('opens a linked desktop comparison and keeps the chosen chips when closed', () => {
    mountWorkspace({ selectedGPUs: ['h100', 'h200'] });
    expect(disclosure().getAttribute('aria-expanded')).toBe('true');
    expect(isVisible(contains('Comparison Date Range'))).toBe(true);
    const chips = testId('gpu-multiselect');
    click(disclosure());
    expect(isVisible(chips)).toBe(false);
    click(disclosure());
    expect(chips.textContent).toContain('H100');
    expect(chips.textContent).toContain('H200');
    expect(stubs.setSelectedGPUs).not.toHaveBeenCalled();
  });
});

describe('Inference ChartControls with a feature-gated model', () => {
  useFeatureGatedModel(Model.GLM_5_3_Flash);

  beforeEach(() => {
    mountControls();
  });

  it('offers a gated model only while the shared feature gate is unlocked', async () => {
    await openMenu('model-selector');
    expect(findContaining('[role="option"]', 'GLM 5.3 Flash')).toBeNull();
    press('Escape');
    await eventually(() => expect($('[data-slot="select-content"]')).toBeNull());
    localStorage.setItem(FEATURE_GATE, '1');
    dispatch(window, new Event('inferencex:feature-gate:unlocked'));
    await openMenu('model-selector');
    click(await eventually(() => contains('[role="option"]', 'GLM 5.3 Flash')));
    expect(stubs.setSelectedModel).toHaveBeenCalledWith(Model.GLM_5_3_Flash);
    localStorage.removeItem(FEATURE_GATE);
    dispatch(window, new Event('inferencex:feature-gate:locked'));
    await openMenu('model-selector');
    await eventually(() => expect(findContaining('[role="option"]', 'GLM 5.3 Flash')).toBeNull());
  });
});

describe('Inference ChartControls cost metrics', () => {
  beforeEach(() => {
    mountCost(Model.Qwen3_5, Scenario.EightK_OneK);
  });

  for (const scenario of [Scenario.EightK_OneK, Scenario.AgenticTraces]) {
    it(`switches the global TCO basis for Kimi K3 on ${scenario}`, () => {
      mountCost(Model.Kimi_K3, scenario);
      expectBasisSwitch();
    });
  }

  for (const model of [Model.Muse_Spark_Open, Model.GLM_5_2, Model.GLM_5_3_Flash]) {
    it(`switches the global TCO basis for ${model} on AgentX`, () => {
      mountCost(model, Scenario.AgenticTraces);
      expectBasisSwitch();
    });
  }

  it('hides the TCO basis toggle for other models and scenarios', () => {
    mountCost(Model.DeepSeek_V4_Pro, Scenario.EightK_OneK);
    expect($('[data-testid="yaxis-metric-selector"]')).not.toBeNull();
    expect($('[data-testid="tco-basis-toggle"]')).toBeNull();
    mountCost(Model.Qwen3_5, Scenario.OneK_OneK);
    expect($('[data-testid="tco-basis-toggle"]')).toBeNull();
  });

  for (const selectedYAxisMetric of ['y_tpPerGpu', 'y_tpPerMw'] as const) {
    it(`hides TCO for ${selectedYAxisMetric} even with visible TPU hardware`, () => {
      mountCost(Model.Qwen3_5, Scenario.EightK_OneK, selectedYAxisMetric);
      expect(isVisible(testId('yaxis-metric-selector'))).toBe(true);
      expect($('[data-testid="tco-basis-toggle"]')).toBeNull();
    });
  }

  it('hides TCO for a cost metric when no TPU hardware is visible', () => {
    mountCost(Model.Qwen3_5, Scenario.EightK_OneK, 'y_costh', false);
    expect(isVisible(testId('yaxis-metric-selector'))).toBe(true);
    expect($('[data-testid="tco-basis-toggle"]')).toBeNull();
  });

  it('shows cost per million and tokens per dollar as separate Y-axis options', async () => {
    await openMenu('yaxis-metric-selector');
    for (const label of [
      /^Cost per Million Total Tokens$/u,
      /^Total Tokens per \$1 TCO$/u,
      /^Output Tokens per \$1 TCO$/u,
      /^Input Tokens per \$1 TCO$/u,
    ])
      expect(findContaining('[data-slot="select-item"]', label)).not.toBeNull();
  });

  it('selects tokens per dollar through the Y-axis metric control on the active tier', async () => {
    await openMenu('yaxis-metric-selector');
    click(contains('[data-slot="select-item"]', /^Total Tokens per \$1 TCO$/u));
    expect(stubs.setSelectedYAxisMetric).toHaveBeenCalledWith('y_tokensPerDollarH');
  });
});

describe('Inference ChartControls infrastructure tokens per dollar', () => {
  beforeEach(() => {
    mount(<InferenceChartControls showXAxisMode />, {
      unofficial: {},
      inference: { selectedYAxisMetric: 'y_tokensPerDollarR' },
      globalFilters: {},
    });
  });

  it('keeps the rental tier when switching between tiered metrics', async () => {
    expect($('[data-testid="cost-tier-selector"]')).toBeNull();
    await openMenu('yaxis-metric-selector');
    click(contains('[data-slot="select-item"]', /^Cost per Million Output Tokens$/u));
    expect(stubs.setSelectedYAxisMetric).toHaveBeenCalledExactlyOnceWith('y_costrOutput');
  });

  it('does not show the token sale-price source control', () => {
    expect(findContaining('Token Price Source')).toBeNull();
    expect($('[data-testid="token-revenue-price-source"]')).toBeNull();
  });
});

describe('Inference ChartControls with GPUs selected', () => {
  it('shows the date range picker when GPUs are selected', async () => {
    mount(<InferenceChartControls showXAxisMode />, {
      unofficial: {},
      inference: { selectedGPUs: ['h100'], selectedDateRange: { startDate: '', endDate: '' } },
    });
    expect(isVisible(contains('Comparison Date Range'))).toBe(true);
    expect(isVisible(await eventually(() => contains('button', 'Select date range')))).toBe(true);
  });

  it('leaves the optional date range unflagged for a selected current config', async () => {
    mount(<InferenceChartControls showXAxisMode />, {
      unofficial: {},
      inference: {
        selectedGPUs: ['h100'],
        selectedDateRange: { startDate: '', endDate: '' },
        selectedDates: [],
      },
    });
    const picker = await eventually(() => contains('button', 'Select date range'));
    expect(picker.classList.contains('animate-pulse')).toBe(false);
    expect(picker.classList.contains('border-red-500')).toBe(false);
  });

  it('leaves the date range unflagged when exact comparison entries are pinned', async () => {
    mount(<InferenceChartControls showXAxisMode />, {
      unofficial: {},
      inference: {
        selectedGPUs: ['b200_sglang', 'b200_vllm'],
        selectedDateRange: { startDate: '', endDate: '' },
        selectedDates: ['2026-08-07', '2026-07-09~r27489075807'],
      },
    });
    const picker = await eventually(() => contains('button', 'Select date range'));
    expect(picker.classList.contains('animate-pulse')).toBe(false);
  });
});

const consentPending = Promise.withResolvers<void>().promise;
let openConsent: () => void = () => {};

/** Stands in for the engine-comparison consent dialog, still loading while the test looks. */
function ConsentDialog() {
  const [open, setOpen] = useState(false);
  openConsent = () => setOpen(true);
  if (open) use(consentPending);
  return null;
}

describe('Inference ChartControls GPU picks the provider does not apply', () => {
  it('keeps the GPU trigger on the committed selection while consent opens', () => {
    mount(
      <>
        <InferenceChartControls showXAxisMode />
        <Suspense fallback={null}>
          <ConsentDialog />
        </Suspense>
      </>,
      {
        unofficial: {},
        inference: {
          selectedGPUs: [],
          setSelectedGPUs: () => {
            openConsent();
            return false;
          },
        },
      },
    );
    const trigger = get('[data-testid="gpu-multiselect"] [data-slot="select-trigger"]');
    click(trigger);
    click(contains('[role="option"]', /^H100$/u));
    expect(trigger.textContent).not.toContain('H100');
    expect(trigger.textContent).toContain('Select Chip Config');
  });
});

function ChipPicks() {
  const [selectedGPUs, apply] = useState<string[]>([]);
  return withProviders(<InferenceChartControls showXAxisMode />, {
    unofficial: {},
    inference: {
      selectedGPUs,
      setSelectedGPUs: (gpus) => {
        apply(gpus);
        return true;
      },
    },
  });
}

it('picks several chips without opening the list again', () => {
  render(<ChipPicks />);
  click(get('[data-testid="gpu-multiselect"] [data-slot="select-trigger"]'));
  click(contains('[role="option"]', /^H100$/u));
  click(contains('[role="option"]', /^H200$/u));
  const chips = $$('[data-testid="gpu-multiselect"] [data-slot="select-chip"]');
  expect(chips.map((chip) => chip.textContent)).toEqual(['H100', 'H200']);
});

describe('Inference ChartControls with hideGpuComparison', () => {
  it('hides GPU config selector when hideGpuComparison is true', () => {
    mount(<InferenceChartControls hideGpuComparison />, { unofficial: {}, inference: {} });
    expect(findContaining('Chip Config')).toBeNull();
    expect($('[data-testid="gpu-multiselect"]')).toBeNull();
  });
});

describe('Inference axis selector — Chinese Agentic controls', () => {
  it('keeps every full option name and a localized FAQ link on phones', async () => {
    setViewport(390, 844);
    mount(
      <PathnameContext.Provider value="/zh/infx/inference">
        <InferenceChartControls showXAxisMode />
      </PathnameContext.Provider>,
      {
        unofficial: {},
        inference: { selectedScenario: Scenario.AgenticTraces, selectedXAxisMode: 'interactivity' },
      },
    );
    click(get('[data-testid="inference-secondary-controls"] > button'));
    expect(testId('x-axis-mode-selector').textContent).toContain('交互性');
    await openMenu('x-axis-mode-selector');
    expect($$('[role="grid"] [data-select-option]')).toHaveLength(4);
    expect(testId('x-axis-mode-e2e-normalized-interactivity').textContent).toBe(
      '端到端归一化交互性',
    );
    click(testId('option-help-e2e-normalized-interactivity'));
    const link = await eventually(() =>
      get('[role="dialog"] [data-testid="normalized-interactivity-faq-link"]'),
    );
    expect(link.textContent).toBe('什么是端到端归一化交互性？');
    expect(link.getAttribute('href')).toBe('/zh/about#faq-normalized-interactivity');
  });
});

describe('Axis option help', () => {
  beforeEach(() => {
    mountControls();
  });

  it('keeps metric help in the open #y-axis-select menu, not the closed control', async () => {
    expect(
      get('#y-axis-select').parentElement!.querySelector('[data-slot="info-help"]'),
    ).toBeNull();
    click(get('#y-axis-select'));
    const help = await eventually(() => testId('option-help-y_tpPerGpu'));
    expect(isVisible(help)).toBe(true);
    pointer(help, 'pointerover');
    const content = await eventually(() => testId('option-help-content-y_tpPerGpu'));
    expect(isVisible(content)).toBe(true);
    await eventually(() => expect(content.textContent).toContain('Rate of total tokens'));
    expect(get('#y-axis-select').getAttribute('aria-expanded')).toBe('true');
  });

  it('keeps hover help readable across the pointer gap without taking search focus', async () => {
    await openMenu('yaxis-metric-selector');
    type(searchInput(), 'Total Tokens per $1 TCO');
    await eventually(() => testId('option-help-y_tokensPerDollarH'));
    pointer(testId('option-help-y_tokensPerDollarH'), 'pointerover');
    const content = await eventually(() => testId('option-help-content-y_tokensPerDollarH'));
    await eventually(() => expect(content.textContent).toContain('infrastructure spend'));
    expect(isVisible(content)).toBe(true);
    expect(document.activeElement).toBe(searchInput());
    useFakeTimers();
    pointer(testId('option-help-y_tokensPerDollarH'), 'pointerout');
    tick(100);
    pointer(content, 'pointerover');
    tick(300);
    expect(isVisible(testId('option-help-content-y_tokensPerDollarH'))).toBe(true);
    pointer(content, 'pointerout');
    tick(300);
    expect($('[data-testid="option-help-content-y_tokensPerDollarH"]')).toBeNull();
    expect(document.activeElement).toBe(searchInput());
    expect(searchInput().value).toBe('Total Tokens per $1 TCO');
    expect(stubs.setSelectedYAxisMetric).not.toHaveBeenCalled();
    expect(expanded('yaxis-metric-selector')).toBe('true');
  });

  it('dismisses hover help with Escape and still allows clicking it to keep it open', async () => {
    await openMenu('x-axis-mode-selector');
    pointer(testId('option-help-e2e'), 'pointerover');
    await eventually(() => expect(isVisible(testId('option-help-content-e2e'))).toBe(true));
    press('Escape');
    await eventually(() => expect($('[data-testid="option-help-content-e2e"]')).toBeNull());
    expect(expanded('x-axis-mode-selector')).toBe('true');
    useFakeTimers();
    const help = testId('option-help-e2e');
    pointer(help, 'pointerout');
    pointer(help, 'pointerover');
    click(help);
    pointer(help, 'pointerout');
    tick(300);
    useRealTimers();
    const content = await eventually(() => testId('option-help-content-e2e'));
    expect(isVisible(content)).toBe(true);
    type(content, '{esc}');
    await eventually(() => expect(document.activeElement).toBe(testId('option-help-e2e')));
    expect(stubs.setSelectedXAxisMode).not.toHaveBeenCalled();
  });

  it('opens descriptions and formulas without selecting an option or losing the search', async () => {
    await openMenu('yaxis-metric-selector');
    type(searchInput(), 'Total Tokens per $1 TCO');
    click(await eventually(() => testId('option-help-y_tokensPerDollarH')));
    const content = await eventually(() => testId('option-help-content-y_tokensPerDollarH'));
    expect(isVisible(content)).toBe(true);
    await eventually(() => expect(content.textContent).toContain('infrastructure spend'));
    expect(get('code', content).textContent).toBe(
      'tok/$ = (total tok/s/chip × 3,600) ÷ all-in cost per chip-hour ($)',
    );
    expect(stubs.setSelectedYAxisMetric).not.toHaveBeenCalled();
    expect(expanded('yaxis-metric-selector')).toBe('true');
    type(content, '{esc}');
    await eventually(() =>
      expect(document.activeElement).toBe(testId('option-help-y_tokensPerDollarH')),
    );
    expect(searchInput().value).toBe('Total Tokens per $1 TCO');
    click(get('[data-select-option][data-value="y_tokensPerDollarH"]'));
    expect(stubs.setSelectedYAxisMetric).toHaveBeenCalledExactlyOnceWith('y_tokensPerDollarH');
    await eventually(() => expect(expanded('yaxis-metric-selector')).toBe('false'));
  });

  it('navigates to help with arrow keys and restores focus on Escape', async () => {
    await openMenu('x-axis-mode-selector');
    await eventually(() =>
      expect(document.activeElement).toBe(testId('x-axis-mode-interactivity')),
    );
    type(testId('x-axis-mode-interactivity'), '{downarrow}{rightarrow}');
    await eventually(() => expect(document.activeElement).toBe(testId('option-help-e2e')));
    click(testId('option-help-e2e'));
    const content = await eventually(() => testId('option-help-content-e2e'));
    expect(content.textContent).toContain('total wall-clock time');
    type(content, '{esc}');
    await eventually(() => expect(document.activeElement).toBe(testId('option-help-e2e')));
    type(testId('option-help-e2e'), '{leftarrow}');
    await eventually(() => expect(document.activeElement).toBe(testId('x-axis-mode-e2e')));
    type(testId('x-axis-mode-e2e'), '{esc}');
    await eventually(() => {
      expect(document.activeElement).toBe(testId('x-axis-mode-selector'));
      expect(expanded('x-axis-mode-selector')).toBe('false');
    });
    expect(stubs.setSelectedXAxisMode).not.toHaveBeenCalled();
  });
});

describe('Workflow run dropdown', () => {
  const availableRuns = {
    '12345678': {
      runId: '12345678',
      runDate: '2025-03-01',
      runUrl: 'https://github.com/SemiAnalysisAI/InferenceX/actions/runs/12345678',
      conclusion: 'success',
    },
    '12345679': {
      runId: '12345679',
      runDate: '2025-03-01',
      runUrl: 'https://github.com/SemiAnalysisAI/InferenceX/actions/runs/12345679',
      conclusion: 'failure',
    },
  };

  it('steps between runs and keeps date navigation, status, run selection, and external links', async () => {
    mount(<WorkflowInfoDisplay />, { inference: { availableRuns }, globalFilters: {} });
    expect(get<HTMLButtonElement>('[aria-label="Previous run"]').disabled).toBe(true);
    expect(isVisible(get('[aria-label="Previous available date"]'))).toBe(true);
    expect(isVisible(get('[aria-label="Next available date"]'))).toBe(true);
    expect(get('#run-select').textContent).toContain('Run 1/2');
    expect($('#run-select [aria-label="Run succeeded"]')).not.toBeNull();
    const openRun = vi.fn();
    stubGlobal('open', openRun);
    click(get('#run-select [data-external-link] svg'));
    expect(get('#run-select').getAttribute('aria-expanded')).toBe('false');
    expect(openRun).toHaveBeenCalledExactlyOnceWith(
      availableRuns['12345678'].runUrl,
      '_blank',
      'noopener,noreferrer',
    );
    click(get('#run-select'));
    click(await eventually(() => contains('[role="option"]', 'Run 2/2')));
    expect(stubs.setSelectedRunId).toHaveBeenCalledExactlyOnceWith('12345679');
    await eventually(() => expect(get('#run-select').getAttribute('aria-expanded')).toBe('false'));
    click(get('[aria-label="Next run"]'));
    expect(stubs.setSelectedRunId).toHaveBeenCalledWith('12345679');
  });
});
