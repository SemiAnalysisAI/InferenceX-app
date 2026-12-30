'use client';

import { useLocale } from '@/lib/i18n/use-locale';

import { SmL2Content } from '../../SmL2Heatmap';
import { UbenchxHub } from '../../UbenchxHub';
import { RUBIN_TPCS_PER_GPC_BY_DIE, SM_L2_LATENCY_RESULT } from './result';

const STRINGS = {
  en: {
    title: 'SM-to-SM Latency',
    subtitle: (gpu: string, a: number, b: number) =>
      `${gpu} · one GPU, one SM at a time, ${a} + ${b} SMs on two dies`,
    skyline: (gpcs: number, tpcs: number, byDie: readonly string[]) =>
      `TPC skyline: ${gpcs} GPCs, ${tpcs} TPCs, TPCs per GPC ${byDie
        .map((list, die) => `die ${die} [${list}]`)
        .join(', ')}`,
    methodology:
      'One SM at a time follows a chain of L2 cache lines while every other SM is idle, and records the latency of each line. Before each timed load the line is cached only in the L2 of its home die. A cell is the mean absolute difference between the latencies two SMs see on the same lines, in SM clock cycles. It is neither a direct SM-to-SM communication latency nor a physical distance.',
  },
  zh: {
    title: 'SM 间延迟',
    subtitle: (gpu: string, a: number, b: number) =>
      `${gpu} · 单 GPU，每次仅运行一个 SM，两个 die 分别有 ${a} 和 ${b} 个 SM`,
    skyline: (gpcs: number, tpcs: number, byDie: readonly string[]) =>
      `TPC Skyline：${gpcs} 个 GPC，${tpcs} 个 TPC，各 GPC 的 TPC 数 ${byDie
        .map((list, die) => `die ${die} [${list}]`)
        .join('、')}`,
    methodology:
      '每次只有一个 SM 沿链表遍历 L2 缓存行并记录每行的延迟，其余 SM 空闲。每次计时读取前，该缓存行只存在于其所属 die 的 L2 中。每个单元格表示两个 SM 读取相同缓存行时延迟的平均绝对差，单位为 SM 时钟周期，既不是 SM 间直接通信延迟，也不是物理距离。',
  },
} as const;

/** The Rubin SM-to-SM Latency page. It draws the result the read-only API serves. */
export function SmL2LatencyContent() {
  const t = STRINGS[useLocale()];
  const { gpus } = SM_L2_LATENCY_RESULT.smL2Distance;
  const [{ gpu, dieACount, numSms }] = gpus;
  const byDie = RUBIN_TPCS_PER_GPC_BY_DIE;
  const groups = byDie.flat();
  const skyline = t.skyline(
    groups.length,
    groups.reduce((total, tpcs) => total + tpcs, 0),
    byDie.map((tpcs) => tpcs.join(', ')),
  );
  return (
    <div className="flex flex-col gap-4">
      <UbenchxHub hardware="rubin" current="sm-l2-latency" />
      <SmL2Content
        views={gpus}
        roundColorTicks
        blockMeansMax={500}
        title={t.title}
        subtitle={`${t.subtitle(gpu, dieACount, numSms - dieACount)} · ${skyline}`}
        methodologyText={t.methodology}
      />
    </div>
  );
}
