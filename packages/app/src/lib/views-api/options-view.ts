import {
  FW_REGISTRY,
  getModelReleaseDate,
  GPU_VENDOR_KEYS,
  HW_REGISTRY,
  INTERCHANGEABLE_RELEASE_MODEL,
  modelDrafterVariants,
  publishedTdp,
  scenarioToIslOsl,
  SPEC_METHOD_KEYS,
} from '@semianalysisai/inferencex-constants';

import { X_AXIS_MODES } from '@/components/inference/hooks/chart-data-core';
import {
  DEFAULT_METRIC_CONFIG_KEY,
  METRIC_CONTROL_GROUPS,
  METRIC_REGISTRY,
  PRIMARY_Y_AXIS_METRICS,
  type MetricKey,
} from '@/components/inference/metric-registry';
import { LIFECYCLE_DEFAULTS, LIFECYCLE_METRICS } from '@/components/calculator/lifecycle';
import { FRAMEWORK_FAMILIES, POWER_TIER_ORDER } from '@/components/inference/utils/quickFilters';
import { DEFAULT_RELIABILITY_RANGE, RELIABILITY_RANGES } from '@/components/reliability/aggregate';
import { segmentForScenario } from '@/lib/compare/compare-scenario-route';
import { COMPARE_MODEL_SLUGS } from '@/lib/compare/compare-slug';
import {
  getModelCategory,
  getScenarioLabel,
  getScenarioCategoryForModel,
  isScenarioDeprecated,
  Model,
  MODEL_OPTIONS,
  PERCENTILE_OPTIONS,
  PRECISION_OPTIONS,
  Scenario,
  SCENARIO_OPTIONS,
  scenarioKind,
} from '@/lib/catalog/data-mappings';
import { frameworkFamily } from '@/lib/catalog/framework-family';
import { DEFAULT_MEMORY_BASIS } from '@/lib/benchmarks/memory-basis';
import {
  OVERVIEW_ENGINE_SCOPES,
  OVERVIEW_HARDWARE,
  OVERVIEW_HISTORY_WINDOWS,
  OVERVIEW_SCENARIOS,
  OVERVIEW_TIERS,
} from '@/lib/overview/overview-data';
import { unitFromLabel } from '@/lib/views-api/legend';
import {
  CALCULATOR_DEFAULT_TARGET,
  CALCULATOR_MODE_VALUES,
  COST_PROVIDER_VALUES,
  COST_TYPE_VALUES,
  DEFAULT_COST_PROVIDER,
  DEFAULT_COST_TYPE,
  DEFAULT_TOKEN_BASIS,
  DEPLOYMENT_MODES,
  MEMORY_BASIS_VALUES,
  TOKEN_BASIS_VALUES,
  resolveModelParam,
  SPEC_MODES,
  VENDOR_VALUES,
} from '@/lib/views-api/params';

const COMPARE_SLUG_BY_DISPLAY = new Map(
  COMPARE_MODEL_SLUGS.map((entry) => [entry.displayName, entry.slug]),
);

const METRIC_GROUP_BY_CONFIG_KEY = new Map<string, string>();
for (const group of METRIC_CONTROL_GROUPS) {
  for (const configKey of group.metrics) {
    METRIC_GROUP_BY_CONFIG_KEY.set(configKey, group.label);
  }
}

/** Fleet-lifecycle defaults as the views expose them (cache ratio as a percent). */
const lifecycleDefaults = {
  rampMonths: LIFECYCLE_DEFAULTS.rampMonths,
  cachedInputPricePercent: LIFECYCLE_DEFAULTS.cachedInputPct,
  mtbiDays: LIFECYCLE_DEFAULTS.mtbiDays,
  recoveryHours: LIFECYCLE_DEFAULTS.recoveryHours,
};

/**
 * Every option domain the `/api/v1/views/*` endpoints accept, straight from the
 * registries the dashboard renders its controls from. The route serves it and
 * the API reference takes its example from it.
 */
