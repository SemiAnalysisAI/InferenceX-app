'use client';

import { ControlPanel } from '@/components/ui/control-panel';
import { useMemo, useState } from 'react';

import { LabelWithTooltip } from '@/components/ui/label-with-tooltip';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { DashboardSectionHeader } from '@/components/ui/dashboard-section-header';
import { EmptyState } from '@/components/ui/empty-state';
import { Heading } from '@/components/ui/heading';
import { MultiSelect } from '@/components/ui/multi-select';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { TooltipProvider } from '@/components/ui/tooltip';
import { useFrameworkReleases } from '@/hooks/api/use-framework-releases';
import { useLatestImages } from '@/hooks/api/use-latest-images';
import type { LatestImageRow } from '@/lib/api/api';
import { track } from '@/lib/analytics/analytics';
import { Scenario, getScenarioLabel, isModelVisible } from '@/lib/catalog/data-mappings';
import { useFeatureGate } from '@/lib/runtime/use-feature-gate';
import { useLocale } from '@/lib/i18n/use-locale';
import { getFrameworkLabel } from '@/lib/shared/utils';
import dynamic from 'next/dynamic';
import { imageAgeSummary, matchesImageFilters, type ImageFilters } from './image-age';
import {
  AGE_MAX_RED_DAYS,
  ageColorStyle,
  ageRowStyle,
  baseFramework,
  daysSince,
  earliestSubmission,
  firstSubmissionDates,
  getActualLatestRelease,
  getCurrentImageNodeTypeTooltip,
  imageRowDisplayModel,
  isActiveImageRow,
  isOutdated,
  isStaleAgentx,
  resolveSelectedScenario,
  scenarioOptionsForModel,
} from './latest-image-utils';

const ImageAgeChart = dynamic(() => import('./image-age-chart').then((m) => m.ImageAgeChart), {
  loading: () => <div className="mb-6 h-96" aria-hidden="true" />,
});

