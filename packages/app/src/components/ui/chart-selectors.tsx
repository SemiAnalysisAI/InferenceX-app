'use client';

import type { ReactNode } from 'react';

import { LabelWithTooltip } from '@/components/ui/label-with-tooltip';
import { track } from '@/lib/analytics/analytics';
import { ModelLogo } from '@/components/ui/model-logo';
import { SegmentedToggle } from '@/components/ui/segmented-toggle';
import { MultiSelect } from '@/components/ui/multi-select';
import { SearchableSelect } from '@/components/ui/searchable-select';
import { NewBadge } from '@/components/ui/new-badge';
import { CaptionField } from '@/components/ui/result-context';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { InfoHelp } from '@/components/ui/option-info';
import { isVideoModelId } from '@/components/video-benchmark/models';
import {
  type Model,
  type Precision,
  type Scenario,
  type Percentile,
  PERCENTILE_OPTIONS,
  getModelCategory,
  getModelLabel,
  getPercentileLabel,
  getPrecisionLabel,
  getScenarioCategoryForModel,
  getScenarioLabel,
  groupByCategory,
  isRegisteredModel,
  scenarioKind,
} from '@/lib/catalog/data-mappings';
import {
  HW_REGISTRY,
  modelDrafterVariants,
  modelHasEngineSwitch,
  resolveDrafterVariant,
} from '@semianalysisai/inferencex-constants';

import type { ScenarioChips } from '@/lib/benchmarks/default-scenario';
import { useLocale } from '@/lib/i18n/use-locale';
import { AGENTX_ROUTE } from '@/lib/routing/dashboard-routes';

const STRINGS = {
  en: {
    model: 'Model',
    engine: 'Engine',
    modelTooltip: 'The language model being benchmarked.',
    newModel: 'New',
    islOsl: 'ISL / OSL',
    islOslTooltip:
      'Input Sequence Length / Output Sequence Length. Defines the number of input and output tokens for the benchmark (e.g., 1K/8K means 1,024 input tokens and 8,192 output tokens).',
    scenario: 'Scenario',
    scenarioTooltip:
      'Benchmark scenario. Fixed Sequence Length runs use a defined input/output token count (ISL/OSL). The Agentic scenario replays real agentic workloads with variable inputs/outputs.',
    agenticScenarioTooltip: 'Realistic Long-Context, Multi-Turn Agentic Workload with Sub-Agents',
    agenticScenarioLearnMore: 'Learn More',
    latencyPercentile: 'Latency Percentile',
    latencyPercentileTooltip:
      'Percentile of the latency distribution used for the chart x-axis on agentic runs.',
    precision: 'Precision',
    precisionTooltip:
      "Numerical precision used for model weights. Lower precision like 'FP4' uses less memory and increases throughput but may slightly reduce accuracy compared to higher precisions like 'FP8'.",
    fixedSequenceLength: 'Fixed Sequence Length',
    onlyChip: (name: string) => `${name} only`,
    deprecatedScenarioLabel: (label: string) => `${label} (deprecated)`,
    experimentalSupport: 'Experimental Support (WIP)',
    nonStandardized: 'Non-Standardized',
    nonStandardizedReason:
      'Served outside the standard InferenceX recipe, so these results are not comparable with standardized results.',
    maintenanceMode: 'Maintenance Mode',
    maintenanceReason: 'Updated at a lower priority because these models are irrelevant.',
    deprecated: 'Deprecated',
    deprecatedModelReason: 'Model is no longer actively benchmarked.',
    deprecatedScenarioReason:
      'CI capacity was reallocated to agentic coding and multi-turn chat scenarios.',
    unregisteredModels: 'Unregistered models',
    unregisteredModelReason:
      'Only present in an unofficial run. InferenceX has no registry entry for it, so it is shown by its raw model prefix.',
    videoModels: 'Video generation',
    videoModelReason:
      'VideoGenX runs, charted per generated clip. GPU power is measured; IT and facility power are modeled from it.',
  },
  zh: {
    model: '模型',
    engine: '引擎',
    modelTooltip: '正在进行基准测试的语言模型。',
    newModel: '新',
    islOsl: 'ISL / OSL',
    islOslTooltip:
      '输入序列长度 / 输出序列长度（Input Sequence Length / Output Sequence Length）。定义基准测试的输入和输出 token 数量（如 1K/8K 表示 1,024 个输入 token 和 8,192 个输出 token）。',
    scenario: '场景',
    scenarioTooltip:
      '基准测试场景。Fixed Sequence Length 使用预设的输入/输出 token 数（ISL/OSL）。Agentic 场景回放具有可变输入/输出的真实智能体工作负载。',
    agenticScenarioTooltip: '真实的长上下文、多轮、带子智能体（sub-agent）的智能体工作负载。',
    agenticScenarioLearnMore: '了解更多',
    latencyPercentile: '延迟分位数',
    latencyPercentileTooltip: '用于智能体运行图表 X 轴的延迟分布分位数。',
    precision: '精度',
    precisionTooltip:
      '模型权重的数值精度。FP4 等低精度占用更少显存并提高吞吐量，但与 FP8 等高精度相比可能略微降低准确度。',
    fixedSequenceLength: '固定序列长度',
    onlyChip: (name: string) => `仅 ${name}`,
    deprecatedScenarioLabel: (label: string) => `${label}（已弃用）`,
    experimentalSupport: '实验性支持（开发中）',
    nonStandardized: '非标准化',
    nonStandardizedReason: '未按 InferenceX 标准配方运行，因此这些结果不可与标准化结果直接比较。',
    maintenanceMode: '维护模式',
    maintenanceReason: '这些模型的相关性较低，因此以较低优先级更新。',
    deprecated: '已弃用',
    deprecatedModelReason: '该模型已不再进行活跃基准测试。',
    deprecatedScenarioReason: 'CI 容量已重新分配给智能体编程和多轮对话场景。',
    unregisteredModels: '未注册模型',
    unregisteredModelReason:
      '仅出现在非官方运行中。InferenceX 的模型注册表中尚无该模型，因此直接显示其原始模型前缀。',
    videoModels: '视频生成',
    videoModelReason:
      'VideoGenX 的运行结果，按每条生成的视频绘制。GPU 功耗为实测值，IT 与数据中心功耗据此建模估算。',
  },
} as const;

