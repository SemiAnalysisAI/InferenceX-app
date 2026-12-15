'use client';

import { ArrowLeft } from 'lucide-react';
import { IntentPrefetchLink } from '@/components/ui/intent-prefetch-link';
import { READING_BACK_LINK_CLASS } from '@/components/ui/reading-layout';

import { track } from '@/lib/analytics/analytics';

export function BlogBackLink({
  href = '/blog',
  label = 'Back to articles',
}: {
  href?: string;
  label?: string;
} = {}) {
  return (
    <nav>
      <IntentPrefetchLink
        href={href}
        className={READING_BACK_LINK_CLASS}
        onClick={() => track('blog_back_clicked')}
      >
        <ArrowLeft aria-hidden="true" className="size-4" />
        {label}
      </IntentPrefetchLink>
    </nav>
  );
}
