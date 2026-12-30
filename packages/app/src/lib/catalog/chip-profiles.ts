import { HW_REGISTRY, publishedTdp } from '@semianalysisai/inferencex-constants';

import { type Locale, localePath } from '@/lib/i18n/i18n';
import { getAllNews } from '@/lib/news/news';
import { newsSystems } from '@/lib/news/news-facets';
import { nameKey } from '@/lib/routing/name-key';

import { getAllChipPages, getAllChipRouteSlugs } from './chip-pages';

/** Keep registry keys shareable without adding partial specs to guides, runs or the sitemap. */
export function chipRouteParams() {
  const slugs = new Set([...getAllChipRouteSlugs(), ...Object.keys(HW_REGISTRY)]);
  return Array.from(slugs, (slug) => ({ slug }));
}

const microbenchmarks = new Map([
  ['trn3', { path: '/ubx/trainium3/hbm-bandwidth', en: 'HBM bandwidth', zh: 'HBM 带宽' }],
  [
    'ascend950pr',
    {
      path: '/ubx/huawei/core-memory-profile',
      en: 'Cube/Vector memory access',
      zh: 'Cube 与 Vector 核访存特征',
    },
  ],
]);

const chipGuide = (key: string) => getAllChipPages().find((entry) => entry.hwKey === key);

const CHIP_KEY_BY_NAME: ReadonlyMap<string, string> = new Map(
  Object.entries(HW_REGISTRY).flatMap(([key, hw]) => {
    const guide = chipGuide(key);
    const names = [key, hw.label, `${hw.vendor} ${hw.label}`];
    if (guide) names.push(guide.slug, guide.title, guide.specName);
    return names.map((name) => [nameKey(name), key] as const);
  }),
);

/** Resolves a chip's slug, registry key and other spellings of its name. */
export function chipProfile(slug: string) {
  const key = CHIP_KEY_BY_NAME.get(nameKey(slug));
  if (!key) return null;
  const guide = chipGuide(key);
  const hw = HW_REGISTRY[key];
  const name = hw.label.startsWith(hw.vendor) ? hw.label : `${hw.vendor} ${hw.label}`;
  return {
    slug: guide?.slug ?? key,
    title: guide?.title ?? name,
    hw,
    guide,
    microbenchmark: microbenchmarks.get(key),
  };
}

export type ChipProfile = NonNullable<ReturnType<typeof chipProfile>>;

export function basicChipSummary({ hw, title, microbenchmark }: ChipProfile, locale: Locale) {
  const arch = locale === 'zh' ? `${hw.arch} 架构` : `${hw.arch} architecture`;
  // An assumed power figure is not a chip rating, so it is not stated as the TDP.
  const rated = publishedTdp(hw);
  if (rated === null) return microbenchmark ? `uBenchX · ${microbenchmark[locale]}` : arch;
  const watts = rated.toLocaleString('en-US');
  const tdp = locale === 'zh' ? `单芯片 TDP ${watts} W` : `${watts} W TDP per chip`;
  return title.includes(hw.arch) ? tdp : `${arch} · ${tdp}`;
}

export function basicChipProfiles() {
  return Object.keys(HW_REGISTRY)
    .map(chipProfile)
    .filter((profile): profile is ChipProfile => profile !== null && !profile.guide);
}

export function relatedChipBenchmarks(
  { slug, guide, microbenchmark }: ChipProfile,
  locale: Locale,
  entries = getAllNews(),
) {
  const hwKey = guide?.hwKey ?? slug;
  const onChip = (system: string) => system.startsWith(`${hwKey}_`);
  const news = entries
    .filter(
      (entry) =>
        entry.accelerator === hwKey ||
        newsSystems(entry).some(onChip) ||
        entry.snapshot?.pinned?.some(onChip),
    )
    .slice(0, 4)
    .map((entry) => ({
      href: localePath(`/news/${entry.id}`, locale),
      title: entry[locale].title,
      date: entry.date,
    }));
  if (!microbenchmark) return news;
  return [
    {
      href: localePath(microbenchmark.path, locale),
      title: `uBenchX · ${microbenchmark[locale]}`,
      date: null,
    },
    ...news,
  ];
}
