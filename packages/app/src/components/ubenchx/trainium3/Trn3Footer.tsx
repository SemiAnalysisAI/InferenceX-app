'use client';

import { sourceLinkClassName } from '@/components/ui/result-context';
import { useLocale } from '@/lib/i18n/use-locale';

import type { Trainium3Result } from './dataset';

const STRINGS = {
  en: { sources: 'Source data: ' },
  zh: { sources: '数据来源：' },
} as const;

/**
 * The line under a Trainium3 chart: links to the upstream result files at the pinned InferenceX
 * commit. A view shows nothing else under its chart; what a result measures and how is in the
 * `metadata` of the read-only API and in `docs/ubenchx-trainium3/`.
 */
export function Trn3Footer({ result }: { result: Trainium3Result }) {
  const t = STRINGS[useLocale()];
  return (
    <p
      className="mt-3 text-xs text-muted-foreground"
      data-testid={`trainium3-${result.test}-sources`}
    >
      {t.sources}
      {result.metadata.sources.map((source, index) => (
        <span key={source.path}>
          {index > 0 && ' · '}
          <a
            href={source.url}
            target="_blank"
            rel="noopener noreferrer"
            className={`${sourceLinkClassName} break-all`}
          >
            {source.path.slice(source.path.lastIndexOf('/') + 1)}
          </a>
        </span>
      ))}
    </p>
  );
}
