import { HW_REGISTRY } from '@semianalysisai/inferencex-constants';

import { type Locale, localePath } from '@/lib/i18n/i18n';
import { getAllNews } from '@/lib/news/news';
import { newsSystems } from '@/lib/news/news-facets';

import { getChipPage, getAllChipPages, getAllChipRouteSlugs } from './chip-pages';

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

export function chipProfile(slug: string) {
  const guide = getChipPage(slug) ?? getAllChipPages().find((entry) => entry.hwKey === slug);
  const key = guide?.hwKey ?? slug;
  if (!Object.hasOwn(HW_REGISTRY, key)) return null;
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

export function basicChipProfiles() {
  return Object.keys(HW_REGISTRY)
    .map(chipProfile)
    .filter((profile): profile is ChipProfile => profile !== null && !profile.guide);
}

export function relatedChipBenchmarks({ slug, microbenchmark }: ChipProfile, locale: Locale) {
  const news = getAllNews()
    .filter(
      (entry) =>
        entry.accelerator === slug || newsSystems(entry).some((key) => key.startsWith(`${slug}_`)),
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
