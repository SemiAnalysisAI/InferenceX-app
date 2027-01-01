'use client';

import { ResultContext, sourceLinkClassName } from '@/components/ui/result-context';
import { useLocale } from '@/lib/i18n/use-locale';

import type { Trainium3Result } from './dataset';

const STRINGS = {
  en: { sources: 'Source data: ' },
  zh: { sources: '数据来源：' },
} as const;

/**
 * The lines under a chart of a hardware set: the site's attribution, then links to the upstream
 * result files at the pinned commit. A view shows nothing else under its chart; what a result
 * measures and how is in the `metadata` of the read-only API and in the set's docs
 * (`docs/ubenchx-trainium3/`, `docs/ubenchx-blackwell/`). `set` is the hardware set's key, which
 * starts the test id.
 */
export function Trn3Footer({
  result,
  set = 'trainium3',
}: {
  result: Trainium3Result;
  set?: string;
}) {
  const locale = useLocale();
  const t = STRINGS[locale];
  return (
    <div className="mt-4 min-w-0 space-y-1">
      <ResultContext locale={locale} layout="footer" source="SemiAnalysis InferenceX™" />
      <p
        className="text-xs leading-5 text-muted-foreground"
        data-testid={`${set}-${result.test}-sources`}
      >
        {t.sources}
        {result.metadata.sources.map((source, index) => (
          <span key={source.path}>
            {index > 0 && ' · '}
            <a
              href={source.url}
              target="_blank"
              rel="noopener noreferrer"
              className={`${sourceLinkClassName} wrap-anywhere`}
            >
              {source.path.slice(source.path.lastIndexOf('/') + 1)}
            </a>
          </span>
        ))}
      </p>
    </div>
  );
}
