'use client';

import { Menu, X } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';

import { FOOTER_LINK_GROUPS, FOOTER_STRINGS } from '@/components/footer/footer';
import { StarButton } from '@/components/footer/footer-star-cta';
import { GitHubStars } from '@/components/header/GithubStars';
import { isActive, LanguageToggle, NAV_LINKS } from '@/components/header/header';
import { SiteSearchButton } from '@/components/header/site-search-button';
import { IntentPrefetchLink } from '@/components/ui/intent-prefetch-link';
import { ModeToggle } from '@/components/ui/mode-toggle';
import { ShareLinkedInButton, ShareTwitterButton } from '@/components/ui/share-buttons';
import { track } from '@/lib/analytics/analytics';
import { analyticsPlacement, placementFor } from '@/lib/analytics/placement';
import { hasZhSibling, isZhPathname, type Locale, zhPath } from '@/lib/i18n/i18n';
import { getDashboardRoute } from '@/lib/routing/dashboard-routes';
import { navigateInApp } from '@/lib/routing/client-navigation';
import { NAV_LABELS_ZH } from '@/lib/routing/tab-meta-zh';
import { cn } from '@/lib/shared/utils';

export interface SiteNavLink {
  href: string;
  displayHref: string;
  label: string;
  testId: string;
  event: string;
  active: boolean;
}

/** The production header's links, labels and active state, for a variant header to lay out. */
export function useSiteNav(): {
  locale: Locale;
  pathname: string;
  homeHref: string;
  links: SiteNavLink[];
} {
  const pathname = usePathname() ?? '/';
  const isZh = isZhPathname(pathname);
  const links: SiteNavLink[] = NAV_LINKS.map((link) => {
    const path = link.path ?? link.href;
    return {
      href: link.href,
      displayHref: isZh && hasZhSibling(link.href) ? zhPath(path) : path,
      label: isZh ? (NAV_LABELS_ZH[link.href] ?? link.label) : link.label,
      testId: link.testId,
      event: link.event,
      active: isActive(pathname, link.href),
    };
  });
  // Variant headers promote News from the footer to the main nav.
  const newsHref = isZh ? zhPath('/news') : '/news';
  links.splice(-1, 0, {
    href: '/news',
    displayHref: newsHref,
    label: FOOTER_STRINGS[isZh ? 'zh' : 'en'].news,
    testId: 'nav-link-news',
    event: 'header_news_clicked',
    active: isActive(pathname, '/news'),
  });
  return { locale: isZh ? 'zh' : 'en', pathname, homeHref: isZh ? '/zh' : '/', links };
}

export function NavItem({
  link,
  className,
  activeClassName,
  inactiveClassName,
  children,
  onDone,
}: {
  link: SiteNavLink;
  className?: string;
  activeClassName?: string;
  inactiveClassName?: string;
  children?: ReactNode;
  onDone?: () => void;
}) {
  const pathname = usePathname() ?? '/';
  const router = useRouter();
  return (
    <IntentPrefetchLink
      data-testid={link.testId}
      href={link.displayHref}
      prefetch={link.active ? false : undefined}
      aria-current={link.active ? 'page' : undefined}
      className={cn(className, link.active ? activeClassName : inactiveClassName)}
      onClick={(event) => {
        track(link.event, { placement: placementFor(event.currentTarget) });
        onDone?.();
        if (pathname === link.displayHref) {
          event.preventDefault();
          return;
        }
        if (link.href === getDashboardRoute('inference').path) {
          navigateInApp(event, router, link.displayHref);
        }
      }}
    >
      {children ?? link.label}
    </IntentPrefetchLink>
  );
}

/** Stars, search, language and theme: the same controls as the production header. */
export function HeaderTools({ stars = true, className }: { stars?: boolean; className?: string }) {
  const pathname = usePathname() ?? '/';
  const router = useRouter();
  return (
    <div className={cn('flex shrink-0 items-center gap-0.5 sm:gap-1.5', className)}>
      {stars && (
        <span className="hidden sm:flex">
          <GitHubStars owner="SemiAnalysisAI" repo="InferenceX" />
        </span>
      )}
      <SiteSearchButton />
      <LanguageToggle pathname={pathname} router={router} />
      <ModeToggle />
    </div>
  );
}

