'use client';

import { createContext, type ReactNode } from 'react';

export const ChartIdContext = createContext<string | null>(null);

export function ChartExportFrame({
  chartId,
  title,
  children,
}: {
  chartId: string;
  title: ReactNode;
  children: ReactNode;
}) {
  return (
    <ChartIdContext.Provider value={chartId}>
      <div id={chartId} className="min-w-0">
        <div className="export-only mb-2 hidden text-sm font-medium text-foreground">{title}</div>
        {children}
        <div className="max-h-0 overflow-hidden" aria-hidden="true">
          <div id={`${chartId}-export`} className="p-4" />
        </div>
      </div>
    </ChartIdContext.Provider>
  );
}
