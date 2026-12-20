import {
  GITHUB_OWNER,
  GITHUB_REPO,
  GPU_KEYS,
  GPU_VENDORS,
} from '@semianalysisai/inferencex-constants';
import { ArrowUpRight, FileCode2, MousePointerClick, Server } from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';

import { GENERATED_FAQ_DATA } from '@/components/about/faq-shared';
import { logoSize } from '@/components/quotes/logo-metrics';
import { QUOTES, type Quote } from '@/components/quotes/quotes-data';
import { SUPPORTER_GROUPS } from '@/components/quotes/supporter-groups';
import { SupporterLogoImage } from '@/components/quotes/supporter-logo-image';
import { buttonVariants } from '@/components/ui/button';
import {
  ARTICLE_H2_CLASS,
  READING_LINK_CLASS,
  READING_TEXT_CLASS,
} from '@/components/ui/reading-layout';
import { localePath, type Locale } from '@/lib/i18n/i18n';
import { type NewsEntry } from '@/lib/news/news';
import { newsFacets } from '@/lib/news/news-facets';
import { AGENTX_ROUTE } from '@/lib/routing/dashboard-routes';
import { cn } from '@/lib/shared/utils';
import { NewsAboutStars } from './news-about-stars';
import { NEWS_ABOUT_VARIANT, type NewsAboutVariant } from './news-about-variant';

const REPO_URL = `https://github.com/${GITHUB_OWNER}/${GITHUB_REPO}`;
const ACTIONS_URL = `${REPO_URL}/actions`;
/** The landing page states the same weekly floor. */
const WEEKLY_DATAPOINTS = 1000;

/** Every count comes from the registries the dashboard and supporters page already render. */
export const NEWS_ABOUT_FACTS = {
  chips: GPU_KEYS.size,
  vendors: new Set([...GPU_KEYS].map((key) => GPU_VENDORS[key])).size,
  models: GENERATED_FAQ_DATA.modelNames.length,
  endorsements: QUOTES.length,
  organizations: new Set(QUOTES.map((quote) => quote.org)).size,
};

/** One named leader per chip vendor, by the vendor key `newsFacets` returns. */
const VENDOR_QUOTE_AUTHOR: Record<string, string> = {
  NVIDIA: 'Jensen Huang',
  AMD: 'Dr. Lisa Su',
  AWS: 'Nafea Bshara',
  Google: 'Bill Jia',
};
const DEFAULT_QUOTE_AUTHOR = 'Bill Jia';
const LEADERS = ['Jensen Huang', 'Dr. Lisa Su', 'Bill Jia', 'Nafea Bshara'];

function quoteBy(name: string): Quote {
  const quote = QUOTES.find((item) => item.name === name);
  if (!quote) throw new Error(`No supporter quote from ${name}`);
  return quote;
}

/** The quote from the vendor whose chip the entry covers, or a neutral default. */
export function newsAboutQuote(entry: NewsEntry): Quote {
  const { vendors } = newsFacets(entry);
  const author = vendors.length === 1 ? VENDOR_QUOTE_AUTHOR[vendors[0]] : undefined;
  return quoteBy(author ?? DEFAULT_QUOTE_AUTHOR);
}

const WALL_GROUPS = ['ai-accelerators', 'us-frontier-labs', 'chinese-frontier-labs'];

const fmt = (value: number, locale: Locale) =>
  value.toLocaleString(locale === 'zh' ? 'zh-CN' : 'en-US');

