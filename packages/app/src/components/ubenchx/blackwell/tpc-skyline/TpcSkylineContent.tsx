'use client';

import { useLocale } from '@/lib/i18n/use-locale';

import { SmL2Content } from '../../SmL2Heatmap';
import { UbenchxHub } from '../../UbenchxHub';
import { TPC_SKYLINE_RESULT } from './result';

const STRINGS = {
  en: {
    title: 'SM-to-SM Latency',
    skyline: (gpu: string, gpcs: number, sms: number, tpcs: string) =>
      `${gpu} · TPC skyline: ${gpcs} GPCs, ${sms} SMs, TPCs per GPC [${tpcs}]`,
  },
  zh: {
    title: 'SM 间延迟',
    skyline: (gpu: string, gpcs: number, sms: number, tpcs: string) =>
      `${gpu} · TPC Skyline：${gpcs} 个 GPC，${sms} 个 SM，各 GPC 的 TPC 数 [${tpcs}]`,
  },
} as const;

/**
 * The Blackwell SM-to-SM Latency page: the SM-to-SM L2 latency difference heatmap of the B200,
 * with the device's measured TPC skyline as its subtitle and no Methodology fold. It draws the
 * result the read-only API serves.
 */
export function TpcSkylineContent() {
  const t = STRINGS[useLocale()];
  const [skyline] = TPC_SKYLINE_RESULT.tpcSkyline.gpus;
  return (
    <div className="flex flex-col gap-4">
      <UbenchxHub hardware="blackwell" current="tpc-skyline" />
      <SmL2Content
        views={TPC_SKYLINE_RESULT.smL2Distance.gpus}
        roundColorTicks
        title={t.title}
        subtitle={t.skyline(
          skyline.gpu,
          skyline.gpcCount,
          skyline.smCount,
          skyline.tpcsPerGpc.join(', '),
        )}
        methodology={false}
      />
    </div>
  );
}
