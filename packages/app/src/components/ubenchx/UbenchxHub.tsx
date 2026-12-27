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
  BLACKWELL_DEFAULT_TEST,
  BLACKWELL_TEST_GROUPS,
  BLACKWELL_TESTS,
  type BlackwellTestSlug,
  blackwellTestPath,
} from './blackwell/tests';
import {
  HUAWEI_DEFAULT_TEST,
  HUAWEI_TEST_GROUPS,
  HUAWEI_TESTS,
  type HuaweiTestSlug,
  huaweiTestPath,
} from './huawei/tests';
import { RUBIN_DEFAULT_TEST, RUBIN_TESTS, type RubinTestSlug, rubinTestPath } from './rubin/tests';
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
    blackwellGroups: {
      memory: 'Memory Subsystem',
      compute: 'Compute',
    },
    blackwellTests: {
      'async-copy-vs-tma': 'Async Copy vs. TMA',
      'async-copy': 'Asynchronous Copy',
      tma: 'Tensor Memory Accelerator (TMA)',
      'tma-multicast': 'TMA Multicast',
      mma: 'Tensor Core 5th Generation MMA',
      'mma-in-flight': 'Performance at Different In-Flight Instruction Count',
      'tpc-skyline': 'SM-to-SM Latency',
    },
    rubinTests: {
      'sm-l2-latency': 'SM-to-SM Latency',
      'latency-sweep': 'Latency Sweep',
      'mma-shapes': 'MMA Shapes',
      'mma-best-k': 'MMA Best per K',
      'power-throttling': 'Power Throttling',
    },
    huaweiGroups: {
      memory: 'Memory',
      compute: 'Compute',
    },
    huaweiTests: {
      'concurrent-pointer-chases': 'Concurrent Pointer Chases',
      'core-memory-profile': 'Core Memory-Access Profile',
      'die-sharing-groups': 'Die Sharing Groups',
      gemm: 'GEMM',
      'aicpu-offload': 'AICPU vs Host CPU',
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
    blackwellGroups: {
      memory: 'Memory Subsystem',
      compute: 'Compute',
    },
    blackwellTests: {
      'async-copy-vs-tma': 'Async Copy vs. TMA',
      'async-copy': 'Asynchronous Copy',
      tma: 'Tensor Memory Accelerator (TMA)',
      'tma-multicast': 'TMA Multicast',
      mma: 'Tensor Core 5th Generation MMA',
      'mma-in-flight': 'Performance at Different In-Flight Instruction Count',
      'tpc-skyline': 'SM 间延迟',
    },
    rubinTests: {
      'sm-l2-latency': 'SM 间延迟',
      'latency-sweep': '延迟扫描',
      'mma-shapes': 'MMA 形状',
      'mma-best-k': '各 K 最佳 MMA',
      'power-throttling': '功耗降频',
    },
    huaweiGroups: {
      memory: '内存',
      // zh pending: translated in the final pass.
      compute: 'Compute',
    },
    huaweiTests: {
      // zh pending: translated in the final pass.
      'concurrent-pointer-chases': 'Concurrent Pointer Chases',
      'core-memory-profile': '核心访存特征',
      // zh pending: translated in the final pass.
      'die-sharing-groups': 'Die Sharing Groups',
      gemm: 'GEMM',
      // zh pending: translated in the final pass.
      'aicpu-offload': 'AICPU vs Host CPU',
    },
    set: 'Benchmark set',
    setTooltip:
      'Cross-hardware compares accelerators on the same microbenchmarks. A hardware set is a deeper group of microbenchmarks for one accelerator.',
    crossHardware: 'Cross-hardware',
  },
} as const;

