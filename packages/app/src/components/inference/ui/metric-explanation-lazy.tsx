'use client';

import dynamic from 'next/dynamic';

import { Skeleton } from '@/components/ui/skeleton';

// OptionInfo mounts its content only when opened. Keep the bilingual formulas out of the chart bundle.
export const MetricExplanation = dynamic(
  () => import('./MetricExplanation').then((module) => module.MetricExplanation),
  // Reserve room for both parts so the popover picks a side that fits the formula.
  { loading: () => <Skeleton className="h-60 w-full" /> },
);
