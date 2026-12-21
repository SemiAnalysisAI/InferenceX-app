'use client';

import { GITHUB_OWNER, GITHUB_REPO } from '@semianalysisai/inferencex-constants';
import { ArrowUpRight } from 'lucide-react';
import Link from 'next/link';

import { NEWS_ABOUT_ENDORSERS, NEWS_ABOUT_FACTS } from '@/components/news/news-about';
import { localePath, type Locale } from '@/lib/i18n/i18n';
import { AGENTX_ROUTE } from '@/lib/routing/dashboard-routes';
import { cn } from '@/lib/shared/utils';

const REPO_URL = `https://github.com/${GITHUB_OWNER}/${GITHUB_REPO}`;
const WEEKLY_DATAPOINTS = 1000;

const COPY = {
  en: {
    eyebrow: 'Open Benchmark Proof',
    title: 'The Industry Standard for Accelerator System Benchmarking',
    chips: 'accelerators tested',
    models: 'models benchmarked',
    weekly: 'weekly data points',
    endorsed:
      'Endorsed by compute capacity planning teams at OpenAI, Microsoft, Oracle, Meta, Amazon and more.',
    methodology: 'AgentX methodology',
    github: 'Open-source repo',
  },
  zh: {
    eyebrow: '开放基准背书',
    title: '加速器系统基准测试的行业标准',
    chips: '款已测加速器',
    models: '个已测模型',
    weekly: '每周新增数据点',
    endorsed: '获得 OpenAI、Microsoft、Oracle、Meta、Amazon 等公司算力容量规划团队的认可。',
    methodology: 'AgentX 测试方法',
    github: '开源仓库',
  },
} as const;

export function CompactProofMasthead({
  locale,
  className,
}: {
  locale: Locale;
  className?: string;
}) {
  const t = COPY[locale];
  const fmt = (n: number) => n.toLocaleString(locale === 'zh' ? 'zh-CN' : 'en-US');

  return (
    <section
      data-testid="uiv-compact-proof-masthead"
      className={cn(
        'relative isolate overflow-hidden rounded-xl border border-white/10 bg-[#0b1014] px-5 py-4 text-white sm:px-6 sm:py-5',
        className,
      )}
    >
      <img
        src="/brand/social/home.jpg"
        alt=""
        width={1200}
        height={630}
        className="pointer-events-none absolute inset-0 -z-10 h-full w-full object-cover object-right opacity-25"
      />
      <div className="absolute inset-0 -z-10 bg-gradient-to-r from-[#0b1014] via-[#0b1014]/95 to-[#0b1014]/65" />

      <div className="flex flex-col gap-3.5 lg:flex-row lg:items-center lg:justify-between lg:gap-6">
        <div className="flex min-w-0 flex-col gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="uiv-mono rounded bg-white/10 px-2 py-0.5 text-xs font-medium text-white/85">
              {t.eyebrow}
            </span>
            <span className="uiv-mono rounded bg-white/10 px-2 py-0.5 text-xs text-white/90">
              {fmt(NEWS_ABOUT_FACTS.chips)} {t.chips}
            </span>
            <span className="uiv-mono rounded bg-white/10 px-2 py-0.5 text-xs text-white/90">
              {fmt(NEWS_ABOUT_FACTS.models)} {t.models}
            </span>
            <span className="uiv-mono rounded bg-white/10 px-2 py-0.5 text-xs text-white/90">
              {fmt(WEEKLY_DATAPOINTS)}+ {t.weekly}
            </span>
          </div>

          <h2 className="uiv-editorial-title text-lg text-white sm:text-xl">{t.title}</h2>

          <div className="flex items-center gap-3" data-testid="news-about-endorsers">
            <ul className="flex shrink-0 -space-x-1.5" aria-hidden>
              {NEWS_ABOUT_ENDORSERS.map((company) => (
                <li
                  key={company.name}
                  className="flex size-7 items-center justify-center rounded-full bg-white p-1 ring-2 ring-[#0b1014]"
                >
                  <img src={`/logos/${company.logo}`} alt="" className="max-h-full w-auto" />
                </li>
              ))}
            </ul>
            <p className="text-xs leading-5 text-white/80 sm:text-sm">{t.endorsed}</p>
          </div>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <Link
            href={localePath(`${AGENTX_ROUTE.path}/methodology`, locale)}
            className="inline-flex h-9 items-center gap-1.5 rounded-md bg-white px-3.5 text-xs font-semibold text-[#0b1014] transition-opacity hover:opacity-90"
          >
            {t.methodology}
          </Link>
          <a
            href={REPO_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex h-9 items-center gap-1 rounded-md border border-white/20 bg-white/5 px-3 text-xs font-medium text-white transition-colors hover:bg-white/10"
          >
            {t.github}
            <ArrowUpRight className="size-3.5" aria-hidden />
          </a>
        </div>
      </div>
    </section>
  );
}
