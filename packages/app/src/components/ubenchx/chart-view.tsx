'use client';

import { BarChart3, Table2 } from 'lucide-react';
import dynamic from 'next/dynamic';
import { useState } from 'react';

import { SegmentedToggle } from '@/components/ui/segmented-toggle';
import { track } from '@/lib/analytics/analytics';
import { useLocale } from '@/lib/i18n/use-locale';

export type UbenchxChartView = 'chart' | 'table';

const STRINGS = {
  en: { chart: 'Chart', table: 'Table', aria: 'View mode' },
  zh: { chart: '图表', table: '表格', aria: '视图模式' },
} as const;

// Fetched when a reader first opens the table, so a chart's first load does not carry it.
export const UbenchxDataTable = dynamic(() =>
  import('./chart-data-table').then((module) => module.UbenchxDataTable),
);

export function useUbenchxChartView(chartId: string, test: string) {
  const t = STRINGS[useLocale()];
  const [view, setView] = useState<UbenchxChartView>('chart');
  const toggle = (
    <SegmentedToggle<UbenchxChartView>
      value={view}
      options={[
        {
          value: 'chart',
          label: t.chart,
          icon: <BarChart3 className="size-3.5" />,
          testId: `${chartId}-chart-view-btn`,
        },
        {
          value: 'table',
          label: t.table,
          icon: <Table2 className="size-3.5" />,
          testId: `${chartId}-table-view-btn`,
        },
      ]}
      onValueChange={(next) => {
        setView(next);
        track('ubenchx_view_changed', { test, view: next });
      }}
      ariaLabel={t.aria}
      testId={`${chartId}-view-toggle`}
    />
  );
  return { view, toggle };
}
