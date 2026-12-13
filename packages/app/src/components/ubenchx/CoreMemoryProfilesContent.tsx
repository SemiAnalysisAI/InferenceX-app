'use client';

import { useDeferredValue, useState } from 'react';
import { track } from '@/lib/analytics/analytics';
import { useLocale } from '@/lib/i18n/use-locale';
import { CORE_PROFILE_GPU_KEYS } from './core-memory-profiles';
import { AscendCoreProfiles } from './huawei/core-memory-profile/CoreMemoryProfileContent';
import { CORE_PROFILE_GPU } from './huawei/core-memory-profile/result';
import { SmL2Content } from './SmL2Heatmap';
import { UbenchxHub } from './UbenchxHub';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { LabelWithTooltip } from '@/components/ui/label-with-tooltip';

const STRINGS = {
  en: {
    hardware: 'Hardware',
    hardwareTooltip: 'The device whose memory-access profiles are shown, or all of them.',
    allHardware: 'All hardware',
    comparison:
      'Compare memory-access grouping patterns on B200 and Huawei 950PR. Each device keeps its own color scale: B200 uses clock64 cycles; 950PR uses SYS_CNT ticks. Equal colors or numbers across devices do not mean equal latency.',
  },
  zh: {
    hardware: '硬件',
    hardwareTooltip: '要显示访存特征的硬件，或显示全部硬件。',
    allHardware: '全部硬件',
    comparison:
      '对比 B200 与 Huawei 950PR 的访存分组模式。各设备使用独立色标：B200 以 clock64 周期计，950PR 以 SYS_CNT ticks 计。不同设备上颜色或数值相同，并不代表延迟相同。',
  },
} as const;

export function CoreMemoryProfilesContent() {
  const locale = useLocale();
  const t = STRINGS[locale];
  const [gpu, setGpu] = useState('all');
  // The picker updates at once; the heatmaps below re-render in the background.
  const shownGpu = useDeferredValue(gpu);
  return (
    <div className="flex flex-col gap-4">
      <UbenchxHub
        current="core-memory-profiles"
        controls={
          <div className="flex min-w-0 flex-col space-y-1.5">
            <LabelWithTooltip
              htmlFor="core-profile-hardware"
              label={t.hardware}
              tooltip={t.hardwareTooltip}
            />
            <Select
              value={gpu}
              onValueChange={(value) => {
                setGpu(value);
                track('ubenchx_core_profile_hardware_selected', { gpu: value });
              }}
            >
              <SelectTrigger
                id="core-profile-hardware"
                data-testid="core-profile-hardware"
                className="w-full"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">{t.allHardware}</SelectItem>
                {CORE_PROFILE_GPU_KEYS.map((key) => (
                  <SelectItem key={key} value={key}>
                    {key === CORE_PROFILE_GPU ? 'Huawei 950PR' : key}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        }
      />
      {(shownGpu === 'all' || shownGpu === CORE_PROFILE_GPU) && (
        <section data-testid="ascend-core-profiles">
          <AscendCoreProfiles note={shownGpu === 'all' ? t.comparison : undefined} />
        </section>
      )}
      {shownGpu !== CORE_PROFILE_GPU && <SmL2Content gpu={shownGpu} />}
    </div>
  );
}
