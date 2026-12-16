'use client';

import { ArrowRight, BookOpen } from 'lucide-react';
import { useLayoutEffect, useRef, useState } from 'react';

import { TutorialLink } from '@/components/tutorial/tutorial-link';
import { buttonVariants } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { track } from '@/lib/analytics/analytics';
import type { Locale } from '@/lib/i18n/i18n';
import { powerxTutorialPath } from '@/lib/powerx/tutorial-path';

const VISITS_KEY = 'inferencex-powerx-guide-visits';
const STRINGS = {
  en: {
    title: 'How we measure power',
    description: 'See how we calculate energy\u00A0per\u00A0token and estimate data center power.',
    action: 'Read the tutorial',
    power: 'GPU power (W)',
    energy: 'Energy (J)',
    time: 'Time (s)',
    area: 'The dots show GPU power in watts, sampled once a second. The shaded area gives energy in joules.',
  },
  zh: {
    title: '如何测量功耗',
    description: '每个 token 的能耗如何计算？\n数据中心的功耗如何估算？',
    action: '阅读教程',
    power: 'GPU 功耗（W）',
    energy: '能耗（J）',
    time: '时间（s）',
    area: '每秒记录一次 GPU 功耗，单位是瓦。曲线下方的阴影面积表示能耗，单位是焦耳。',
  },
};

// A schematic of the integral, with one sample per second.
const samples = [51, 45, 56, 38, 21, 31, 14, 27, 19].map((y, i) => [8 + 38 * i, y]);
const trace = samples.join(' ');

export function PowerXTutorialCta({ locale }: { locale: Locale }) {
  const t = STRINGS[locale];
  const [open, setOpen] = useState(false);
  const link = useRef<HTMLAnchorElement>(null);
  const tutorial = {
    href: powerxTutorialPath(locale),
    analyticsEvent: 'powerx_tutorial_section_opened',
  };

  useLayoutEffect(() => {
    try {
      if (localStorage.getItem(VISITS_KEY) !== null) return;
      localStorage.setItem(VISITS_KEY, '1');
    } catch {
      // Keep the link if the browser cannot remember a visit.
      return;
    }
    setOpen(true);
    track('powerx_tutorial_intro_shown', { visit: 1 });
  }, []);

  return (
    <>
      <TutorialLink
        {...tutorial}
        ref={link}
        prefetch={false}
        analyticsTarget="powerx-header"
        data-testid="powerx-tutorial-link"
        className="inline-flex min-h-11 items-center gap-1.5 rounded text-sm max-[360px]:text-xs font-medium text-brand-fill underline-offset-4 hover:underline focus-visible:underline focus-visible:decoration-2 focus-visible:outline-hidden md:min-h-9"
      >
        <BookOpen aria-hidden className="hidden size-4 shrink-0 md:block" />
        {t.title}
      </TutorialLink>
      <Dialog
        open={open}
        onOpenChange={(value) => {
          setOpen(value);
          if (!value) track('powerx_tutorial_intro_dismissed');
        }}
      >
        <DialogContent
          data-testid="powerx-tutorial-intro"
          overlayClassName="backdrop-blur-[2px]"
          className="max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-sm gap-5 overflow-y-auto rounded-2xl bg-card p-5 outline-none sm:p-6 [&>button]:size-11 [&>button:focus-visible]:bg-accent"
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            (event.target as HTMLElement).focus();
          }}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            link.current?.focus();
          }}
        >
          <DialogTitle className="pr-8 text-xl max-[352px]:text-lg leading-tight tracking-tight">
            {t.title}
          </DialogTitle>
          <svg
            role="img"
            aria-label={t.area}
            viewBox="0 0 320 126"
            className="w-full fill-muted-foreground text-sm text-brand-fill max-[360px]:text-base [@media(max-height:24rem)]:hidden"
          >
            <polygon points={`8,102 ${trace} 312,102`} fill="currentColor" opacity=".12" />
            <path
              d="M8 25V102H312 M8 109V122 M46 109V122"
              fill="none"
              className="stroke-muted-foreground/50"
            />
            <polygon
              points={`8,102 ${samples[0]} ${samples[1]} 46,102`}
              fill="currentColor"
              opacity=".18"
            />
            <text x="27" y="122" textAnchor="middle">
              1 s
            </text>
            <polyline points={trace} fill="none" stroke="currentColor" strokeWidth="2.5" />
            {samples.map(([x, y]) => (
              <circle key={x} cx={x} cy={y} r="3.7" fill="currentColor" />
            ))}
            <text x="4" y="15">
              {t.power}
            </text>
            <text
              x="160"
              y="78"
              textAnchor="middle"
              className="fill-foreground text-base font-medium"
            >
              {t.energy}
            </text>
            <text x="312" y="122" textAnchor="end">
              {t.time}
            </text>
          </svg>
          <DialogDescription className="text-balance whitespace-pre-line leading-relaxed">
            {t.description}
          </DialogDescription>
          <TutorialLink
            {...tutorial}
            analyticsTarget="powerx-intro"
            data-testid="powerx-tutorial-open"
            className={buttonVariants({
              variant: 'brand',
              className: 'min-h-11 rounded-lg focus-visible:underline underline-offset-4',
            })}
            onClick={() => setOpen(false)}
          >
            {t.action}
            <ArrowRight aria-hidden />
          </TutorialLink>
        </DialogContent>
      </Dialog>
    </>
  );
}
