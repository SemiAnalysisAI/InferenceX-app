import type { ReactNode } from 'react';
import { Info } from 'lucide-react';

import { shownPreviews, type ShownSeries } from '@/lib/benchmarks/official-preview';
import type { Locale } from '@/lib/i18n/i18n';

interface OfficialPreviewNoticeProps {
  text: { title: string; description: ReactNode };
  testId?: string;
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

/** Calculator captions share the validation caveat. Accuracy warnings always stand alone. */
export function OfficialPreviewNotices({
  series,
  model,
  scenario,
  precisions,
  locale,
  variant,
}: OfficialPreviewNoticesProps) {
  const previews = shownPreviews(series, model, scenario, precisions);
  const standard = previews.flatMap(({ id, strings }) =>
    'name' in strings ? [{ id, name: strings.name, text: strings[locale] }] : [],
  );
  return previews.map(({ id, strings }) => {
    if (variant === 'inline' && standard.length > 1 && 'name' in strings) {
      if (id !== standard[0].id) return null;
      const { title, chartDetail } = standard[0].text;
      const description = (
        <>
          {standard.map((entry, index) => (
            <span key={entry.id}>
              {index > 0 && (locale === 'zh' ? '、' : ', ')}
              <span
                data-testid={`${entry.id}-notice`}
                className="inline-block font-medium text-foreground"
              >
                {entry.name}
              </span>
            </span>
          ))}
          {locale === 'zh' ? '。' : '. '}
          {chartDetail}
        </>
      );
      return <OfficialPreviewNotice key={id} text={{ title, description }} variant={variant} />;
    }
    return (
      <OfficialPreviewNotice
        key={id}
        text={strings[locale]}
        testId={`${id}-notice`}
        variant={variant}
      />
    );
  });
}
