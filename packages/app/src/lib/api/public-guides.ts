import { ABOUT_CONTENT } from '@/components/about/about-content';
import { FAQ_ITEMS } from '@/components/about/faq-data';
import { FAQ_ITEMS_ZH } from '@/components/about/faq-data-zh';
import { LAND_ACKNOWLEDGEMENT } from '@/components/about/land-acknowledgement';
import { PROMO_POSTER_SRC, PROMO_VIDEO_SRC } from '@/components/about/promo-assets';
import { AGENTX_FAQ, agentXFaqLinks } from '@/lib/agentx/agentx-faq';
import {
  AGENTX_METHODOLOGY,
  METHODOLOGY_FIGURES,
  METHODOLOGY_SOURCES,
} from '@/lib/agentx/agentx-methodology';
import {
  OPTIMIZATION_FIGURES,
  type OptimizationSection,
  prUrl,
} from '@/lib/agentx/agentx-optimizations';
import {
  getLocalizedFrameworks,
  getOptimizationsOverview,
} from '@/lib/agentx/agentx-optimizations-zh';
import { AGENTIC_DETAIL_SURFACE, TELEMETRY_FIGURES } from '@/lib/agentx/agentx-telemetry';
import { getTelemetryGuide } from '@/lib/agentx/agentx-telemetry-zh';
import {
  AGENTX_COMMANDS,
  AGENTX_GOLDEN_AL,
  AGENTX_GOLDEN_AL_URL,
  AGENTX_HARNESS_URL,
  AGENTX_QUICKSTART,
  AGENTX_ROUTING,
} from '@/lib/agentx/quickstart';
import { localePath, type Locale } from '@/lib/i18n/i18n';
import { POWERX_TUTORIAL } from '@/lib/powerx/tutorial';
import { AGENTX_ROUTE } from '@/lib/routing/dashboard-routes';
import { getTutorial } from '@/lib/tutorial/tutorial-content';
import { VIDEO_QUALITY_GUIDE } from '@/lib/video/quality-guide';
import {
  DEFAULT_MARK,
  DEFAULT_METRIC,
  METRICS,
  TRADEOFF_EXAMPLES,
  TRADEOFF_LABELS,
} from '@/lib/video/quality-tradeoff';

interface Guide {
  path: string;
  title: string;
  summary: string;
  detail: () => object | Promise<object>;
}

function optimizationSection(section: OptimizationSection) {
  return {
    ...section,
    figure: section.figure && { ...section.figure, ...OPTIMIZATION_FIGURES[section.figure.key] },
    prs: section.prs?.map((pr) => ({ ...pr, href: prUrl(pr) })),
  };
}

function videoQualityGuide(locale: Locale): Guide {
  const { meta, raw } = getTutorial(VIDEO_QUALITY_GUIDE, locale);
  return {
    path: VIDEO_QUALITY_GUIDE.path,
    title: meta.title,
    summary: meta.description,
    detail: async () => {
      // Only the quality detail page needs the published video read path.
      const [
        { loadReferencePsnrEvidence },
        { EXAMPLE_BAND, referencePsnrRow, referencePsnrSpread },
      ] = await Promise.all([
        import('@/lib/video/reference-psnr-evidence'),
        import('@/lib/video/reference-psnr-summary'),
      ]);
      const referencePsnr = await loadReferencePsnrEvidence();
      const { hardware } = referencePsnr;
      return {
        updated: meta.updated,
        mdx: raw,
        referencePsnr,
        referenceStats: hardware && {
          exampleBandDb: EXAMPLE_BAND,
          spreadDb: referencePsnrSpread(hardware),
          hardware: hardware.map(referencePsnrRow),
        },
        // These paired scores illustrate the planned method. They are never measurements.
        tradeoff: {
          illustrative: true,
          metrics: METRICS,
          defaultMetric: DEFAULT_METRIC,
          defaultMark: DEFAULT_MARK,
          labels: TRADEOFF_LABELS[locale],
          scoreOrder: ['median', 'worst'],
          examples: TRADEOFF_EXAMPLES,
        },
      };
    },
  };
}

