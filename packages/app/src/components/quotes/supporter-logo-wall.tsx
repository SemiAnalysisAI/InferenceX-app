'use client';

import { ArrowDown, ArrowUp } from 'lucide-react';
import type { CSSProperties, ReactNode } from 'react';

import { track } from '@/lib/analytics/analytics';
import type { Locale } from '@/lib/i18n/i18n';

import { logoSize } from './logo-metrics';
import { orgAnchorId } from './quotes-data';
import { balancedRowSize, type SupporterGroup, type WallLogo } from './supporter-groups';
import { SupporterLogoImage } from './supporter-logo-image';

const STRINGS = {
  en: {
    heading: 'Labs, Clouds and Open-Source Projects',
    jumpTo: (org: string) => `Jump to ${org}’s quote`,
  },
  zh: {
    heading: '实验室、云平台与开源项目',
    jumpTo: (org: string) => `查看 ${org} 的评价`,
  },
} as const;

// Phones show three logos per row (five on small tablets) with any short last
// row centered. Desktop splits each group into as few rows as its column cap
// allows, balances the logos across those rows (9 at a cap of 8 becomes 5 + 4,
// not 8 + 1) and centers any shorter row.
// Wordmarks and square marks get a balanced optical size from measured
// geometry (see logo-metrics.ts). Logos sit bare on the page in full color;
// mostly-black artwork flips to light in dark mode with a hue-preserving
// filter so brand accents keep their color family.
const IMG = 'h-[calc(var(--logo-h)*0.8)] w-auto max-w-full object-contain xl:h-(--logo-h)';
const IMG_DARK_INVERT = 'dark:invert dark:hue-rotate-180';
const LOGO_ITEM =
  'flex min-h-11 w-full min-w-0 flex-col items-center gap-1 px-1 py-1 text-center text-xs leading-snug text-pretty wrap-anywhere lg:py-1.5';
/** Desktop rows never get more columns than this; longer groups wrap. */
const MAX_COLUMNS = 10;

function scrollToOrg(org: string) {
  const target = document.querySelector<HTMLElement>(`#${orgAnchorId(org)}`);
  if (!target) return;
  const hash = `#${target.id}`;
  if (window.location.hash !== hash) window.history.pushState(null, '', hash);
  target.focus({ preventScroll: true });
  target.scrollIntoView({ behavior: 'instant', block: 'start' });
}

export function SupporterIndexLink({
  target,
  up = false,
  children,
}: {
  target: 'supporter-wall' | 'supporter-statements';
  up?: boolean;
  children: ReactNode;
}) {
  const Icon = up ? ArrowUp : ArrowDown;
  return (
    <a
      href={`#${target}`}
      onClick={() => track('quotes_section_clicked', { id: target })}
      className="inline-flex min-h-11 w-fit items-center gap-1.5 text-sm font-medium text-brand-fill tabular-nums underline-offset-4 hover:underline focus-visible:underline"
    >
      {children}
      <Icon aria-hidden className="size-4" />
    </a>
  );
}

function LogoTile({ item, jumpTo }: { item: WallLogo; jumpTo: (org: string) => string }) {
  const size = logoSize(item.logo);
  const contents = (
    <>
      <span className="flex h-11 w-full items-center justify-center lg:h-14">
        <SupporterLogoImage
          logo={item.logo}
          alt={item.label}
          width={size.width}
          height={size.height}
          style={{ '--logo-h': `${size.height}px` } as CSSProperties}
          className={IMG}
          darkClassName={size.invertInDark ? IMG_DARK_INVERT : undefined}
        />
      </span>
      <span aria-hidden className="max-w-full">
        {item.label}
      </span>
    </>
  );
  const { quoteOrg } = item;
  return (
    <li className="flex w-1/3 min-w-0 px-1 sm:w-1/5 lg:w-[calc(100%/var(--cols)_-_0.1px)]">
      {quoteOrg ? (
        <button
          type="button"
          onClick={() => {
            track('quotes_logo_clicked', { org: quoteOrg });
            scrollToOrg(quoteOrg);
          }}
          className={`${LOGO_ITEM} cursor-pointer rounded-lg font-medium text-foreground underline decoration-border-alt underline-offset-2 hover:bg-muted hover:text-brand-fill hover:underline hover:decoration-brand-fill focus-visible:text-brand-fill focus-visible:underline focus-visible:ring-2 focus-visible:ring-brand active:bg-muted lg:no-underline`}
          aria-controls={orgAnchorId(quoteOrg)}
          title={jumpTo(quoteOrg)}
          aria-label={
            item.label === quoteOrg ? jumpTo(quoteOrg) : `${item.label} · ${jumpTo(quoteOrg)}`
          }
        >
          {contents}
        </button>
      ) : (
        <span className={`${LOGO_ITEM} text-muted-foreground`} title={item.label}>
          {contents}
        </span>
      )}
    </li>
  );
}

export function SupporterLogoWall({
  locale = 'en',
  groups,
}: {
  locale?: Locale;
  groups: readonly SupporterGroup[];
}) {
  const t = STRINGS[locale];
  return (
    <section
      id="supporter-wall"
      aria-labelledby="supporter-wall-heading"
      data-testid="supporter-logo-wall"
      className="mb-5 scroll-mt-20 border-b border-border pt-5 md:mb-8 md:pt-8"
    >
      <h2
        id="supporter-wall-heading"
        className="text-lg font-semibold text-balance md:pb-2 md:text-2xl"
      >
        {t.heading}
      </h2>
      <div className="divide-y divide-border">
        {groups.map((group) => {
          const labelId = `supporter-group-${group.id}`;
          return (
            <div
              key={group.id}
              data-testid={labelId}
              className="flex flex-col gap-2 py-4 lg:grid lg:grid-cols-[12rem_minmax(0,1fr)] lg:items-start lg:gap-6"
            >
              <h3
                id={labelId}
                className="text-sm leading-snug font-semibold text-brand-fill lg:mt-1.5 lg:flex lg:min-h-14 lg:items-center lg:text-base"
              >
                {group.label[locale]}
              </h3>
              <ul
                aria-labelledby={labelId}
                style={
                  {
                    '--cols': balancedRowSize(
                      group.logos.length,
                      group.desktopColumns ?? MAX_COLUMNS,
                    ),
                  } as CSSProperties
                }
                className="flex flex-wrap justify-center gap-y-2"
              >
                {group.logos.map((item) => (
                  <LogoTile key={`${item.label}-${item.logo}`} item={item} jumpTo={t.jumpTo} />
                ))}
              </ul>
            </div>
          );
        })}
      </div>
    </section>
  );
}
