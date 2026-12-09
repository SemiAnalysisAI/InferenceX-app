'use client';

import { track } from '@/lib/analytics/analytics';
import {
  CLOCK_TOLERANCE_FRACTION,
  CLOCK_TOLERANCE_SECONDS,
  MAX_SAMPLE_GAP_SECONDS,
  VALIDITY_CHECKS,
  type ValidityCheckId,
} from '@/lib/powerx/validity-rules';

import { WidgetFrame, type WidgetProps } from '@/components/tutorial/widget-chrome';

// toPrecision drops float noise such as 0.07 * 100 = 7.000000000000001.
const CLOCK_PERCENT = Number((CLOCK_TOLERANCE_FRACTION * 100).toPrecision(12));

const STRINGS = {
  en: {
    checks: {
      devices: {
        title: 'Every expected GPU reported for the whole window',
        detail:
          'The validator lists the devices the topology expects and the devices that appear in samples.csv; one missing GPU fails the point.',
      },
      gap: {
        title: `No gap between samples longer than ${MAX_SAMPLE_GAP_SECONDS} s`,
        detail:
          'A stalled exporter leaves holes the trapezoid integral would paper over, so the largest per-GPU gap is checked against the limit.',
      },
      clock: {
        title: `Telemetry window matches the client window within ${CLOCK_TOLERANCE_SECONDS} s or ${CLOCK_PERCENT} %`,
        detail: `The head node writes the window from its own clock; the benchmark client reports its own start and end. The two must agree within max(${CLOCK_TOLERANCE_SECONDS} s, ${CLOCK_PERCENT} % of the window).`,
      },
      producer: {
        title: 'Producer commit matches the pinned version, exporter image recorded',
        detail:
          'The code that wrote the samples is identified by its git commit and must equal the pin the validator was built with; the exporter image digest is stored beside it.',
      },
      tokens: {
        title: 'Token counts the energy is divided by are positive',
        detail:
          'Energy per token needs tokens to divide by. A window that served no output tokens keeps its watts but carries no energy metric.',
      },
    },
    reason: 'Recorded as',
    verdict:
      'All five pass: Validated. Any failure: Historical, throughput kept, energy and modeled power dropped.',
  },
  zh: {
    checks: {
      devices: {
        title: '所有预期 GPU 在整个窗口内都有上报',
        detail:
          '验证器比对拓扑预期的设备与 samples.csv 中出现的设备，缺少任意一颗 GPU，该点即失效。',
      },
      gap: {
        title: `样本间隔不超过 ${MAX_SAMPLE_GAP_SECONDS} s`,
        detail:
          'exporter 卡住会留下空洞，梯形积分会把它抹平，所以要用每颗 GPU 的最大间隔与上限比较。',
      },
      clock: {
        title: `遥测窗口与客户端窗口相差不超过 ${CLOCK_TOLERANCE_SECONDS} s 或 ${CLOCK_PERCENT} %`,
        detail: `头节点按自己的时钟写窗口，基准测试客户端上报自己的起止时间，两者必须在 max(${CLOCK_TOLERANCE_SECONDS} s, 窗口的 ${CLOCK_PERCENT} %) 内一致。`,
      },
      producer: {
        title: '采集端 commit 与固定版本一致，并记录 exporter 镜像',
        detail:
          '写入样本的代码由其 git commit 标识，必须等于验证器构建时固定的版本；exporter 镜像摘要一并记录。',
      },
      tokens: {
        title: '用作能量分母的 token 数为正',
        detail:
          '每 token 能耗需要用 token 数作分母。没有产出任何输出 token 的窗口保留瓦特数，但不给出能耗指标。',
      },
    },
    reason: '记录为',
    verdict: '五项全部通过：Validated。任一失败：Historical，保留吞吐量，去掉能量和建模功耗。',
  },
} as const;

export function ValidityWidget({ locale, alt }: WidgetProps) {
  const t = STRINGS[locale];
  return (
    <WidgetFrame scope="powerx" name="validity" alt={alt}>
      <ol className="divide-y divide-border/60 border-y border-border/60">
        {VALIDITY_CHECKS.map((check, index) => {
          const copy = t.checks[check.id as ValidityCheckId];
          return (
            <li key={check.id}>
              <details
                className="group"
                onToggle={(event) => {
                  if (event.currentTarget.open) {
                    track('powerx_tutorial_validity_check_opened', { value: check.id });
                  }
                }}
              >
                <summary className="flex min-h-11 cursor-pointer list-none items-baseline gap-4 py-3 text-base text-foreground marker:hidden [&::-webkit-details-marker]:hidden">
                  <span className="w-6 shrink-0 font-mono text-xs tabular-nums text-muted-foreground">
                    {String(index + 1).padStart(2, '0')}
                  </span>
                  <span className="min-w-0 flex-1 leading-6">{copy.title}</span>
                  <span
                    aria-hidden="true"
                    className="shrink-0 text-muted-foreground group-open:rotate-45"
                  >
                    +
                  </span>
                </summary>
                <div className="pb-4 pl-10 text-sm leading-6 text-muted-foreground">
                  <p>{copy.detail}</p>
                  <p className="mt-2 text-xs">
                    {t.reason} <code className="font-mono text-foreground">{check.reason}</code>
                  </p>
                </div>
              </details>
            </li>
          );
        })}
      </ol>
      <p className="mt-3 text-sm leading-6 text-muted-foreground">{t.verdict}</p>
    </WidgetFrame>
  );
}