const STRINGS = {
  en: {
    title: 'Current InferenceX Image',
    description:
      'Docker image tags for each actively benchmarked model, scenario, and chip configuration. Retired models and scenarios are not listed.',
    benchmarkGroup: 'Configuration',
    runtimeGroup: 'Hardware & runtime',
    imageVersions: 'Images & Versions',
    configuration: 'Configuration',
    resultsCount: (count: number) => `${count} configuration${count === 1 ? '' : 's'}`,
    sortHint: 'Oldest submission first',
    versionHint:
      'Current tags are the images used by InferenceX. Latest tags are upstream framework releases.',
    scrollHint: 'Scroll horizontally to see all image and version details',
    reviewImage: 'Review image',
    reviewHint: 'The image predates the latest framework release.',
    staleAgentx: 'AgentX submission over 14 days old',
    unknownRelease: 'Not available',
    loading: 'Loading…',
    error: 'Failed to load image data',
    releaseError: 'Failed to load current framework release tags. Image rows remain available.',
    retry: 'Retry',
    noMatch: 'No image data matches the selected filters',
    labelModel: 'Model',
    tooltipModel: 'Filter by language model.',
    labelPrecision: 'Precision',
    tooltipPrecision: 'Numerical precision used for model weights.',
    labelIslOsl: 'ISL / OSL',
    tooltipIslOsl: 'Input Sequence Length / Output Sequence Length in tokens.',
    labelSpecDecode: 'Spec Decode',
    tooltipSpecDecode: 'Speculative decoding method. MTP = Multi-Token Prediction.',
    labelGpuSku: 'Chip SKU',
    tooltipGpuSku: 'Filter by Chip model (e.g. H200, MI300X, B200).',
    labelNodeType: 'Node Type',
    labelFramework: 'Framework',
    tooltipFramework:
      'Filter by inference engine (sglang, vllm, TensorRT, atom). Disaggregated framework variants collapse into their base engine. Empty = all frameworks.',
    allModels: 'All Models',
    all: 'All',
    singleNode: 'Single Node',
    disagg: 'Disaggregated',
    allFrameworks: 'All frameworks',
    thModel: 'Model',
    thPrecision: 'Precision',
    thGpuSku: 'Chip SKU',
    thSpecDecode: 'Spec Decode',
    thCurrentTag: 'Current InferenceX Image Tag',
    thActualLatest: 'Actual Latest Tag',
    thDaysSince: 'Days Since Update',
    off: 'Off',
    lastSubmission: 'Last submission:',
    days: (count: number) => `${count}d`,
    ageClamp: (days: number) => ` (≥${days}d clamps to max red)`,
  },
  zh: {
    title: 'InferenceX 当前镜像',
    description:
      '仍在基准测试中的各模型、场景与芯片配置的 Docker 镜像标签，已停用的模型和场景不再列出。',
    benchmarkGroup: '配置',
    runtimeGroup: '硬件与运行环境',
    imageVersions: '镜像与版本',
    configuration: '配置',
    resultsCount: (count: number) => `${count} 个配置`,
    sortHint: '按提交时间从早到晚排列',
    versionHint: '当前标签指 InferenceX 使用的镜像，最新标签指上游框架的发布版本。',
    scrollHint: '横向滚动可查看完整的镜像与版本信息',
    reviewImage: '镜像需核查',
    reviewHint: '该镜像早于框架的最新发布版本。',
    staleAgentx: 'AgentX 提交已超过 14 天',
    unknownRelease: '暂无信息',
    loading: '加载中……',
    error: '无法加载镜像数据',
    releaseError: '无法加载框架最新版本标签，但镜像记录仍可查看。',
    retry: '重试',
    noMatch: '当前筛选组合没有镜像记录，请调整一个或多个筛选条件',
    labelModel: '模型',
    tooltipModel: '按语言模型筛选。',
    labelPrecision: '精度',
    tooltipPrecision: '模型权重使用的数值精度。',
    labelIslOsl: 'ISL / OSL',
    tooltipIslOsl: '输入序列长度 / 输出序列长度（token 数）。',
    labelSpecDecode: '投机解码',
    tooltipSpecDecode: '投机解码方式。MTP 指多 token 预测。',
    labelGpuSku: '芯片型号',
    tooltipGpuSku: '按芯片型号筛选（如 H200、MI300X、B200）。',
    labelNodeType: '节点类型',
    labelFramework: '框架',
    tooltipFramework:
      '按推理引擎筛选（sglang、vllm、TensorRT、atom）。分离式框架变体归入基础引擎；不选择框架时显示全部框架。',
    allModels: '全部模型',
    all: '全部',
    singleNode: '单节点',
    disagg: '分离式',
    allFrameworks: '全部框架',
    thModel: '模型',
    thPrecision: '精度',
    thGpuSku: '芯片型号',
    thSpecDecode: '投机解码',
    thCurrentTag: '当前 InferenceX 镜像标签',
    thActualLatest: '实际最新标签',
    thDaysSince: '距上次更新天数',
    off: '关闭',
    lastSubmission: '上次提交：',
    days: (count: number) => `${count} 天`,
    ageClamp: (days: number) => `（≥${days} 天时按最高红色等级显示）`,
  },
} as const;

type NodeType = 'single' | 'disagg' | 'all';

function scenarioOptionLabel(seq: string, locale: 'en' | 'zh'): string {
  return seq === Scenario.AgenticTraces ? getScenarioLabel(Scenario.AgenticTraces, locale) : seq;
}

function deriveOptions(data: LatestImageRow[]) {
  const models = new Set<string>();
  const precisions = new Set<string>();
  const specMethods = new Set<string>();
  const hardwares = new Set<string>();
  const frameworks = new Set<string>();

  for (const row of data) {
    models.add(imageRowDisplayModel(row));
    precisions.add(row.precision);
    specMethods.add(row.spec_method);
    hardwares.add(row.hardware);
    frameworks.add(baseFramework(row.framework));
  }

  return {
    models: [...models].toSorted(),
    precisions: [...precisions].toSorted(),
    specMethods: [...specMethods].toSorted(),
    hardwares: [...hardwares].toSorted(),
    frameworks: [...frameworks].toSorted(),
  };
}

