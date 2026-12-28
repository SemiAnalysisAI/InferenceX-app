'use client';

import { Info } from 'lucide-react';

import { hardwareKeyMatchesAnyBase } from '@/lib/catalog/constants';
import { Model, Scenario } from '@/lib/catalog/data-mappings';
import { useLocale } from '@/lib/i18n/use-locale';

export const JALAPENO_PREVIEW_STRINGS = {
  en: {
    title: 'InferenceX Official Preview',
    description:
      'OpenAI Jalapeño results are an official preview and may change as validation and publication continue.',
    chartDetail: 'Results may change as validation and publication continue.',
  },
  zh: {
    title: 'InferenceX 官方预览',
    description: 'OpenAI Jalapeño 结果为官方预览；随着验证和发布工作的推进，数据可能会调整。',
    chartDetail: '随着验证和发布工作的推进，结果可能会调整。',
  },
} as const;

export const VERA_RUBIN_PREVIEW_STRINGS = {
  en: {
    title: 'InferenceX Official Preview',
    description:
      'Vera Rubin NVL72 results are an official preview and may change as validation and publication continue.',
    chartDetail: 'Results may change as validation and publication continue.',
  },
  zh: {
    title: 'InferenceX 官方预览',
    description: 'Vera Rubin NVL72 结果为官方预览；随着验证和发布工作的推进，数据可能会调整。',
    chartDetail: '随着验证和发布工作的推进，结果可能会调整。',
  },
} as const;

export const TPUV7_PREVIEW_STRINGS = {
  en: {
    title: 'InferenceX Official Preview',
    description:
      'TPU7x results are an official preview and may change as validation and publication continue.',
    chartDetail: 'Results may change as validation and publication continue.',
  },
  zh: {
    title: 'InferenceX 官方预览',
    description: 'TPU7x 结果为官方预览；随着验证和发布工作的推进，数据可能会调整。',
    chartDetail: '随着验证和发布工作的推进，结果可能会调整。',
  },
} as const;

export const TRAINIUM3_PREVIEW_STRINGS = {
  en: {
    title: 'InferenceX Official Preview',
    description:
      'Trainium3 results are an official preview and may change as validation and publication continue.',
    chartDetail: 'Results may change as validation and publication continue.',
  },
  zh: {
    title: 'InferenceX 官方预览',
    description: 'Trainium3 结果为官方预览；随着验证和发布工作的推进，数据可能会调整。',
    chartDetail: '随着验证和发布工作的推进，结果可能会调整。',
  },
} as const;

export const ASCEND_950PR_PREVIEW_STRINGS = {
  en: {
    title: 'InferenceX Official Preview',
    description:
      'Ascend 950PR results are an official preview and may change as validation and publication continue.',
    chartDetail: 'Results may change as validation and publication continue.',
  },
  zh: {
    title: 'InferenceX 官方预览',
    description: 'Ascend 950PR 结果为官方预览；随着验证和发布工作的推进，数据可能会调整。',
    chartDetail: '随着验证和发布工作的推进，结果可能会调整。',
  },
} as const;

export const GPT_ADA_PREVIEW_STRINGS = {
  en: {
    title: 'InferenceX Official Preview',
    description:
      'OpenAI GPT-Ada results are an official preview and may change as validation and publication continue.',
    chartDetail: 'Results may change as validation and publication continue.',
  },
  zh: {
    title: 'InferenceX 官方预览',
    description: 'OpenAI GPT-Ada 结果为官方预览；随着验证和发布工作的推进，数据可能会调整。',
    chartDetail: '随着验证和发布工作的推进，结果可能会调整。',
  },
} as const;

export const MINIMAX_M4_PREVIEW_STRINGS = {
  en: {
    title: 'InferenceX Official Preview',
    description:
      'MiniMax M4 results are an official preview and may change as validation and publication continue.',
    chartDetail: 'Results may change as validation and publication continue.',
  },
  zh: {
    title: 'InferenceX 官方预览',
    description: 'MiniMax M4 结果为官方预览；随着验证和发布工作的推进，数据可能会调整。',
    chartDetail: '随着验证和发布工作的推进，结果可能会调整。',
  },
} as const;

/**
 * SN50 is a non-standard preview: its results do not follow the standard precision rules
 * for the model, so the notice warns about numerical accuracy instead of pending validation.
 * It keys on the row's listed hardware, so it also covers rows that pair SN50 decode chips
 * with another prefill chip.
 */
export const SN50_PREVIEW_STRINGS = {
  en: {
    title: 'InferenceX Official Non-Standard Preview',
    description:
      'SN50 results are an InferenceX official non-standard preview. They do not follow the standard precision rules for this model, so they may have numerical accuracy issues.',
    chartDetail:
      'Does not follow the standard precision rules for this model, so it may have numerical accuracy issues.',
  },
  zh: {
    title: 'InferenceX 官方非标准预览',
    description:
      'SN50 结果为 InferenceX 官方非标准预览，未遵循该模型的标准精度规则，数值准确性可能存在问题。',
    chartDetail: '未遵循该模型的标准精度规则，数值准确性可能存在问题。',
  },
} as const;

