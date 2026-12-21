'use client';

import { ArrowUpRight } from 'lucide-react';
import Link from 'next/link';

import {
  NEWS_ABOUT_COPY,
  NEWS_ABOUT_ENDORSERS,
  NEWS_ABOUT_FACTS,
  WEEKLY_DATAPOINTS,
} from '@/components/news/news-about';
import { localePath } from '@/lib/i18n/i18n';
import { AGENTX_ROUTE } from '@/lib/routing/dashboard-routes';

import type { UivSlotProps } from '../registry';
import { OQ } from './strings';

/**
 * The news page's dark proof banner as a compact masthead: the same headline, fact counts and
 * endorser logos, in one row on desktop.
 */
export function Proof({ locale }: UivSlotProps) {
  const copy = NEWS_ABOUT_COPY[locale];
  const number = (value: number) => value.toLocaleString(locale === 'zh' ? 'zh-CN' : 'en-US');
  const facts = [
    [number(NEWS_ABOUT_FACTS.chips), copy.chips],
    [number(NEWS_ABOUT_FACTS.models), copy.models],
    [`${number(WEEKLY_DATAPOINTS)}+`, copy.weekly],
  ];
  return (
    <section className="oq-proof" data-testid="oq-proof">
      <div className="oq-proof-lead">
        <h2 className="oq-proof-title">{copy.title}</h2>
        <div className="oq-proof-endorsers" data-testid="oq-proof-endorsers">
          <ul aria-hidden>
            {NEWS_ABOUT_ENDORSERS.map((company) => (
              <li key={company.name}>
                <img src={`/logos/${company.logo}`} alt="" />
              </li>
            ))}
          </ul>
          <p>{copy.endorsed}</p>
        </div>
      </div>
      <dl className="oq-proof-facts">
        {facts.map(([value, label]) => (
          <div key={label}>
            <dt>{value}</dt>
            <dd>{label}</dd>
          </div>
        ))}
      </dl>
      <Link
        href={localePath(`${AGENTX_ROUTE.path}/methodology`, locale)}
        prefetch={false}
        className="oq-proof-link"
      >
        {OQ[locale].methodology}
        <ArrowUpRight aria-hidden className="size-4" />
      </Link>
    </section>
  );
}
