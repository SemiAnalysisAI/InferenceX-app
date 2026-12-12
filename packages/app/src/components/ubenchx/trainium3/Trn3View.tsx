'use client';

import type { ReactNode } from 'react';

import { Card } from '@/components/ui/card';
import { ControlPanel } from '@/components/ui/control-panel';
import { Heading } from '@/components/ui/heading';
import { useLocale } from '@/lib/i18n/use-locale';

import type { Trainium3TestSlug } from './tests';

const STRINGS = {
  en: {
    controls: 'Chart config',
    titles: {
      'hbm-bandwidth': 'HBM Bandwidth',
      'psum-sbuf-bandwidth': 'PSUM and SBUF Bandwidth',
      'systolic-array': 'Systolic Array Model',
      'matmul-performance': 'Matmul Performance',
      'power-throttling': 'Power Throttling',
      'transcendental-functions': 'Transcendental Functions',
      'intra-lnc-communication': 'Intra-LNC Communication',
      collectives: 'Collectives',
      topology: 'UltraServer Topology',
      heatmap: 'Heatmap',
    },
  },
  zh: {
    controls: '图表配置',
    titles: {
      'hbm-bandwidth': 'HBM 带宽',
      'psum-sbuf-bandwidth': 'PSUM 与 SBUF 带宽',
      'systolic-array': '脉动阵列模型',
      'matmul-performance': 'Matmul 性能',
      'power-throttling': '功耗降频',
      'transcendental-functions': '超越函数',
      'intra-lnc-communication': 'LNC 内通信',
      collectives: '集合通信',
      topology: 'UltraServer 拓扑',
      heatmap: '热力图',
    },
  },
} as const;

/**
 * One Trainium3 view on a page: its name, its own controls, then its graph. A page draws the
 * views of one menu entry one after another, so every view carries the controls of its graph, and
 * the view's slug is the anchor of its section (`/ubx/trainium3/<page>#<view>`).
 */
export function Trn3View({
  test,
  label,
  controls,
  children,
}: {
  test: Trainium3TestSlug;
  /** What the section holds, for assistive technology. */
  label: string;
  /** The selectors of the view's graph; a view without any shows only its name. */
  controls?: ReactNode;
  children: ReactNode;
}) {
  const t = STRINGS[useLocale()];
  return (
    <section
      id={test}
      aria-label={label}
      data-testid={`trainium3-view-${test}`}
      className="flex scroll-mt-20 flex-col gap-4"
    >
      <Card>
        <div className="flex flex-col gap-3">
          <Heading as="h2" level="section" data-testid={`trainium3-view-${test}-title`}>
            {t.titles[test]}
          </Heading>
          {controls !== undefined && (
            <ControlPanel legend={t.controls} data-testid={`trainium3-view-${test}-controls`}>
              <div className="grid min-w-0 items-start gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {controls}
              </div>
            </ControlPanel>
          )}
        </div>
      </Card>
      {children}
    </section>
  );
}
