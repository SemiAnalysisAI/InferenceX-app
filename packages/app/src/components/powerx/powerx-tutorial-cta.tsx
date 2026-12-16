'use client';

import { ArrowRight, BookOpen, X } from 'lucide-react';
import { useLayoutEffect, useRef, useState } from 'react';

import { TutorialLink } from '@/components/tutorial/tutorial-link';
import { buttonVariants } from '@/components/ui/button';
import { track } from '@/lib/analytics/analytics';
import type { Locale } from '@/lib/i18n/i18n';
import { powerxTutorialPath } from '@/lib/powerx/tutorial-path';

const VISITS_KEY = 'inferencex-powerx-guide-visits';
const FEATURED_VISITS = 3;

const STRINGS = {
  en: {
    title: 'How we measure power',
    measured: 'Measured GPU',
    estimated: 'Estimated IT & facility',
    short: 'Guide',
    dismiss: 'Dismiss guide',
  },
  zh: {
    title: '如何测量功耗',
    measured: 'GPU 实测',
    estimated: 'IT 与数据中心估算',
    short: '指南',
    dismiss: '关闭指南',
  },
} as const;

export function usePowerXGuide(locale: Locale, enabled: boolean) {
  const t = STRINGS[locale];
  const [featured, setFeatured] = useState(false);
  const counted = useRef(false);
  const compactLink = useRef<HTMLAnchorElement>(null);

  // Decide before paint. Effect replay and filter changes are still the same visit.
  useLayoutEffect(() => {
    if (!enabled || counted.current) return;
    counted.current = true;
    let visit;
    try {
      visit = Number(localStorage.getItem(VISITS_KEY)) + 1;
      if (!Number.isInteger(visit) || visit < 1 || visit > FEATURED_VISITS) return;
      localStorage.setItem(VISITS_KEY, String(visit));
    } catch {
      // Without persistent storage, keep the link instead of repeating the introduction.
      return;
    }
    setFeatured(true);
    track('powerx_tutorial_intro_shown', { visit });
  }, [enabled]);

  if (!enabled) return { intro: null, link: null };

  const tutorial = {
    href: powerxTutorialPath(locale),
    analyticsEvent: 'powerx_tutorial_section_opened',
    'data-testid': 'powerx-tutorial-link',
  };
  if (!featured) {
    return {
      intro: null,
      link: (
        <TutorialLink
          {...tutorial}
          ref={compactLink}
          analyticsTarget="powerx-header"
          aria-label={`${t.short} · ${t.title}`}
          className={buttonVariants({
            variant: 'ghost',
            size: 'sm',
            className: 'focus-visible:underline max-md:min-h-11 max-md:px-1.5',
          })}
        >
          <BookOpen aria-hidden />
          <span className="md:hidden">{t.short}</span>
          <span className="hidden md:inline">{t.title}</span>
        </TutorialLink>
      ),
    };
  }

  function hide() {
    setFeatured(false);
    try {
      localStorage.setItem(VISITS_KEY, String(FEATURED_VISITS));
    } catch {
      // Dismiss for this visit if storage has become unavailable.
    }
  }

  return {
    intro: (
      <div className="relative -mx-3 -mt-3 mb-1 rounded-t-xl bg-slate-900 text-white md:-mx-4 md:-mt-4 md:mb-3 dark:bg-slate-800">
        <TutorialLink
          {...tutorial}
          analyticsTarget="powerx-intro"
          onClick={hide}
          className="group flex flex-wrap items-center gap-x-2 gap-y-2 rounded-t-xl px-4 py-3 focus-visible:-outline-offset-4 focus-visible:outline-white md:justify-center md:gap-x-5 md:px-12"
        >
          <span className="inline-flex items-center gap-2 pr-7 text-base font-semibold md:pr-0">
            <span className="group-hover:underline underline-offset-4">{t.title}</span>
            <ArrowRight aria-hidden className="size-4 shrink-0 text-sky-300" />
          </span>
          <span className="flex basis-full flex-wrap gap-x-4 gap-y-1 text-xs text-slate-200 min-[360px]:text-sm md:basis-auto md:border-l md:border-white/25 md:pl-5">
            <span className="inline-flex items-center gap-1.5">
              <span aria-hidden className="size-2 rounded-full bg-sky-300" />
              {t.measured}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span aria-hidden className="size-2 rounded-full border border-sky-300" />
              {t.estimated}
            </span>
          </span>
        </TutorialLink>
        <button
          type="button"
          aria-label={t.dismiss}
          data-testid="powerx-tutorial-dismiss"
          className="absolute right-1 top-0 grid size-11 cursor-pointer place-items-center rounded-lg text-slate-300 hover:bg-white/10 hover:text-white focus-visible:outline-white md:top-0.5"
          onClick={(event) => {
            hide();
            track('powerx_tutorial_intro_dismissed');
            if (!event.detail) requestAnimationFrame(() => compactLink.current?.focus());
          }}
        >
          <X aria-hidden className="size-4" />
        </button>
      </div>
    ),
    link: null,
  };
}
