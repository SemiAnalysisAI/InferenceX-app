'use client';

import Link from 'next/link';

import { useRedesignContent } from './provider';
import { useUiv } from './use-uiv';

/** A thin strip of live repo facts above the header row, used by the Data Terminal and Editorial variants. */
export function RedesignHeaderStrip() {
  const uiv = useUiv();
  const c = useRedesignContent();
  if ((uiv !== 2 && uiv !== 3) || !c) return null;
  const latest = c.news[0];
  return (
    <div className="rd-header-strip border-b text-xs" data-testid="rd-header-strip">
      <div className="container mx-auto flex h-8 items-center gap-5 overflow-hidden px-4 whitespace-nowrap lg:px-8">
        {uiv === 3 && latest && <span className="font-medium">{latest.dateLabel}</span>}
        {c.stats.map((stat) => (
          <span key={stat.key} className="max-md:[&:nth-child(n+3)]:hidden">
            <span className="rd-header-strip-value font-semibold tabular-nums">{stat.value}</span>{' '}
            <span className="opacity-75">{stat.label}</span>
          </span>
        ))}
        {uiv === 2 && latest && (
          <Link href={latest.href} className="ml-auto truncate hover:underline max-lg:hidden">
            {c.copy.latest}: {latest.title}
          </Link>
        )}
      </div>
    </div>
  );
}
