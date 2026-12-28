import { Info } from 'lucide-react';

import {
  isPublishedPoint,
  isPublishedSeries,
  matchesPreviewSeries,
  PREVIEW_SERIES,
  type PreviewPoint,
  type PreviewSeriesConfig,
} from '@/lib/benchmarks/preview-results';
import { Scenario } from '@/lib/catalog/data-mappings';
import type { Locale } from '@/lib/i18n/i18n';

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

const PREVIEW_STRINGS = {
  'jalapeno-official-preview': JALAPENO_PREVIEW_STRINGS,
  'vera-rubin-official-preview': VERA_RUBIN_PREVIEW_STRINGS,
  'tpuv7-official-preview': TPUV7_PREVIEW_STRINGS,
  'trainium3-official-preview': TRAINIUM3_PREVIEW_STRINGS,
  'ascend950pr-official-preview': ASCEND_950PR_PREVIEW_STRINGS,
  'sn50-official-non-standard-preview': SN50_PREVIEW_STRINGS,
  'gpt-ada-mi355x-official-preview': GPT_ADA_PREVIEW_STRINGS,
  'gpt-ada-gb300-official-preview': GPT_ADA_PREVIEW_STRINGS,
  'minimax-m4-official-preview': MINIMAX_M4_PREVIEW_STRINGS,
};

export const OFFICIAL_PREVIEW_SERIES = PREVIEW_SERIES.map((series) => ({
  ...series,
  strings: PREVIEW_STRINGS[series.id],
}));

interface ShownSeries {
  hwKey: string;
  precision?: string;
  sourceRow?: { run_url?: string | null };
}

/** The previews among the series a page shows, in the order the site lists them. */
export function shownPreviews(
  series: readonly ShownSeries[],
  model: string,
  scenario: string,
  precisions: readonly string[],
) {
  // Summary lines can omit precision when the filter selects only one.
  const single = precisions.length === 1 ? precisions[0] : undefined;
  const previews = series.flatMap(({ hwKey, precision, sourceRow }) => {
    const point = {
      hwKey,
      model,
      precision: precision ?? single,
      benchmark_type: scenario === Scenario.AgenticTraces ? 'agentic_traces' : scenario,
      run_url: sourceRow?.run_url,
    };
    const published = sourceRow ? isPublishedPoint(point) : isPublishedSeries(point);
    return published ? [] : [point];
  });
  const shown = OFFICIAL_PREVIEW_SERIES.filter((config) =>
    previews.some((point) => matchesPreviewSeries(point, config)),
  );
  // GPT-Ada is listed once per chip, with one text.
  return shown.filter(
    ({ strings }, index) => shown.findIndex((other) => other.strings === strings) === index,
  );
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
  text: (typeof OFFICIAL_PREVIEW_SERIES)[number]['strings'][Locale];
  testId: string;
  variant?: OfficialPreviewNoticeVariant;
}

type OfficialPreviewNoticeVariant = 'callout' | 'inline';

function OfficialPreviewNotice({
  text: t,
  testId,
  variant = 'callout',
}: OfficialPreviewNoticeProps) {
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

interface OfficialPreviewNoticesProps {
  series: readonly ShownSeries[];
  model: string;
  scenario: string;
  precisions: readonly string[];
  locale: Locale;
  variant?: OfficialPreviewNoticeVariant;
}

/** One notice for each preview among the series a page shows. */
export function OfficialPreviewNotices({
  series,
  model,
  scenario,
  precisions,
  locale,
  variant,
}: OfficialPreviewNoticesProps) {
  return shownPreviews(series, model, scenario, precisions).map(({ id, strings }) => (
    <OfficialPreviewNotice
      key={id}
      text={strings[locale]}
      testId={`${id}-notice`}
      variant={variant}
    />
  ));
}
