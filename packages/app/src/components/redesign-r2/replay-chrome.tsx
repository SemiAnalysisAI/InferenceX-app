'use client';

import { BarChart3, Calculator, ChevronUp, Home, Menu, Newspaper, X } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';

import { InferenceXWordmark } from '@/components/header/inferencex-wordmark';
import { ModeToggle } from '@/components/ui/mode-toggle';
import { localePath } from '@/lib/i18n/i18n';
import { useLocale } from '@/lib/i18n/use-locale';
import { track } from '@/lib/analytics/analytics';

import { getReplayEntries } from './replay-data';
import { REPLAY_VARIANTS, useReplayVariant, type ReplayVariant } from './variant';

const TASKS = {
  en: [
    ['Replay', '/'],
    ['Compare', '/infx/inference/deepseek-v41-flash'],
    ['GPU rankings', '/rankings'],
    ['Performance / $', '/compare-per-dollar'],
    ['TCO calculator', '/infx/calculator'],
    ['Hardware', '/hardware'],
    ['News', '/news'],
    ['Methods', '/infx/agentx/methodology'],
  ],
  zh: [
    ['回放', '/zh'],
    ['对比', '/zh/infx/inference/deepseek-v41-flash'],
    ['GPU 排名', '/zh/rankings'],
    ['每美元性能', '/zh/compare-per-dollar'],
    ['TCO 计算器', '/zh/infx/calculator'],
    ['硬件', '/zh/hardware'],
    ['新闻', '/zh/news'],
    ['方法', '/zh/infx/agentx/methodology'],
  ],
} as const;

function TaskLink({ label, href, onClick }: { label: string; href: string; onClick?: () => void }) {
  return (
    <Link href={href} onClick={onClick}>
      <span>{label}</span>
    </Link>
  );
}

function VariantPicker({ variant }: { variant: ReplayVariant }) {
  const locale = useLocale();
  return (
    <label className="r2-variant-picker">
      <span>{locale === 'zh' ? '视图' : 'View'}</span>
      <select
        aria-label={locale === 'zh' ? '重设计视图' : 'Redesign view'}
        value={String(variant)}
        onChange={(event) => {
          const value = event.target.value;
          const url = new URL(window.location.href);
          url.searchParams.set('uiv', value);
          document.cookie = `infx-uiv=${value};path=/;max-age=2592000;samesite=lax`;
          track('replay_variant_changed', { variant: Number(value) });
          window.location.assign(url);
        }}
      >
        {REPLAY_VARIANTS.map((item) => (
          <option key={item.id} value={item.id}>
            {item.id} · {locale === 'zh' ? item.nameZh : item.name}
          </option>
        ))}
      </select>
    </label>
  );
}

export function ReplayChrome() {
  const variant = useReplayVariant();
  const locale = useLocale();
  const pathname = usePathname() ?? '/';
  const [moreOpen, setMoreOpen] = useState(false);
  const entries = getReplayEntries(locale).slice(0, 3);
  useEffect(() => setMoreOpen(false), [pathname]);
  useEffect(() => {
    if (!moreOpen) return;
    const close = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMoreOpen(false);
    };
    window.addEventListener('keydown', close);
    return () => window.removeEventListener('keydown', close);
  }, [moreOpen]);
  if (!variant) return null;
  const tasks = TASKS[locale];
  const languageHref = locale === 'zh' ? pathname.replace(/^\/zh/, '') || '/' : `/zh${pathname}`;
  const mobile = [tasks[0], tasks[1], tasks[4], tasks[6]];

  return (
    <>
      <header className="r2-site-header" data-testid="replay-header">
        <div className="r2-news-rail">
          <span>{locale === 'zh' ? '最新变化' : 'What changed'}</span>
          <div>
            {entries.map((entry) => (
              <Link key={entry.id} href={entry.storyHref}>
                <time dateTime={entry.date}>{entry.date}</time> {entry.title}
              </Link>
            ))}
          </div>
        </div>
        <div className="r2-brand-row container">
          <Link href={localePath('/', locale)} className="r2-brand" aria-label="InferenceX">
            <InferenceXWordmark />
          </Link>
          <nav
            className="r2-task-nav"
            aria-label={locale === 'zh' ? '任务导航' : 'Task navigation'}
          >
            {tasks.map(([label, href]) => (
              <TaskLink key={`${label}-${href}`} label={label} href={href} />
            ))}
          </nav>
          <div className="r2-header-actions">
            <VariantPicker variant={variant} />
            <Link href={languageHref} className="r2-language">
              {locale === 'zh' ? 'EN' : '中文'}
            </Link>
            <ModeToggle />
          </div>
        </div>
      </header>
      <nav
        className="r2-mobile-tabs"
        aria-label={locale === 'zh' ? '移动导航' : 'Mobile navigation'}
      >
        {mobile.map(([label, href], index) => {
          const Icon = [Home, BarChart3, Calculator, Newspaper][index];
          return (
            <Link key={href} href={href}>
              <Icon aria-hidden />
              <span>{label}</span>
            </Link>
          );
        })}
        <button type="button" aria-expanded={moreOpen} onClick={() => setMoreOpen(true)}>
          {moreOpen ? <ChevronUp aria-hidden /> : <Menu aria-hidden />}
          <span>{locale === 'zh' ? '更多' : 'More'}</span>
        </button>
      </nav>
      {moreOpen ? (
        <div className="r2-more-backdrop" onClick={() => setMoreOpen(false)}>
          <section
            className="r2-more-sheet"
            role="dialog"
            aria-modal="true"
            aria-label={locale === 'zh' ? '更多任务' : 'More tasks'}
            onClick={(event) => event.stopPropagation()}
          >
            <header>
              <strong>{locale === 'zh' ? '全部任务' : 'All tasks'}</strong>
              <button
                type="button"
                onClick={() => setMoreOpen(false)}
                aria-label={locale === 'zh' ? '关闭' : 'Close'}
              >
                <X aria-hidden />
              </button>
            </header>
            <nav>
              {tasks.map(([label, href]) => (
                <TaskLink
                  key={`more-${label}-${href}`}
                  label={label}
                  href={href}
                  onClick={() => setMoreOpen(false)}
                />
              ))}
              <TaskLink
                label={locale === 'zh' ? 'AgentX 场景' : 'AgentX scenario'}
                href={localePath('/infx/agentx', locale)}
                onClick={() => setMoreOpen(false)}
              />
              <TaskLink
                label={locale === 'zh' ? '关于 InferenceX' : 'About InferenceX'}
                href={localePath('/about', locale)}
                onClick={() => setMoreOpen(false)}
              />
            </nav>
          </section>
        </div>
      ) : null}
    </>
  );
}