function CategorySectionTitle({
  id,
  label,
  reason,
}: {
  id: string;
  label: string;
  reason: string;
}) {
  return (
    <span className="flex items-center gap-1">
      {label}
      <InfoHelp
        label={label}
        value={`selector-category-${id}`}
        triggerTestId={`selector-category-${id}-info`}
        triggerClassName="-my-1"
        tabIndex={-1}
      >
        {reason}
      </InfoHelp>
    </span>
  );
}

const DRAFTER_SEPARATOR = '::';

/** A selector value naming one drafter of a model served with several. */
export function drafterOptionValue(model: string, drafter: string | null | undefined): string {
  return drafter ? `${model}${DRAFTER_SEPARATOR}${drafter}` : model;
}

export function parseDrafterOptionValue(value: string): { model: string; drafter: string | null } {
  const at = value.indexOf(DRAFTER_SEPARATOR);
  return at === -1
    ? { model: value, drafter: null }
    : { model: value.slice(0, at), drafter: value.slice(at + DRAFTER_SEPARATOR.length) };
}

interface ModelSelectorProps {
  id?: string;
  value: string;
  onChange: (value: Model) => void;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  availableModels: string[];
  'data-testid'?: string;
  trailing?: ReactNode;
  /** Use the selected model as the heading above the chart controls. */
  heading?: boolean;
  newModels?: ReadonlySet<string>;
  /**
   * Extra details right-aligned on each model's row, e.g. its history and vendors. When set,
   * the dropdown panel widens beyond the trigger so the details have room.
   */
  modelDetails?: ReadonlyMap<string, ReactNode>;
  /** Small inline badges after a model's name (e.g. PowerX's P/D); the panel keeps its width. */
  modelBadges?: ReadonlyMap<string, ReactNode>;
  /** Called with a model once the user shows intent toward its option. */
  onOptionIntent?: (value: Model, drafter: string | null) => void;
  /**
   * The selected drafter. When set together with `onDrafterChange`, a model served with several
   * drafters is listed once per drafter, because their results never share a graph. A model with an
   * engine switch is listed once, and the switch below the selector shows one engine at a time.
   */
  drafter?: string | null;
  onDrafterChange?: (model: Model, drafter: string | null) => void;
}

