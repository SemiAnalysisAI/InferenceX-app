'use client';

import Link from 'next/link';

import { StarButton } from '@/components/footer/footer-star-cta';
import { InferenceXWordmark } from '@/components/header/inferencex-wordmark';
import { hasZhSibling, zhPath, type Locale } from '@/lib/i18n/i18n';
import { useLocale } from '@/lib/i18n/use-locale';
import {
  FOOTER_RIGHTS,
  FOOTER_TAGLINE,
  footerGroups,
  type FooterLink,
} from '@/lib/redesign/nav-content';
import { cn } from '@/lib/shared/utils';

function hrefFor(link: FooterLink, locale: Locale): string {
  if (link.external) return link.href;
  return locale === 'zh' && hasZhSibling(link.href) ? zhPath(link.href) : link.href;
}

function FooterLinkItem({
  link,
  locale,
  className,
}: {
  link: FooterLink;
  locale: Locale;
  className?: string;
}) {
  const href = hrefFor(link, locale);
  if (link.external) {
    return (
      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        className={cn('uiv-flink', className)}
      >
        {link.label}
      </a>
    );
  }
  return (
    <Link href={href} prefetch={false} className={cn('uiv-flink', className)}>
      {link.label}
    </Link>
  );
}

function Copyright({ locale }: { locale: Locale }) {
  return (
    <p className="uiv-copyright">
      © {new Date().getFullYear()} semianalysis.com. {FOOTER_RIGHTS[locale]}
    </p>
  );
}

function Logo({ locale, className }: { locale: Locale; className?: string }) {
  return (
    <Link
      href="https://semianalysis.com/"
      target="_blank"
      prefetch={false}
      className={cn('uiv-footer-logo', className)}
    >
      <img
        src="/brand/logo-color.webp"
        alt={locale === 'zh' ? 'SemiAnalysis 标志' : 'SemiAnalysis logo'}
        width={180}
        height={54}
      />
    </Link>
  );
}

const COLUMN_CLASS = 'uiv-columns grid';

