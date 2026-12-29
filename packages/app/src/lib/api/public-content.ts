import { AUTHOR_NAME, publishedTdp, SITE_URL } from '@semianalysisai/inferencex-constants';
import { QUOTES } from '@/components/quotes/quotes-data';
import { SUPPORTER_GROUPS } from '@/components/quotes/supporter-groups';
import { getAllPosts, getPostBySlug } from '@/lib/blog/blog';
import {
  buildChipFaq,
  buildChipVsFaq,
  buildChipVsHighlights,
  getAllChipPages,
  getAllChipVsPages,
  getChipHw,
  getChipSpec,
} from '@/lib/catalog/chip-pages';
import {
  buildZhChipFaq,
  buildZhChipVsFaq,
  getZhChipTranslation,
  localizeVsHighlightValueZh,
} from '@/lib/catalog/chip-pages-zh';
import {
  basicChipProfiles,
  basicChipSummary,
  chipProfile,
  relatedChipBenchmarks,
} from '@/lib/catalog/chip-profiles';
import { getModelPageSlugs } from '@/lib/catalog/model-pages';
import { getLocalizedModelPage } from '@/lib/catalog/model-pages-zh';
import { getAllGlossaryEntries, GLOSSARY_CATEGORIES } from '@/lib/content/glossary';
import {
  compareZhGlossaryEntries,
  getAllZhGlossaryEntries,
  GLOSSARY_CATEGORY_LABELS_ZH,
} from '@/lib/content/glossary-zh';
import { glossarySearchText, matchesGlossaryEntry } from '@/lib/content/glossary-search';
import { getAllWhitepapers } from '@/lib/content/whitepapers';
import { getAllHardwarePages, getHardwarePageBySlug } from '@/lib/hardware/hardware';
import { localePath, type Locale } from '@/lib/i18n/i18n';
import { isFeatureGatedModelPath } from '@/lib/routing/model-feature-visibility';
import { chipVsMetaDescription, chipVsMetaTitle } from '@/lib/seo/chip-meta';
import { ViewsApiParamError } from '@/lib/views-api/errors';
import { publicGuides } from './public-guides';
import { SECTIONS, siteLocale, type Section } from './site-params';

export function contentParams(search: URLSearchParams) {
  const locale = siteLocale(search, ['path', 'section', 'tag', 'q', 'category', 'letter']);
  const path = search.get('path');
  const section = search.get('section');
  const tag = search.get('tag');
  const category = search.get('category');
  const letter = search.get('letter');
  const q = search.get('q')?.trim().toLocaleLowerCase() ?? null;
  if (section && !SECTIONS.some((key) => key === section)) {
    throw new ViewsApiParamError('section', 'Unknown section', SECTIONS);
  }
  if (path && (section || tag || category || letter || q)) {
    throw new ViewsApiParamError('path', 'Use path with locale only');
  }
  if (tag && section !== 'blog') throw new ViewsApiParamError('tag', 'Use tag with section=blog');
  if ((category || letter || q) && section !== 'glossary') {
    throw new ViewsApiParamError('section', 'Glossary filters require section=glossary');
  }
  if (category && !GLOSSARY_CATEGORIES.some((key) => key === category)) {
    throw new ViewsApiParamError('category', 'Unknown category', GLOSSARY_CATEGORIES);
  }
  if (letter && (locale === 'zh' || !/^[A-Z]$/u.test(letter))) {
    throw new ViewsApiParamError('letter', 'Use A-Z on the English glossary');
  }
  return { locale, section, path, tag, category, letter, q };
}

type Params = ReturnType<typeof contentParams>;

interface Entry {
  path: string;
  title: string;
  summary: string;
  date?: string;
  tags?: readonly string[];
  category?: string;
  detail: () => object | Promise<object>;
}

function chips(locale: Locale): Entry[] {
  const zh = locale === 'zh';
  return [
    ...getAllChipPages().map((chip) => {
      const translation = zh ? getZhChipTranslation(chip.slug) : undefined;
      return {
        path: `/chips/${chip.slug}`,
        title: chip.title,
        summary: translation?.summary ?? chip.summary,
        detail: () => {
          const { costh, tdp, power } = getChipHw(chip);
          return {
            ...chip,
            ...translation,
            spec: getChipSpec(chip),
            costh,
            tdp,
            power,
            faq: zh ? buildZhChipFaq(chip) : buildChipFaq(chip),
          };
        },
      };
    }),
    ...basicChipProfiles().map((profile) => ({
      path: `/chips/${profile.slug}`,
      title: profile.title,
      summary: basicChipSummary(profile, locale),
      detail: () => ({
        hwKey: profile.slug,
        vendor: profile.hw.vendor,
        arch: profile.hw.arch,
        tdp: publishedTdp(profile.hw),
        relatedBenchmarks: relatedChipBenchmarks(profile, locale),
      }),
    })),
    ...getAllChipVsPages().map((pair) => ({
      path: `/chips/${pair.slug}`,
      title: chipVsMetaTitle(pair, locale),
      summary: chipVsMetaDescription(pair, locale),
      detail: () => ({
        a: pair.a.slug,
        b: pair.b.slug,
        faq: zh ? buildZhChipVsFaq(pair) : buildChipVsFaq(pair),
        highlights: buildChipVsHighlights(pair).map((item) =>
          zh
            ? {
                ...item,
                aValue: localizeVsHighlightValueZh(item.aValue),
                bValue: localizeVsHighlightValueZh(item.bValue),
              }
            : item,
        ),
      }),
    })),
  ];
}