const copy = {
  en: {
    method: 'How we test',
    methodology: 'AgentX methodology',
    github: 'Benchmark code on GitHub',
    runs: 'Public benchmark runs',
    supporters: 'All endorsements',
    intro:
      'InferenceX is an open-source benchmark from SemiAnalysis. It compares the speed and cost of running AI models on different chips.',
    stats: {
      title: 'InferenceX in numbers',
      chips: 'accelerators tested',
      vendors: 'chip makers',
      models: 'models benchmarked',
      weekly: 'new data points each week',
      endorsements: 'public endorsements',
      stars: 'GitHub stars',
      body: 'We run the same workload on different systems and record how response time and throughput change as more requests arrive.',
    },
    quote: {
      title: (org: string) => `What ${org} says about InferenceX`,
      body: 'Each point in the chart above links to the public GitHub Actions run that produced it, so anyone can check the result.',
    },
    wall: {
      title: 'Endorsed by the teams that build and run these chips',
      body: (orgs: number, endorsements: number) =>
        `${endorsements} public endorsements from ${orgs} organizations, including chip makers, frontier labs and clouds.`,
    },
    steps: {
      title: 'How this result was made',
      items: [
        {
          title: 'Recipe in the open',
          body: 'Each model, engine, precision and parallelism setting is a shell script in the public repo.',
        },
        {
          title: 'Run on the real hardware',
          body: 'The benchmark runs on the target system in a public GitHub Actions run, with logs you can watch live.',
        },
        {
          title: 'Every point links to its run',
          body: 'Click any point on the chart to open the run, its logs and its artifacts.',
        },
      ],
    },
    read: {
      title: 'How to read this chart',
      items: [
        'Each curve is one system: a chip running one engine and one configuration.',
        'Points along a curve are runs at higher request loads.',
        'Up and to the right is better: more tokens per chip at a faster speed per user.',
        'A curve that moves up between dates means a software update made the same chip faster.',
      ],
      caption: 'Example from the AgentX methodology: B200 running MiniMax M3.',
    },
    hero: {
      title: 'The open benchmark for AI chips',
      leaders:
        'Endorsed by Jensen Huang (NVIDIA), Lisa Su (AMD), Bill Jia (Google) and Nafea Bshara (Amazon).',
    },
  },
  zh: {
    method: '测试方法',
    methodology: 'AgentX 测试方法',
    github: '在 GitHub 上查看基准测试代码',
    runs: '公开的基准测试运行',
    supporters: '全部支持者评价',
    intro:
      'InferenceX 是 SemiAnalysis 开源的推理基准测试平台，用于比较不同芯片运行 AI 模型的速度和成本。',
    stats: {
      title: 'InferenceX 数据一览',
      chips: '款已测加速器',
      vendors: '家芯片厂商',
      models: '个已测模型',
      weekly: '每周新增数据点',
      endorsements: '条公开评价',
      stars: 'GitHub 星标',
      body: '我们在不同系统上运行相同的工作负载，逐步增加并发请求数，记录响应时间和吞吐量的变化。',
    },
    quote: {
      title: (org: string) => `${org} 如何评价 InferenceX`,
      body: '上图中的每个数据点都链接到生成它的公开 GitHub Actions 运行记录，任何人都可以核对结果。',
    },
    wall: {
      title: '芯片的设计者和使用者都在支持 InferenceX',
      body: (orgs: number, endorsements: number) =>
        `来自 ${orgs} 家机构的 ${endorsements} 条公开评价，包括芯片厂商、前沿实验室和云平台。`,
    },
    steps: {
      title: '这个结果是怎样得出的',
      items: [
        {
          title: '测试配置全部公开',
          body: '每个模型、推理引擎、精度和并行配置都以 shell 脚本形式保存在公开仓库中。',
        },
        {
          title: '在真实硬件上运行',
          body: '基准测试在目标系统上通过公开的 GitHub Actions 运行，日志可实时查看。',
        },
        {
          title: '每个数据点都可追溯',
          body: '点击图表中的任意数据点，即可打开对应的运行记录、日志和产物。',
        },
      ],
    },
    read: {
      title: '如何阅读这张图',
      items: [
        '每条曲线代表一个系统：一款芯片搭配一种推理引擎和一套配置。',
        '曲线上的各个点对应逐步提高的请求负载。',
        '越靠右上越好：单芯片吞吐量更高，单用户速度也更快。',
        '如果同一芯片的曲线在不同日期间上移，说明软件更新让它变快了。',
      ],
      caption: '示例来自 AgentX 测试方法：B200 运行 MiniMax M3。',
    },
    hero: {
      title: '面向 AI 芯片的开源基准测试',
      leaders:
        'Jensen Huang（NVIDIA）、Lisa Su（AMD）、Bill Jia（Google）和 Nafea Bshara（Amazon）都公开支持 InferenceX。',
    },
  },
};

