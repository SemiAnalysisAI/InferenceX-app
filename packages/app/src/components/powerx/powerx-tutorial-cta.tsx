'use client';

import { ArrowRight, BookOpen } from 'lucide-react';

import { TutorialLink } from '@/components/tutorial/tutorial-link';
import { buttonVariants } from '@/components/ui/button';
import type { Locale } from '@/lib/i18n/i18n';
import { powerxTutorialPath } from '@/lib/powerx/tutorial-path';
import { cn } from '@/lib/shared/utils';

const STRINGS = {
  en: 'How we measure power',
  zh: '如何测量功耗',
} as const;

export function PowerXTutorialCta({ locale }: { locale: Locale }) {
  return (
    <TutorialLink
      href={powerxTutorialPath(locale)}
      analyticsEvent="powerx_tutorial_section_opened"
      analyticsTarget="powerx-header"
      data-testid="powerx-tutorial-link"
      className={cn(
        buttonVariants({ variant: 'outline' }),
        'font-medium max-sm:h-auto max-sm:min-h-11 max-sm:shrink max-sm:gap-1 max-sm:py-1 max-sm:text-center max-sm:text-xs max-sm:leading-4 max-sm:text-balance max-sm:whitespace-normal max-sm:has-[>svg]:px-2',
      )}
    >
      <BookOpen aria-hidden className="max-[23rem]:hidden" />
      {STRINGS[locale]}
      <ArrowRight aria-hidden className="hidden sm:inline" />
    </TutorialLink>
  );
}
