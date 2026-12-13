import { getAllPosts } from '@/lib/blog/blog';
import { getAllHardwarePages, hardwarePagePath } from '@/lib/hardware/hardware';
import { getAllChipPages, getAllChipVsPages } from '@/lib/catalog/chip-pages';
import { getAllRankingPageEntries, rankingPageHeading } from '@/lib/live-seo/rankings';
import { inferenceModelMeta } from '@/lib/routing/inference-model-meta';
import { PUBLIC_INFERENCE_MODEL_SLUGS } from '@/lib/routing/inference-model-slug';
import { getAllWhitepapers } from '@/lib/content/whitepapers';
import { AUTHOR_NAME, SITE_NAME, SITE_URL } from '@semianalysisai/inferencex-constants';
import { AGENTX_ROUTE, getDashboardRoute } from '@/lib/routing/dashboard-routes';
import { POWERX_TUTORIAL } from '@/lib/powerx/tutorial';
import { TAB_META } from '@/lib/routing/tab-meta';
import { getTutorial } from '@/lib/tutorial/tutorial-content';

// oxlint-disable-next-line require-await
export async function GET() {
  const posts = getAllPosts();

  const lines = [
    `# ${SITE_NAME} by ${AUTHOR_NAME}`,
    '',
    `> ${SITE_NAME} is an open-source agentic inference benchmark dashboard. It compares the AgentX long-context, multi-turn coding scenario with fixed-sequence serving across NVIDIA, AMD, and other accelerators using public runs.`,
    '',
    `## Links`,
    '',
    `- [Dashboard](${SITE_URL})`,
    `- [AgentX](${SITE_URL}${AGENTX_ROUTE.path})`,
    `- [Benchmark Your Own Chips with AgentX](${SITE_URL}${AGENTX_ROUTE.path}/quickstart): agentx-harness 1.0.14 installation, public trace replay, optional session-routing headers, and golden speculative-decoding acceptance lengths`,
    `- [AgentX Methodology](${SITE_URL}${AGENTX_ROUTE.path}/methodology)`,
    `- [PowerX](${SITE_URL}${getDashboardRoute('powerx').path}): ${TAB_META.powerx.description}`,
    `- [${POWERX_TUTORIAL.seoPrefix.en}](${SITE_URL}${POWERX_TUTORIAL.path}): ${getTutorial(POWERX_TUTORIAL, 'en').meta.description}`,
    `- [Articles](${SITE_URL}/blog)`,
    `- [News](${SITE_URL}/news): important dashboard updates`,
    `- [Hardware Results](${SITE_URL}/hardware)`,
    `- [Whitepapers](${SITE_URL}/whitepaper)`,
    `- [API Reference](${SITE_URL}/api)`,
    `- [Public page to API directory](${SITE_URL}/api/v1/site): start here to find the GET endpoints for each page`,
    `- [Published content](${SITE_URL}/api/v1/content): pass an entry's path for details; add locale=zh for Chinese`,
    `- [News JSON](${SITE_URL}/api/v1/news): dated announcements, links and dashboard comparisons`,
    `- [Measured model and GPU pairs](${SITE_URL}/api/v1/run-pages): pass a slug for the result table`,
    `- [OpenAPI 3.1 Specification](${SITE_URL}/api/openapi.json)`,
    `- [RSS Feed](${SITE_URL}/feed.xml)`,
    `- [News RSS Feed](${SITE_URL}/news/feed.xml)`,
    `- [Full content for LLMs](${SITE_URL}/llms-full.txt)`,
    `- [GitHub](https://github.com/SemiAnalysisAI/InferenceX)`,
    '',
    `## Model Benchmark Pages`,
    '',
    ...PUBLIC_INFERENCE_MODEL_SLUGS.map(
      (entry) =>
        `- [${inferenceModelMeta(entry).title}](${SITE_URL}${getDashboardRoute('inference').path}/${entry.slug}): ${entry.label}`,
    ),
    '',
    `## Chip Pages`,
    '',
    ...getAllChipPages().map(
      (chip) => `- [${chip.title}](${SITE_URL}/chips/${chip.slug}): specs, pricing and benchmarks`,
    ),
    ...getAllChipVsPages().map(
      (page) =>
        `- [${page.a.label} vs ${page.b.label}](${SITE_URL}/chips/${page.slug}): head-to-head comparison`,
    ),
    '',
    `## GPU Rankings`,
    '',
    `- [GPU Rankings for LLM Inference](${SITE_URL}/rankings): live fastest and cheapest GPU leaderboards per model`,
    ...getAllRankingPageEntries().map(
      (entry) =>
        `- [${rankingPageHeading(entry)}](${SITE_URL}/rankings/${entry.slug}): live benchmark ranking`,
    ),
    '',
    `## Model on GPU Results`,
    '',
    `- [Run Any Model on Any GPU](${SITE_URL}/run): measured throughput and cost for every benchmarked model and GPU pairing`,
    '',
    `## Articles`,
    '',
    ...posts.map((post) => `- [${post.title}](${SITE_URL}/blog/${post.slug}): ${post.subtitle}`),
    '',
    `## Hardware Results`,
    '',
    ...getAllHardwarePages().map(
      (page) =>
        `- [${page.title}](${SITE_URL}${hardwarePagePath(page.slug)}): ${page.seoDescription}`,
    ),
    '',
    `## Whitepapers`,
    '',
    ...getAllWhitepapers().map(
      (paper) =>
        `- [${paper.en.title}](${SITE_URL}/whitepaper/${paper.slug}): ${paper.en.subtitle} (PDF: ${SITE_URL}${paper.pdfPath})`,
    ),
  ];

  return new Response(lines.join('\n'), {
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'Cache-Control': 'public, max-age=3600, s-maxage=3600',
    },
  });
}
