'use client';

import type { ReactNode } from 'react';
import { useRouter } from 'next/navigation';

import { Card } from '@/components/ui/card';
import { ControlPanel } from '@/components/ui/control-panel';
import { DashboardSectionHeader } from '@/components/ui/dashboard-section-header';
import { LabelWithTooltip } from '@/components/ui/label-with-tooltip';
import { SegmentedToggle } from '@/components/ui/segmented-toggle';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { ShareButton } from '@/components/ui/share-button';
import { track } from '@/lib/analytics/analytics';
import { useLocale } from '@/lib/i18n/use-locale';

import {
  TRAINIUM3_DEFAULT_PAGE,
  type Trainium3MenuSlug,
  trainium3MenuEntries,
  trainium3PagePath,
} from './trainium3/tests';

const STRINGS = {
  en: {
    title: 'uBenchX Microbenchmarks',
    beta: 'Beta',
    subtitle:
      'Low-level accelerator microbenchmarks measuring fundamental hardware characteristics',
    controls: 'Benchmark Config',
    chartControls: 'Chart config',
    test: 'Microbenchmark',
    testTooltip: 'The uBenchX microbenchmark to display.',
    memBwTitle: 'HBM Bandwidth',
    tpcSkylineTitle: 'TPC Skyline & SKU Configurations',
    coreProfilesTitle: 'Core Memory-Access Profiles',
    trainium3Pages: {
      'memory-bandwidth': 'Memory Bandwidth',
      'compute-throughput': 'Compute Throughput',
      'communication-bandwidth': 'Communication Bandwidth',
      'intra-lnc-communication': 'Intra-LNC Communication',
    },
    set: 'Benchmark set',
    setTooltip:
      'Cross-hardware compares accelerators on the same microbenchmarks. A hardware set is a deeper group of microbenchmarks for one accelerator.',
    crossHardware: 'Cross-hardware',
  },
  zh: {
    title: 'uBenchX 微基准测试',
    beta: 'Beta',
    subtitle: '底层加速器微基准测试，测量基础硬件特性',
    controls: '基准测试配置',
    chartControls: '图表配置',
    test: '微基准测试',
    testTooltip: '要显示的 uBenchX 微基准测试。',
    memBwTitle: 'HBM 带宽',
    tpcSkylineTitle: 'TPC Skyline 与 SKU 配置',
    coreProfilesTitle: '核心访存特征',
    trainium3Pages: {
      // zh pending: the page names are translated in the final pass.
      'memory-bandwidth': 'Memory Bandwidth',
      'compute-throughput': 'Compute Throughput',
      'communication-bandwidth': 'Communication Bandwidth',
      'intra-lnc-communication': 'LNC 内通信',
    },
    // zh pending: English placeholders below until the final translation pass.
    set: 'Benchmark set',
    setTooltip:
      'Cross-hardware compares accelerators on the same microbenchmarks. A hardware set is a deeper group of microbenchmarks for one accelerator.',
    crossHardware: 'Cross-hardware',
  },
} as const;

export const UBENCHX_TESTS = [
  { slug: 'mem-bw', titleKey: 'memBwTitle' },
  { slug: 'tpc-skyline', titleKey: 'tpcSkylineTitle' },
  { slug: 'core-memory-profiles', titleKey: 'coreProfilesTitle' },
] as const;

export type UbenchxTestSlug = (typeof UBENCHX_TESTS)[number]['slug'];

/**
 * The benchmark sets of the hub's switcher, in display order. `all` is the cross-hardware set and
 * the default; every other entry is one accelerator's own, deeper set of microbenchmarks. `key` is
 * also the `hardware` value of the read-only API, `label` an accelerator's product name (the same
 * in every language; the cross-hardware set is named by the hub's strings) and `path` the page the
 * switcher opens, without the locale prefix.
 *
 * Adding a set is one entry here plus that set's own registry of pages (see `trainium3/tests.ts`).
 * This module holds no measurement data, so every uBenchX route can load it.
 */
export const UBENCHX_SETS = [
  { key: 'all', path: `/ubx/${UBENCHX_TESTS[0].slug}` },
  { key: 'trainium3', label: 'Trainium3', path: trainium3PagePath(TRAINIUM3_DEFAULT_PAGE) },
] as const satisfies readonly { key: string; label?: string; path: string }[];