type Copy = (typeof copy)['en'] | (typeof copy)['zh'];

function Links({ locale, t, extra }: { locale: Locale; t: Copy; extra?: 'runs' | 'supporters' }) {
  return (
    <div className="flex flex-wrap gap-x-5 gap-y-2">
      <Link
        href={localePath(`${AGENTX_ROUTE.path}/methodology`, locale)}
        data-news-event="news_methodology_clicked"
        className={READING_LINK_CLASS}
      >
        {t.methodology}
      </Link>
      <a href={REPO_URL} className={READING_LINK_CLASS}>
        {t.github}
      </a>
      {extra === 'runs' && (
        <a href={ACTIONS_URL} className={READING_LINK_CLASS}>
          {t.runs}
        </a>
      )}
      {extra === 'supporters' && (
        <Link href={localePath('/quotes', locale)} className={READING_LINK_CLASS}>
          {t.supporters}
        </Link>
      )}
    </div>
  );
}

function Stat({ value, label }: { value: ReactNode; label: string }) {
  return (
    <div className="flex flex-col gap-0.5 rounded-lg border border-border bg-card px-3 py-2.5">
      <span className="text-2xl font-semibold tabular-nums text-foreground">{value}</span>
      <span className="text-sm text-muted-foreground">{label}</span>
    </div>
  );
}

function StatsVariant({ locale, t }: { locale: Locale; t: Copy }) {
  const f = NEWS_ABOUT_FACTS;
  return (
    <>
      <h2 className={ARTICLE_H2_CLASS}>{t.stats.title}</h2>
      <p className={READING_TEXT_CLASS}>{t.intro}</p>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3" data-testid="news-about-stats">
        <Stat value={fmt(f.chips, locale)} label={t.stats.chips} />
        <Stat value={fmt(f.vendors, locale)} label={t.stats.vendors} />
        <Stat value={fmt(f.models, locale)} label={t.stats.models} />
        <Stat value={`${fmt(WEEKLY_DATAPOINTS, locale)}+`} label={t.stats.weekly} />
        <Stat value={fmt(f.endorsements, locale)} label={t.stats.endorsements} />
        <Stat value={<NewsAboutStars locale={locale} />} label={t.stats.stars} />
      </div>
      <p className={READING_TEXT_CLASS}>{t.stats.body}</p>
      <Links locale={locale} t={t} />
    </>
  );
}

function QuoteBlock({ quote, locale }: { quote: Quote; locale: Locale }) {
  const zh = locale === 'zh';
  const size = quote.logo ? logoSize(quote.logo) : null;
  return (
    <figure
      className="flex flex-col gap-3 rounded-lg border-l-4 border-brand bg-card px-4 py-4 sm:px-5"
      data-testid="news-about-quote"
    >
      <blockquote className="text-base leading-reading text-foreground italic">
        “{(zh && quote.textZh) || quote.text}”
      </blockquote>
      <figcaption className="flex items-center gap-3 text-sm">
        {quote.logo && size && (
          <SupporterLogoImage
            logo={quote.logo}
            alt=""
            width={size.width}
            height={size.height}
            className="h-6 w-auto"
            darkClassName={size.invertInDark ? 'dark:invert dark:hue-rotate-180' : undefined}
          />
        )}
        <span>
          <span className="font-semibold text-foreground">{quote.name}</span>
          <span className="text-muted-foreground">, {(zh && quote.titleZh) || quote.title}</span>
        </span>
      </figcaption>
    </figure>
  );
}

function QuoteVariant({ entry, locale, t }: { entry: NewsEntry; locale: Locale; t: Copy }) {
  const quote = newsAboutQuote(entry);
  return (
    <>
      <h2 className={ARTICLE_H2_CLASS}>{t.quote.title(quote.org)}</h2>
      <QuoteBlock quote={quote} locale={locale} />
      <p className={READING_TEXT_CLASS}>{t.intro}</p>
      <p className={READING_TEXT_CLASS}>{t.quote.body}</p>
      <Links locale={locale} t={t} extra="supporters" />
    </>
  );
}

