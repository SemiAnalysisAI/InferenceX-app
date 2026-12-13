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
  type Trainium3TestSlug,
  trainium3MenuTests,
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
    memBwTitle: 'HBM Bandwidth',
    tpcSkylineTitle: 'TPC Skyline & SKU Configurations',
    coreProfilesTitle: 'Core Memory-Access Profiles',
    trainium3Groups: {
      memory: 'Memory',
      compute: 'Compute',
      communication: 'Communication',
    },
    trainium3Tests: {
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
    trainium3Groups: {
      memory: '内存',
      // zh pending: translated in the final pass.
      compute: 'Compute',
      communication: '通信',
    },
    trainium3Tests: {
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

/** A logo as two files under `/logos`: one for a light surface and one for a dark one. */
interface SetLogoFiles {
  light: string;
  dark: string;
}

/**
 * The benchmark sets of the hub's switcher, in display order. `all` is the cross-hardware set and
 * the default; every other entry is one accelerator's own, deeper set of microbenchmarks. `key` is
 * also the `hardware` value of the read-only API, `label` an accelerator's product name (the same
 * in every language; the cross-hardware set is named by the hub's strings) and `path` the page the
 * switcher opens, without the locale prefix.
 *
 * Adding a set is one entry here plus that set's own test registry (see `trainium3/tests.ts`).
 * This module holds no measurement data, so every uBenchX route can load it.
 */
export const UBENCHX_SETS = [
  { key: 'all', path: `/ubx/${UBENCHX_TESTS[0].slug}` },
  {
    key: 'trainium3',
    label: 'Trainium3',
    // The maker's logo stands before the name on the set's button: files under `/logos`, one
    // for a light surface and one for a dark one. `selected` is the pair shown while the set is
    // the chosen one: the same logo in its maker's colors, here the Amazon orange smile.
    logo: {
      light: 'aws.svg',
      dark: 'aws-dark.svg',
      selected: { light: 'aws-color.svg', dark: 'aws-color-dark.svg' },
    },
    path: trainium3TestPath(TRAINIUM3_DEFAULT_TEST),
  },
] as const satisfies readonly {
  key: string;
  label?: string;
  logo?: SetLogoFiles & { selected?: SetLogoFiles };
  path: string;
}[];

export type UbenchxHardware = (typeof UBENCHX_SETS)[number]['key'];

/** The set a hub shows when a page names none: the cross-hardware views. */
export const UBENCHX_DEFAULT_SET = UBENCHX_SETS[0].key;

const SET_LOGO_CLASS = 'h-4 w-auto shrink-0 object-contain';

/**
 * The pressed segment of the set switch. In the light and the dark theme its shade is lighter
 * than the app's other pressed segments, so that a logo in its maker's colors stands out on it:
 * on the usual light-theme gray the Amazon orange is about as bright as its background. The
 * other themes keep the usual shade.
 */
const SET_ACTIVE_CLASS =
  'bg-muted text-foreground dark:bg-input [html.light_&]:bg-muted/50 [html.dark_&]:bg-white/25';

/** One logo as two files: the theme shows the one for its surface. */
function SetLogoPair({ files }: { files: SetLogoFiles }) {
  return (
    <>
      <img
        src={`/logos/${files.light}`}
        alt=""
        aria-hidden="true"
        className={`inline-block dark:hidden ${SET_LOGO_CLASS}`}
      />
      <img
        src={`/logos/${files.dark}`}
        alt=""
        aria-hidden="true"
        className={`hidden dark:inline-block ${SET_LOGO_CLASS}`}
      />
    </>
  );
}

/**
 * The maker's logo of an accelerator set. It is decoration: the button is named by its label.
 * The files are read straight from `/logos`, so the hub does not load the logo catalog. A logo
 * with a `selected` pair shows that pair while its button is pressed, so the logo takes its
 * maker's colors as soon as the set is clicked, and the plain pair otherwise.
 */
function SetLogo({ logo }: { logo: SetLogoFiles & { selected?: SetLogoFiles } }) {
  if (logo.selected === undefined) return <SetLogoPair files={logo} />;
  return (
    <>
      <span className="contents in-aria-pressed:hidden">
        <SetLogoPair files={logo} />
      </span>
      <span className="hidden in-aria-pressed:contents">
        <SetLogoPair files={logo.selected} />
      </span>
    </>
  );
}

type HubProps = {
  controls?: ReactNode;
  chartControls?: ReactNode;
} & (
  | { hardware?: 'all'; current: UbenchxTestSlug }
  | { hardware: 'trainium3'; current: Trainium3TestSlug }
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
          <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1.5">
            <LabelWithTooltip htmlFor="ubenchx-set-toggle" label={t.set} tooltip={t.setTooltip} />
            <SegmentedToggle<UbenchxHardware>
              id="ubenchx-set-toggle"
              testId="ubenchx-set-toggle"
              ariaLabel={t.set}
              role="group"
              size="default"
              buttonClassName="px-3 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
              activeButtonClassName={SET_ACTIVE_CLASS}
              value={hardware}
              options={UBENCHX_SETS.map((set) => ({
                value: set.key,
                label: 'label' in set ? set.label : t.crossHardware,
                icon: 'logo' in set ? <SetLogo logo={set.logo} /> : undefined,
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
                            const tests = trainium3MenuTests(current as Trainium3TestSlug).filter(
                              (test) => test.group === group,
                            );
                            return tests.length === 0 ? null : (
                              <SelectGroup key={group}>
                                <SelectLabel>{t.trainium3Groups[group]}</SelectLabel>
                                {tests.map((test) => (
                                  // A view stands a step in from the name of its section.
                                  <SelectItem key={test.slug} value={test.slug} className="pl-4">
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
