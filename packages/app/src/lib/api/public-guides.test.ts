import { beforeEach, describe, expect, it, mock } from 'bun:test';
import { FAQ_ITEMS } from '@/components/about/faq-data';
import { FAQ_ITEMS_ZH } from '@/components/about/faq-data-zh';
import { AGENTX_OPTIMIZATION_SLUGS } from '@/lib/agentx/agentx-optimizations';
import { getLocalizedFrameworks } from '@/lib/agentx/agentx-optimizations-zh';
import { AGENTIC_DETAIL_SURFACE } from '@/lib/agentx/agentx-telemetry';
import { AGENTX_COMMANDS, AGENTX_GOLDEN_AL, AGENTX_ROUTING } from '@/lib/agentx/quickstart';
import type { Locale } from '@/lib/i18n/i18n';
import { getTutorial } from '@/lib/tutorial/tutorial-content';
import { VIDEO_QUALITY_GUIDE } from '@/lib/video/quality-guide';
import type { ReferencePsnrEvidence } from '@/lib/video/reference-psnr-evidence';
import { publicGuides } from './public-guides';

const evidence: ReferencePsnrEvidence = {
  runId: '123',
  hardware: [
    {
      hardwareKey: 'b200',
      scores: [
        { caseId: 'a', prompt: 'first', psnrDb: 12 },
        { caseId: 'b', prompt: 'second', psnrDb: 17 },
      ],
    },
    { hardwareKey: 'h100', scores: [{ caseId: null, prompt: 'first', psnrDb: 21 }] },
  ],
};
const loadEvidence = mock(() => Promise.resolve(evidence));
mock.module('@/lib/video/reference-psnr-evidence', () => ({
  loadReferencePsnrEvidence: loadEvidence,
}));

beforeEach(() => {
  loadEvidence.mockClear();
});

function guide(path: string, locale: Locale = 'en') {
  const match = publicGuides(locale).find((entry) => entry.path === path);
  if (!match) throw new Error(`Missing ${locale} guide: ${path}`);
  return match;
}

describe('public guide content', () => {
  it('lists one canonical path per public page with a localized title and summary', () => {
    const expected = [
      '/about',
      '/land-acknowledgement',
      '/infx/agentx/methodology',
      '/infx/agentx/telemetry',
      '/infx/agentx/quickstart',
      '/infx/agentx/optimizations',
      ...AGENTX_OPTIMIZATION_SLUGS.map((slug) => `/infx/agentx/optimizations/${slug}`),
      '/vgx/quality',
    ];
    for (const locale of ['en', 'zh'] as const) {
      const entries = publicGuides(locale);
      expect(entries.map(({ path }) => path).sort()).toEqual(expected.toSorted());
      for (const entry of entries) {
        expect(entry.title.length).toBeGreaterThan(0);
        expect(entry.summary.length).toBeGreaterThan(0);
        if (locale === 'zh') {
          expect(entry.title).toMatch(/[一-鿿]/u);
          expect(entry.summary).toMatch(/[一-鿿]/u);
        }
      }
    }
    expect(loadEvidence).not.toHaveBeenCalled();
  });

  it('includes the public FAQ, reproduction steps and regional acknowledgements in both locales', async () => {
    for (const locale of ['en', 'zh'] as const) {
      expect(await guide('/about', locale).detail()).toMatchObject({
        faq: locale === 'zh' ? FAQ_ITEMS_ZH : FAQ_ITEMS,
        agentx: { quickstart: { commands: AGENTX_COMMANDS }, sections: expect.any(Array) },
        reproducibility: {
          steps: expect.arrayContaining([expect.objectContaining({ title: expect.any(String) })]),
        },
      });
      expect(await guide('/land-acknowledgement', locale).detail()).toMatchObject({
        regions: ['San Jose', 'Los Angeles', 'Chicago'].map((region) =>
          expect.objectContaining({
            region,
            acknowledgement: expect.stringContaining(region),
          }),
        ),
      });
    }
  });

  it('preserves methodology sources, point charts and executable quickstart examples', async () => {
    expect(await guide('/infx/agentx/methodology').detail()).toMatchObject({
      sources: expect.arrayContaining([
        expect.objectContaining({
          target: 'dataset-full',
          href: expect.stringContaining('huggingface.co/datasets/'),
        }),
      ]),
      figureAssets: { corpus: { src: '/images/agentx-methodology/corpus-scale.png' } },
    });
    expect(await guide('/infx/agentx/telemetry', 'zh').detail()).toMatchObject({
      surface: AGENTIC_DETAIL_SURFACE,
      figureAssets: { flamegraph: { src: '/images/agentx-telemetry/flamegraph.png' } },
    });
    expect(await guide('/infx/agentx/quickstart', 'zh').detail()).toMatchObject({
      commands: AGENTX_COMMANDS,
      goldenAlCommands: AGENTX_GOLDEN_AL,
      routingCommands: AGENTX_ROUTING,
    });
  });

  it('resolves the framework index, localized project sections, figures and upstream links', async () => {
    const path = '/infx/agentx/optimizations';
    const frameworks = getLocalizedFrameworks('zh');
    expect(await guide(path, 'zh').detail()).toMatchObject({
      frameworks: frameworks.map(({ slug, summary }) =>
        expect.objectContaining({ href: `/zh${path}/${slug}`, summary }),
      ),
    });
    for (const { slug, sections } of frameworks) {
      expect(await guide(`${path}/${slug}`, 'zh').detail()).toMatchObject({
        sections: sections.map(({ heading, paragraphs }) =>
          expect.objectContaining({ heading, paragraphs }),
        ),
      });
    }
    expect(await guide(`${path}/vllm`).detail()).toMatchObject({
      sections: expect.arrayContaining([
        expect.objectContaining({
          figure: expect.objectContaining({
            src: expect.stringContaining('/images/agentx-optimizations/'),
          }),
          prs: expect.arrayContaining([
            expect.objectContaining({
              href: expect.stringContaining('github.com/vllm-project/vllm/pull/'),
            }),
          ]),
        }),
      ]),
    });
  });

  it('reads published scores only on quality detail and separates illustrative paired scores', async () => {
    const entries = publicGuides('zh');
    for (const entry of entries) if (entry.path !== '/vgx/quality') await entry.detail();
    expect(loadEvidence).not.toHaveBeenCalled();
    const { meta, raw } = getTutorial(VIDEO_QUALITY_GUIDE, 'zh');
    expect(await guide('/vgx/quality', 'zh').detail()).toMatchObject({
      updated: meta.updated,
      mdx: raw,
      referencePsnr: evidence,
      referenceStats: {
        exampleBandDb: { from: 10, to: 17 },
        rangeDb: { from: 12, to: 21 },
        spreadDb: 9,
        hardware: [
          { hardwareKey: 'b200', medianDb: 14.5, belowExampleCutoff: 1, clips: 2 },
          { hardwareKey: 'h100', medianDb: 21, belowExampleCutoff: 0, clips: 1 },
        ],
      },
      tradeoff: {
        illustrative: true,
        metrics: ['psnr', 'ssim', 'lpips'],
        defaultMetric: 'psnr',
        defaultMark: 'cache-sparse',
      },
    });
    expect(loadEvidence).toHaveBeenCalledTimes(1);
  });

  it('keeps the run identity with null hardware and stats when evidence is unavailable', async () => {
    loadEvidence.mockResolvedValueOnce({ runId: evidence.runId, hardware: null });
    expect(await guide('/vgx/quality').detail()).toMatchObject({
      referencePsnr: { runId: evidence.runId, hardware: null },
      referenceStats: null,
    });
  });
});
