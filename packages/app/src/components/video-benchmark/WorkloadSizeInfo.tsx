'use client';

import { InfoHelp } from '@/components/ui/option-info';
import { useLocale } from '@/lib/i18n/use-locale';
import { pflop, timesOther, type WorkloadSize } from './workload-size';

const STRINGS = {
  en: {
    title: 'DiT work per clip',
    pflop: (n: number) => `≈${n} PFLOP`,
    breakdown: (tokens: string, forwards: number) =>
      `${tokens} latent tokens × ${forwards} forwards`,
    times: (times: number, name: string, n: number) => `${times}× ${name} (≈${n}\u00A0PFLOP)`,
    note: 'Estimated from model shape, resolution and steps. Describes the workload only, not a ranking.',
  },
  zh: {
    title: '每条视频的 DiT 计算量',
    pflop: (n: number) => `约 ${n} PFLOP`,
    breakdown: (tokens: string, forwards: number) =>
      `${tokens} 个 latent token × ${forwards} 次前向`,
    times: (times: number, name: string, n: number) =>
      `${name}（约\u00A0${n}\u00A0PFLOP）的 ${times} 倍`,
    note: '按模型结构、分辨率和步数估算，只描述工作负载，不用于排名。',
  },
};

/** The selected workload's DiT work per clip behind an info button, beside the workload summary. */
export function WorkloadSizeInfo({
  size,
  others,
  testId,
}: {
  size: WorkloadSize;
  others: { label: string; size: WorkloadSize }[];
  testId: string;
}) {
  const s = STRINGS[useLocale()];
  return (
    <InfoHelp
      label={s.title}
      value="workload-size"
      align="start"
      triggerTestId={testId}
      contentTestId={`${testId}-content`}
      triggerClassName="ml-0.5 align-middle"
    >
      <div>
        <p className="text-lg font-semibold tabular-nums text-foreground">{s.pflop(pflop(size))}</p>
        <p className="tabular-nums">
          {s.breakdown(size.latentTokens.toLocaleString('en-US'), size.ditForwards)}
        </p>
      </div>
      {others.length > 0 && (
        <ul className="space-y-0.5 tabular-nums text-foreground">
          {others.map((other) => (
            <li key={other.label}>
              {/* A model ID keeps its name without the organization. */}
              {s.times(
                timesOther(size, other.size),
                other.label.replace(/^[^/\s]+\//u, ''),
                pflop(other.size),
              )}
            </li>
          ))}
        </ul>
      )}
      <p className="text-xs">{s.note}</p>
    </InfoHelp>
  );
}