export function buildOptionsPayload() {
  const models = MODEL_OPTIONS.map((model) => {
    const { dbModelKeys } = resolveModelParam(model);
    const deprecatedScenarios = SCENARIO_OPTIONS.filter(
      (scenario) => getScenarioCategoryForModel(scenario, model) === 'deprecated',
    );
    return {
      name: model as string,
      dbKeys: dbModelKeys,
      interchangeableReleases: dbModelKeys.some((key) => key in INTERCHANGEABLE_RELEASE_MODEL),
      category: getModelCategory(model),
      releaseDate: getModelReleaseDate(model),
      compareSlug: COMPARE_SLUG_BY_DISPLAY.get(model) ?? null,
      deprecatedScenarios,
      deprecatedSequences: deprecatedScenarios,
      // The model's drafter graphs, default first: the values `engine` accepts for it.
      engines: modelDrafterVariants(model).map(({ id, label, labelZh, nonStandardized }) => ({
        id,
        label,
        labelZh,
        nonStandardized: nonStandardized === true,
      })),
    };
  });

  const scenarios = SCENARIO_OPTIONS.map((scenario) => {
    const islOsl = scenarioToIslOsl(scenario);
    return {
      key: scenario as string,
      label: getScenarioLabel(scenario),
      labelZh: getScenarioLabel(scenario, 'zh'),
      urlSegment: segmentForScenario(scenario),
      isl: islOsl?.isl ?? null,
      osl: islOsl?.osl ?? null,
      kind: scenarioKind(scenario),
      deprecated: isScenarioDeprecated(scenario),
    };
  });

  const hardware = Object.entries(HW_REGISTRY).map(([key, entry]) => ({
    key,
    label: entry.label,
    vendor: GPU_VENDOR_KEYS[key],
    arch: entry.arch,
    // Null for an unverified TDP and for one that is only a modeling assumption.
    tdpW: publishedTdp(entry),
    costPerHour: { h: entry.costh, r: entry.costr },
  }));

  const frameworks = Object.entries(FW_REGISTRY).map(([key, entry]) => ({
    key,
    label: entry.label,
    family: frameworkFamily(key) ?? null,
  }));

  const metrics = (Object.keys(METRIC_REGISTRY) as MetricKey[]).map((key) => {
    const entry = METRIC_REGISTRY[key];
    const configKey = `y_${key}`;
    return {
      key,
      configKey,
      label: entry.label,
      labelZh: entry.labelZh,
      unit: unitFromLabel(entry.label),
      polarity: 'polarity' in entry ? entry.polarity : null,
      group: METRIC_GROUP_BY_CONFIG_KEY.get(configKey) ?? null,
      source: 'source' in entry ? entry.source : 'benchmark',
    };
  });

  return {
    models,
    scenarios,
    sequences: scenarios,
    precisions: PRECISION_OPTIONS,
    hardware,
    frameworks,
    specMethods: [...SPEC_METHOD_KEYS].toSorted(),
    percentiles: PERCENTILE_OPTIONS,
    xAxisModes: X_AXIS_MODES,
    fixedSequenceStatistics: ['median', 'mean'],
    scaleModes: ['auto', 'linear', 'log'],
    metrics,
    primaryYAxisMetrics: PRIMARY_Y_AXIS_METRICS,
    quickFilters: {
      vendors: VENDOR_VALUES,
      frameworkFamilies: FRAMEWORK_FAMILIES.map((family) => family.key),
      deployments: DEPLOYMENT_MODES,
      // `deployment=agg` selects both aggregated modes, like the page's Agg pill.
      deploymentAliases: { agg: ['single-node', 'multi-node'] },
      specModes: SPEC_MODES,
      powerTiers: POWER_TIER_ORDER,
      // Topology keys depend on the model and scenario; views/inference lists them.
      topologies: {
        dynamic: true,
        source: '/api/v1/views/inference',
        field: 'availableTopologies',
      },
    },
    tokenBases: TOKEN_BASIS_VALUES,
    memoryBases: MEMORY_BASIS_VALUES,
    reliabilityRanges: RELIABILITY_RANGES,
    overview: {
      tiers: OVERVIEW_TIERS,
      hardware: OVERVIEW_HARDWARE,
      engines: OVERVIEW_ENGINE_SCOPES,
      windows: ['hardware', ...OVERVIEW_HISTORY_WINDOWS],
      scenarios: OVERVIEW_SCENARIOS,
    },
    calculator: {
      modes: CALCULATOR_MODE_VALUES,
      costProviders: COST_PROVIDER_VALUES,
      costTypes: COST_TYPE_VALUES,
      defaults: {
        target: CALCULATOR_DEFAULT_TARGET,
        mode: CALCULATOR_MODE_VALUES[0],
        costProvider: DEFAULT_COST_PROVIDER,
        costType: DEFAULT_COST_TYPE,
        ...lifecycleDefaults,
      },
    },
    fleet: {
      metrics: LIFECYCLE_METRICS,
      defaults: lifecycleDefaults,
    },
    defaults: {
      model: Model.DeepSeek_V4_Pro as string,
      scenario: Scenario.EightK_OneK as string,
      sequence: Scenario.EightK_OneK as string,
      metric: DEFAULT_METRIC_CONFIG_KEY,
      percentile: 'p90',
      xmode: 'interactivity',
      xstat: 'median',
      serviceCompare: false,
      roleShare: false,
      powerFit: false,
      powerBreakdown: false,
      xmetric: 'p90_ttft',
      tokenBasis: DEFAULT_TOKEN_BASIS,
      memoryBasis: DEFAULT_MEMORY_BASIS,
      scale: 'auto',
      precisions: 'auto',
      target: CALCULATOR_DEFAULT_TARGET,
      optimal: true,
      best: 'model-and-sequence-dependent',
      reliabilityRange: DEFAULT_RELIABILITY_RANGE,
    },
  };
}