export function VariantFooter({ variant }: { variant: number }) {
  const locale = useLocale();
  const groups = footerGroups(locale);
  const tagline = FOOTER_TAGLINE[locale];

  return (
    <footer
      data-testid="footer"
      data-uiv-footer={variant}
      className={cn('uiv-footer', `uiv-footer-${variant}`)}
    >
      {variant === 1 && (
        <div className="uiv-container">
          <div className="uiv-rule" />
          <div className="uiv-footer-grid">
            <div className="uiv-footer-brand">
              <InferenceXWordmark />
              <p>{tagline}</p>
              <Logo locale={locale} />
            </div>
            <div className={COLUMN_CLASS}>
              {groups.map((group) => (
                <div key={group.heading} className="uiv-fgroup">
                  <h2>{group.heading}</h2>
                  {group.links.map((link) => (
                    <FooterLinkItem key={link.href + link.label} link={link} locale={locale} />
                  ))}
                </div>
              ))}
            </div>
          </div>
          <div className="uiv-colophon">
            <Copyright locale={locale} />
            <span>
              {locale === 'zh'
                ? '开源 · 可复现 · 可审计'
                : 'Open source · Reproducible · Auditable'}
            </span>
          </div>
        </div>
      )}

      {variant === 2 && (
        <div className="uiv-container">
          <div className="uiv-term-head">
            <span aria-hidden>inferencex@bench:~$</span>
            <span>ls --links</span>
          </div>
          <div className="uiv-footer-grid uiv-footer-grid-term">
            <div className="uiv-footer-brand">
              <InferenceXWordmark />
              <p>{tagline}</p>
            </div>
            <div className={COLUMN_CLASS}>
              {groups.map((group) => (
                <div key={group.heading} className="uiv-fgroup">
                  <h2># {group.heading}</h2>
                  {group.links.map((link) => (
                    <FooterLinkItem
                      key={link.href + link.label}
                      link={link}
                      locale={locale}
                      className="uiv-flink-term"
                    />
                  ))}
                </div>
              ))}
            </div>
          </div>
          <div className="uiv-colophon">
            <Copyright locale={locale} />
            <span className="uiv-term-status">
              {locale === 'zh' ? '状态：全部系统正常' : 'status: all systems nominal'}
            </span>
          </div>
        </div>
      )}

      {variant === 3 && (
        <div className="uiv-marketing-footer">
          <div className="uiv-marketing-footer-bg" aria-hidden />
          <div className="uiv-container uiv-marketing-footer-inner">
            <div className="uiv-mf-lead">
              <InferenceXWordmark />
              <p>{tagline}</p>
              <div className="uiv-mf-actions">
                <StarButton />
              </div>
            </div>
            <div className={cn(COLUMN_CLASS, 'uiv-mf-columns')}>
              {groups.map((group) => (
                <div key={group.heading} className="uiv-fgroup">
                  <h2>{group.heading}</h2>
                  {group.links.map((link) => (
                    <FooterLinkItem key={link.href + link.label} link={link} locale={locale} />
                  ))}
                </div>
              ))}
            </div>
          </div>
          <div className="uiv-container uiv-mf-bottom">
            <Copyright locale={locale} />
            <Logo locale={locale} />
          </div>
        </div>
      )}

      {variant === 4 && (
        <div className="uiv-container">
          <div className="uiv-rule" />
          <div className="uiv-swiss-top">
            <h2 className="uiv-swiss-lead">
              {locale === 'zh'
                ? '加速器系统基准测试的行业标准'
                : 'The industry standard for accelerator system benchmarking'}
            </h2>
            <p className="uiv-swiss-note">{tagline}</p>
          </div>
          <div className={cn(COLUMN_CLASS, 'uiv-swiss-columns')}>
            {groups.map((group, index) => (
              <div key={group.heading} className="uiv-fgroup">
                <h2>
                  <span className="uiv-swiss-index">{String(index + 1).padStart(2, '0')}</span>
                  {group.heading}
                </h2>
                {group.links.map((link) => (
                  <FooterLinkItem key={link.href + link.label} link={link} locale={locale} />
                ))}
              </div>
            ))}
          </div>
          <div className="uiv-colophon">
            <Copyright locale={locale} />
            <Logo locale={locale} />
          </div>
        </div>
      )}

      {variant === 5 && (
        <div className="uiv-container">
          <div className="uiv-bento-footer">
            <div className="uiv-bento-tile uiv-bento-brand">
              <InferenceXWordmark />
              <p>{tagline}</p>
            </div>
            {groups.map((group) => (
              <div key={group.heading} className="uiv-bento-tile">
                <h2>{group.heading}</h2>
                <div className="uiv-bento-links">
                  {group.links.map((link) => (
                    <FooterLinkItem key={link.href + link.label} link={link} locale={locale} />
                  ))}
                </div>
              </div>
            ))}
          </div>
          <div className="uiv-colophon">
            <Copyright locale={locale} />
            <Logo locale={locale} />
          </div>
        </div>
      )}

      {variant === 6 && (
        <div className="uiv-container">
          <div className="uiv-midnight-footer">
            <div className="uiv-footer-brand">
              <InferenceXWordmark />
              <p>{tagline}</p>
              <StarButton />
            </div>
            <div className={cn(COLUMN_CLASS, 'uiv-midnight-columns')}>
              {groups.map((group) => (
                <div key={group.heading} className="uiv-fgroup">
                  <h2>{group.heading}</h2>
                  {group.links.map((link) => (
                    <FooterLinkItem key={link.href + link.label} link={link} locale={locale} />
                  ))}
                </div>
              ))}
            </div>
          </div>
          <div className="uiv-colophon">
            <Copyright locale={locale} />
            <Logo locale={locale} />
          </div>
        </div>
      )}

      {variant === 7 && (
        <div className="uiv-container">
          <div className="uiv-console-footer">
            <div className="uiv-console-brand">
              <span className="uiv-console-tag">INFERENCEX</span>
              <p>{tagline}</p>
              <Logo locale={locale} />
            </div>
            <div className={cn(COLUMN_CLASS, 'uiv-console-columns')}>
              {groups.map((group) => (
                <div key={group.heading} className="uiv-fgroup">
                  <h2>{group.heading}</h2>
                  {group.links.map((link) => (
                    <FooterLinkItem key={link.href + link.label} link={link} locale={locale} />
                  ))}
                </div>
              ))}
            </div>
          </div>
          <div className="uiv-colophon">
            <Copyright locale={locale} />
            <span>{locale === 'zh' ? '会话状态：已连接' : 'session: connected'}</span>
          </div>
        </div>
      )}

      {variant === 8 && (
        <div className="uiv-container">
          <div className="uiv-poster-footer">
            <h2 className="uiv-poster-lead">
              {locale === 'zh' ? '加速器系统基准测试' : 'Accelerator System Benchmarking'}
            </h2>
            <div className={cn(COLUMN_CLASS, 'uiv-poster-columns')}>
              {groups.map((group) => (
                <div key={group.heading} className="uiv-fgroup">
                  <h2>{group.heading}</h2>
                  {group.links.map((link) => (
                    <FooterLinkItem key={link.href + link.label} link={link} locale={locale} />
                  ))}
                </div>
              ))}
            </div>
            <div className="uiv-colophon">
              <Copyright locale={locale} />
              <Logo locale={locale} />
            </div>
          </div>
        </div>
      )}
    </footer>
  );
}