export const OFFICIAL_PREVIEW_SERIES = [
  {
    id: 'jalapeno-official-preview',
    baseGpuKeys: ['jalapeno'],
    strings: JALAPENO_PREVIEW_STRINGS,
  },
  {
    id: 'vera-rubin-official-preview',
    baseGpuKeys: ['vr200'],
    strings: VERA_RUBIN_PREVIEW_STRINGS,
  },
  {
    id: 'tpuv7-official-preview',
    baseGpuKeys: ['tpuv7'],
    strings: TPUV7_PREVIEW_STRINGS,
  },
  {
    id: 'trainium3-official-preview',
    baseGpuKeys: ['trn3'],
    strings: TRAINIUM3_PREVIEW_STRINGS,
  },
  {
    id: 'ascend950pr-official-preview',
    baseGpuKeys: ['ascend950pr'],
    strings: ASCEND_950PR_PREVIEW_STRINGS,
  },
  {
    id: 'sn50-official-non-standard-preview',
    baseGpuKeys: ['sn50'],
    strings: SN50_PREVIEW_STRINGS,
  },
  {
    id: 'gpt-ada-mi355x-official-preview',
    baseGpuKeys: ['mi355x_gpt-ada'],
    strings: GPT_ADA_PREVIEW_STRINGS,
  },
  {
    id: 'gpt-ada-gb300-official-preview',
    baseGpuKeys: ['gb300_dynamo-gpt-ada'],
    strings: GPT_ADA_PREVIEW_STRINGS,
  },
  // Every MiniMax M4 result is a preview, whatever the hardware or engine.
  {
    id: 'minimax-m4-official-preview',
    baseGpuKeys: [],
    models: [Model.MiniMax_M4, 'minimaxm4'],
    strings: MINIMAX_M4_PREVIEW_STRINGS,
  },
] as const;

interface PreviewSeriesConfig {
  baseGpuKeys: readonly string[];
  models?: readonly string[];
}

interface PreviewPoint {
  hwKey: unknown;
  model?: string;
  benchmark_type?: string;
  precision?: string;
  run_url?: string | null;
}

// InferenceX #5732 published just this AgentX series.
function isPublishedSeries(point: PreviewPoint): boolean {
  return (
    point.hwKey === 'vr200_dynamo-sglang' &&
    point.model === Model.Qwen3_8_Flash_Next &&
    point.benchmark_type === 'agentic_traces' &&
    point.precision === 'fp4'
  );
}

// Older vendor submissions can have no URL. Only a public run retires a point's notice.
function isPublishedPoint(point: PreviewPoint): boolean {
  return (
    isPublishedSeries(point) &&
    point.run_url?.startsWith('https://github.com/SemiAnalysisAI/InferenceX/actions/runs/') === true
  );
}

function matchesPreviewSeries(point: PreviewPoint, config: PreviewSeriesConfig): boolean {
  if (config.models?.includes(String(point.model))) return true;
  return hardwareKeyMatchesAnyBase(String(point.hwKey), config.baseGpuKeys);
}

export function isPreviewResult(point: PreviewPoint): boolean {
  if (isPublishedPoint(point)) return false;
  return OFFICIAL_PREVIEW_SERIES.some((config) => matchesPreviewSeries(point, config));
}

function includesHardwareResult(
  hardwareKeys: Iterable<string>,
  baseGpuKeys: readonly string[],
): boolean {
  for (const hardwareKey of hardwareKeys) {
    if (hardwareKeyMatchesAnyBase(hardwareKey, baseGpuKeys)) return true;
  }
  return false;
}

export function includesJalapenoResult(hardwareKeys: Iterable<string>): boolean {
  return includesHardwareResult(hardwareKeys, OFFICIAL_PREVIEW_SERIES[0].baseGpuKeys);
}

export function includesVeraRubinPreview(
  series: readonly { hwKey: string; precision?: string; sourceRow?: { run_url?: string | null } }[],
  model: string,
  scenario: string,
  precisions: readonly string[],
): boolean {
  // Summary lines can omit precision when the filter selects only one.
  const single = precisions.length === 1 ? precisions[0] : undefined;
  return series.some(({ hwKey, precision, sourceRow }) => {
    if (!hardwareKeyMatchesAnyBase(hwKey, OFFICIAL_PREVIEW_SERIES[1].baseGpuKeys)) return false;
    const point = {
      hwKey,
      model,
      precision: precision ?? single,
      benchmark_type: scenario === Scenario.AgenticTraces ? 'agentic_traces' : scenario,
      run_url: sourceRow?.run_url,
    };
    return sourceRow ? !isPublishedPoint(point) : !isPublishedSeries(point);
  });
}

