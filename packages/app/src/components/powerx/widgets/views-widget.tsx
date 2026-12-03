'use client';

import { ArrowUpRight } from 'lucide-react';

import { POWERX_VOCAB } from '@/components/inference/powerx/powerx-strings';
import { POWERX_VIEWS, type PowerXView } from '@/components/inference/powerx/powerx-views';
import { track } from '@/lib/analytics/analytics';
import type { Locale } from '@/lib/i18n/i18n';
import { guideHref, type PowerXGuideStop } from '@/lib/powerx/views-guide';

import { WidgetFrame, type WidgetProps } from '@/components/tutorial/widget-chrome';

/** Control names as Chart Config shows them; the shared ones come from the PowerX vocabulary. */
function controls(locale: Locale): Record<PowerXView, string[]> {
  const v = POWERX_VOCAB[locale];
  const en = locale === 'en';
  return {
    energy: [v.boundary, v.energyPer, v.provisioned],
    power: [v.boundary, en ? 'Show As' : '显示为', en ? 'Statistic' : '统计量'],
    breakdown: [v.compareAt, en ? 'Chart Style' : '图表样式'],
    time: en
      ? ['Time Axis', 'Concurrency', 'Validated Window Only']
      : ['时间轴', '并发数', '仅显示有效测量窗口'],
  };
}

const STRINGS = {
  en: {
    reads: {
      energy:
        'Joules per token against interactivity: which GPU serves a token for the least energy, at the GPU, IT or facility boundary.',
      power:
        'Watts per GPU against interactivity, as the window average or its P75 or P90. P90 is the number a power plan sizes to.',
      breakdown:
        'One bar per GPU at a single interactivity: measured GPU watts, then the modeled server parts and facility overhead on top.',
      time: 'The one-second power trace of each run, by concurrency, so a spike or a dip shows before the window average smooths it out.',
    } satisfies Record<PowerXView, string>,
    tdp: {
      label: 'Show As % of TDP',
      reads:
        'Draw as a share of each GPU’s rating, with the headroom up to TDP shaded. Below the chart:',
      panels: ['Headroom by Interactivity', 'Draw vs Rating', 'Sizing to Measured Power'],
    },
    controls: 'Controls',
    open: 'Open',
    openLabel: (name: string) => `Open ${name} in PowerX`,
    role: `${POWERX_VOCAB.en.role}, under Advanced, applies to all four views.`,
  },
  zh: {
    reads: {
      energy:
        '每 Token 能耗随交互性的变化：在 GPU、IT 或数据中心边界下，哪款 GPU 生成一个 Token 耗能最少。',
      power: '每 GPU 瓦数随交互性的变化，可取窗口平均值或 P75、P90。功耗规划按 P90 计算。',
      breakdown:
        '在同一交互性下每款 GPU 一根柱：底部是实测 GPU 瓦数，其上叠加建模的服务器部件和数据中心开销。',
      time: '每次运行的逐秒功耗曲线，按并发数展开，峰值和波谷在被窗口平均抹平之前就能看到。',
    } satisfies Record<PowerXView, string>,
    tdp: {
      label: '显示为 TDP 占比',
      reads: '功耗占各 GPU 额定值的比例，阴影标出到 TDP 的余量。图表下方：',
      panels: ['按交互性划分的功耗余量', '功耗 vs 额定值', '按实测功耗规划'],
    },
    controls: '控件',
    open: '打开',
    openLabel: (name: string) => `在 PowerX 中打开${name}`,
    role: `${POWERX_VOCAB.zh.role}（位于“高级”中）对四个视图都生效。`,
  },
} as const;

function OpenLink({
  stop,
  locale,
  label,
}: {
  stop: PowerXGuideStop;
  locale: Locale;
  label: string;
}) {
  return (
    <a
      href={guideHref(stop, locale)}
      aria-label={label}
      data-testid={`powerx-views-open-${stop}`}
      onClick={() => track('powerx_tutorial_views_opened', { value: stop })}
      className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-md px-2 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted/50 hover:text-foreground motion-reduce:transition-none md:min-h-8"
    >
      <ArrowUpRight aria-hidden="true" className="size-3.5" />
      {STRINGS[locale].open}
    </a>
  );
}

function ControlList({ names, label }: { names: string[]; label: string }) {
  return (
    <p className="mt-2 font-mono text-xs leading-5 text-muted-foreground">
      <span className="sr-only">{label}: </span>
      {names.join(' · ')}
    </p>
  );
}

export function ViewsWidget({ locale, alt }: WidgetProps) {
  const t = STRINGS[locale];
  const names = POWERX_VOCAB[locale].tabs;
  const perView = controls(locale);
  return (
    <WidgetFrame scope="powerx" name="views" alt={alt}>
      <ol className="divide-y divide-border/60 border-y border-border/60">
        {POWERX_VIEWS.map((view, index) => (
          <li key={view} data-view={view} className="py-4">
            <div className="flex items-start gap-4">
              <span className="w-6 shrink-0 pt-0.5 font-mono text-xs tabular-nums text-muted-foreground">
                {String(index + 1).padStart(2, '0')}
              </span>
              <div className="min-w-0 flex-1">
                <h3 className="text-base font-medium leading-6 text-foreground">{names[view]}</h3>
                <p className="mt-1 text-sm leading-6 text-muted-foreground">{t.reads[view]}</p>
                <ControlList names={perView[view]} label={t.controls} />
              </div>
              <OpenLink stop={view} locale={locale} label={t.openLabel(names[view])} />
            </div>
            {view === 'power' && (
              <div
                data-view="tdp"
                className="mt-4 ml-10 flex items-start gap-4 border-l-2 border-border pl-4"
              >
                <div className="min-w-0 flex-1">
                  <h4 className="text-sm font-medium leading-6 text-foreground">{t.tdp.label}</h4>
                  <p className="mt-1 text-sm leading-6 text-muted-foreground">{t.tdp.reads}</p>
                  <ul className="mt-1 space-y-0.5 text-sm leading-6 text-foreground">
                    {t.tdp.panels.map((panel) => (
                      <li key={panel} className="flex gap-2">
                        <span aria-hidden="true" className="text-muted-foreground">
                          –
                        </span>
                        {panel}
                      </li>
                    ))}
                  </ul>
                </div>
                <OpenLink stop="tdp" locale={locale} label={t.openLabel(t.tdp.label)} />
              </div>
            )}
          </li>
        ))}
      </ol>
      <p className="mt-3 text-sm leading-6 text-muted-foreground">{t.role}</p>
    </WidgetFrame>
  );
}
