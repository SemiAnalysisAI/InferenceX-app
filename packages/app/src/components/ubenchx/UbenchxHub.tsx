'use client';

import { ArrowLeftRight, ChevronDown, SlidersHorizontal } from 'lucide-react';
import { type ReactNode, useState } from 'react';
import { useRouter } from 'next/navigation';

import { ControlPanel } from '@/components/ui/control-panel';
import { Heading } from '@/components/ui/heading';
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
import { MOBILE_VIEWPORT_QUERY, useMediaQuery } from '@/hooks/useMediaQuery';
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
import { type Comparison, SiliconProfile } from './SiliconProfile';
import styles from './ubenchx.module.css';

const STRINGS = {
  en: {
    title: 'Microbenchmarks',
    beta: 'Beta',
    controls: 'Benchmark Config',
    chartControls: 'Chart controls',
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
    title: '微基准测试',
    beta: 'Beta',
    controls: '基准测试配置',
    chartControls: '图表设置',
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
    set: '基准测试组',
    setTooltip:
      '选择 Cross-hardware，可比较不同加速器在同一微基准测试下的表现。选择单个加速器，可查看该硬件的详细测试。',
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

/** Brand colors mark the selected set. Only the light artwork is needed on the website. */
function SetLogo({
  logo,
  selected,
}: {
  logo: string | (SetLogoFiles & { selected?: SetLogoFiles });
  selected: boolean;
}) {
  if (typeof logo === 'string') {
    return (
      <span className={`inline-flex size-4 shrink-0 ${selected ? '' : 'brightness-0'}`}>
        <img src={`/logos/${logo}`} alt="" aria-hidden="true" className="size-4" />
      </span>
    );
  }
  const file = selected && logo.selected ? logo.selected.light : logo.light;
  return <img src={`/logos/${file}`} alt="" aria-hidden="true" className={SET_LOGO_CLASS} />;
}

type HubProps = {
  controls?: ReactNode;
  chartControls?: ReactNode;
  /** Multi-field views show these selected values above the plot while the phone controls are closed. */
  chartSummary?: readonly string[];
} & (
  | { hardware?: 'all'; current: UbenchxTestSlug; comparison: Comparison }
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

export function UbenchxHub(props: HubProps) {
  const { hardware = UBENCHX_DEFAULT_SET, current, controls, chartControls, chartSummary } = props;
  const locale = useLocale();
  const router = useRouter();
  const t = STRINGS[locale];
  const prefix = locale === 'zh' ? '/zh' : '';
  const phone = useMediaQuery(MOBILE_VIEWPORT_QUERY, true);
  const [expanded, setExpanded] = useState(false);
  const options = UBENCHX_SETS.map((set) => ({
    value: set.key,
    label: 'label' in set ? set.label : t.crossHardware,
    icon:
      'logo' in set ? (
        <SetLogo logo={set.logo} selected={hardware === set.key} />
      ) : (
        <ArrowLeftRight aria-hidden="true" className="size-4 shrink-0" />
      ),
    testId: `ubenchx-set-${set.key}`,
  }));
  const active = options.find((option) => option.value === hardware)!;
  const chooseSet = (value: string) => {
    if (value === hardware) return;
    const target = UBENCHX_SETS.find((set) => set.key === value);
    if (!target) return;
    track('ubenchx_hardware_selected', { gpu: target.key });
    router.push(`${prefix}${target.path}`);
  };
  const menu = setMenu(hardware, current, t);
  const currentTitle = menu
    ? [...menu.sections.flatMap((section) => section.tests), ...(menu.standalone ?? [])].find(
        (test) => test.slug === current,
      )!.title
    : t[UBENCHX_TESTS.find((test) => test.slug === current)!.titleKey];

  return (
    <section className={styles.hub}>
      <div className={styles.brandRow}>
        <Heading as="h1" level="page" className="min-w-0 text-title leading-tight">
          uBenchX{' '}
          <span className="inline-flex items-baseline gap-2 align-baseline text-sm font-medium tracking-normal text-muted-foreground md:text-base">
            {t.title}
            <span className="text-xs font-normal text-muted-foreground">{t.beta}</span>
          </span>
        </Heading>
        <ShareButton className="shrink-0 border-transparent text-foreground shadow-none hover:text-brand [&_svg]:size-4" />
      </div>
      <SiliconProfile
        hardware={hardware}
        current={current}
        comparison={'comparison' in props ? props.comparison : undefined}
      />
      <div className={styles.hardware}>
        <LabelWithTooltip htmlFor="ubenchx-set-toggle" label={t.set} tooltip={t.setTooltip} />
        {phone ? (
          <Select value={hardware} onValueChange={chooseSet}>
            <SelectTrigger
              id="ubenchx-set-toggle"
              data-testid="ubenchx-set-toggle"
              data-hardware={hardware}
              aria-label={`${t.set}, ${active.label}`}
              className="w-full font-medium"
            >
              <SelectValue>
                <span className="flex min-w-0 items-center gap-1">
                  {active.icon}
                  {active.label}
                </span>
              </SelectValue>
            </SelectTrigger>
            <SelectContent className={styles.options} collisionPadding={12}>
              {options.map((option) => (
                <SelectItem
                  key={option.value}
                  value={option.value}
                  textValue={option.label}
                  data-testid={option.testId}
                >
                  {option.icon}
                  {option.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        ) : (
          <SegmentedToggle<UbenchxHardware>
            id="ubenchx-set-toggle"
            testId="ubenchx-set-toggle"
            ariaLabel={t.set}
            role="group"
            size="default"
            className={styles.sets}
            buttonClassName="focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
            activeButtonClassName="bg-accent font-semibold text-foreground"
            inactiveButtonClassName="text-muted-foreground hover:bg-muted hover:text-foreground"
            value={hardware}
            options={options}
            onValueChange={chooseSet}
          />
        )}
      </div>
      <div className={styles.config}>
        <ControlPanel className={styles.panel} legend={t.controls}>
          <div className="flex min-w-0 flex-col gap-1">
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
                className="w-full font-semibold md:text-base"
              >
                <SelectValue>{currentTitle}</SelectValue>
              </SelectTrigger>
              <SelectContent className={styles.options} collisionPadding={12}>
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
        </ControlPanel>
        {chartControls !== undefined && (
          <div className="col-span-full min-w-0 md:col-auto">
            {phone && chartSummary && (
              <button
                type="button"
                data-testid="ubenchx-chart-controls"
                aria-expanded={expanded}
                aria-controls="ubenchx-controls"
                className={styles.disclosure}
                onClick={() => setExpanded((open) => !open)}
              >
                <SlidersHorizontal className="size-4" aria-hidden="true" />
                <span>{t.chartControls}</span>
                <ChevronDown
                  aria-hidden="true"
                  className={`size-4 ${expanded ? 'rotate-180' : ''}`}
                />
                {!expanded && (
                  <span className="col-span-full text-xs font-normal leading-4 text-muted-foreground">
                    {chartSummary.join(' · ')}
                  </span>
                )}
              </button>
            )}
            <ControlPanel
              id="ubenchx-controls"
              className={styles.panel}
              legend={t.chartControls}
              hidden={phone && chartSummary !== undefined && !expanded}
            >
              <div className={styles.settings}>{chartControls}</div>
            </ControlPanel>
          </div>
        )}
      </div>
    </section>
  );
}