export type UbenchxHardware = (typeof UBENCHX_SETS)[number]['key'];

/** The set a hub shows when a page names none: the cross-hardware views. */
export const UBENCHX_DEFAULT_SET = UBENCHX_SETS[0].key;

type HubProps = {
  controls?: ReactNode;
  chartControls?: ReactNode;
} & (
  | { hardware?: 'all'; current: UbenchxTestSlug }
  | { hardware: 'trainium3'; current: Trainium3MenuSlug }
);

export function UbenchxHub({
  hardware = UBENCHX_DEFAULT_SET,
  current,
  controls,
  chartControls,
}: HubProps) {
  const locale = useLocale();
  const router = useRouter();
  const t = STRINGS[locale];
  const prefix = locale === 'zh' ? '/zh' : '';
  const currentTitle =
    hardware === 'trainium3'
      ? t.trainium3Pages[current as Trainium3MenuSlug]
      : t[UBENCHX_TESTS.find((test) => test.slug === current)!.titleKey];

  return (
    <section>
      <Card>
        <div className="flex flex-col gap-4">
          <DashboardSectionHeader
            headingAs="h1"
            title={t.title}
            qualifier={t.beta}
            description={t.subtitle}
            actions={<ShareButton />}
          />
          <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1.5">
            <LabelWithTooltip htmlFor="ubenchx-set-toggle" label={t.set} tooltip={t.setTooltip} />
            <SegmentedToggle<UbenchxHardware>
              id="ubenchx-set-toggle"
              testId="ubenchx-set-toggle"
              ariaLabel={t.set}
              role="group"
              size="default"
              buttonClassName="px-3 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
              value={hardware}
              options={UBENCHX_SETS.map((set) => ({
                value: set.key,
                label: 'label' in set ? set.label : t.crossHardware,
                testId: `ubenchx-set-${set.key}`,
              }))}
              onValueChange={(value) => {
                if (value === hardware) return;
                track('ubenchx_hardware_selected', { gpu: value });
                router.push(`${prefix}${UBENCHX_SETS.find((set) => set.key === value)!.path}`);
              }}
            />
          </div>
          <div
            className={`grid min-w-0 items-start gap-x-6 gap-y-4 ${chartControls === undefined ? '' : 'lg:grid-cols-2'}`}
          >
            <ControlPanel legend={t.controls}>
              <div className="grid min-w-0 items-start gap-3 sm:grid-cols-2">
                <div className="flex min-w-0 flex-col space-y-1.5">
                  <LabelWithTooltip
                    htmlFor="ubenchx-test-select"
                    label={t.test}
                    tooltip={t.testTooltip}
                  />
                  <Select
                    value={current}
                    onValueChange={(value) => {
                      if (value === current) return;
                      track('ubenchx_test_selected', { test: value });
                      router.push(
                        hardware === 'trainium3'
                          ? `${prefix}${trainium3PagePath(value as Trainium3MenuSlug)}`
                          : `${prefix}/ubx/${value}`,
                      );
                    }}
                  >
                    <SelectTrigger
                      id="ubenchx-test-select"
                      data-testid="ubenchx-test-select"
                      className="w-full"
                    >
                      <SelectValue>{currentTitle}</SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      {hardware === 'trainium3'
                        ? trainium3MenuEntries(current as Trainium3MenuSlug).map((slug) => (
                            <SelectItem key={slug} value={slug}>
                              {t.trainium3Pages[slug]}
                            </SelectItem>
                          ))
                        : UBENCHX_TESTS.map((test) => (
                            <SelectItem key={test.slug} value={test.slug}>
                              {t[test.titleKey]}
                            </SelectItem>
                          ))}
                    </SelectContent>
                  </Select>
                </div>
                {controls}
              </div>
            </ControlPanel>
            {chartControls !== undefined && (
              <ControlPanel legend={t.chartControls}>
                <div className="grid min-w-0 items-start gap-3 sm:grid-cols-2">{chartControls}</div>
              </ControlPanel>
            )}
          </div>
        </div>
      </Card>
    </section>
  );
}
