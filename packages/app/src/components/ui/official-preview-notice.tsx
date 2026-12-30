import { Info } from 'lucide-react';

import {
  shownPreviews,
  type OFFICIAL_PREVIEW_SERIES,
  type ShownSeries,
} from '@/lib/benchmarks/official-preview';
import type { Locale } from '@/lib/i18n/i18n';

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
