import { ArrowUpRight } from 'lucide-react';
import Link from 'next/link';

import { logoSize } from '@/components/quotes/logo-metrics';
import { CAROUSEL_SUPPORTERS } from '@/components/quotes/quotes-data';
import { SUPPORTER_GROUPS } from '@/components/quotes/supporter-groups';
import { SupporterLogoImage } from '@/components/quotes/supporter-logo-image';
import type { Locale } from '@/lib/i18n/i18n';

import styles from './news-supporters.module.css';

const logos = SUPPORTER_GROUPS.flatMap((group) => group.logos);
const supporters = CAROUSEL_SUPPORTERS.map(({ org, label }) => ({
  org,
  label,
  logo: logos.find(({ quoteOrg }) => quoteOrg === org)?.logo,
}));

function LogoRow({ copy = false }: { copy?: boolean }) {
  return (
    <ul className={styles.row} aria-hidden={copy || undefined}>
      {supporters.map(({ org, logo, label }) => {
        if (!logo) return <li key={org}>{label}</li>;
        const { width, height, invertInDark } = logoSize(logo, 20);
        return (
          <li key={org}>
            <SupporterLogoImage
              logo={logo}
              alt={copy ? '' : label}
              width={width}
              height={height}
              loading={copy ? 'lazy' : 'eager'}
              fetchPriority="low"
              darkClassName={invertInDark ? 'dark:invert dark:hue-rotate-180' : undefined}
            />
          </li>
        );
      })}
    </ul>
  );
}

export function NewsSupporters({ locale }: { locale: Locale }) {
  const zh = locale === 'zh';
  const title = zh ? 'InferenceX 支持者' : 'InferenceX supporters';
  return (
    <section
      aria-label={title}
      data-testid="news-supporters"
      className="flex min-w-0 items-center gap-2 border-y border-border sm:gap-4"
    >
      <Link
        href={zh ? '/zh/quotes' : '/quotes'}
        prefetch={false}
        className="inline-flex min-h-11 shrink-0 items-center gap-1 text-xs font-semibold hover:underline"
      >
        <span className="hidden sm:inline">{title}</span>
        <span className="sm:hidden">{zh ? '支持者' : 'Supporters'}</span>
        <ArrowUpRight aria-hidden="true" className="size-4 text-muted-foreground" />
      </Link>
      <div className={styles.viewport}>
        <div className={styles.track}>
          <LogoRow />
          <LogoRow copy />
        </div>
      </div>
    </section>
  );
}