export function includesTpuv7Result(hardwareKeys: Iterable<string>): boolean {
  return includesHardwareResult(hardwareKeys, OFFICIAL_PREVIEW_SERIES[2].baseGpuKeys);
}

export function includesTrainium3Result(hardwareKeys: Iterable<string>): boolean {
  return includesHardwareResult(hardwareKeys, OFFICIAL_PREVIEW_SERIES[3].baseGpuKeys);
}

export function includesSn50Result(hardwareKeys: Iterable<string>): boolean {
  return includesHardwareResult(hardwareKeys, OFFICIAL_PREVIEW_SERIES[5].baseGpuKeys);
}

/**
 * The series a chart preview callout describes: the first matching hardware
 * key and only that series' points, so the arrow never lands on another
 * framework's curve of the same hardware (e.g. Dynamo SGLang vs TokenSpeed).
 */
export function selectPreviewSeries<P extends PreviewPoint>(
  points: readonly P[],
  config: PreviewSeriesConfig,
): { hwKey: string; points: P[] } | null {
  const first = points.find(
    (point) => matchesPreviewSeries(point, config) && !isPublishedPoint(point),
  );
  if (first === undefined) return null;
  const hwKey = String(first.hwKey);
  return {
    hwKey,
    points: points.filter((point) => String(point.hwKey) === hwKey && !isPublishedPoint(point)),
  };
}

interface OfficialPreviewNoticeProps {
  strings:
    | typeof JALAPENO_PREVIEW_STRINGS
    | typeof VERA_RUBIN_PREVIEW_STRINGS
    | typeof TPUV7_PREVIEW_STRINGS
    | typeof TRAINIUM3_PREVIEW_STRINGS
    | typeof SN50_PREVIEW_STRINGS;
  testId: string;
  variant?: OfficialPreviewNoticeVariant;
}

type OfficialPreviewNoticeVariant = 'callout' | 'inline';

function OfficialPreviewNotice({
  strings,
  testId,
  variant = 'callout',
}: OfficialPreviewNoticeProps) {
  const t = strings[useLocale()];

  if (variant === 'inline') {
    return (
      <p
        role="note"
        aria-label={t.title}
        data-testid={testId}
        className="flex items-start gap-1.5 text-xs leading-5 text-muted-foreground"
      >
        <Info aria-hidden="true" className="mt-1 size-3.5 shrink-0 text-brand" />
        <span className="min-w-0">
          <span className="font-medium text-foreground">{t.title}</span> · {t.description}
        </span>
      </p>
    );
  }

  return (
    <div
      role="note"
      aria-label={t.title}
      data-testid={testId}
      className="mb-2 flex items-start gap-3 rounded-lg border border-brand/30 bg-brand/5 px-4 py-3"
    >
      <Info aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-brand" />
      <div className="min-w-0">
        <p className="text-sm font-semibold text-foreground">{t.title}</p>
        <p className="mt-0.5 text-xs leading-5 text-muted-foreground">{t.description}</p>
      </div>
    </div>
  );
}

export function JalapenoOfficialPreviewNotice({
  variant,
}: { variant?: OfficialPreviewNoticeVariant } = {}) {
  return (
    <OfficialPreviewNotice
      strings={JALAPENO_PREVIEW_STRINGS}
      testId="jalapeno-official-preview-notice"
      variant={variant}
    />
  );
}

export function VeraRubinOfficialPreviewNotice({
  variant,
}: { variant?: OfficialPreviewNoticeVariant } = {}) {
  return (
    <OfficialPreviewNotice
      strings={VERA_RUBIN_PREVIEW_STRINGS}
      testId="vera-rubin-official-preview-notice"
      variant={variant}
    />
  );
}

export function Tpuv7OfficialPreviewNotice({
  variant,
}: { variant?: OfficialPreviewNoticeVariant } = {}) {
  return (
    <OfficialPreviewNotice
      strings={TPUV7_PREVIEW_STRINGS}
      testId="tpuv7-official-preview-notice"
      variant={variant}
    />
  );
}

export function Trainium3OfficialPreviewNotice({
  variant,
}: { variant?: OfficialPreviewNoticeVariant } = {}) {
  return (
    <OfficialPreviewNotice
      strings={TRAINIUM3_PREVIEW_STRINGS}
      testId="trainium3-official-preview-notice"
      variant={variant}
    />
  );
}

export function Sn50NonStandardPreviewNotice({
  variant,
}: { variant?: OfficialPreviewNoticeVariant } = {}) {
  return (
    <OfficialPreviewNotice
      strings={SN50_PREVIEW_STRINGS}
      testId="sn50-official-non-standard-preview-notice"
      variant={variant}
    />
  );
}