function WallVariant({ locale, t }: { locale: Locale; t: Copy }) {
  const seen = new Set<string>();
  const logos = SUPPORTER_GROUPS.filter((group) => WALL_GROUPS.includes(group.id))
    .flatMap((group) => group.logos)
    .filter((item) => !seen.has(item.logo) && seen.add(item.logo));
  return (
    <>
      <h2 className={ARTICLE_H2_CLASS}>{t.wall.title}</h2>
      <p className={READING_TEXT_CLASS}>
        {t.wall.body(NEWS_ABOUT_FACTS.organizations, NEWS_ABOUT_FACTS.endorsements)}
      </p>
      <ul
        className="grid grid-cols-3 items-center gap-x-4 gap-y-5 rounded-lg border border-border bg-card px-4 py-5 sm:grid-cols-6"
        data-testid="news-about-wall"
      >
        {logos.map((item) => {
          const size = logoSize(item.logo);
          return (
            <li key={item.label} className="flex h-8 items-center justify-center">
              <SupporterLogoImage
                logo={item.logo}
                alt={item.label}
                width={size.width}
                height={size.height}
                style={{ height: Math.min(size.height, 32) }}
                className="w-auto max-w-full object-contain"
                darkClassName={size.invertInDark ? 'dark:invert dark:hue-rotate-180' : undefined}
              />
            </li>
          );
        })}
      </ul>
      <p className={READING_TEXT_CLASS}>{t.intro}</p>
      <Links locale={locale} t={t} extra="supporters" />
    </>
  );
}

const STEP_ICONS = [FileCode2, Server, MousePointerClick];

function StepsVariant({ locale, t }: { locale: Locale; t: Copy }) {
  return (
    <>
      <h2 className={ARTICLE_H2_CLASS}>{t.steps.title}</h2>
      <div className="grid gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] lg:items-center">
        <ol className="flex flex-col gap-3" data-testid="news-about-steps">
          {t.steps.items.map((step, index) => {
            const Icon = STEP_ICONS[index];
            return (
              <li
                key={step.title}
                className="flex gap-3 rounded-lg border border-border bg-card p-3"
              >
                <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-brand/10 text-brand">
                  <Icon className="size-5" aria-hidden />
                </span>
                <span className="flex flex-col gap-0.5">
                  <span className="font-semibold text-foreground">
                    {index + 1}. {step.title}
                  </span>
                  <span className="text-sm leading-6 text-muted-foreground">{step.body}</span>
                </span>
              </li>
            );
          })}
        </ol>
        <img
          src="/brand/social/inference.jpg"
          alt=""
          width={1200}
          height={630}
          className="aspect-[16/9] w-full rounded-lg object-cover object-right lg:aspect-[4/3]"
        />
      </div>
      <p className={READING_TEXT_CLASS}>{t.intro}</p>
      <Links locale={locale} t={t} extra="runs" />
    </>
  );
}

function ReadVariant({ locale, t }: { locale: Locale; t: Copy }) {
  return (
    <>
      <h2 className={ARTICLE_H2_CLASS}>{t.read.title}</h2>
      <div className="grid gap-4 lg:grid-cols-2 lg:items-start">
        <ul className="flex list-disc flex-col gap-2 pl-5" data-testid="news-about-read">
          {t.read.items.map((item) => (
            <li key={item} className={READING_TEXT_CLASS}>
              {item}
            </li>
          ))}
        </ul>
        <figure className="flex flex-col gap-1.5">
          <img
            src="/images/agentx-methodology/pareto-b200-minimax-m3.png"
            alt=""
            width={2048}
            height={1167}
            className="w-full rounded-lg border border-border bg-white"
          />
          <figcaption className="text-xs text-muted-foreground">{t.read.caption}</figcaption>
        </figure>
      </div>
      <p className={READING_TEXT_CLASS}>{t.intro}</p>
      <Links locale={locale} t={t} />
    </>
  );
}