export const UBENCHX_TESTS = [
  { slug: 'mem-bw', titleKey: 'memBwTitle' },
  { slug: 'tpc-skyline', titleKey: 'tpcSkylineTitle' },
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
 * Adding a set is one entry here, that set's own test registry (see `trainium3/tests.ts`) and its
 * menu in `setMenu` below. This module holds no measurement data, so every uBenchX route can load
 * it.
 */
export const UBENCHX_SETS = [
  {
    key: 'rubin',
    label: 'Rubin SM107',
    logo: {
      light: 'nvidia.svg',
      dark: 'nvidia-dark.svg',
      selected: { light: 'nvidia-color.svg', dark: 'nvidia-color.svg' },
    },
    path: rubinTestPath(RUBIN_DEFAULT_TEST),
  },
  {
    key: 'trainium3',
    label: 'Trainium3',
    logo: 'amazon-color.svg',
    path: trainium3TestPath(TRAINIUM3_DEFAULT_TEST),
  },
  {
    key: 'blackwell',
    label: 'Blackwell SM100',
    // The plain NVIDIA mark until the set is chosen, then the mark in NVIDIA green, which reads
    // on both surfaces, so one file serves both.
    logo: {
      light: 'nvidia.svg',
      dark: 'nvidia-dark.svg',
      selected: { light: 'nvidia-color.svg', dark: 'nvidia-color.svg' },
    },
    path: blackwellTestPath(BLACKWELL_DEFAULT_TEST),
  },
  {
    key: 'huawei',
    label: 'Ascend 950PR',
    // The plain mark until the set is the chosen one, then Huawei's red mark. `selected` is the
    // pair shown while the set is selected; the red reads on both surfaces, so one file serves
    // both.
    logo: {
      light: 'huawei.svg',
      dark: 'huawei-dark.svg',
      selected: { light: 'huawei-color.svg', dark: 'huawei-color.svg' },
    },
    path: huaweiTestPath(HUAWEI_DEFAULT_TEST),
  },
  { key: 'all', path: `/ubx/${UBENCHX_TESTS[0].slug}` },
] as const satisfies readonly {
  key: string;
  label?: string;
  logo?: string | (SetLogoFiles & { selected?: SetLogoFiles });
  path: string;
}[];

export type UbenchxHardware = (typeof UBENCHX_SETS)[number]['key'];

/**
 * The set a hub shows when a page names none: the cross-hardware views. It is listed last in the
 * switch; `/ubx` itself opens the Rubin set (see `next.config.ts`).
 */
export const UBENCHX_DEFAULT_SET: UbenchxHardware = 'all';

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
function SetLogo({ logo }: { logo: string | (SetLogoFiles & { selected?: SetLogoFiles }) }) {
  if (typeof logo === 'string') {
    // Keep the image's theme filter intact. Only the unselected mark is monochrome.
    return (
      <span className="inline-flex size-4 shrink-0 in-aria-[pressed=false]:brightness-0 dark:in-aria-[pressed=false]:invert">
        <img src={`/logos/${logo}`} alt="" aria-hidden="true" className="size-4" />
      </span>
    );
  }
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
  | { hardware: 'blackwell'; current: BlackwellTestSlug }
  | { hardware: 'rubin'; current: RubinTestSlug }
  | { hardware: 'huawei'; current: HuaweiTestSlug }
);

/**
 * The microbenchmark menu of an accelerator set: its views under their sections, then the views
 * that stand on their own at the level of the section titles, and their pages.
 */
interface SetMenu {
  sections: { key: string; title: string; tests: { slug: string; title: string }[] }[];
  standalone?: { slug: string; title: string }[];
  path: (slug: string) => string;
}

/** The menu of the set a hub stands in; none for the cross-hardware set, whose menu is flat. */
function setMenu(
  hardware: UbenchxHardware,
  current: string,
  t: (typeof STRINGS)[keyof typeof STRINGS],
): SetMenu | null {
  if (hardware === 'trainium3') {
    const tests = trainium3MenuTests(current as Trainium3TestSlug);
    return {
      sections: TRAINIUM3_TEST_GROUPS.map((group) => ({
        key: group,
        title: t.trainium3Groups[group],
        tests: tests
          .filter((test) => test.group === group)
          .map((test) => ({ slug: test.slug, title: t.trainium3Tests[test.slug] })),
      })),
      path: (slug) => trainium3TestPath(slug as Trainium3TestSlug),
    };
  }
  if (hardware === 'blackwell')
    return {
      sections: BLACKWELL_TEST_GROUPS.map((group) => ({
        key: group,
        title: t.blackwellGroups[group],
        tests: BLACKWELL_TESTS.filter((test) => test.group === group).map((test) => ({
          slug: test.slug,
          title: t.blackwellTests[test.slug],
        })),
      })),
      standalone: BLACKWELL_TESTS.filter((test) => test.group === null).map((test) => ({
        slug: test.slug,
        title: t.blackwellTests[test.slug],
      })),
      path: (slug) => blackwellTestPath(slug as BlackwellTestSlug),
    };
  if (hardware === 'rubin')
    return {
      sections: [],
      standalone: RUBIN_TESTS.map((test) => ({ slug: test.slug, title: t.rubinTests[test.slug] })),
      path: (slug) => rubinTestPath(slug as RubinTestSlug),
    };
  if (hardware === 'huawei')
    return {
      sections: HUAWEI_TEST_GROUPS.map((group) => ({
        key: group,
        title: t.huaweiGroups[group],
        tests: HUAWEI_TESTS.filter((test) => test.group === group).map((test) => ({
          slug: test.slug,
          title: t.huaweiTests[test.slug],
        })),
      })),
      path: (slug) => huaweiTestPath(slug as HuaweiTestSlug),
    };
  return null;
}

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
  const menu = setMenu(hardware, current, t);
  const currentTitle = menu
    ? [...menu.sections.flatMap((section) => section.tests), ...(menu.standalone ?? [])].find(
        (test) => test.slug === current,
      )!.title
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
                <div
                  // Beside a chart panel the Blackwell names are too long for half of this one.
                  className={`flex min-w-0 flex-col space-y-1.5 ${hardware === 'blackwell' && controls === undefined && chartControls !== undefined ? 'sm:col-span-2' : ''}`}
                >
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
                      router.push(`${prefix}${menu ? menu.path(value) : `/ubx/${value}`}`);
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
                      {menu
                        ? [
                            ...menu.sections.map((section) =>
                              section.tests.length === 0 ? null : (
                                <SelectGroup key={section.key}>
                                  <SelectLabel>{section.title}</SelectLabel>
                                  {section.tests.map((test) => (
                                    // A view stands a step in from the name of its section.
                                    <SelectItem key={test.slug} value={test.slug} className="pl-4">
                                      {test.title}
                                    </SelectItem>
                                  ))}
                                </SelectGroup>
                              ),
                            ),
                            // A view of its own starts where the section names start.
                            ...(menu.standalone ?? []).map((test) => (
                              <SelectItem key={test.slug} value={test.slug} data-standalone="true">
                                {test.title}
                              </SelectItem>
                            )),
                          ]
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