function powerXTutorialGuide(locale: Locale): Guide {
  const { meta, raw } = getTutorial(POWERX_TUTORIAL, locale);
  return {
    path: POWERX_TUTORIAL.path,
    title: meta.title,
    summary: meta.description,
    detail: () => ({ updated: meta.updated, mdx: raw }),
  };
}

/** Paths stay canonical across locales. Only return guides published without a feature gate. */
export function publicGuides(locale: Locale): Guide[] {
  const about = ABOUT_CONTENT[locale];
  const land = LAND_ACKNOWLEDGEMENT[locale];
  const methodology = AGENTX_METHODOLOGY[locale];
  const telemetry = getTelemetryGuide(locale);
  const quickstart = AGENTX_QUICKSTART[locale];
  const overview = getOptimizationsOverview(locale);
  const frameworks = getLocalizedFrameworks(locale);
  const optimizationsPath = `${AGENTX_ROUTE.path}/optimizations`;
  const quickstartPath = `${AGENTX_ROUTE.path}/quickstart`;
  return [
    {
      path: '/about',
      title: about.title,
      summary: about.summary,
      detail: () => ({
        ...about,
        description: `InferenceX™${about.description}`,
        video: { src: PROMO_VIDEO_SRC, poster: PROMO_POSTER_SRC },
        faq: locale === 'zh' ? FAQ_ITEMS_ZH : FAQ_ITEMS,
        agentx: {
          ...AGENTX_FAQ[locale],
          links: agentXFaqLinks(locale),
          quickstart: { href: localePath(quickstartPath, locale), commands: AGENTX_COMMANDS },
        },
      }),
    },
    {
      path: '/land-acknowledgement',
      title: land.title,
      summary: land.summary,
      detail: () => land,
    },
    {
      path: `${AGENTX_ROUTE.path}/methodology`,
      title: methodology.title,
      summary: methodology.lead,
      detail: () => ({
        ...methodology,
        figureAssets: METHODOLOGY_FIGURES,
        sources: methodology.sources.map((source) => ({
          ...source,
          href: METHODOLOGY_SOURCES[source.target],
        })),
      }),
    },
    {
      path: `${AGENTX_ROUTE.path}/telemetry`,
      title: telemetry.title,
      summary: telemetry.lead,
      detail: () => ({
        ...telemetry,
        surface: AGENTIC_DETAIL_SURFACE,
        figureAssets: TELEMETRY_FIGURES,
      }),
    },
    {
      path: quickstartPath,
      title: quickstart.title,
      summary: quickstart.description,
      detail: () => ({
        ...quickstart,
        commands: AGENTX_COMMANDS,
        routingCommands: AGENTX_ROUTING,
        goldenAlCommands: AGENTX_GOLDEN_AL,
        goldenAlUrl: AGENTX_GOLDEN_AL_URL,
        repositoryUrl: AGENTX_HARNESS_URL,
      }),
    },
    {
      path: optimizationsPath,
      title: overview.title,
      summary: overview.lead,
      detail: () => ({
        ...overview,
        sections: overview.sections.map(optimizationSection),
        frameworks: frameworks.map(({ slug, name, layer, summary }) => ({
          slug,
          name,
          layer,
          summary,
          href: localePath(`${optimizationsPath}/${slug}`, locale),
        })),
      }),
    },
    ...frameworks.map((framework) => ({
      path: `${optimizationsPath}/${framework.slug}`,
      title:
        locale === 'zh'
          ? `${framework.name} 智能体负载优化`
          : `${framework.name} Agentic Optimizations`,
      summary: framework.summary,
      detail: () => ({
        ...framework,
        layerLabel: overview.layerLabels[framework.layer],
        sections: framework.sections.map(optimizationSection),
      }),
    })),
    powerXTutorialGuide(locale),
    videoQualityGuide(locale),
  ];
}
