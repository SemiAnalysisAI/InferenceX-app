'use client';

import { ArrowUpRight } from 'lucide-react';

import { IntentPrefetchLink } from '@/components/ui/intent-prefetch-link';
import { useLocale } from '@/lib/i18n/use-locale';

import { blackwellTestPath } from './blackwell/tests';
import { huaweiTestPath } from './huawei/tests';
import { rubinTestPath } from './rubin/tests';
import { SiliconPackage } from './SiliconPackage';
import { type ChipFamily, computePerDie, DIE_TILES } from './silicon-profile';
import { trainium3TestPath } from './trainium3/tests';
import type { UbenchxHardware } from './UbenchxHub';
import styles from './ubenchx.module.css';

const STRINGS = {
  en: {
    sm: 'SMs',
    dies: '2 dies',
    tpcs: 'TPCs',
    die: 'Die',
    shortCores: 'cores',
    shortCubes: 'Cube',
    diagram: (a: number, b: number, unit: string) =>
      `Schematic of two dies with ${a} and ${b} ${unit}, respectively.`,
    cubes: 'Cube cores',
    cores: 'NeuronCores',
    channels: 'series',
    map: 'SM latency map',
    topology: 'Server topology',
    heatmap: 'Link heatmap',
    groups: 'Die sharing groups',
    profiles: 'Core profiles',
    skyline: 'TPC groupings',
    bandwidth: 'HBM bandwidth',
  },
  zh: {
    sm: '个 SM',
    dies: '双 die',
    tpcs: '个 TPC',
    die: 'Die',
    shortCores: '核心',
    shortCubes: 'Cube',
    diagram: (a: number, b: number, unit: string) =>
      `双 die 示意图。两个 die 分别含有 ${a} ${unit} 和 ${b} ${unit}。`,
    cubes: '个 Cube 核心',
    cores: '个 NeuronCore',
    channels: '个系列',
    map: 'SM 延迟图',
    topology: '服务器拓扑',
    heatmap: '互连热力图',
    groups: 'Die 共享分组',
    profiles: '核心访存特征',
    skyline: 'TPC 分组',
    bandwidth: 'HBM 带宽',
  },
} as const;

type Words = (typeof STRINGS)[keyof typeof STRINGS];

function packageDescription(hardware: ChipFamily, t: Words) {
  const [first, second] = DIE_TILES[hardware];
  const unit = hardware === 'huawei' ? t.cubes : hardware === 'trainium3' ? t.cores : t.tpcs;
  return t.diagram(first, second, unit);
}

function DieBreakdown({ hardware, t }: { hardware: ChipFamily; t: Words }) {
  const nvidia = hardware === 'rubin' || hardware === 'blackwell';
  const unit = nvidia ? t.sm : hardware === 'trainium3' ? t.shortCores : t.shortCubes;
  return (
    <span className={styles.die}>
      <SiliconPackage hardware={hardware} description={packageDescription(hardware, t)} leaders />
      <span className={styles.callouts}>
        {computePerDie(hardware).map((count, index) => {
          const die = nvidia ? (index === 0 ? 'A' : 'B') : index;
          return (
            <span key={die}>
              <span className="text-muted-foreground">
                {t.die} {die}
              </span>
              <span>
                <strong className="font-semibold md:text-sm">{count}</strong>{' '}
                <span className="max-md:sr-only">{unit}</span>
              </span>
            </span>
          );
        })}
      </span>
    </span>
  );
}

/** Two examples measured in the selected comparison. The skyline covers NVIDIA GPUs only. */
function ComparisonPackages({ skyline, t }: { skyline: boolean; t: Words }) {
  return (
    <span className={styles.pair}>
      <span>
        <img alt="" src="/brand/b200.svg" width="180" height="180" />
        <span className="max-md:sr-only">B200 SXM</span>
      </span>
      {skyline ? (
        <span>
          <SiliconPackage hardware="rubin" description={packageDescription('rubin', t)} />
          <span className="max-md:sr-only">VR NVL72</span>
        </span>
      ) : (
        <span>
          <img alt="" src="/brand/mi355x.svg" width="180" height="180" />
          <span className="max-md:sr-only">MI355X</span>
        </span>
      )}
    </span>
  );
}

export interface Comparison {
  count: number;
  device: string;
}

function describe(hardware: UbenchxHardware, current: string, t: Words, comparison?: Comparison) {
  const skyline = { path: '/ubx/tpc-skyline', link: t.skyline };
  if (hardware === 'all') {
    if (!comparison || comparison.count === 0) return null;
    const bandwidth = current === 'mem-bw';
    return {
      metric: comparison.count,
      unit: bandwidth ? t.channels : 'GPUs',
      device: comparison.device,
      ...(bandwidth ? skyline : { path: '/ubx/mem-bw', link: t.bandwidth }),
    };
  }
  const counts = computePerDie(hardware);
  const total = counts[0] + counts[1];
  if (hardware === 'trainium3') {
    const map = current === 'topology';
    return {
      metric: total,
      unit: t.cores,
      device: `Trainium3 · ${t.dies}`,
      path: trainium3TestPath(map ? 'heatmap' : 'topology'),
      link: map ? t.heatmap : t.topology,
    };
  }
  if (hardware === 'huawei') {
    const groups = current === 'die-sharing-groups';
    return {
      metric: total,
      unit: t.cubes,
      device: 'Ascend 950PR_9579',
      path: huaweiTestPath(groups ? 'core-memory-profile' : 'die-sharing-groups'),
      link: groups ? t.profiles : t.groups,
    };
  }
  const rubin = hardware === 'rubin';
  const [firstTpcCount, secondTpcCount] = DIE_TILES[hardware];
  return {
    metric: total,
    unit: t.sm,
    device: `${rubin ? 'VR NVL72' : 'B200 SXM'} · ${firstTpcCount + secondTpcCount}\u00A0${t.tpcs.replace(' ', '\u00A0')}`,
    ...(current === 'sm-l2-latency' || current === 'tpc-skyline'
      ? skyline
      : {
          path: rubin ? rubinTestPath('sm-l2-latency') : blackwellTestPath('tpc-skyline'),
          link: t.map,
        }),
  };
}

export function SiliconProfile({
  hardware,
  current,
  comparison,
}: {
  hardware: UbenchxHardware;
  current: string;
  comparison?: Comparison;
}) {
  const locale = useLocale();
  const t = STRINGS[locale];
  const profile = describe(hardware, current, t, comparison);
  if (!profile) return null;
  return (
    <IntentPrefetchLink
      className={styles.profile}
      data-testid="ubenchx-hardware-profile"
      href={`${locale === 'zh' ? '/zh' : ''}${profile.path}`}
    >
      <span className={styles.reading}>
        <span className={styles.device}>{profile.device}</span>
        <span className={styles.count}>
          <strong className="font-semibold tabular-nums">{profile.metric}</strong> {profile.unit}
        </span>
        <span className={styles.destination}>
          {profile.link}
          <ArrowUpRight className="size-4" aria-hidden="true" />
        </span>
      </span>
      {hardware === 'all' ? (
        <ComparisonPackages skyline={current === 'tpc-skyline'} t={t} />
      ) : (
        <DieBreakdown hardware={hardware} t={t} />
      )}
    </IntentPrefetchLink>
  );
}
