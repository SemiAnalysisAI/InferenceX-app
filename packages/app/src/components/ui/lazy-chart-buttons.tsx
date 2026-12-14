'use client';

import dynamic from 'next/dynamic';

export const ChartButtons = dynamic(
  () => import('@/components/ui/chart-buttons').then((m) => m.ChartButtons),
  {
    loading: () => <span aria-hidden="true" className="ml-auto size-11 md:size-8" />,
  },
);
