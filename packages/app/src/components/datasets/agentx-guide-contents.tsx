'use client';

import { ChevronDown } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';

import { track } from '@/lib/analytics/analytics';
import type { Locale } from '@/lib/i18n/i18n';
import { cn } from '@/lib/shared/utils';

const STRINGS = { en: 'On this page', zh: '本页目录' } as const;

export function AgentXGuideContents({
  locale,
  sections,
}: {
  locale: Locale;
  sections: readonly { id: string; heading: string }[];
}) {
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [current, setCurrent] = useState<string>();
  const label = STRINGS[locale];

  useEffect(() => {
    const targets = sections
      .map((section) => document.querySelector(`[id="${section.id}"]`))
      .filter((node) => node !== null);
    if (targets.length === 0) return;
    let frame: number | undefined;
    // Long sections may span many screens. Follow the last heading to cross the reading line.
    const measure = () => {
      frame = undefined;
      const line = Math.max(112, window.innerHeight / 4);
      const active = targets.findLast((target) => target.getBoundingClientRect().top <= line);
      setCurrent(active?.id);
    };
    const schedule = () => {
      frame ??= window.requestAnimationFrame(measure);
    };
    schedule();
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule);
    return () => {
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
      if (frame !== undefined) window.cancelAnimationFrame(frame);
    };
  }, [sections]);

  return (
    <nav
      aria-label={label}
      className="self-start border-b border-border lg:sticky lg:top-24 lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:max-h-[calc(100dvh-7rem)] lg:overflow-y-auto lg:border-b-0 lg:pt-3 lg:short:static lg:short:max-h-none"
      onKeyDown={(event) => {
        if (event.key !== 'Escape' || !open) return;
        setOpen(false);
        trigger.current?.focus();
      }}
    >
      <button
        ref={trigger}
        type="button"
        aria-expanded={open}
        aria-controls={id}
        className="flex min-h-11 w-full items-center justify-between text-sm font-medium text-brand lg:hidden"
        onClick={() => {
          track('agentx_guide_contents_toggled', { enabled: !open });
          setOpen(!open);
        }}
      >
        {label}
        <ChevronDown className={cn('size-4', open && 'rotate-180')} aria-hidden="true" />
      </button>
      <p className="mb-2 hidden text-sm font-semibold lg:block">{label}</p>
      <ol id={id} className={cn('divide-y divide-border lg:divide-y-0', !open && 'max-lg:hidden')}>
        {sections.map((section, index) => (
          <li key={section.id}>
            <a
              href={`#${section.id}`}
              aria-current={current === section.id ? 'location' : undefined}
              className={cn(
                'flex min-h-11 items-baseline gap-3 py-2.5 text-sm leading-5 hover:text-brand hover:underline lg:border-l-2 lg:pr-2 lg:pl-4 lg:focus-visible:-outline-offset-2',
                current === section.id
                  ? 'border-brand bg-accent font-semibold text-foreground'
                  : 'border-border text-foreground',
              )}
              onClick={() => {
                track('agentx_section_opened', { target: section.id });
                setOpen(false);
              }}
            >
              <span
                className={cn(
                  'text-xs tabular-nums',
                  current === section.id ? 'text-brand' : 'text-muted-foreground',
                )}
                aria-hidden="true"
              >
                {String(index + 1).padStart(2, '0')}
              </span>
              {section.heading}
            </a>
          </li>
        ))}
      </ol>
    </nav>
  );
}