export function ModelSelector({
  id = 'model-select',
  value,
  onChange,
  open,
  onOpenChange,
  availableModels,
  'data-testid': testId,
  trailing,
  heading = false,
  newModels,
  modelDetails,
  modelBadges,
  onOptionIntent,
  drafter,
  onDrafterChange,
}: ModelSelectorProps) {
  const locale = useLocale();
  const t = STRINGS[locale];
  const splitDrafters = onDrafterChange !== undefined;
  const listedVariants = (model: string) =>
    splitDrafters && !modelHasEngineSwitch(model) ? modelDrafterVariants(model) : [];
  const switchVariants =
    splitDrafters && modelHasEngineSwitch(value) ? modelDrafterVariants(value) : [];
  // Picking a model with an engine switch opens its default engine.
  const parsePick = (optionValue: string) => {
    const { model, drafter: picked } = parseDrafterOptionValue(optionValue);
    const engine = splitDrafters ? (picked ?? resolveDrafterVariant(model, null)?.id) : picked;
    return { model: model as Model, drafter: engine ?? null };
  };
  const toOption = (optionValue: string, badge?: ReactNode) => {
    const { model, drafter: drafterId } = parseDrafterOptionValue(optionValue);
    const name = getModelLabel(model as Model);
    const variant = drafterId && modelDrafterVariants(model).find((v) => v.id === drafterId);
    const method = variant && (locale === 'zh' ? variant.labelZh : variant.label);
    return {
      value: optionValue,
      label: method ? `${name} · ${method}` : name,
      displayLabel:
        heading && method ? (
          <span className="block text-left">
            {name}
            <span className="block text-xs font-normal leading-4 text-muted-foreground">
              {method}
            </span>
          </span>
        ) : undefined,
      icon: (
        <ModelLogo
          model={model as Model}
          className={heading ? '@max-[10rem]/model:hidden' : undefined}
        />
      ),
      badge,
    };
  };
  const groups = groupByCategory(availableModels.filter(isRegisteredModel), (m) =>
    getModelCategory(m),
  );
  const video = availableModels.filter(isVideoModelId);
  const unregistered = availableModels.filter((m) => !isRegisteredModel(m) && !isVideoModelId(m));
  const optionsFor = (model: string) => {
    const variants = listedVariants(model).filter((v) => !v.nonStandardized);
    return variants.length === 0 ? [optionFor(model)] : variants.map((v) => optionFor(model, v.id));
  };
  const optionFor = (model: string, drafterId?: string) =>
    toOption(
      drafterOptionValue(model, drafterId),
      newModels?.has(model) || modelDetails?.has(model) || modelBadges?.has(model) ? (
        <>
          {newModels?.has(model) && <NewBadge data-new-badge="model-option">{t.newModel}</NewBadge>}
          {modelBadges?.get(model)}
          {modelDetails?.get(model)}
        </>
      ) : undefined,
    );
  const nonStandardized = availableModels.filter(isRegisteredModel).flatMap((model) =>
    listedVariants(model)
      .filter((v) => v.nonStandardized)
      .map((v) => optionFor(model, v.id)),
  );
  const sections = [
    {
      id: 'default',
      options: groups.default.flatMap(optionsFor),
    },
    ...(groups.experimental.length > 0
      ? [
          {
            id: 'experimental',
            header: t.experimentalSupport,
            options: groups.experimental.flatMap(optionsFor),
          },
        ]
      : []),
    ...(nonStandardized.length > 0
      ? [
          {
            id: 'non-standardized',
            header: (
              <CategorySectionTitle
                id="non-standardized"
                label={t.nonStandardized}
                reason={t.nonStandardizedReason}
              />
            ),
            options: nonStandardized,
          },
        ]
      : []),
    ...(groups.maintenance.length > 0
      ? [
          {
            id: 'maintenance',
            header: (
              <CategorySectionTitle
                id="maintenance-mode"
                label={t.maintenanceMode}
                reason={t.maintenanceReason}
              />
            ),
            options: groups.maintenance.flatMap(optionsFor),
          },
        ]
      : []),
    ...(groups.deprecated.length > 0
      ? [
          {
            id: 'deprecated',
            header: (
              <CategorySectionTitle
                id="deprecated"
                label={t.deprecated}
                reason={t.deprecatedModelReason}
              />
            ),
            options: groups.deprecated.flatMap(optionsFor),
          },
        ]
      : []),
    ...(video.length > 0
      ? [
          {
            id: 'video',
            header: (
              <CategorySectionTitle
                id="video-models"
                label={t.videoModels}
                reason={t.videoModelReason}
              />
            ),
            options: video.map((model) => optionFor(model)),
          },
        ]
      : []),
    ...(unregistered.length > 0
      ? [
          {
            id: 'unregistered',
            header: (
              <CategorySectionTitle
                id="unregistered"
                label={t.unregisteredModels}
                reason={t.unregisteredModelReason}
              />
            ),
            options: unregistered.map((model) => optionFor(model)),
          },
        ]
      : []),
  ];

  return (
    <div className="flex flex-col space-y-1.5 lg:col-span-2">
      {!heading && <LabelWithTooltip htmlFor={id} label={t.model} tooltip={t.modelTooltip} />}
      <div className="flex items-center gap-1.5">
        <div className="min-w-0 flex-1">
          <MultiSelect
            sections={sections}
            missingSelectedOption={toOption}
            value={[
              listedVariants(value).length > 0
                ? drafterOptionValue(value, resolveDrafterVariant(value, drafter)?.id)
                : value,
            ]}
            onChange={(values) => {
              const next = values[0];
              if (!next) return;
              const parsed = parsePick(next);
              track('selector_model_changed', {
                model: parsed.model,
                ...(parsed.drafter ? { drafter: parsed.drafter } : {}),
              });
              if (splitDrafters) onDrafterChange(parsed.model, parsed.drafter);
              else onChange(parsed.model);
            }}
            open={open}
            onOpenChange={onOpenChange}
            onOptionIntent={
              onOptionIntent &&
              ((values) => {
                const parsed = parsePick(values[0] ?? '');
                onOptionIntent(parsed.model, parsed.drafter);
              })
            }
            triggerId={id}
            triggerTestId={testId}
            ariaLabel={heading ? t.model : undefined}
            className={
              heading
                ? '@container/model gap-1 border-transparent px-0 text-left text-base font-semibold shadow-none dark:bg-transparent [&_.truncate]:whitespace-normal [&_.truncate]:text-balance [&_.truncate]:break-words [&_img]:size-6'
                : undefined
            }
            placeholder={t.model}
            minSelections={1}
            maxSelections={1}
            showClearAll={false}
            searchable
            plainSelectedText
            showSelectionSummary={false}
            contentClassName={modelDetails ? 'w-[min(44rem,calc(100vw-2rem))]' : undefined}
          />
        </div>
        {trailing}
      </div>
      {switchVariants.length > 0 && (
        <SegmentedToggle
          value={resolveDrafterVariant(value, drafter)?.id ?? ''}
          options={switchVariants.map((v) => ({
            value: v.id,
            label: locale === 'zh' ? v.labelZh : v.label,
            testId: `model-engine-${v.id}`,
          }))}
          onValueChange={(engine) => onDrafterChange?.(value as Model, engine)}
          ariaLabel={t.engine}
          role="group"
          testId="model-engine-switch"
          className="w-full"
          buttonClassName="flex-1"
        />
      )}
    </div>
  );
}

