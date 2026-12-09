import { globSync, readFileSync } from 'node:fs';
import path from 'node:path';

import { describe, expect, it } from 'bun:test';

import { POWERX_TUTORIAL_WIDGETS } from '@/components/powerx/widgets';
import { videoQualityGuideWidgets } from '@/components/video-benchmark/quality-guide';
import { POWERX_TUTORIAL } from '@/lib/powerx/tutorial';
import { getDashboardRoute } from '@/lib/routing/dashboard-routes';
import { VIDEO_QUALITY_GUIDE } from '@/lib/video/quality-guide';

import { getTutorial, type TutorialGuide, tutorialMetadata } from './tutorial-content';

/** Each guide with the widget map its pages pass to `createTutorialComponents`. */
const GUIDES: readonly [TutorialGuide, readonly string[]][] = [
  [POWERX_TUTORIAL, Object.keys(POWERX_TUTORIAL_WIDGETS)],
  [VIDEO_QUALITY_GUIDE, Object.keys(videoQualityGuideWidgets({ runId: '', hardware: null }))],
];
const LOCALES = ['en', 'zh'] as const;

/** The `name` of every `<Widget>` tag, or `''` for a tag without one. */
const widgetNames = (raw: string) =>
  [...raw.matchAll(/<Widget\b(?<attrs>[^>]*)>/gu)].map(
    (tag) =>
      /\bname=(?<quote>["'])(?<name>.*?)\k<quote>/u.exec(tag.groups?.attrs ?? '')?.groups?.name ??
      '',
  );

describe('tutorial guides', () => {
  // `<Widget name>` looks its key up in the page's widget map, so an unknown name fails the render.
  it('mount only registered widgets, in the same order in both locales', () => {
    const contentDir = path.join(process.cwd(), 'content');
    const widgetFiles = globSync('**/*.mdx', { cwd: contentDir }).filter((file) =>
      readFileSync(path.join(contentDir, file), 'utf8').includes('<Widget'),
    );
    const guideFiles = GUIDES.flatMap(([guide]) =>
      ['', 'zh/'].map((zh) => `${guide.contentDir}/${zh}${guide.slug}.mdx`),
    );
    expect(guideFiles).toEqual(expect.arrayContaining(widgetFiles));
    for (const [guide, registered] of GUIDES) {
      const en = widgetNames(getTutorial(guide, 'en').raw);
      for (const name of en) expect(registered).toContain(name);
      expect(widgetNames(getTutorial(guide, 'zh').raw)).toEqual(en);
    }
  });

  it('index each guide exactly when its dashboard tab is indexable', () => {
    const mismatched = GUIDES.flatMap(([guide]) =>
      LOCALES.filter((locale) => {
        const { robots } = tutorialMetadata(guide, getTutorial(guide, locale).meta, locale);
        const index = typeof robots === 'object' && robots !== null ? robots.index : undefined;
        return index !== getDashboardRoute(guide.dashboard).indexable;
      }).map((locale) => `${guide.path} (${locale})`),
    );
    expect(mismatched).toEqual([]);
  });
});
