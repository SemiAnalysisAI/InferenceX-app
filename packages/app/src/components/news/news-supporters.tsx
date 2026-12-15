import { ArrowUpRight, Pause, Play } from 'lucide-react';
import Link from 'next/link';

import { VENDOR_MARKS, VendorMark } from '@/components/compare/agentx-compare-hero';
import { logoSize } from '@/components/quotes/logo-metrics';
import { SUPPORTER_GROUPS } from '@/components/quotes/supporter-groups';
import { SupporterLogoImage } from '@/components/quotes/supporter-logo-image';
import type { Locale } from '@/lib/i18n/i18n';

import styles from './news-supporters.module.css';

// A supporter may appear in several groups. Use the landing artwork when available.
const landing = new Set(VENDOR_MARKS.map(({ name }) => name));
const supporters = [
  ...new Map(
    SUPPORTER_GROUPS.flatMap((group) => group.logos).map((item) => [item.logo, item]),
  ).values(),
].filter(
  ({ quoteOrg, label }) =>
    !landing.has(quoteOrg ?? label) &&
    quoteOrg !== 'Meta Superintelligence Labs' &&
    label !== 'Google Cloud',
);

function LogoRow({ copy = false }: { copy?: boolean }) {
  return (
    <ul className={styles.row} aria-hidden={copy || undefined}>
      {VENDOR_MARKS.map((mark) => (
        <li key={mark.name}>
          {copy ? (
            <svg width={mark.width} height={mark.height} viewBox={mark.viewBox}>
              <use href={`#news-mark-${mark.name}`} />
            </svg>
          ) : (
            <>
              <span className="sr-only">{mark.name}</span>
              <VendorMark id={`news-mark-${mark.name}`} mark={mark} />
            </>
          )}
        </li>
      ))}
      {supporters.map(({ logo, label }) => {
        const { width, height, invertInDark } = logoSize(logo, 20);
        return (
          <li key={logo}>
            <SupporterLogoImage
              logo={logo}
              alt={copy ? '' : label}
              width={width}
              height={height}
              loading="lazy"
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
      <h2 className="shrink-0 text-xs font-semibold">
        <Link
          href={zh ? '/zh/quotes' : '/quotes'}
          prefetch={false}
          className="inline-flex min-h-11 items-center gap-1 hover:underline"
        >
          <span className="hidden sm:inline">{title}</span>
          <span className="sm:hidden">{zh ? '支持者' : 'Supporters'}</span>
          <ArrowUpRight aria-hidden="true" className="size-4 text-muted-foreground" />
        </Link>
      </h2>
      <div className={styles.viewport}>
        <div className={styles.track}>
          <LogoRow />
          <LogoRow copy />
        </div>
      </div>
      <label className={styles.toggle}>
        <input
          type="checkbox"
          className="peer sr-only"
          aria-label={zh ? '暂停支持者标志滚动' : 'Pause supporter logos'}
        />
        <Pause className="size-4 peer-checked:hidden" aria-hidden="true" />
        <Play className="hidden size-4 peer-checked:block" aria-hidden="true" />
      </label>
    </section>
  );
}