interface SequenceSelectorProps {
  id?: string;
  value: string;
  onChange: (value: Scenario) => void;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  availableScenarios: string[];
  model?: Model | null;
  'data-testid'?: string;
}

export function SequenceSelector({
  id = 'sequence-select',
  value,
  onChange,
  open,
  onOpenChange,
  availableScenarios,
  model,
  'data-testid': testId,
}: SequenceSelectorProps) {
  const locale = useLocale();
  const t = STRINGS[locale];
  const groups = groupByCategory(availableScenarios, (s) =>
    getScenarioCategoryForModel(s as Scenario, model),
  );
  const sections = [
    {
      id: 'default',
      options: groups.default.map((seq) => ({
        value: seq,
        label: getScenarioLabel(seq as Scenario, locale),
      })),
    },
    ...(groups.deprecated.length > 0
      ? [
          {
            id: 'deprecated',
            header: (
              <CategorySectionTitle
                id="deprecated"
                label={t.deprecated}
                reason={t.deprecatedScenarioReason}
              />
            ),
            options: groups.deprecated.map((seq) => ({
              value: seq,
              label: getScenarioLabel(seq as Scenario, locale),
            })),
          },
        ]
      : []),
  ];

  return (
    <div className="flex flex-col space-y-1.5 lg:col-span-1">
      <LabelWithTooltip htmlFor={id} label={t.islOsl} tooltip={t.islOslTooltip} />
      <div>
        <MultiSelect
          sections={sections}
          value={[value]}
          onChange={(values) => {
            const next = values[0];
            if (!next) return;
            track('selector_sequence_changed', { sequence: next });
            onChange(next as Scenario);
          }}
          open={open}
          onOpenChange={onOpenChange}
          triggerId={id}
          triggerTestId={testId}
          placeholder={t.islOsl}
          minSelections={1}
          maxSelections={1}
          showClearAll={false}
          searchable={false}
          plainSelectedText
          showSelectionSummary={false}
        />
      </div>
    </div>
  );
}

