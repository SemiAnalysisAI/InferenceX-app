'use client';

import { InfoHelp } from '@/components/ui/option-info';
import { useLocale } from '@/lib/i18n/use-locale';
import { pflop, timesOther, type WorkloadSize } from './workload-size';

const STRINGS = {
  en: {
    title: 'DiT work per clip',
    tokens: 'Latent tokens',
    forwards: 'DiT forwards',
    compute: 'Estimated compute',
    pflop: (n: number) => `≈${n} PFLOP`,
    others: 'Relative to other workloads',
    // Non-breaking spaces keep the parenthesized PFLOP on one line.
    other: (name: string, n: number) => `${name} (≈${n}\u00A0PFLOP)`,
    times: (times: number) => `${times}×`,
    method:
      'Tokens count video and jointly generated audio latents, not prompt text. Forwards are steps × guidance branches. Each forward costs 2 × per-token weights × tokens plus 4 × tokens² × attention width × layers. This describes the workload and never ranks results.',
  },
  zh: {
    title: '每条视频的 DiT 计算量',
    tokens: 'latent token 数',
    forwards: 'DiT 前向次数',
    compute: '估算计算量',
    pflop: (n: number) => `约 ${n} PFLOP`,
    others: '相当于其他工作负载的',
    other: (name: string, n: number) => `${name} (≈${n}\u00A0PFLOP)`,
    times: (times: number) => `${times} 倍`,
    method:
      'token 数包括视频和联合生成音频的 latent，不含提示词文本；前向次数为步数 × guidance 分支数。每次前向为 2 × 每个 token 经过的参数量 × token 数，再加 4 × token 数² × attention 宽度 × 层数。该数值只描述工作负载，不用于给结果排名。',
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
  const rows: [string, string][] = [
    [s.tokens, size.latentTokens.toLocaleString('en-US')],
    [s.forwards, String(size.ditForwards)],
    [s.compute, s.pflop(pflop(size))],
  ];
  // A model ID keeps its name without the organization, so a row fits beside its multiple.
  const relative: [string, string][] = others.map((other) => [
    s.other(other.label.replace(/^[^/\s]+\//u, ''), pflop(other.size)),
    s.times(timesOther(size, other.size)),
  ]);
  return (
    <InfoHelp
      label={s.title}
      value="workload-size"
      align="start"
      triggerTestId={testId}
      contentTestId={`${testId}-content`}
      triggerClassName="ml-0.5 align-middle"
    >
      <Rows rows={rows} />
      {relative.length > 0 && (
        <div className="space-y-1">
          <p className="font-medium text-foreground">{s.others}</p>
          <Rows rows={relative} />
        </div>
      )}
      <p className="text-xs">{s.method}</p>
    </InfoHelp>
  );
}

function Rows({ rows }: { rows: [string, string][] }) {
  return (
    <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1">
      {rows.map(([term, value]) => (
        <div key={term} className="contents">
          <dt>{term}</dt>
          <dd className="text-right tabular-nums text-foreground">{value}</dd>
        </div>
      ))}
    </dl>
  );
}
