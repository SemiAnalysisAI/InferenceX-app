'use client';

import { usePathname } from 'next/navigation';

import {
  type ReactNode,
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';

import {
  DISPLAY_MODEL_TO_DB,
  type DrafterVariant,
  drafterVariantClaims,
  engineFamilyOf,
  modelDrafterVariants,
  resolveDrafterVariant,
  rowInDrafterVariant,
} from '@semianalysisai/inferencex-constants';
import { type QueryClient, useQueryClient } from '@tanstack/react-query';

const useIsomorphicLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect;
const subscribeNoop = () => () => {};

function isEnumValue<T extends Record<string, string>>(e: T, v: string): v is T[keyof T] {
  return (Object.values(e) as string[]).includes(v);
}

import { useAvailability } from '@/hooks/api/use-availability';
import { isVideoModelId } from '@/components/video-benchmark/models';
import { isPowerXPathname } from '@/lib/routing/dashboard-routes';
import { useWorkflowInfo, workflowInfoQueryOptions } from '@/hooks/api/use-workflow-info';
import { useUrlState } from '@/hooks/useUrlState';
import { useFeatureGate } from '@/lib/runtime/use-feature-gate';
import {
  hasExplicitUrlParam,
  peekNavigationUrlParams,
  refreshUrlParams,
  type UrlStateKey,
  type UrlStateParams,
} from '@/lib/routing/url-state';
import {
  DEFAULT_ROUTE_MODEL,
  modelRoutePathnameRewrite,
  routeModelForPathname,
  tabDefaultModelForPathname,
} from '@/lib/routing/model-routes';
import { replaceClientPathname } from '@/lib/routing/client-navigation';
import { type AvailableModelScenario, useUnofficialRun } from '@/providers/unofficial-run-provider';
import type { RunInfo } from '@/components/inference/types';
import {
  getModelDefaultPrecisions,
  isScenarioHiddenForModel,
  Model,
  MODEL_OPTIONS,
  isModelVisible,
  isRegisteredModel,
  modelRequiresFeatureGate,
  modelRequiresObservations,
  Precision,
  PRECISION_OPTIONS,
  Scenario,
  SCENARIO_OPTIONS,
} from '@/lib/catalog/data-mappings';
import { inferenceModelForPathname } from '@/lib/routing/inference-model-slug';
import { setInferenceNavigationModel } from '@/lib/routing/inference-navigation-state';
import { computeAutoSwitchDecision } from '@/lib/benchmarks/unofficial-run-auto-switch';
import {
  countCurvesByPrecision,
  resolveEffectivePrecisions,
} from '@/lib/benchmarks/default-precisions';
import { resolveEffectiveScenario, type ScenarioChips } from '@/lib/benchmarks/default-scenario';
import type { WorkflowInfoResponse } from '@/lib/api/api';
import {
  type AvailabilityIndex,
  type AvailabilityLine,
  datesOfLines,
  linesForModels,
} from '@/lib/benchmarks/availability-index';
import { DEFAULT_TCO_BASIS, tcoBasisFromParam, type TcoBasis } from '@/lib/catalog/constants';
import { DEFAULT_CHIP_BASIS, type ChipBasis } from '@/lib/benchmarks/chip-basis';

const RUNDATE_RE = /^\d{4}-\d{2}-\d{2}$/u;
const RUNID_RE = /^[A-Za-z0-9_-]{1,64}$/u;

const APP_DEFAULT_SCENARIO = Scenario.EightK_OneK;

export interface GlobalFilterSelectionContextType {
  selectedModel: Model;
  /** The selected model's drafter, or null for a model served with one drafter. */
  selectedDrafter: DrafterVariant | null;
  /** False where every engine shares one graph (compare pages); the selector lists models once. */
  engineSplit: boolean;
  selectedScenario: Scenario;
  selectedPrecisions: string[];
  tcoBasis: TcoBasis;
  /** Which chips divide disaggregated input/output throughput. */
  chipBasis: ChipBasis;
  effectiveScenario: Scenario;
  scenarioResolved: boolean;
  effectivePrecisions: string[];
}

export interface ModelSelectionOptions {
  /**
   * Defaults to true. Pass false for programmatic corrections so the path sync they cause is not
   * recorded as a virtual pageview.
   */
  userSelection?: boolean;
}

export interface GlobalFilterActionsContextType {
  setTcoBasis: (basis: TcoBasis) => void;
  setChipBasis: (basis: ChipBasis) => void;
  setSelectedModel: (model: Model, options?: ModelSelectionOptions) => void;
  /** Select a model together with one of its drafters (`null` for its default). */
  setSelectedModelDrafter: (model: Model, drafter: string | null) => void;
  setSelectedScenario: (scenario: Scenario) => void;
  setSelectedPrecisions: (precisions: string[]) => void;
  setSelectedRunDate: (date: string) => void;
  setSelectedRunId: (id: string) => void;
  /** The provider's request and selection after `change`, or null when it would ignore it. */
  previewFilterChange: (change: FilterChange) => FilterPreview | null;
  /** PowerX's video page sets the VideoGenX models it offers; `undefined` when it unmounts. */
  setVideoOffers: (offers: readonly AvailableModelScenario[] | undefined) => void;
}

export interface GlobalFilterRunContextType {
  selectedRunDate: string;
  selectedRunDateRev: number;
  selectedRunId: string;
  effectiveRunDate: string;
}

export interface GlobalFilterAvailabilityContextType {
  availableModels: Model[];
  availableScenarios: Scenario[];
  scenarioChips: ScenarioChips;
  availablePrecisions: string[];
  availableDates: string[];
  availability: AvailabilityIndex | undefined;
  availabilitySettled: boolean;
  availabilityError: string | null;
  availabilityIsError: boolean;
  retryAvailability: () => void;
}

export interface GlobalFilterWorkflowContextType {
  availableRuns: Record<string, RunInfo>;
  workflowLoading: boolean;
  workflowError: string | null;
}

export const GlobalFilterSelectionContext = createContext<
  GlobalFilterSelectionContextType | undefined
>(undefined);
export const GlobalFilterActionsContext = createContext<GlobalFilterActionsContextType | undefined>(
  undefined,
);
export const GlobalFilterRunContext = createContext<GlobalFilterRunContextType | undefined>(
  undefined,
);
export const GlobalFilterAvailabilityContext = createContext<
  GlobalFilterAvailabilityContextType | undefined
>(undefined);
export const GlobalFilterWorkflowContext = createContext<
  GlobalFilterWorkflowContextType | undefined
>(undefined);

export function buildRunInfo(data: WorkflowInfoResponse): Record<string, RunInfo> {
  const changelogsByRunId = new Map<string, (typeof data.changelogs)[number][]>();
  for (const changelog of data.changelogs) {
    const runId = String(changelog.workflow_run_id);
    const indexed = changelogsByRunId.get(runId);
    if (indexed) indexed.push(changelog);
    else changelogsByRunId.set(runId, [changelog]);
  }

  const runs: Record<string, RunInfo> = {};
  for (const run of data.runs) {
    const runId = String(run.github_run_id);
    const runChangelogs = changelogsByRunId.get(runId) ?? [];
    runs[runId] = {
      runId,
      runDate: run.created_at,
      runUrl: run.html_url ? `${run.html_url}/attempts/${run.run_attempt}` : '',
      conclusion: run.conclusion,
      ...(runChangelogs.length > 0 && {
        changelog: {
          entries: runChangelogs.map((changelog) => ({
            config_keys: changelog.config_keys,
            description: changelog.description,
            pr_link: changelog.pr_link,
            head_ref: changelog.head_ref,
            append_only: changelog.append_only,
          })),
        },
      }),
    };
  }
  return runs;
}

export function resolveEffectiveRunDate(
  requestedDate: string,
  availableDates: readonly string[],
  requestedExplicitly: boolean,
): string {
  if (availableDates.length === 0) return requestedDate;
  if (requestedExplicitly && requestedDate && availableDates.includes(requestedDate)) {
    return requestedDate;
  }
  return availableDates.at(-1)!;
}

export function latestRunId(availableRuns: Readonly<Record<string, RunInfo>>): string {
  let latest = '';
  let latestDate = '';
  for (const [runId, info] of Object.entries(availableRuns)) {
    const runDate = info.runDate ?? '';
    if (!latest || runDate >= latestDate) {
      latest = runId;
      latestDate = runDate;
    }
  }
  return latest;
}

export function resolveEffectiveRunId(
  requestedRunId: string,
  availableRuns: Readonly<Record<string, RunInfo>>,
): string {
  if (Object.keys(availableRuns).length === 0) return '';
  if (requestedRunId && Object.hasOwn(availableRuns, requestedRunId)) return requestedRunId;
  return latestRunId(availableRuns);
}

export function getRequestedRunUrlParams(
  requestedRunDate: string,
  requestedRunId: string,
): Pick<UrlStateParams, 'g_rundate' | 'g_runid'> {
  return {
    g_rundate: requestedRunDate,
    g_runid: requestedRunId,
  };
}

/** Seed precisions the catalog knows, in their given order. */
export function validPrecisions(precisions: readonly string[] | undefined): string[] {
  return (precisions ?? []).filter((p) => (PRECISION_OPTIONS as readonly string[]).includes(p));
}

/** The model the provider requests on mount, before the route and URL params apply. */
export function initialRequestedModel(
  initialModel: Model | undefined,
  pathname: string | null | undefined,
): Model {
  return (
    initialModel ??
    routeModelForPathname(pathname) ??
    tabDefaultModelForPathname(pathname) ??
    DEFAULT_ROUTE_MODEL
  );
}

/** The scenario the provider selects on mount. `urlScenario` is an explicit `i_seq` value. */
export function initialSelectedScenario(
  initialScenario: Scenario | undefined,
  urlScenario: string | undefined,
): Scenario {
  if (initialScenario) return initialScenario;
  if (urlScenario && Object.values(Scenario).includes(urlScenario as Scenario)) {
    return urlScenario as Scenario;
  }
  return Scenario.EightK_OneK;
}

/** A gated model renders as a public one until the gate unlocks. */
export function visibleSelectedModel(requested: Model, featureGateUnlocked: boolean): Model {
  return isModelVisible(requested, featureGateUnlocked) ? requested : Model.DeepSeek_V4_1_Flash;
}

export interface FilterNavigationOverrides {
  model?: Model;
  /** An explicit `i_seq`, which also marks the sequence explicit. */
  sequence?: Scenario;
  precisions?: { selected: string[]; explicit: boolean };
  /** An explicit `g_rundate`, which also marks the run date explicit. */
  runDate?: string;
  runId?: string;
  tcoBasis: TcoBasis;
  chipBasis?: ChipBasis;
  /** The engine graph of a model split by engine: `g_engine`, or the one with the link's chips. */
  drafter?: string;
}

/**
 * The engine graph with the most of `hwKeys`, the earlier one on a tie. Null when no graph of the
 * model claims any of them.
 */
function drafterForHardware(model: string, hwKeys: readonly string[]): string | null {
  const families = hwKeys.flatMap((hwKey) => engineFamilyOf(hwKey.split('_')[1]) ?? []);
  let best: string | null = null;
  let most = 0;
  for (const { id, engineFamily, drafterEngines } of modelDrafterVariants(model)) {
    const shown = families.filter(
      (family) => family === engineFamily || drafterEngines?.includes(family),
    ).length;
    if (shown > most) {
      best = id;
      most = shown;
    }
  }
  return best;
}

/**
 * Selections the provider applies when `pathname` mounts or changes. The route's model wins over
 * the remembered `g_model` unless the URL names one.
 */
export function resolveFilterNavigationOverrides({
  pathname,
  getUrlParam,
  hasExplicitUrlParam: isExplicit,
  initialPrecisions,
  initialChipBasis,
}: {
  pathname: string | null | undefined;
  getUrlParam: (key: UrlStateKey) => string | undefined;
  hasExplicitUrlParam: (key: UrlStateKey) => boolean;
  /** The provider's `initialPrecisions`, already passed through `validPrecisions`. */
  initialPrecisions: string[];
  initialChipBasis: ChipBasis | undefined;
}): FilterNavigationOverrides {
  const overrides: FilterNavigationOverrides = {
    tcoBasis: tcoBasisFromParam(getUrlParam('g_tco')),
  };

  const tabModel = tabDefaultModelForPathname(pathname);
  if (tabModel) overrides.model = tabModel;
  const routeModel = routeModelForPathname(pathname);
  if (routeModel) overrides.model = routeModel;
  const pathModel = inferenceModelForPathname(pathname);
  if (pathModel !== null) overrides.model = pathModel;
  // A page with a model of its own ignores one remembered from another page.
  if (isExplicit('g_model') || overrides.model === undefined) {
    const urlModel = getUrlParam('g_model');
    if (
      urlModel !== undefined &&
      (isEnumValue(Model, urlModel) || (isPowerXPathname(pathname) && isVideoModelId(urlModel)))
    )
      overrides.model = urlModel as Model;
  }

  if (isExplicit('i_seq')) {
    const urlScenario = getUrlParam('i_seq');
    if (urlScenario !== undefined && isEnumValue(Scenario, urlScenario)) {
      overrides.sequence = urlScenario;
    }
  }

  const urlPrec = isExplicit('i_prec') ? getUrlParam('i_prec') : undefined;
  if (urlPrec) {
    const precs = validPrecisions(urlPrec.split(','));
    if (precs.length > 0) overrides.precisions = { selected: precs, explicit: true };
  } else if (pathModel !== null) {
    overrides.precisions = {
      selected: initialPrecisions.length > 0 ? initialPrecisions : [Precision.FP4],
      explicit: initialPrecisions.length > 0,
    };
  }

  if (isExplicit('g_rundate')) {
    const urlRunDate = getUrlParam('g_rundate');
    if (urlRunDate !== undefined && RUNDATE_RE.test(urlRunDate)) overrides.runDate = urlRunDate;
  }
  if (isExplicit('g_runid')) {
    const urlRunId = getUrlParam('g_runid');
    if (urlRunId !== undefined && RUNID_RE.test(urlRunId)) overrides.runId = urlRunId;
  }
  // Profit-estimator routes carry no g_chips segment. Keep the session's basis there instead of
  // resetting it, and apply it again on return. Embeds resolve their own basis server-side
  // (`initialChipBasis`), and the URL must not override it on the client.
  if (initialChipBasis === undefined && isExplicit('g_chips')) {
    overrides.chipBasis = getUrlParam('g_chips') === 'total' ? 'total' : DEFAULT_CHIP_BASIS;
  }
  const urlEngine = isExplicit('g_engine') ? getUrlParam('g_engine') : undefined;
  if (urlEngine) {
    overrides.drafter = urlEngine;
  } else if (overrides.model !== undefined) {
    const linkedChips = (['i_gpus', 'i_active'] as const).flatMap((key) =>
      isExplicit(key) ? (getUrlParam(key)?.split(',') ?? []) : [],
    );
    overrides.drafter = drafterForHardware(overrides.model, linkedChips) ?? undefined;
  }
  return overrides;
}

export interface FilterRequest {
  /** The rendered model, after the feature gate. */
  model: Model;
  selectedScenario: Scenario;
  scenarioExplicit: boolean;
  selectedPrecisions: string[];
  precisionExplicit: boolean;
  requestedRunDate: string;
  requestedRunDateExplicit: boolean;
  requestedRunId: string;
  /** The requested drafter id; resolves to the model's default when absent or unknown. */
  drafter?: string | null;
}

/**
 * The selection a freshly mounted provider settles on once its mount-time navigation pass has
 * run. It combines the `useState` initializers with `resolveFilterNavigationOverrides`.
 */
export function resolveMountedFilterRequest({
  pathname,
  initialModel,
  initialScenario,
  initialPrecisions,
  initialRunDate,
  initialRunId,
  getUrlParam,
  hasExplicitUrlParam: isExplicit,
  featureGateUnlocked,
}: {
  pathname: string;
  initialModel?: Model;
  initialScenario?: Scenario;
  initialPrecisions?: string[];
  initialRunDate?: string;
  initialRunId?: string;
  getUrlParam: (key: UrlStateKey) => string | undefined;
  hasExplicitUrlParam: (key: UrlStateKey) => boolean;
  featureGateUnlocked: boolean;
}): FilterRequest {
  const seedPrecisions = validPrecisions(initialPrecisions);
  const overrides = resolveFilterNavigationOverrides({
    pathname,
    getUrlParam,
    hasExplicitUrlParam: isExplicit,
    initialPrecisions: seedPrecisions,
    initialChipBasis: undefined,
  });
  const requestedModel = overrides.model ?? initialRequestedModel(initialModel, pathname);
  return {
    model: visibleSelectedModel(requestedModel, featureGateUnlocked),
    selectedScenario:
      overrides.sequence ??
      initialSelectedScenario(
        initialScenario,
        isExplicit('i_seq') ? getUrlParam('i_seq') : undefined,
      ),
    scenarioExplicit: overrides.sequence !== undefined || initialScenario !== undefined,
    selectedPrecisions:
      overrides.precisions?.selected ??
      (seedPrecisions.length > 0 ? seedPrecisions : [Precision.FP4]),
    precisionExplicit: overrides.precisions?.explicit ?? seedPrecisions.length > 0,
    requestedRunDate: overrides.runDate ?? initialRunDate ?? '',
    requestedRunDateExplicit:
      overrides.runDate !== undefined || initialRunDate !== undefined || isExplicit('g_rundate'),
    requestedRunId: overrides.runId ?? initialRunId ?? '',
    // Share links name the engine graph; route warming must resolve the same one.
    drafter: overrides.drafter ?? null,
  };
}

/** A stable key of the overlay engines loaded for `model`. */
export function overlayEnginesKey(
  unofficialAvailable: readonly AvailableModelScenario[],
  model: string,
): string {
  return [
    ...new Set(
      unofficialAvailable
        .filter((entry) => entry.model === model)
        .flatMap((entry) => entry.engines ?? [])
        .map((engine) => `${engine.framework}|${engine.specMethod}`),
    ),
  ]
    .toSorted()
    .join(',');
}

/**
 * The engine variant an unofficial run's overlay belongs to when every one of its points for
 * `model` that a variant claims is claimed by that one variant; null otherwise.
 */
export function overlayOnlyDrafter(
  unofficialAvailable: readonly AvailableModelScenario[],
  model: string,
): string | null {
  const variants = modelDrafterVariants(model);
  if (variants.length === 0) return null;
  const engines = unofficialAvailable
    .filter((entry) => entry.model === model)
    .flatMap((entry) => entry.engines ?? []);
  const matched = new Set(
    variants
      .filter((v) =>
        engines.some((engine) => drafterVariantClaims(v, engine.specMethod, engine.framework)),
      )
      .map((v) => v.id),
  );
  return matched.size === 1 ? [...matched][0]! : null;
}

export function modelDbKeys(model: string): string[] {
  return DISPLAY_MODEL_TO_DB[model] ?? [model];
}

/** Availability lines on the engine variant's graph: its engine's and other engines' lines. */
export function drafterLines<T extends { spec_method: string; framework: string }>(
  lines: readonly T[],
  drafter: DrafterVariant | null,
): readonly T[] {
  return drafter === null
    ? lines
    : lines.filter((line) => rowInDrafterVariant(drafter, line.spec_method, line.framework));
}

export function resolveAvailableModels(
  availability: AvailabilityIndex | undefined,
  unofficialAvailable: readonly AvailableModelScenario[],
  featureGateUnlocked: boolean,
): Model[] {
  const unofficialModels = new Set(unofficialAvailable.map((a) => a.model));
  const registered = MODEL_OPTIONS.filter((m) => {
    if (!isModelVisible(m, featureGateUnlocked)) return false;
    if (unofficialModels.has(m)) return true;
    if (!availability) return !modelRequiresObservations(m);
    return modelDbKeys(m).some((key) => availability.linesByModel.has(key));
  });
  const unregistered = [...unofficialModels].filter((m) => !isRegisteredModel(m)).toSorted();
  return [...registered, ...unregistered];
}

/** The chips measured per scenario. A loaded run counts as one more chip. */
export function resolveScenarioChips(
  modelLines: readonly AvailabilityLine[],
  unofficialAvailable: readonly AvailableModelScenario[],
  selectedModel: Model,
): ScenarioChips {
  const chips = new Map<string, Set<string>>();
  const add = (scenario: string, chip: string) =>
    chips.set(scenario, (chips.get(scenario) ?? new Set()).add(chip));
  for (const line of modelLines) if (line.sequence !== null) add(line.sequence, line.hardware);
  for (const run of unofficialAvailable) {
    if (run.model === selectedModel) add(run.sequence, 'unofficial');
  }
  return chips;
}

export function resolveAvailableScenarios(chips: ScenarioChips, selectedModel: Model): Scenario[] {
  const merged = ([...chips.keys()] as Scenario[]).filter(
    (s) => !isScenarioHiddenForModel(selectedModel, s),
  );
  return merged.length > 0
    ? merged
    : SCENARIO_OPTIONS.filter((scenario) => !isScenarioHiddenForModel(selectedModel, scenario));
}

export function isAvailabilityLoaded(
  availability: AvailabilityIndex | undefined,
  unofficialAvailable: readonly AvailableModelScenario[],
  selectedModel: Model,
): boolean {
  return availability !== undefined || unofficialAvailable.some((a) => a.model === selectedModel);
}

export function unofficialPrecisionsFor(
  unofficialAvailable: readonly AvailableModelScenario[],
  selectedModel: Model,
  scenario: Scenario,
): string[] {
  return unofficialAvailable
    .filter((a) => a.model === selectedModel && a.sequence === scenario)
    .flatMap((a) => a.precisions);
}

export function resolveAvailablePrecisions(
  availability: AvailabilityIndex | undefined,
  scenarioLines: readonly AvailabilityLine[],
  unofficialPrecisions: readonly string[],
): string[] {
  if (!availability) {
    return unofficialPrecisions.length > 0
      ? [...new Set(unofficialPrecisions)].toSorted()
      : ['fp4'];
  }
  const dbPrecs = scenarioLines.map((line) => line.precision);
  const merged = [...new Set([...dbPrecs, ...unofficialPrecisions])].toSorted();
  return merged.length > 0 ? merged : ['fp4'];
}

export function resolveSelectionPrecisions({
  selectedPrecisions,
  availablePrecisions,
  curveCounts,
  unofficialPrecisions,
  explicit,
  selectedModel,
  sequence: scenario,
}: {
  selectedPrecisions: string[];
  availablePrecisions: string[];
  curveCounts: Record<string, number>;
  unofficialPrecisions: string[];
  explicit: boolean;
  selectedModel: Model;
  sequence: Scenario;
}): string[] {
  return resolveEffectivePrecisions({
    selectedPrecisions,
    availablePrecisions,
    curveCounts,
    unofficialPrecisions,
    explicit,
    modelDefaultPrecisions: getModelDefaultPrecisions(selectedModel, scenario),
  });
}

export function resolveAvailableDates(
  availability: AvailabilityIndex | undefined,
  scenarioLines: readonly AvailabilityLine[],
  effectivePrecisions: readonly string[],
): string[] {
  if (!availability) return [];
  const lines = scenarioLines.filter((line) => effectivePrecisions.includes(line.precision));
  return datesOfLines(availability, lines.length > 0 ? lines : scenarioLines);
}

export interface FilterSelection {
  effectiveScenario: Scenario;
  scenarioResolved: boolean;
  effectivePrecisions: string[];
  availableDates: string[];
  effectiveRunDate: string;
}

/** A selection change as the provider's setters apply it. */
export interface FilterChange {
  model?: Model;
  sequence?: Scenario;
  precisions?: string[];
  /** The engine graph of a model split by engine; `null` for the model's default. */
  drafter?: string | null;
  /**
   * The URL the page moves to along with the change. The new route's selections apply on top,
   * except over a picked `drafter`.
   */
  navigation?: { pathname: string; search: string };
}

export interface FilterPreview {
  request: FilterRequest;
  selection: FilterSelection;
}

/**
 * The request after `change`, as the provider's setters and its navigation pass apply it. Null
 * when the provider ignores the change, as it does for a model the feature gate hides.
 */
export function applyFilterChange(
  request: FilterRequest,
  change: FilterChange,
  {
    featureGateUnlocked,
    initialPrecisions,
  }: {
    featureGateUnlocked: boolean;
    /** The provider's `initialPrecisions`, already passed through `validPrecisions`. */
    initialPrecisions: string[];
  },
): FilterRequest | null {
  if (change.model !== undefined && !isModelVisible(change.model, featureGateUnlocked)) {
    return null;
  }
  const next: FilterRequest = { ...request };
  if (change.model !== undefined) next.model = change.model;
  if (change.drafter !== undefined) next.drafter = change.drafter;
  if (change.sequence !== undefined) {
    next.selectedScenario = change.sequence;
    next.scenarioExplicit = true;
  }
  if (change.precisions !== undefined) {
    next.selectedPrecisions = change.precisions;
    next.precisionExplicit = true;
  }
  if (!change.navigation) return next;

  const { pathname, search } = change.navigation;
  const { params, explicit } = peekNavigationUrlParams(pathname, search);
  const overrides = resolveFilterNavigationOverrides({
    pathname,
    getUrlParam: (key) => params[key],
    hasExplicitUrlParam: (key) => explicit[key] !== undefined,
    initialPrecisions,
    initialChipBasis: undefined,
  });
  if (overrides.model !== undefined) {
    next.model = visibleSelectedModel(overrides.model, featureGateUnlocked);
  }
  if (overrides.sequence !== undefined) {
    next.selectedScenario = overrides.sequence;
    next.scenarioExplicit = true;
  }
  if (overrides.precisions) {
    next.selectedPrecisions = overrides.precisions.selected;
    next.precisionExplicit = overrides.precisions.explicit;
  }
  if (overrides.runDate !== undefined) {
    next.requestedRunDate = overrides.runDate;
    next.requestedRunDateExplicit = true;
  }
  if (overrides.runId !== undefined) next.requestedRunId = overrides.runId;
  if (overrides.drafter !== undefined && change.drafter === undefined) {
    next.drafter = overrides.drafter;
  }
  return next;
}

/**
 * The selection the provider derives from `request` and `availability`, step for step as its
 * memo chain does. Pass `undefined` availability for the state before it loads.
 */
export function resolveFilterSelection(
  availability: AvailabilityIndex | undefined,
  request: FilterRequest,
  unofficialAvailable: readonly AvailableModelScenario[] = [],
): FilterSelection {
  const { model } = request;
  const modelLines = availability
    ? drafterLines(
        linesForModels(availability, modelDbKeys(model)),
        resolveDrafterVariant(model, request.drafter),
      )
    : [];
  const chips = resolveScenarioChips(modelLines, unofficialAvailable, model);
  const resolvedScenario = resolveEffectiveScenario({
    selectedScenario: request.selectedScenario,
    availableScenarios: resolveAvailableScenarios(chips, model),
    availabilityLoaded: isAvailabilityLoaded(availability, unofficialAvailable, model),
    scenarioExplicit: request.scenarioExplicit,
    chips,
  });
  const effectiveScenario = resolvedScenario ?? APP_DEFAULT_SCENARIO;
  const scenarioLines = modelLines.filter((line) => line.sequence === effectiveScenario);
  const unofficialPrecisions = unofficialPrecisionsFor(
    unofficialAvailable,
    model,
    effectiveScenario,
  );
  const effectivePrecisions = resolveSelectionPrecisions({
    selectedPrecisions: request.selectedPrecisions,
    availablePrecisions: resolveAvailablePrecisions(
      availability,
      scenarioLines,
      unofficialPrecisions,
    ),
    curveCounts: countCurvesByPrecision(scenarioLines),
    unofficialPrecisions,
    explicit: request.precisionExplicit,
    selectedModel: model,
    sequence: effectiveScenario,
  });
  const availableDates = resolveAvailableDates(availability, scenarioLines, effectivePrecisions);
  return {
    effectiveScenario,
    scenarioResolved: resolvedScenario !== null,
    effectivePrecisions,
    availableDates,
    effectiveRunDate: resolveEffectiveRunDate(
      request.requestedRunDate,
      availableDates,
      request.requestedRunDateExplicit,
    ),
  };
}

export function GlobalFilterProvider({
  children,
  initialModel,
  initialScenario,
  initialPrecisions,
  initialRunDate,
  initialRunId,
  initialChipBasis,
  engineSplit = true,
}: {
  children: ReactNode;
  /**
   * Whether a model split by engine shows one engine's graph. Surfaces that chart every engine
   * together (the compare pages) pass false so their dates and options cover every row.
   */
  engineSplit?: boolean;
  initialModel?: Model;
  initialScenario?: Scenario;
  initialPrecisions?: string[];
  initialRunDate?: string;
  initialRunId?: string;
  /** Starting chip basis for surfaces without URL state, such as embeds. */
  initialChipBasis?: ChipBasis;
}) {
  const { getUrlParam, setUrlParams, hasUrlParam, isSaved } = useUrlState();
  const isExplicit = isSaved ? hasUrlParam : hasExplicitUrlParam;
  const routePathname = usePathname();
  const pathname = isSaved ? null : routePathname;
  const initialValidPrecisions = useMemo(
    () => validPrecisions(initialPrecisions),
    [initialPrecisions],
  );
  const navigationOverrides = () =>
    resolveFilterNavigationOverrides({
      pathname,
      getUrlParam,
      hasExplicitUrlParam: isExplicit,
      initialPrecisions: initialValidPrecisions,
      initialChipBasis,
    });
  const hydrating = useSyncExternalStore(
    subscribeNoop,
    () => false,
    () => true,
  );
  // Seed before the first query so rows cached for another model or engine cannot discard pinned
  // hardware. The server does not know a browser URL, so hydration applies it in the layout pass.
  const [seed] = useState(() => (isSaved || !hydrating ? navigationOverrides() : null));
  const [urlApplied, setUrlApplied] = useState(seed !== null);

  const featureGateUnlocked = useFeatureGate();
  const [featureGateReady, setFeatureGateReady] = useState(false);
  useEffect(() => setFeatureGateReady(true), []);
  const [requestedModel, setSelectedModel] = useState<Model>(
    () => seed?.model ?? initialRequestedModel(initialModel, pathname),
  );
  const modelGatePending = modelRequiresFeatureGate(requestedModel) && !featureGateReady;
  // Derive the safe value during render, including the first SSR/hydration render
  // and the render immediately after relocking. Every consumer sees this value.
  const selectedModel = visibleSelectedModel(requestedModel, featureGateUnlocked);
  const [requestedDrafter, setRequestedDrafter] = useState<string | null>(seed?.drafter ?? null);
  const selectedDrafter = useMemo(
    () => (engineSplit ? resolveDrafterVariant(selectedModel, requestedDrafter) : null),
    [engineSplit, selectedModel, requestedDrafter],
  );
  useIsomorphicLayoutEffect(() => {
    if (!isSaved && !modelGatePending) setInferenceNavigationModel(selectedModel);
  }, [selectedModel, modelGatePending, isSaved]);
  // The model the user last picked. A path sync counts as a pageview only when it applies that pick.
  const userSelectedModelRef = useRef<Model | null>(null);
  const selectModel = useCallback(
    (model: Model, { userSelection = true }: ModelSelectionOptions = {}) => {
      if (!isModelVisible(model, featureGateUnlocked)) return;
      if (userSelection) userSelectedModelRef.current = model;
      setSelectedModel(model);
    },
    [featureGateUnlocked],
  );
  // The model a reader last picked together with an engine. That engine wins over an overlay's.
  const engineModelPickRef = useRef<Model | null>(null);
  const selectModelDrafter = useCallback(
    (model: Model, drafter: string | null) => {
      if (!isModelVisible(model, featureGateUnlocked)) return;
      engineModelPickRef.current = model;
      setRequestedDrafter(drafter);
      selectModel(model);
    },
    [featureGateUnlocked, selectModel],
  );

  const [selectedScenario, setSelectedScenarioRaw] = useState<Scenario>(
    () =>
      seed?.sequence ??
      initialSelectedScenario(
        initialScenario,
        isExplicit('i_seq') ? getUrlParam('i_seq') : undefined,
      ),
  );
  const [scenarioExplicit, setScenarioExplicit] = useState<boolean>(
    () => initialScenario !== undefined || isExplicit('i_seq'),
  );
  const setSelectedScenario = useCallback((scenario: Scenario) => {
    setSelectedScenarioRaw(scenario);
    setScenarioExplicit(true);
  }, []);

  const [selectedPrecisions, setSelectedPrecisionsRaw] = useState<string[]>(
    () =>
      seed?.precisions?.selected ??
      (initialValidPrecisions.length > 0 ? initialValidPrecisions : [Precision.FP4]),
  );
  const [precisionExplicit, setPrecisionExplicit] = useState<boolean>(
    () => seed?.precisions?.explicit ?? initialValidPrecisions.length > 0,
  );
  const setSelectedPrecisions = useCallback((precisions: string[]) => {
    setSelectedPrecisionsRaw(precisions);
    setPrecisionExplicit(true);
  }, []);

  const [requestedRunDate, setRequestedRunDate] = useState<string>(
    () => seed?.runDate ?? initialRunDate ?? '',
  );
  const [selectedRunDateRev, setSelectedRunDateRev] = useState(0);
  const requestedRunDateExplicitRef = useRef(
    initialRunDate !== undefined || isExplicit('g_rundate'),
  );

  const [requestedRunId, setRequestedRunId] = useState<string>(
    () => seed?.runId ?? initialRunId ?? '',
  );
  const [tcoBasis, setTcoBasis] = useState<TcoBasis>(seed?.tcoBasis ?? DEFAULT_TCO_BASIS);
  const [chipBasis, setChipBasis] = useState<ChipBasis>(
    seed?.chipBasis ?? initialChipBasis ?? DEFAULT_CHIP_BASIS,
  );

  const applyRowSelection = (overrides: FilterNavigationOverrides) => {
    if (overrides.model !== undefined) setSelectedModel(overrides.model);
    if (overrides.sequence !== undefined) setSelectedScenario(overrides.sequence);
    if (overrides.precisions) {
      setSelectedPrecisionsRaw(overrides.precisions.selected);
      setPrecisionExplicit(overrides.precisions.explicit);
    }
    if (overrides.drafter !== undefined) setRequestedDrafter(overrides.drafter);
  };
  // The dashboard shell keeps this provider between pages. Waiting for the layout pass would give
  // the new page the rows of the model being left, which lack the lines and chips asked of it.
  const [renderedPathname, setRenderedPathname] = useState(pathname);
  if (renderedPathname !== pathname) {
    setRenderedPathname(pathname);
    applyRowSelection(navigationOverrides());
  }

  useIsomorphicLayoutEffect(() => {
    if (isSaved) return;
    refreshUrlParams();
    const overrides = navigationOverrides();
    applyRowSelection(overrides);
    if (overrides.runDate !== undefined) {
      requestedRunDateExplicitRef.current = true;
      setRequestedRunDate(overrides.runDate);
    }
    if (overrides.runId !== undefined) setRequestedRunId(overrides.runId);
    setTcoBasis(overrides.tcoBasis);
    if (overrides.chipBasis !== undefined) setChipBasis(overrides.chipBasis);
    setUrlApplied(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname]);

  const {
    data: loadedAvailability,
    error: availabilityQueryError,
    isError: availabilityIsError,
    isPending: availabilityPending,
    refetch: refetchAvailability,
  } = useAvailability();
  // React can render the loaded index before the URL's model, and pages drop chips it lacks.
  const availability = urlApplied ? loadedAvailability : undefined;
  const availabilitySettled = urlApplied && !availabilityPending;
  const availabilityError = availabilityQueryError ? availabilityQueryError.message : null;
  const retryAvailability = useCallback(() => {
    void refetchAvailability();
  }, [refetchAvailability]);
  const { availableModelsAndScenarios: unofficialAvailable } = useUnofficialRun();
  // PowerX's page sets its VideoGenX models here (`VideoPowerXOffers`); they join the model,
  // scenario and precision selectors' offers, not the unofficial-run overlay logic.
  const [videoOffers, setVideoOffers] = useState<readonly AvailableModelScenario[]>();
  const offeredAvailable = useMemo<readonly AvailableModelScenario[]>(
    () => (videoOffers ? [...unofficialAvailable, ...videoOffers] : unofficialAvailable),
    [videoOffers, unofficialAvailable],
  );

  const dbModelKeys = useMemo<string[]>(() => modelDbKeys(selectedModel), [selectedModel]);

  const modelLines = useMemo(
    () =>
      availability ? drafterLines(linesForModels(availability, dbModelKeys), selectedDrafter) : [],
    [availability, dbModelKeys, selectedDrafter],
  );

  // An unofficial run that only ran one engine of a model split by engine opens that engine's
  // graph, unless the link names one; otherwise its overlay would be filtered out of view.
  // Re-evaluated whenever the model or the loaded overlays change, so a later or replaced run
  // opens its own engine's graph; a reader's pick for the same overlay is left alone.
  const overlayEngineKeyRef = useRef('');
  const overlayEngineModelRef = useRef<Model | null>(null);
  useEffect(() => {
    const modelChanged = overlayEngineModelRef.current !== selectedModel;
    overlayEngineModelRef.current = selectedModel;
    const readerPickedEngine = modelChanged && engineModelPickRef.current === selectedModel;
    if (modelChanged) engineModelPickRef.current = null;
    if (isExplicit('g_engine')) return;
    const variant = overlayOnlyDrafter(unofficialAvailable, selectedModel);
    const key =
      variant === null
        ? ''
        : `${selectedModel}|${variant}|${overlayEnginesKey(unofficialAvailable, selectedModel)}`;
    if (key === overlayEngineKeyRef.current) return;
    overlayEngineKeyRef.current = key;
    if (variant !== null && !readerPickedEngine) setRequestedDrafter(variant);
  }, [unofficialAvailable, selectedModel, isExplicit]);

  const availableModels = useMemo(
    () => resolveAvailableModels(availability, offeredAvailable, featureGateUnlocked),
    [availability, offeredAvailable, featureGateUnlocked],
  );

  const lastAutoSwitchKeyRef = useRef<string>('');
  useEffect(() => {
    const decision = computeAutoSwitchDecision(
      unofficialAvailable.filter((entry) => isModelVisible(entry.model, featureGateUnlocked)),
      isExplicit('g_model') ? getUrlParam('g_model') : undefined,
      selectedModel,
      lastAutoSwitchKeyRef.current,
    );
    lastAutoSwitchKeyRef.current = decision.nextKey;
    if (decision.modelToSet !== null) {
      setSelectedModel(decision.modelToSet);
    }
  }, [unofficialAvailable, selectedModel, featureGateUnlocked, isExplicit, getUrlParam]);

  const scenarioChips = useMemo(
    () => resolveScenarioChips(modelLines, offeredAvailable, selectedModel),
    [modelLines, offeredAvailable, selectedModel],
  );
  const availableScenarios = useMemo(
    () => resolveAvailableScenarios(scenarioChips, selectedModel),
    [scenarioChips, selectedModel],
  );

  const availabilityLoaded = useMemo(
    () => isAvailabilityLoaded(availability, offeredAvailable, selectedModel),
    [availability, offeredAvailable, selectedModel],
  );

  const resolvedScenario = useMemo(
    () =>
      resolveEffectiveScenario({
        selectedScenario,
        availableScenarios,
        availabilityLoaded,
        scenarioExplicit,
        chips: scenarioChips,
      }),
    [selectedScenario, availableScenarios, availabilityLoaded, scenarioExplicit, scenarioChips],
  );
  const scenarioResolved = resolvedScenario !== null;
  const effectiveScenario = resolvedScenario ?? APP_DEFAULT_SCENARIO;

  const scenarioLines = useMemo(
    () => modelLines.filter((line) => line.sequence === effectiveScenario),
    [modelLines, effectiveScenario],
  );

  const unofficialPrecisionsForSelection = useMemo(
    () => unofficialPrecisionsFor(offeredAvailable, selectedModel, effectiveScenario),
    [offeredAvailable, selectedModel, effectiveScenario],
  );

  const availablePrecisions = useMemo(
    () => resolveAvailablePrecisions(availability, scenarioLines, unofficialPrecisionsForSelection),
    [availability, scenarioLines, unofficialPrecisionsForSelection],
  );

  const precisionCurveCounts = useMemo(
    () => countCurvesByPrecision(scenarioLines),
    [scenarioLines],
  );

  const effectivePrecisions = useMemo(
    () =>
      resolveSelectionPrecisions({
        selectedPrecisions,
        availablePrecisions,
        curveCounts: precisionCurveCounts,
        unofficialPrecisions: unofficialPrecisionsForSelection,
        explicit: precisionExplicit,
        selectedModel,
        sequence: effectiveScenario,
      }),
    [
      selectedPrecisions,
      availablePrecisions,
      precisionCurveCounts,
      unofficialPrecisionsForSelection,
      precisionExplicit,
      selectedModel,
      effectiveScenario,
    ],
  );

  const availableDates = useMemo(
    () => resolveAvailableDates(availability, scenarioLines, effectivePrecisions),
    [availability, scenarioLines, effectivePrecisions],
  );

  const setSelectedRunDateManual = useCallback((date: string) => {
    requestedRunDateExplicitRef.current = true;
    setRequestedRunDate(date);
    setSelectedRunDateRev((revision) => revision + 1);
  }, []);

  const effectiveRunDate = resolveEffectiveRunDate(
    requestedRunDate,
    availableDates,
    requestedRunDateExplicitRef.current,
  );

  const {
    data: workflowData,
    isLoading: workflowLoading,
    error: workflowQueryError,
  } = useWorkflowInfo(modelGatePending ? '' : effectiveRunDate);

  const workflowError = workflowQueryError ? workflowQueryError.message : null;

  const availableRuns = useMemo(
    () => (workflowData ? buildRunInfo(workflowData) : {}),
    [workflowData],
  );

  const effectiveRunId = useMemo(
    () => resolveEffectiveRunId(requestedRunId, availableRuns),
    [requestedRunId, availableRuns],
  );

  const setSelectedRunId = useCallback((runId: string) => {
    setRequestedRunId(runId);
  }, []);

  const isMountedRef = useRef(false);
  const syncedModelRef = useRef(selectedModel);
  useEffect(() => {
    // Do not canonicalize an explicitly unlocked deep link before localStorage
    // has been read by the existing feature-gate hook.
    if (isSaved || !featureGateReady) return;
    const modelChanged = syncedModelRef.current !== selectedModel;
    syncedModelRef.current = selectedModel;
    const userSwitchedModel = modelChanged && userSelectedModelRef.current === selectedModel;
    if (modelChanged) userSelectedModelRef.current = null;
    if (!isMountedRef.current) {
      isMountedRef.current = true;
      return;
    }
    setUrlParams({
      g_model: selectedModel,
      ...getRequestedRunUrlParams(requestedRunDate, requestedRunId),
      g_tco: tcoBasis,
      g_chips: chipBasis,
      g_engine:
        selectedDrafter?.id === resolveDrafterVariant(selectedModel, null)?.id
          ? undefined
          : selectedDrafter?.id,
      i_seq: scenarioResolved && scenarioExplicit ? effectiveScenario : undefined,
      i_prec: precisionExplicit ? effectivePrecisions.join(',') : undefined,
    });
    // Canonicalizing a bare route and settling non-model filters also rewrite the path, but only a
    // user's model switch is a new page.
    const pathnameRewrite = modelRoutePathnameRewrite(window.location.pathname, selectedModel);
    if (pathnameRewrite) {
      replaceClientPathname(pathnameRewrite, [], { pageview: userSwitchedModel });
    }
  }, [
    isSaved,
    featureGateReady,
    selectedModel,
    requestedRunDate,
    requestedRunId,
    tcoBasis,
    chipBasis,
    selectedDrafter,
    effectiveScenario,
    scenarioResolved,
    scenarioExplicit,
    effectivePrecisions,
    precisionExplicit,
    setUrlParams,
  ]);

  const selectionValue = useMemo<GlobalFilterSelectionContextType>(
    () => ({
      selectedModel,
      selectedDrafter,
      engineSplit,
      selectedScenario,
      selectedPrecisions,
      tcoBasis,
      chipBasis,
      effectiveScenario,
      scenarioResolved,
      effectivePrecisions,
    }),
    [
      selectedModel,
      selectedDrafter,
      engineSplit,
      selectedScenario,
      selectedPrecisions,
      tcoBasis,
      chipBasis,
      effectiveScenario,
      scenarioResolved,
      effectivePrecisions,
    ],
  );

  const previewInputs = {
    request: {
      model: selectedModel,
      drafter: requestedDrafter,
      selectedScenario,
      scenarioExplicit,
      selectedPrecisions,
      precisionExplicit,
      requestedRunDate,
      requestedRunId,
    },
    availability,
    unofficialAvailable: offeredAvailable,
    featureGateUnlocked,
    initialPrecisions: initialValidPrecisions,
  };
  const previewInputsRef = useRef(previewInputs);
  previewInputsRef.current = previewInputs;
  const previewFilterChange = useCallback((change: FilterChange): FilterPreview | null => {
    const inputs = previewInputsRef.current;
    const request = applyFilterChange(
      { ...inputs.request, requestedRunDateExplicit: requestedRunDateExplicitRef.current },
      change,
      inputs,
    );
    return (
      request && {
        request,
        selection: resolveFilterSelection(inputs.availability, request, inputs.unofficialAvailable),
      }
    );
  }, []);

  const actionsValue = useMemo<GlobalFilterActionsContextType>(
    () => ({
      setTcoBasis,
      setChipBasis,
      setSelectedModel: selectModel,
      setSelectedModelDrafter: selectModelDrafter,
      setSelectedScenario,
      setSelectedPrecisions,
      setSelectedRunDate: setSelectedRunDateManual,
      setSelectedRunId,
      previewFilterChange,
      setVideoOffers,
    }),
    [
      selectModel,
      selectModelDrafter,
      setSelectedScenario,
      setSelectedPrecisions,
      setSelectedRunDateManual,
      setSelectedRunId,
      previewFilterChange,
    ],
  );

  const runValue = useMemo<GlobalFilterRunContextType>(
    () => ({
      selectedRunDate: effectiveRunDate,
      selectedRunDateRev,
      selectedRunId: effectiveRunId,
      effectiveRunDate,
    }),
    [effectiveRunDate, selectedRunDateRev, effectiveRunId],
  );

  const availabilityValue = useMemo<GlobalFilterAvailabilityContextType>(
    () => ({
      availableModels,
      availableScenarios,
      scenarioChips,
      availablePrecisions,
      availableDates,
      availability,
      availabilitySettled,
      availabilityError,
      availabilityIsError,
      retryAvailability,
    }),
    [
      availableModels,
      availableScenarios,
      scenarioChips,
      availablePrecisions,
      availableDates,
      availability,
      availabilitySettled,
      availabilityError,
      availabilityIsError,
      retryAvailability,
    ],
  );

  const workflowValue = useMemo<GlobalFilterWorkflowContextType>(
    () => ({ availableRuns, workflowLoading, workflowError }),
    [availableRuns, workflowLoading, workflowError],
  );

  // A boundary can mount this provider after its own gate has hydrated. This
  // provider's hook still starts locked; do not mount query consumers with the
  // temporary fallback model. Ordinary public model SSR remains unchanged.
  if (modelGatePending) return null;

  return (
    <GlobalFilterActionsContext.Provider value={actionsValue}>
      <GlobalFilterSelectionContext.Provider value={selectionValue}>
        <GlobalFilterRunContext.Provider value={runValue}>
          <GlobalFilterAvailabilityContext.Provider value={availabilityValue}>
            <GlobalFilterWorkflowContext.Provider value={workflowValue}>
              {children}
            </GlobalFilterWorkflowContext.Provider>
          </GlobalFilterAvailabilityContext.Provider>
        </GlobalFilterRunContext.Provider>
      </GlobalFilterSelectionContext.Provider>
    </GlobalFilterActionsContext.Provider>
  );
}

export function useGlobalFilterSelection() {
  const context = useContext(GlobalFilterSelectionContext);
  if (context === undefined) {
    throw new Error('useGlobalFilterSelection must be used within a GlobalFilterProvider');
  }
  return context;
}

/** The selected drafter, or null outside a provider (e.g. a chart embedded on its own). */
export function useSelectedDrafter(): DrafterVariant | null {
  return useContext(GlobalFilterSelectionContext)?.selectedDrafter ?? null;
}

/** The drafter setter, or undefined outside a provider, where the selector keeps one entry per model. */
export function useSetSelectedModelDrafter():
  | GlobalFilterActionsContextType['setSelectedModelDrafter']
  | undefined {
  const splitsByEngine = useContext(GlobalFilterSelectionContext)?.engineSplit ?? true;
  const setter = useContext(GlobalFilterActionsContext)?.setSelectedModelDrafter;
  return splitsByEngine ? setter : undefined;
}

export function useGlobalFilterActions() {
  const context = useContext(GlobalFilterActionsContext);
  if (context === undefined) {
    throw new Error('useGlobalFilterActions must be used within a GlobalFilterProvider');
  }
  return context;
}

/**
 * Returns a function that warms the queries a filter change leads to, before the user makes it.
 * It warms the provider's workflow info, and `warmPage` adds the page's own queries.
 */
export function useWarmFilterChange(
  warmPage?: (preview: FilterPreview, queryClient: QueryClient) => void,
): (change: FilterChange) => void {
  const queryClient = useQueryClient();
  const { previewFilterChange } = useGlobalFilterActions();
  const warmPageRef = useRef(warmPage);
  warmPageRef.current = warmPage;
  return useCallback(
    (change: FilterChange) => {
      const preview = previewFilterChange(change);
      if (!preview) return;
      const workflow = workflowInfoQueryOptions(preview.selection.effectiveRunDate);
      if (workflow.enabled) void queryClient.prefetchQuery(workflow);
      warmPageRef.current?.(preview, queryClient);
    },
    [queryClient, previewFilterChange],
  );
}

export function useGlobalFilterRun() {
  const context = useContext(GlobalFilterRunContext);
  if (context === undefined) {
    throw new Error('useGlobalFilterRun must be used within a GlobalFilterProvider');
  }
  return context;
}

export function useGlobalFilterAvailability() {
  const context = useContext(GlobalFilterAvailabilityContext);
  if (context === undefined) {
    throw new Error('useGlobalFilterAvailability must be used within a GlobalFilterProvider');
  }
  return context;
}

export function useGlobalFilterWorkflow() {
  const context = useContext(GlobalFilterWorkflowContext);
  if (context === undefined) {
    throw new Error('useGlobalFilterWorkflow must be used within a GlobalFilterProvider');
  }
  return context;
}
