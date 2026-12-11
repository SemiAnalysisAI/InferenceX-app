'use client';

import type { ReactNode } from 'react';
import { useRouter } from 'next/navigation';

import { Card } from '@/components/ui/card';
import { ControlPanel } from '@/components/ui/control-panel';
import { DashboardSectionHeader } from '@/components/ui/dashboard-section-header';
import { LabelWithTooltip } from '@/components/ui/label-with-tooltip';
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { ShareButton } from '@/components/ui/share-button';
import { track } from '@/lib/analytics/analytics';
import { useLocale } from '@/lib/i18n/use-locale';

import {
  TRAINIUM3_DEFAULT_TEST,
  TRAINIUM3_TEST_GROUPS,
  TRAINIUM3_TESTS,
  type Trainium3TestSlug,
  trainium3TestPath,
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
    hardware: 'Hardware',
    hardwareTooltip:
      'All hardware shows the cross-vendor microbenchmarks. Trainium3 opens its own set of microbenchmarks.',
    allHardware: 'All hardware',
    memBwTitle: 'HBM Bandwidth',
    tpcSkylineTitle: 'TPC Skyline & SKU Configurations',
    coreProfilesTitle: 'Core Memory-Access Profiles',
    trainium3Groups: {
      memory: 'Memory',
      tensorEngine: 'Tensor Engine',
      transcendental: 'Transcendental Functions',
      communication: 'Communication',
      topology: 'Topology',
    },
    trainium3Tests: {
      'hbm-bandwidth': 'HBM Bandwidth',
    },
  },
  zh: {
    title: 'uBenchX 微基准测试',
    beta: 'Beta',
    subtitle: '底层加速器微基准测试，测量基础硬件特性',
    controls: '基准测试配置',
    chartControls: '图表配置',
    test: '微基准测试',
    testTooltip: '要显示的 uBenchX 微基准测试。',
    hardware: '硬件',
    hardwareTooltip:
      '“全部硬件”显示跨厂商的微基准测试；选择 Trainium3 则显示其专属的一组微基准测试。',
    allHardware: '全部硬件',
    memBwTitle: 'HBM 带宽',
    tpcSkylineTitle: 'TPC Skyline 与 SKU 配置',
    coreProfilesTitle: '核心访存特征',
    trainium3Groups: {
      memory: '内存',
      tensorEngine: 'Tensor Engine',
      transcendental: '超越函数',
      communication: '通信',
      topology: '拓扑',
    },
    trainium3Tests: {
      'hbm-bandwidth': 'HBM 带宽',
    },
  },
} as const;

export const UBENCHX_TESTS = [
  { slug: 'mem-bw', titleKey: 'memBwTitle' },
  { slug: 'tpc-skyline', titleKey: 'tpcSkylineTitle' },
  { slug: 'core-memory-profiles', titleKey: 'coreProfilesTitle' },
] as const;

export type UbenchxTestSlug = (typeof UBENCHX_TESTS)[number]['slug'];

/** `all`: the cross-vendor views. `trainium3`: the Trainium3-only microbenchmark set. */
export type UbenchxHardware = 'all' | 'trainium3';

export const TRAINIUM3_HARDWARE_LABEL = 'Trainium3';

/** A page's own device filter, shown as extra options of the hub's Hardware select. */
export interface UbenchxHardwareFilter {
  value: string;
  options: readonly { value: string; label: string }[];
  onChange: (value: string) => void;
  /** Keeps a page's established element id and test id for the merged select. */
  id?: string;
}

type HubProps = {
  /** A page-owned device filter merged into the Hardware select (`all` hardware only). */
  hardwareFilter?: UbenchxHardwareFilter;
  controls?: ReactNode;
  chartControls?: ReactNode;
} & (
  | { hardware?: 'all'; current: UbenchxTestSlug }
  | { hardware: 'trainium3'; current: Trainium3TestSlug }
);

export function UbenchxHub({
  hardware = 'all',
  current,
  hardwareFilter,
  controls,
  chartControls,
}: HubProps) {
  const locale = useLocale();
  const router = useRouter();
  const t = STRINGS[locale];
  const prefix = locale === 'zh' ? '/zh' : '';
  const hardwareId = hardwareFilter?.id ?? 'ubenchx-hardware-select';
  const hardwareValue = hardware === 'trainium3' ? 'trainium3' : (hardwareFilter?.value ?? 'all');
  const currentTitle =
    hardware === 'trainium3'
      ? t.trainium3Tests[current as Trainium3TestSlug]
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
          <div
            className={`grid min-w-0 items-start gap-x-6 gap-y-4 ${chartControls === undefined ? '' : 'lg:grid-cols-2'}`}
          >
            <ControlPanel legend={t.controls}>
              <div className="grid min-w-0 items-start gap-3 sm:grid-cols-2">
                <div className="flex min-w-0 flex-col space-y-1.5">
                  <LabelWithTooltip
                    htmlFor={hardwareId}
                    label={t.hardware}
                    tooltip={t.hardwareTooltip}
                  />
                  <Select
                    value={hardwareValue}
                    onValueChange={(value) => {
                      if (value === hardwareValue) return;
                      track('ubenchx_hardware_selected', { gpu: value });
                      if (value === 'trainium3') {
                        router.push(`${prefix}${trainium3TestPath(TRAINIUM3_DEFAULT_TEST)}`);
                      } else if (hardware === 'trainium3') {
                        router.push(`${prefix}/ubx/${UBENCHX_TESTS[0].slug}`);
                      } else {
                        hardwareFilter?.onChange(value);
                      }
                    }}
                  >
                    <SelectTrigger id={hardwareId} data-testid={hardwareId} className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">{t.allHardware}</SelectItem>
                      {hardware === 'all' &&
                        hardwareFilter?.options.map((option) => (
                          <SelectItem key={option.value} value={option.value}>
                            {option.label}
                          </SelectItem>
                        ))}
                      <SelectItem value="trainium3">{TRAINIUM3_HARDWARE_LABEL}</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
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
                          ? `${prefix}${trainium3TestPath(value as Trainium3TestSlug)}`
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
                        ? TRAINIUM3_TEST_GROUPS.map((group) => {
                            const tests = TRAINIUM3_TESTS.filter((test) => test.group === group);
                            return tests.length === 0 ? null : (
                              <SelectGroup key={group}>
                                <SelectLabel>{t.trainium3Groups[group]}</SelectLabel>
                                {tests.map((test) => (
                                  <SelectItem key={test.slug} value={test.slug}>
                                    {t.trainium3Tests[test.slug]}
                                  </SelectItem>
                                ))}
                              </SelectGroup>
                            );
                          })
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
