import { ArrowUpRight } from 'lucide-react';
import Link from 'next/link';

import {
  NEWS_ABOUT_COPY,
  NEWS_ABOUT_ENDORSERS,
  NEWS_ABOUT_FACTS,
} from '@/components/news/news-about';
import { localePath, type Locale } from '@/lib/i18n/i18n';
import { AGENTX_ROUTE } from '@/lib/routing/dashboard-routes';

const WEEKLY_DATAPOINTS = 1000;

const fmt = (value: number, locale: Locale) =>
  value.toLocaleString(locale === 'zh' ? 'zh-CN' : 'en-US');

/**
 * The dark news banner, kept but compressed: one line of proof, three real counts and the
 * endorsers as overlapping circles. It sits under the home chart, not over it.
 */
export function ProofMasthead({ locale }: { locale: Locale }) {
  const copy = NEWS_ABOUT_COPY[locale];
  return (
    <section data-r2="masthead">
      <div data-r2="masthead-copy">
        <p data-r2="masthead-title">{copy.title}</p>
        <p data-r2="masthead-line">{copy.endorsed}</p>
      </div>
      <dl data-r2="masthead-facts">
        <div>
          <dt>{fmt(NEWS_ABOUT_FACTS.chips, locale)}</dt>
          <dd>{copy.chips}</dd>
        </div>
        <div>
          <dt>{fmt(NEWS_ABOUT_FACTS.models, locale)}</dt>
          <dd>{copy.models}</dd>
        </div>
        <div>
          <dt>{fmt(WEEKLY_DATAPOINTS, locale)}+</dt>
          <dd>{copy.weekly}</dd>
        </div>
      </dl>
      <ul data-r2="masthead-endorsers" aria-label={copy.endorsed}>
        {NEWS_ABOUT_ENDORSERS.map((company) => (
          <li key={company.name}>
            <img src={`/logos/${company.logo}`} alt={company.name} loading="lazy" />
          </li>
        ))}
      </ul>
      <Link data-r2="masthead-link" href={localePath(`${AGENTX_ROUTE.path}/methodology`, locale)}>
        {copy.methodology}
        <ArrowUpRight aria-hidden className="size-3.5" />
      </Link>
    </section>
  );
}
