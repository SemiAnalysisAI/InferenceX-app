'use client';

import type { ReactNode } from 'react';

import { ResultContext, sourceLinkClassName } from '@/components/ui/result-context';
import { useLocale } from '@/lib/i18n/use-locale';

import { MethodologyFold } from '../MethodologyFold';
import type { Trainium3Result } from './dataset';

const STRINGS = {
  en: { methodology: 'Methodology', sources: 'Source data: ' },
  zh: { methodology: '测试方法', sources: '数据来源：' },
} as const;

/**
 * The block under a Trainium3 chart: always-visible notes, the folded methodology, and links to
 * the upstream result files at the pinned InferenceX commit.
 */
export function Trn3Footer({
  result,
  notes,
  methodology,
}: {
  result: Trainium3Result;
  /** Statements a reader needs before reading the chart; always visible. */
  notes: readonly ReactNode[];
  /** Paragraphs of the methodology fold. */
  methodology: readonly ReactNode[];
}) {
  const locale = useLocale();
  const t = STRINGS[locale];
  const testId = `trainium3-${result.test}`;
  return (
    <div className="mt-3">
      <ResultContext locale={locale} layout="footer" source="SemiAnalysis InferenceX™" />
      <div
        className="mt-3 max-w-[80ch] space-y-1.5 text-xs leading-5 text-muted-foreground"
        data-testid={`${testId}-notes`}
      >
        {notes.map((note, index) => (
          // eslint-disable-next-line react/no-array-index-key -- a fixed list of copy
          <p key={index}>{note}</p>
        ))}
        <MethodologyFold title={t.methodology} testId={testId}>
          {methodology.map((paragraph, index) => (
            // eslint-disable-next-line react/no-array-index-key -- a fixed list of copy
            <p key={index}>{paragraph}</p>
          ))}
        </MethodologyFold>
      </div>
      <p className="mt-3 text-xs text-muted-foreground" data-testid={`${testId}-sources`}>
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
    </div>
  );
}
