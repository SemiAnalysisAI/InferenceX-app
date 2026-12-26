'use client';

import { usePathname } from 'next/navigation';

import { isZhPathname } from '@/lib/i18n/i18n';
import { NEWS_ABOUT_ENDORSERS, NEWS_ABOUT_FACTS } from '@/components/news/news-about';
import { cn } from '@/lib/shared/utils';

/** The landing page and embed routes carry their own hero, so the band stays out of the way. */
function hidesBand(pathname: string): boolean {
  return pathname === '/' || pathname === '/zh' || pathname.includes('/embed');
}

/**
 * A thin identity strip for every inner page (dashboard, news, about, ...). Same real facts the
 * news banner uses, rendered in the current variant's voice.
 */
export function VariantBand({ variant }: { variant: number }) {
  const pathname = usePathname() ?? '/';
  if (!variant || hidesBand(pathname)) return null;
  const locale = isZhPathname(pathname) ? 'zh' : 'en';
  const chips = NEWS_ABOUT_FACTS.chips.toLocaleString(locale === 'zh' ? 'zh-CN' : 'en-US');
  const models = NEWS_ABOUT_FACTS.models.toLocaleString(locale === 'zh' ? 'zh-CN' : 'en-US');
  const weekly = (1000).toLocaleString(locale === 'zh' ? 'zh-CN' : 'en-US');

  const facts = [
    [chips, locale === 'zh' ? '款已测加速器' : 'accelerators tested'],
    [models, locale === 'zh' ? '个已测模型' : 'models benchmarked'],
    [`${weekly}+`, locale === 'zh' ? '每周新增数据点' : 'new data points weekly'],
  ] as const;

  const title =
    locale === 'zh'
      ? '加速器系统基准测试的行业标准'
      : 'The Industry Standard for Accelerator System Benchmarking';

  return (
    <div
      data-testid="uiv-band"
      data-uiv-band={variant}
      className={cn('uiv-band', `uiv-band-${variant}`)}
    >
      <div className="uiv-band-inner">
        <p className="uiv-band-title">{title}</p>
        <dl className="uiv-band-facts">
          {facts.map(([value, label]) => (
            <div key={label} className="uiv-band-fact">
              <dt>{value}</dt>
              <dd>{label}</dd>
            </div>
          ))}
        </dl>
        <ul className="uiv-band-logos" aria-hidden>
          {NEWS_ABOUT_ENDORSERS.map((company) => (
            <li key={company.name}>
              <img src={`/logos/${company.logo}`} alt="" width={16} height={16} />
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
