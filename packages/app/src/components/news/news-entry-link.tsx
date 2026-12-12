'use client';

import { useRouter } from 'next/navigation';
import type { ComponentProps } from 'react';

import { IntentPrefetchLink } from '@/components/ui/intent-prefetch-link';
import { navigateWithUrlState } from '@/lib/routing/client-navigation';

export function NewsEntryLink({
  href,
  ...props
}: Omit<ComponentProps<typeof IntentPrefetchLink>, 'href' | 'onClick'> & { href: string }) {
  const router = useRouter();
  return (
    <IntentPrefetchLink
      {...props}
      href={href}
      onClick={(event) => navigateWithUrlState(event, router, href)}
    />
  );
}