interface ScenarioSelectorProps {
  variant?: 'field' | 'caption';
  id?: string;
  value: string;
  onChange: (value: Scenario) => void;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  availableScenarios: string[];
  /** Names the chip of a scenario that has only one, so nobody opens it to compare. */
  chips?: ScenarioChips;
  model?: Model | null;
  'data-testid'?: string;
  /** Called with a scenario once the user shows intent toward its option. */
  onOptionIntent?: (value: Scenario) => void;
}

export function ScenarioSelector({
  variant = 'field',
  id = 'scenario-select',
  value,
  onChange,
  open,
  onOpenChange,
  availableScenarios,
  chips,
  model,
  'data-testid': testId,
  onOptionIntent,
}: ScenarioSelectorProps) {
  const locale = useLocale();
  const t = STRINGS[locale];
  const fixedSeq = availableScenarios.filter((s) => scenarioKind(s as Scenario) === 'fixed-seq');
  const agentic = availableScenarios.filter((s) => scenarioKind(s as Scenario) === 'agentic');
  const fixedGroups = groupByCategory(fixedSeq, (s) =>
    getScenarioCategoryForModel(s as Scenario, model),
  );
  if (availableScenarios.length <= 1) return null;
  const scenarioLabel = (seq: string) => {
    const label = getScenarioLabel(seq as Scenario, locale);
    return getScenarioCategoryForModel(seq as Scenario, model) === 'deprecated'
      ? t.deprecatedScenarioLabel(label)
      : label;
  };
  const onlyChipOf = (seq: string) => {
    const measured = chips?.get(seq);
    const [chip] = measured?.size === 1 ? measured : [];
    const label = chip && HW_REGISTRY[chip]?.label;
    return (
      label && <span className="mt-0.5 text-xs text-muted-foreground">{t.onlyChip(label)}</span>
    );
  };
  const toScenarioOption = (seq: string) => ({
    value: seq,
    label: scenarioLabel(seq),
    badge: onlyChipOf(seq),
    help:
      scenarioKind(seq as Scenario) === 'agentic' ? (
        <p>
          {t.agenticScenarioTooltip}{' '}
          <a
            href={locale === 'zh' ? `/zh${AGENTX_ROUTE.path}` : AGENTX_ROUTE.path}
            className="underline underline-offset-2"
            data-testid="scenario-agentic-info-link"
            onClick={() => track('selector_scenario_agentx_link')}
          >
            {t.agenticScenarioLearnMore}
          </a>
        </p>
      ) : (
        <>
          <p>{t.islOslTooltip}</p>
          {getScenarioCategoryForModel(seq as Scenario, model) === 'deprecated' && (
            <p>{t.deprecatedScenarioReason}</p>
          )}
        </>
      ),
  });

  const select = (
    <SearchableSelect
      size={variant === 'caption' ? 'sm' : undefined}
      className={variant === 'caption' ? 'w-auto max-w-full text-xs' : undefined}
      value={value}
      initialLabel={scenarioLabel(value)}
      contentClassName="min-w-[min(16rem,var(--radix-popover-content-available-width))]"
      placeholder={t.scenario}
      triggerId={id}
      triggerTestId={testId}
      searchable={false}
      onValueChange={(v) => {
        track('selector_scenario_changed', { scenario: v });
        onChange(v as Scenario);
      }}
      open={open}
      onOpenChange={onOpenChange}
      onOptionIntent={onOptionIntent && ((v) => onOptionIntent(v as Scenario))}
      groups={[
        { label: '', options: agentic.map(toScenarioOption) },
        {
          label: t.fixedSequenceLength,
          options: [...fixedGroups.default, ...fixedGroups.deprecated].map(toScenarioOption),
        },
      ].filter((group) => group.options.length > 0)}
    />
  );

  // The chart footer's controls row: a standard small control whose label is only read by
  // screen readers and printed in exported images, like the cost tier and TCO basis beside it.
  if (variant === 'caption') {
    return (
      <CaptionField
        label={t.scenario}
        value={scenarioLabel(value)}
        hideLabel
        control={
          <span className="inline-flex items-center gap-0.5">
            {select}
            <InfoHelp
              label={scenarioLabel(value)}
              value={value}
              triggerTestId={`selected-option-help-${value}`}
              contentTestId={`selected-option-help-content-${value}`}
            >
              {toScenarioOption(value).help}
            </InfoHelp>
          </span>
        }
        controlId={id}
        testId="result-context-scenario"
      />
    );
  }

  return (
    <div className="flex flex-col space-y-1.5 lg:col-span-1">
      <LabelWithTooltip htmlFor={id} label={t.scenario} tooltip={t.scenarioTooltip} />
      {select}
    </div>
  );
}

