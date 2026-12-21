'use client';

import { useState, type ReactNode } from 'react';
import {
  ChartNoAxesCombined,
  Cpu,
  House,
  Menu,
  Newspaper,
  Layers,
  ArrowUpRight,
} from 'lucide-react';
import { InferenceXWordmark } from '@/components/header/inferencex-wordmark';
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { track } from '@/lib/analytics/analytics';
import { localePath, type Locale } from '@/lib/i18n/i18n';
import { AGENTX_ROUTE, getDashboardRoute } from '@/lib/routing/dashboard-routes';
import { inferenceModelPath } from '@/lib/routing/inference-model-slug';

export const atlasModelSlug = 'deepseek-v41-flash';

export default function AtlasNav({
  variant,
  locale,
  actions,
  path,
}: {
  variant: number;
  locale: Locale;
  actions: ReactNode;
  path: string;
}) {
  const zh = locale === 'zh';
  const [open, setOpen] = useState(false);
  const links = [
    ['/', zh ? '首页' : 'Home', House],
    [inferenceModelPath(atlasModelSlug), zh ? '基准测试' : 'Benchmarks', ChartNoAxesCombined],
    ['/hardware', zh ? '硬件' : 'Hardware', Cpu],
    ['/news', zh ? '动态' : 'News', Newspaper],
    ['/compare', zh ? '对比' : 'Compare'],
    ['/rankings', zh ? 'GPU 排名' : 'GPU rankings'],
    ['/compare-per-dollar', zh ? '性价比' : 'Performance per dollar'],
    [getDashboardRoute('calculator').path, zh ? 'TCO 计算器' : 'TCO calculator'],
    [`${AGENTX_ROUTE.path}/methodology`, zh ? 'AgentX 测试方法' : 'AgentX methods'],
    [AGENTX_ROUTE.path, 'AgentX'],
    ['/run', zh ? '测试记录' : 'Runs'],
    ['/ubx/mem-bw', 'UBenchX'],
    ['/about', zh ? '关于' : 'About'],
  ] as const;
  const menu = zh ? '更多' : 'More';
  function link(i: number, mobile = false) {
    const [url, label, Icon] = links[i];
    const href = localePath(url, locale);
    const current =
      path === href ||
      (i === 1 && path.includes('/infx/inference/')) ||
      (i > 1 && path.startsWith(`${href}/`));
    return (
      <a
        key={url}
        href={href}
        aria-current={current ? 'page' : undefined}
        onClick={() => track('atlas_navigation_clicked', { destination: url })}
      >
        {mobile && Icon && <Icon size={19} />}
        {label}
      </a>
    );
  }
  return (
    <header className="atlas-nav" data-testid="header">
      <div className="atlas-width atlas-top">
        <a href={localePath('/', locale)} className="atlas-logo">
          <InferenceXWordmark />
        </a>
        <nav aria-label={zh ? '主导航' : 'Main'}>{[1, 4, 5, 2, 3, 7, 8].map((i) => link(i))}</nav>
        <div className="atlas-actions">
          {actions}
          <label className="atlas-picker">
            <Layers size={14} /> V{variant}
            <select
              aria-label={zh ? '选择设计' : 'Select design'}
              value={variant}
              onChange={(event) => {
                const url = new URL(location.href);
                url.searchParams.set('uiv', event.target.value);
                track('atlas_design_changed', { variant: event.target.value });
                location.assign(url);
              }}
            >
              {(zh
                ? ['原版', '基准实验室', '研究手记', '夜班']
                : ['Current site', 'Benchmark Studio', 'Field Notes', 'Night Shift']
              ).map((name, i) => (
                <option key={name} value={i}>
                  {i} · {name}
                </option>
              ))}
            </select>
          </label>
        </div>
        <div className="atlas-dock">
          {[0, 1, 2, 3].map((i) => link(i, true))}
          <Dialog open={open} onOpenChange={setOpen}>
            <DialogTrigger>
              <Menu size={19} />
              {menu}
            </DialogTrigger>
            <DialogContent
              className="atlas-sheet max-[821px]:translate-x-0 max-[821px]:translate-y-0"
              aria-describedby={undefined}
            >
              <DialogTitle>{menu}</DialogTitle>
              <nav className="atlas-menu">
                {links.slice(1).map(([url, label]) => (
                  <a
                    key={url}
                    href={localePath(url, locale)}
                    onClick={() => track('atlas_navigation_clicked', { destination: url })}
                  >
                    {label}
                    <ArrowUpRight size={16} />
                  </a>
                ))}
              </nav>
            </DialogContent>
          </Dialog>
        </div>
      </div>
    </header>
  );
}
