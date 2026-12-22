'use client';

import { lazy, Suspense, type ComponentProps } from 'react';
import { cn } from '@/lib/shared/utils';

const Toolbar = lazy(() => import('./chart-buttons').then((m) => ({ default: m.ChartButtons })));

export function ChartButtons(props: ComponentProps<typeof Toolbar>) {
  return (
    <Suspense
      fallback={
        <div aria-hidden="true" className={cn('mb-3 size-11 md:size-8', props.className)} />
      }
    >
      <Toolbar {...props} />
    </Suspense>
  );
}