interface PercentileSelectorProps {
  id?: string;
  value: string;
  onChange: (value: Percentile) => void;
  'data-testid'?: string;
}

export function PercentileSelector({
  id = 'percentile-select',
  value,
  onChange,
  'data-testid': testId,
}: PercentileSelectorProps) {
  const t = STRINGS[useLocale()];
  return (
    <div className="flex flex-col space-y-1.5 lg:col-span-1">
      <LabelWithTooltip
        htmlFor={id}
        label={t.latencyPercentile}
        tooltip={t.latencyPercentileTooltip}
      />
      <Select
        value={value}
        onValueChange={(v) => {
          track('selector_percentile_changed', { percentile: v });
          onChange(v as Percentile);
        }}
      >
        <SelectTrigger id={id} data-testid={testId} className="w-full">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {PERCENTILE_OPTIONS.map((p) => (
            <SelectItem key={p} value={p}>
              {getPercentileLabel(p)}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

interface PrecisionSelectorProps {
  inline?: boolean;
  id?: string;
  value: string[];
  onChange: (value: string[]) => void;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  availablePrecisions: string[];
  'data-testid'?: string;
  /** Called with the precisions an option would select once the user shows intent toward it. */
  onOptionIntent?: (value: string[]) => void;
  /** Help for a page whose precisions the default, written for LLM serving, does not describe. */
  tooltip?: string;
}

export function PrecisionSelector({
  inline = false,
  id = 'precision-select',
  value,
  onChange,
  open,
  onOpenChange,
  availablePrecisions,
  'data-testid': testId,
  onOptionIntent,
  tooltip,
}: PrecisionSelectorProps) {
  const t = STRINGS[useLocale()];

  if (availablePrecisions.length === 0) return null;
  const isOnlySelectedPrecision =
    availablePrecisions.length === 1 && value.length === 1 && availablePrecisions[0] === value[0];

  return (
    <div className="flex flex-col space-y-1.5 lg:col-span-1">
      {!inline && (
        <LabelWithTooltip
          htmlFor={id}
          label={t.precision}
          tooltip={tooltip ?? t.precisionTooltip}
        />
      )}
      <div>
        <MultiSelect
          key={isOnlySelectedPrecision ? 'fixed' : 'selectable'}
          disabled={isOnlySelectedPrecision}
          plainSelectedText={inline || isOnlySelectedPrecision}
          className={
            inline
              ? 'gap-1 px-2 text-xs font-medium disabled:min-h-6 disabled:cursor-default disabled:border-transparent disabled:bg-foreground/5 disabled:py-0 disabled:opacity-100 disabled:shadow-none disabled:[&>svg]:hidden [&_.truncate]:whitespace-normal'
              : isOnlySelectedPrecision
                ? 'disabled:opacity-100'
                : undefined
          }
          contentClassName={inline ? 'right-0 min-w-36' : undefined}
          ariaLabel={inline ? t.precision : undefined}
          options={availablePrecisions.map((p) => ({
            value: p,
            label: getPrecisionLabel(p as Precision),
          }))}
          value={value}
          onChange={onChange}
          open={isOnlySelectedPrecision ? false : open}
          onOpenChange={onOpenChange}
          onOptionIntent={onOptionIntent}
          triggerId={id}
          triggerTestId={testId}
          placeholder=""
          minSelections={1}
          showClearAll={false}
          searchable={false}
          wrapSelectedChips={false}
        />
      </div>
    </div>
  );
}