function formatSpecMethod(method: string, offLabel: string) {
  return method === 'none' ? offLabel : method.toUpperCase();
}

export function CurrentImageContent() {
  const featureGateUnlocked = useFeatureGate();
  const { data, isLoading, error, refetch: refetchImages } = useLatestImages();
  const {
    data: releases,
    error: releasesError,
    refetch: refetchReleases,
    isFetching: releasesFetching,
  } = useFrameworkReleases();
  const locale = useLocale();
  const t = STRINGS[locale];
  const submissionDate = new Intl.DateTimeFormat(locale === 'zh' ? 'zh-CN' : 'en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });

  const [requestedModel, setSelectedModel] = useState<string>('all');
  const selectedModel = isModelVisible(requestedModel, featureGateUnlocked)
    ? requestedModel
    : 'all';
  const [selectedPrecision, setSelectedPrecision] = useState<string>('all');
  const [selectedScenario, setSelectedScenario] = useState<string>(Scenario.AgenticTraces);
  const [selectedSpecMethod, setSelectedSpecMethod] = useState<string>('all');
  const [selectedHardware, setSelectedHardware] = useState<string>('all');
  const [selectedNodeType, setSelectedNodeType] = useState<NodeType>('all');
  const [selectedFrameworks, setSelectedFrameworks] = useState<string[]>([]);

  const activeRows = useMemo(
    () =>
      data?.filter(
        (row) =>
          isActiveImageRow(row) && isModelVisible(imageRowDisplayModel(row), featureGateUnlocked),
      ),
    [data, featureGateUnlocked],
  );
  const firstSubmitted = useMemo(() => firstSubmissionDates(data ?? []), [data]);

  const options = useMemo(() => (activeRows ? deriveOptions(activeRows) : null), [activeRows]);

  const sequenceOptions = useMemo(
    () => (activeRows ? scenarioOptionsForModel(activeRows, selectedModel) : []),
    [activeRows, selectedModel],
  );
  const effectiveScenario = resolveSelectedScenario(sequenceOptions, selectedScenario);

  const today = useMemo(() => new Date(), []);

  const imageFilters = useMemo<ImageFilters>(
    () => ({
      model: selectedModel,
      precision: selectedPrecision,
      sequence: effectiveScenario,
      spec: selectedSpecMethod,
      hardware: selectedHardware,
      nodeType: selectedNodeType,
      frameworks: selectedFrameworks,
    }),
    [
      selectedModel,
      selectedPrecision,
      effectiveScenario,
      selectedSpecMethod,
      selectedHardware,
      selectedNodeType,
      selectedFrameworks,
    ],
  );

  const filtered = useMemo(() => {
    if (!activeRows) return [];
    const rows = activeRows.filter((row) => matchesImageFilters(row, imageFilters));
    return rows.toSorted((a, b) => a.date.localeCompare(b.date));
  }, [activeRows, imageFilters]);

  return (
    <div className="w-full min-w-0">
      <Card className="mb-6 gap-4">
        <DashboardSectionHeader headingAs="h1" title={t.title} description={t.description} />

        {options && (
          <TooltipProvider>
            <div
              className="grid min-w-0 gap-4 lg:grid-cols-2 xl:grid-cols-[1.4fr_1fr]"
              data-testid="current-image-filters"
            >
              <ControlPanel legend={t.benchmarkGroup}>
                <div className="grid min-w-0 grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5">
                  <div className="flex min-w-0 flex-col space-y-1.5 col-span-2 sm:col-span-3 xl:col-span-2">
                    <LabelWithTooltip
                      htmlFor="image-model-select"
                      label={t.labelModel}
                      tooltip={t.tooltipModel}
                    />
                    <Select
                      value={selectedModel}
                      onValueChange={(v) => {
                        track('current_image_model_changed', { model: v });
                        setSelectedModel(v);
                        const next = scenarioOptionsForModel(activeRows ?? [], v);
                        if (next.length > 0 && !next.includes(selectedScenario)) {
                          setSelectedScenario(next[0]);
                        }
                      }}
                    >
                      <SelectTrigger id="image-model-select" className="w-full min-w-0">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">{t.allModels}</SelectItem>
                        {options.models.map((m) => (
                          <SelectItem key={m} value={m}>
                            {m}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="flex min-w-0 flex-col space-y-1.5">
                    <LabelWithTooltip
                      htmlFor="image-precision-select"
                      label={t.labelPrecision}
                      tooltip={t.tooltipPrecision}
                    />
                    <Select
                      value={selectedPrecision}
                      onValueChange={(v) => {
                        track('current_image_precision_changed', { precision: v });
                        setSelectedPrecision(v);
                      }}
                    >
                      <SelectTrigger id="image-precision-select" className="w-full min-w-0">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">{t.all}</SelectItem>
                        {options.precisions.map((p) => (
                          <SelectItem key={p} value={p}>
                            {p.toUpperCase()}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="flex min-w-0 flex-col space-y-1.5">
                    <LabelWithTooltip
                      htmlFor="image-sequence-select"
                      label={t.labelIslOsl}
                      tooltip={t.tooltipIslOsl}
                    />
                    <Select
                      value={effectiveScenario}
                      onValueChange={(v) => {
                        track('current_image_sequence_changed', { sequence: v });
                        setSelectedScenario(v);
                      }}
                    >
                      <SelectTrigger id="image-sequence-select" className="w-full min-w-0">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {sequenceOptions.map((s) => (
                          <SelectItem key={s} value={s}>
                            {scenarioOptionLabel(s, locale)}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="flex min-w-0 flex-col space-y-1.5 col-span-2 sm:col-span-1">
                    <LabelWithTooltip
                      htmlFor="image-spec-decode-select"
                      label={t.labelSpecDecode}
                      tooltip={t.tooltipSpecDecode}
                    />
                    <Select
                      value={selectedSpecMethod}
                      onValueChange={(v) => {
                        track('current_image_spec_decode_changed', { spec_decode: v });
                        setSelectedSpecMethod(v);
                      }}
                    >
                      <SelectTrigger id="image-spec-decode-select" className="w-full min-w-0">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">{t.all}</SelectItem>
                        {options.specMethods.map((m) => (
                          <SelectItem key={m} value={m}>
                            {formatSpecMethod(m, t.off)}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>
              </ControlPanel>
              <ControlPanel legend={t.runtimeGroup}>
                <div className="grid min-w-0 grid-cols-2 gap-3 xl:grid-cols-3">
                  <div className="flex min-w-0 flex-col space-y-1.5">
                    <LabelWithTooltip
                      htmlFor="image-hardware-select"
                      label={t.labelGpuSku}
                      tooltip={t.tooltipGpuSku}
                    />
                    <Select
                      value={selectedHardware}
                      onValueChange={(v) => {
                        track('current_image_hardware_changed', { gpu: v });
                        setSelectedHardware(v);
                      }}
                    >
                      <SelectTrigger id="image-hardware-select" className="w-full min-w-0">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">{t.all}</SelectItem>
                        {options.hardwares.map((h) => (
                          <SelectItem key={h} value={h}>
                            {h.toUpperCase()}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="flex min-w-0 flex-col space-y-1.5">
                    <LabelWithTooltip
                      htmlFor="image-node-type-select"
                      label={t.labelNodeType}
                      tooltip={getCurrentImageNodeTypeTooltip(locale)}
                    />
                    <Select
                      value={selectedNodeType}
                      onValueChange={(v) => {
                        track('current_image_node_type_changed', { node_type: v });
                        setSelectedNodeType(v as NodeType);
                      }}
                    >
                      <SelectTrigger id="image-node-type-select" className="w-full min-w-0">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="single">{t.singleNode}</SelectItem>
                        <SelectItem value="disagg">{t.disagg}</SelectItem>
                        <SelectItem value="all">{t.all}</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="flex min-w-0 flex-col space-y-1.5 col-span-2 xl:col-span-1">
                    <LabelWithTooltip
                      htmlFor="image-framework-multiselect"
                      label={t.labelFramework}
                      tooltip={t.tooltipFramework}
                    />
                    <MultiSelect
                      className="data-[size=default]:min-h-11 md:data-[size=default]:min-h-9"
                      triggerId="image-framework-multiselect"
                      triggerTestId="image-framework-multiselect"
                      options={options.frameworks.map((fw) => ({
                        value: fw,
                        label: getFrameworkLabel(fw),
                      }))}
                      value={selectedFrameworks}
                      onChange={(v) => {
                        track('current_image_framework_changed', {
                          frameworks: v.join(',') || 'all',
                        });
                        setSelectedFrameworks(v);
                      }}
                      placeholder={t.allFrameworks}
                    />
                  </div>
                </div>
              </ControlPanel>
            </div>
          </TooltipProvider>
        )}
      </Card>

      {isLoading && (
        <EmptyState role="status" className="py-12">
          {t.loading}
        </EmptyState>
      )}

      {error && (
        <EmptyState
          data-testid="current-image-error"
          role="alert"
          action={
            <Button
              variant="outline"
              onClick={() => {
                track('current_image_retry_clicked');
                void refetchImages();
              }}
            >
              {t.retry}
            </Button>
          }
        >
          {t.error}
        </EmptyState>
      )}

      {data && releasesError && (
        <div
          className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-destructive/30 bg-destructive/10 p-4"
          data-testid="current-image-releases-error"
        >
          <p className="text-sm text-destructive">{t.releaseError}</p>
          <Button
            variant="outline"
            size="sm"
            disabled={releasesFetching}
            onClick={() => {
              track('current_image_releases_retry_clicked');
              void refetchReleases();
            }}
          >
            {t.retry}
          </Button>
        </div>
      )}

      {data && (
        <ImageAgeChart
          filters={imageFilters}
          summary={imageAgeSummary(filtered, today.toISOString().slice(0, 10))}
          locale={locale}
        />
      )}

      {activeRows && filtered.length === 0 && <EmptyState>{t.noMatch}</EmptyState>}

      {filtered.length > 0 && (
        <section
          aria-labelledby="current-image-results"
          className="overflow-hidden rounded-xl border border-border/30 bg-card"
        >
          <div className="space-y-2 border-b border-border/30 px-4 py-4 md:px-6">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <Heading as="h2" level="card" id="current-image-results">
                {t.imageVersions}
              </Heading>
              <p className="text-xs text-muted-foreground" data-testid="current-image-result-count">
                <span className="font-medium tabular-nums text-foreground">
                  {t.resultsCount(filtered.length)}
                </span>
                {' · '}
                {t.sortHint}
              </p>
            </div>
            <p className="text-sm text-muted-foreground">{t.versionHint}</p>
            <p id="current-image-scroll-hint" className="text-xs text-muted-foreground lg:hidden">
              {t.scrollHint}
            </p>
          </div>
          <div
            className="overflow-x-auto focus-visible:outline-none"
            tabIndex={0}
            role="region"
            aria-label={t.imageVersions}
            aria-describedby="current-image-scroll-hint"
          >
            <table className="w-full min-w-225 table-fixed border-collapse">
              <thead>
                <tr className="border-b border-border/30 bg-muted/50 text-xs text-muted-foreground">
                  <th scope="col" className="w-[26%] px-4 py-3 text-left font-medium">
                    {t.configuration}
                  </th>
                  <th scope="col" className="w-[40%] px-4 py-3 text-left font-medium">
                    {t.thCurrentTag}
                  </th>
                  <th scope="col" className="w-[16%] px-4 py-3 text-left font-medium">
                    {t.thActualLatest}
                  </th>
                  <th scope="col" className="w-[18%] px-4 py-3 text-left font-medium">
                    {t.thDaysSince}
                  </th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((row, i) => {
                  const displayModel = imageRowDisplayModel(row);
                  const gpuLabel = row.hardware.toUpperCase();
                  const release = getActualLatestRelease(row.framework, releases);
                  const outdated = isOutdated(
                    row.image,
                    release,
                    earliestSubmission(firstSubmitted, row),
                  );
                  const ageDays = daysSince(row.date, today);
                  const staleAgentx = isStaleAgentx(row.benchmark_type, ageDays);
                  const stale = outdated || staleAgentx;
                  const ageStyle = stale ? ageColorStyle(ageDays) : undefined;
                  const rowStyle = stale ? ageRowStyle(ageDays) : undefined;

                  return (
                    <tr
                      key={`${row.model}-${row.hardware}-${row.isl}-${row.osl}-${row.spec_method}-${i}`}
                      className={`border-b border-border/20 last:border-b-0 transition-colors ${
                        rowStyle ? 'hover:brightness-110' : 'hover:bg-muted/30'
                      }`}
                      style={rowStyle}
                    >
                      <th scope="row" className="px-4 py-4 text-left align-top font-normal">
                        <div className="break-words text-sm font-medium">{displayModel}</div>
                        <div className="mt-2 flex flex-wrap gap-1.5 text-xs">
                          <span className="rounded-md border border-border/60 px-1.5 py-0.5">
                            {gpuLabel}
                          </span>
                          <span className="rounded-md border border-border/60 px-1.5 py-0.5">
                            {row.precision.toUpperCase()}
                          </span>
                        </div>
                        <div className="mt-2 space-y-1 text-xs text-muted-foreground">
                          <p>
                            {t.labelSpecDecode}:{' '}
                            <span className="text-foreground">
                              {formatSpecMethod(row.spec_method, t.off)}
                            </span>
                          </p>
                          <p className="break-words">
                            <span className="font-mono">{row.framework}</span> ·{' '}
                            {row.disagg ? t.disagg : t.singleNode}
                          </p>
                        </div>
                      </th>
                      <td className="px-4 py-4 align-top text-sm">
                        <code
                          className={`block break-all rounded-md px-2.5 py-2 font-mono text-xs leading-relaxed select-all ${outdated ? 'border border-destructive/40 bg-background' : 'bg-muted'}`}
                        >
                          {row.image}
                        </code>
                        {outdated && (
                          <p className="mt-2 text-xs text-muted-foreground" title={t.reviewHint}>
                            {t.reviewImage}
                          </p>
                        )}
                      </td>
                      <td className="px-4 py-4 align-top text-sm">
                        {release ? (
                          <code className="inline-block break-all rounded-md bg-muted px-1.5 py-0.5 font-mono text-xs select-all">
                            {release.tag}
                          </code>
                        ) : (
                          <span className="text-xs text-muted-foreground">{t.unknownRelease}</span>
                        )}
                      </td>
                      <td
                        className={`px-4 py-4 align-top text-sm tabular-nums ${ageStyle ? 'font-medium' : 'text-muted-foreground'}`}
                        style={ageStyle}
                        title={`${t.lastSubmission} ${row.date}${ageDays >= AGE_MAX_RED_DAYS ? t.ageClamp(AGE_MAX_RED_DAYS) : ''}`}
                      >
                        <span className="whitespace-nowrap">{t.days(ageDays)}</span>
                        <time
                          dateTime={row.date}
                          className="mt-1 block text-xs font-normal text-muted-foreground"
                        >
                          {submissionDate.format(new Date(`${row.date}T00:00:00Z`))}
                        </time>
                        {staleAgentx && (
                          <p className="mt-2 text-xs font-normal text-muted-foreground">
                            {t.staleAgentx}
                          </p>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