// Detail readers close over a published registry entry, never a user-supplied filename.
function sectionEntries(section: Section, { locale, tag, category, letter, q }: Params): Entry[] {
  const zh = locale === 'zh';
  switch (section) {
    case 'blog': {
      return getAllPosts(locale, true)
        .filter((post) => !tag || post.tags?.includes(tag))
        .map((post) => ({
          path: `/blog/${post.slug}`,
          title: post.title,
          summary: post.subtitle,
          date: post.date,
          tags: post.tags,
          detail: () => ({
            author: AUTHOR_NAME,
            readingTime: post.readingTime,
            modifiedDate: post.modifiedDate ?? null,
            publishDate: post.publishDate,
            seoDescription: post.seoDescription,
            thumbnail: post.thumbnail,
            thumbnailDark: post.thumbnailDark,
            thumbnailLight: post.thumbnailLight,
            mdx: getPostBySlug(post.slug, locale)?.raw ?? null,
          }),
        }));
    }
    case 'hardware': {
      return getAllHardwarePages(locale, true).map((page) => ({
        path: `/hardware/${page.slug}`,
        title: page.title,
        summary: page.seoDescription,
        date: page.date,
        tags: page.tags,
        detail: () => ({
          author: AUTHOR_NAME,
          readingTime: page.readingTime,
          publishDate: page.publishDate,
          lede: page.lede,
          links: page.links,
          mdx: getHardwarePageBySlug(page.slug, locale)?.raw ?? null,
        }),
      }));
    }
    case 'model': {
      return getModelPageSlugs().flatMap((slug) => {
        const path = `/model/${slug}`;
        if (isFeatureGatedModelPath(path)) return [];
        const page = getLocalizedModelPage(slug, locale);
        return page
          ? [
              {
                path,
                title: page.meta.title,
                summary: page.meta.description,
                detail: () => ({
                  developer: page.meta.developer,
                  releaseDate: page.meta.releaseDate,
                  contentLocale: page.contentLocale ?? 'en',
                  mdx: page.raw,
                }),
              },
            ]
          : [];
      });
    }
    case 'glossary': {
      const terms = zh
        ? getAllZhGlossaryEntries().toSorted(compareZhGlossaryEntries)
        : getAllGlossaryEntries().toSorted((a, b) => a.term.localeCompare(b.term));
      return terms.flatMap((term) => {
        const categoryLabel = zh ? GLOSSARY_CATEGORY_LABELS_ZH[term.category] : term.category;
        const searchText = glossarySearchText(term, categoryLabel);
        return matchesGlossaryEntry({ ...term, searchText }, q ?? '', category, letter)
          ? [
              {
                path: `/glossary/${term.slug}`,
                title: term.term,
                summary: term.plainEnglish,
                category: term.category,
                detail: () => ({ ...term, categoryLabel }),
              },
            ]
          : [];
      });
    }
    case 'chips': {
      return chips(locale);
    }
    case 'whitepaper': {
      return getAllWhitepapers().map((paper) => ({
        path: `/whitepaper/${paper.slug}`,
        title: paper[locale].title,
        summary: paper[locale].subtitle,
        date: paper.publishedDate,
        tags: paper.tags,
        detail: () => ({
          ...paper[locale],
          pdfUrl: SITE_URL + paper.pdfPath,
          dataDate: paper.dataDate,
          pageCount: paper.pageCount,
          chart: paper.chart,
          figureAssets: paper.figures,
          coverImagePath: paper.coverImagePath,
          heroImagePath: paper.heroImagePath,
          chipImagePath: paper.chipImagePath,
        }),
      }));
    }
    case 'quotes': {
      return [
        {
          path: '/quotes',
          title: zh ? '业界评价' : 'Industry testimonials',
          summary: [...new Set(QUOTES.map((item) => item.org))].join(', '),
          detail: () => ({
            quotes: QUOTES.map(({ name, org, title, titleZh, text, textZh, link, logo }) => ({
              name,
              org,
              title: zh ? (titleZh ?? title) : title,
              text: zh ? (textZh ?? text) : text,
              link,
              logo,
            })),
            supporterGroups: SUPPORTER_GROUPS.map(({ id, label, logos }) => ({
              id,
              label: label[locale],
              supporters: logos.map((item) => ({
                name: item.label,
                logo: item.logo,
                quoteOrg: item.quoteOrg ?? null,
              })),
            })),
          }),
        },
      ];
    }
    case 'guides': {
      return publicGuides(locale);
    }
  }
}

export async function publicContent(params: Params) {
  const { section, locale } = params;
  const chip =
    params.path?.startsWith('/chips/') && chipProfile(params.path.slice('/chips/'.length));
  const path = chip ? `/chips/${chip.slug}` : params.path;
  const entries = [];
  for (const key of SECTIONS) {
    if (section && key !== section) continue;
    if (path && key !== 'guides' && !path.startsWith(`/${key}/`) && path !== `/${key}`) continue;
    for (const entry of sectionEntries(key, params)) {
      if (path && entry.path !== path) continue;
      entries.push({
        section: key,
        path: entry.path,
        url: SITE_URL + localePath(entry.path, locale),
        title: entry.title,
        summary: entry.summary,
        date: entry.date ?? null,
        tags: entry.tags ?? [],
        category: entry.category ?? null,
        detail: path ? await entry.detail() : null,
      });
    }
  }
  return entries;
}