function HeroVariant({ locale, t }: { locale: Locale; t: Copy }) {
  const f = NEWS_ABOUT_FACTS;
  const leaders = LEADERS.map(quoteBy);
  return (
    <div
      className="relative isolate overflow-hidden rounded-xl bg-[#0b1014] text-white"
      data-testid="news-about-hero"
    >
      <img
        src="/brand/social/home.jpg"
        alt=""
        width={1200}
        height={630}
        className="absolute inset-0 -z-10 h-full w-full object-cover object-right opacity-60 sm:opacity-100"
      />
      <div className="flex flex-col gap-4 bg-gradient-to-r from-[#0b1014] via-[#0b1014]/90 to-transparent p-5 sm:max-w-[70%] sm:p-7">
        <h2 className="text-2xl font-semibold text-balance">{t.hero.title}</h2>
        <p className="text-base leading-7 text-white/85">{t.intro}</p>
        <dl className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
          {[
            [fmt(f.chips, locale), t.stats.chips],
            [fmt(f.models, locale), t.stats.models],
            [`${fmt(WEEKLY_DATAPOINTS, locale)}+`, t.stats.weekly],
          ].map(([value, label]) => (
            <div key={label} className="flex items-baseline gap-1.5">
              <dt className="text-xl font-semibold tabular-nums">{value}</dt>
              <dd className="text-white/75">{label}</dd>
            </div>
          ))}
        </dl>
        <div className="flex items-center gap-3">
          <span className="flex -space-x-1.5" aria-hidden>
            {leaders.map((quote) => (
              <span
                key={quote.name}
                className="flex size-8 items-center justify-center rounded-full bg-white p-1.5 ring-2 ring-[#0b1014]"
              >
                {quote.logo && (
                  <img src={`/logos/${quote.logo}`} alt="" className="max-h-full w-auto" />
                )}
              </span>
            ))}
          </span>
          <p className="text-sm leading-6 text-white/85">{t.hero.leaders}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link
            href={localePath(`${AGENTX_ROUTE.path}/methodology`, locale)}
            data-news-event="news_methodology_clicked"
            className={cn(buttonVariants({ variant: 'brand', size: 'sm' }))}
          >
            {t.methodology}
          </Link>
          <a
            href={REPO_URL}
            className={cn(
              buttonVariants({ variant: 'outline', size: 'sm' }),
              'border-white/30 bg-transparent text-white hover:bg-white/10 hover:text-white',
            )}
          >
            GitHub <NewsAboutStars locale={locale} />
            <ArrowUpRight aria-hidden />
          </a>
        </div>
      </div>
    </div>
  );
}

/** The block under each news chart that explains InferenceX and why its numbers can be trusted. */
export function NewsAbout({
  entry,
  locale,
  variant = NEWS_ABOUT_VARIANT,
}: {
  entry: NewsEntry;
  locale: Locale;
  variant?: NewsAboutVariant;
}) {
  const t = copy[locale];
  return (
    <section className="space-y-4 sm:pt-2" data-testid="news-about" data-variant={variant}>
      {variant === 'current' && (
        <>
          <h2 className={ARTICLE_H2_CLASS}>{t.method}</h2>
          <p className={READING_TEXT_CLASS}>{t.intro}</p>
          <p className={READING_TEXT_CLASS}>{t.stats.body}</p>
          <Links locale={locale} t={t} />
        </>
      )}
      {variant === 'stats' && <StatsVariant locale={locale} t={t} />}
      {variant === 'quote' && <QuoteVariant entry={entry} locale={locale} t={t} />}
      {variant === 'wall' && <WallVariant locale={locale} t={t} />}
      {variant === 'steps' && <StepsVariant locale={locale} t={t} />}
      {variant === 'read' && <ReadVariant locale={locale} t={t} />}
      {variant === 'hero' && <HeroVariant locale={locale} t={t} />}
    </section>
  );
}