/** A menu button and a panel of the nav links, for widths where the inline nav is hidden. */
export function MobileMenu({
  links,
  locale,
  className,
  buttonClassName,
  panelClassName,
  itemClassName,
  activeItemClassName,
}: {
  links: SiteNavLink[];
  locale: Locale;
  className?: string;
  buttonClassName?: string;
  panelClassName?: string;
  itemClassName?: string;
  activeItemClassName?: string;
}) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const menuId = useId();
  const label = locale === 'zh' ? '导航菜单' : 'Navigation menu';

  useEffect(() => setOpen(false), [pathname]);
  useEffect(() => {
    if (!open) return;
    const onDown = (event: MouseEvent) => {
      if (ref.current && !ref.current.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <div ref={ref} className={cn('relative', className)}>
      <button
        type="button"
        data-testid="mobile-menu-toggle"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        aria-label={label}
        onClick={() => {
          setOpen((value) => !value);
          track('header_mobile_menu_toggled', { placement: 'header' });
        }}
        className={cn(
          'inline-flex size-11 cursor-pointer items-center justify-center rounded-md text-foreground transition-colors hover:bg-muted',
          buttonClassName,
        )}
      >
        {open ? <X aria-hidden className="size-5" /> : <Menu aria-hidden className="size-5" />}
      </button>
      {open && (
        <nav
          id={menuId}
          aria-label={label}
          data-testid="mobile-menu"
          {...analyticsPlacement('header_mobile')}
          className={cn(
            'fixed inset-x-3 top-16 z-50 flex max-h-[calc(100dvh-5rem)] flex-col overflow-y-auto rounded-xl border border-border/40 bg-popover p-1.5 text-popover-foreground shadow-lg sm:absolute sm:inset-x-auto sm:top-full sm:right-0 sm:mt-2 sm:min-w-48',
            panelClassName,
          )}
        >
          {links.map((link) => (
            <NavItem
              key={link.href}
              link={{ ...link, testId: `${link.testId}-mobile` }}
              onDone={() => setOpen(false)}
              className={cn(
                'flex min-h-12 items-center rounded-md px-4 text-base font-medium transition-colors hover:bg-muted/60',
                itemClassName,
              )}
              activeClassName={cn('bg-muted/60', activeItemClassName)}
            />
          ))}
        </nav>
      )}
    </div>
  );
}

export interface SiteFooterLink {
  id: string;
  href: string;
  label: string;
  external: boolean;
  event?: string;
  current: boolean;
}

/** The production footer's link groups and copy, localized, for a variant footer to lay out. */
export function useSiteFooter(): {
  locale: Locale;
  t: (typeof FOOTER_STRINGS)[Locale];
  year: number;
  groups: { id: string; heading: string; links: SiteFooterLink[] }[];
} {
  const pathname = usePathname() ?? '/';
  const locale: Locale = isZhPathname(pathname) ? 'zh' : 'en';
  const t = FOOTER_STRINGS[locale];
  const prefix = locale === 'zh' ? '/zh' : '';
  const groups = FOOTER_LINK_GROUPS.map((group) => ({
    id: group.heading,
    heading: t[group.heading],
    links: group.links.map(([id, href, label, event]) => {
      const external = href.startsWith('https://');
      const localized = external ? href : `${prefix}${href}`;
      return {
        id,
        href: localized,
        label: t[label],
        external,
        event,
        current: pathname === localized,
      };
    }),
  }));
  return { locale, t, year: new Date().getFullYear(), groups };
}

export function FooterLink({ link, className }: { link: SiteFooterLink; className?: string }) {
  const style = cn(
    'inline-flex min-h-11 items-center py-1 text-sm leading-snug transition-colors hover:underline hover:underline-offset-4 md:min-h-8',
    className,
  );
  return link.external ? (
    <a
      data-testid={`footer-link-${link.id}`}
      href={link.href}
      target="_blank"
      rel="noopener noreferrer"
      className={style}
    >
      {link.label}
    </a>
  ) : (
    <IntentPrefetchLink
      data-testid={`footer-link-${link.id}`}
      href={link.href}
      aria-current={link.current ? 'page' : undefined}
      onClick={link.event ? () => track(link.event!, { placement: 'footer' }) : undefined}
      className={style}
    >
      {link.label}
    </IntentPrefetchLink>
  );
}

export function FooterSocial({ className }: { className?: string }) {
  return (
    <div data-testid="footer-social-buttons" className={cn('flex items-center gap-2', className)}>
      <StarButton />
      <ShareTwitterButton />
      <ShareLinkedInButton />
    </div>
  );
}

/** The site name as plain text, for variants that set their own wordmark style. */
export function BrandLink({
  href,
  className,
  children,
}: {
  href: string;
  className?: string;
  children?: ReactNode;
}) {
  return (
    <Link href={href} prefetch={false} data-testid="header-brand" className={className}>
      {children ?? 'InferenceX'}
    </Link>
  );
}
