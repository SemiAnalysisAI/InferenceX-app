'use client';

import dynamic from 'next/dynamic';
import type { ReactNode } from 'react';
import { useAtlas } from './use-atlas';

const HomeChart = dynamic(() => import('./home-chart'), {
  ssr: false,
  loading: () => <div className="atlas-loading" aria-busy />,
});

export function AtlasGate({
  children,
  fallback = null,
}: {
  children: ReactNode;
  fallback?: ReactNode;
}) {
  return useAtlas() ? children : fallback;
}

export function ChartLead({ proof }: { proof: ReactNode }) {
  return (
    <div className="atlas-lead">
      <div className="atlas-home-chart">
        <HomeChart />
      </div>
      {proof}
    </div>
  );
}
