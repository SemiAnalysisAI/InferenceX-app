// @test-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act } from 'react';
import { afterEach, beforeEach, expect, it, mock } from 'bun:test';
import { render } from '@/test/dom';
import { stubGlobal, unstubAllGlobals } from '@/test/helpers';
import VideoResultsClips, { type VideoResultsClipsProps } from './VideoResultsClips';
import { artifactClips, clipSide } from './artifact-clips';
import { stagePointKey, type StagePair } from './clip-stage';
import { videoHistoryEntry, type VideoHistoryPage } from './history';
import { videoClipSourceKey } from './initial-data';
import { namedRunPoints } from './points';
import { referenceQualityFixture } from './reference-quality.fixture';

mock.module('@/lib/i18n/use-locale', () => ({ useLocale: () => 'en' }));
beforeEach(() => stubGlobal('IS_REACT_ACT_ENVIRONMENT', true));
afterEach(() => unstubAllGlobals());

const settle = () =>
  act(async () => {
    for (let turn = 0; turn < 20; turn += 1) await Promise.resolve();
  });

/** A run that History lists and whose artifact has a live document with one clip. */
function listedRun() {
  const fixture = referenceQualityFixture(20);
  fixture.stored.sources[0].assets = [
    [fixture.attachment.pairs[0].candidate.media_path, { url: '/a.mp4', downloadUrl: '/a.mp4' }],
  ];
  const page: VideoHistoryPage = {
    schemaVersion: 1,
    entries: [videoHistoryEntry(fixture.stored, null)],
    nextPage: null,
  };
  const point = namedRunPoints([page], '123').find((candidate) => candidate.cell === 'c1')!;
  const requests: string[] = [];
  const clips = (
    run: string | undefined,
    initialSides = {},
    picks: Partial<VideoResultsClipsProps> = {},
  ) => (
    <QueryClientProvider client={new QueryClient()}>
      <VideoResultsClips
        points={[point]}
        unofficialRun={run}
        initialSides={initialSides}
        colorFor={() => 'black'}
        against="reference"
        onAgainstChange={() => {}}
        onSubjectChange={() => {}}
        onShow={() => {}}
        reveal={0}
        {...picks}
      />
    </QueryClientProvider>
  );
  const stageVideo = () => document.querySelector(`[data-hardware="${point.hardwareKey}"] video`);
  return { fixture, point, requests, clips, stageVideo };
}

it('reads a side again when the run whose live document it showed is no longer named', async () => {
  const { fixture, point, requests, clips, stageVideo } = listedRun();
  // The run has no published copy, so only a named run's read reaches its live document.
  stubGlobal('fetch', (url: string) => {
    requests.push(url);
    if (url.includes('format=clips')) return Promise.resolve(new Response(null, { status: 204 }));
    return Promise.resolve(Response.json(fixture.stored));
  });
  const view = render(clips(point.runId));
  await settle();
  expect(requests.filter((url) => url.includes('format=live'))).toHaveLength(1);
  expect(stageVideo()).not.toBeNull();
  // The overlay is dismissed and the same stage stays mounted.
  requests.length = 0;
  view.rerender(clips(undefined));
  await settle();
  expect(requests).toHaveLength(1);
  expect(requests[0]).toContain('format=clips');
  expect(stageVideo()).toBeNull();
  // Naming the run again shows the live read it already has.
  requests.length = 0;
  view.rerender(clips(point.runId));
  await settle();
  expect(requests).toEqual([]);
  expect(stageVideo()).not.toBeNull();
});

it('reads the live document when a run is named after its published read found nothing', async () => {
  const { fixture, point, requests, clips, stageVideo } = listedRun();
  stubGlobal('fetch', (url: string) => {
    requests.push(url);
    if (url.includes('format=clips')) return Promise.resolve(new Response(null, { status: 204 }));
    return Promise.resolve(Response.json(fixture.stored));
  });
  const view = render(clips(undefined));
  await settle();
  expect(requests.every((url) => url.includes('format=clips'))).toBe(true);
  expect(stageVideo()).toBeNull();
  view.rerender(clips(point.runId));
  await settle();
  expect(requests.filter((url) => url.includes('format=live'))).toHaveLength(1);
  expect(stageVideo()).not.toBeNull();
});

it('keeps a published side seeded for a named run without reading it again', async () => {
  const { fixture, point, requests, clips, stageVideo } = listedRun();
  stubGlobal('fetch', (url: string) => {
    requests.push(url);
    return Promise.resolve(Response.json(artifactClips(fixture.stored)));
  });
  const side = clipSide(artifactClips(fixture.stored), point);
  render(clips(point.runId, { [videoClipSourceKey(point)]: side }));
  await settle();
  expect(requests).toEqual([]);
  expect(stageVideo()).not.toBeNull();
});

it('shares the exact lossless twin and reports its withdrawal even if another cell matches', async () => {
  const { fixture, point, clips } = listedRun();
  const subject = {
    ...point,
    id: 'cached:c1',
    results: { ...point.results!, optimizations: ['first-block-cache'] },
  };
  const alternate = { ...point, id: 'alternate:c2', concurrency: 2 };
  const side = clipSide(artifactClips(fixture.stored), point);
  const sides = Object.fromEntries(
    [subject, point, alternate].map((p) => [videoClipSourceKey(p), { ...side, pointId: p.id }]),
  );
  let pair!: StagePair;
  const stage = (deployments: (typeof point)[], against: string | null) =>
    clips(undefined, sides, {
      points: [subject],
      deployments,
      against,
      onPairChange: (next) => {
        pair = next;
      },
    });
  const view = render(stage([point, alternate], null));
  await settle();
  const shared = pair.share!;
  expect(shared.vs).toBe(stagePointKey(point));
  // A twin can be offered even when it is not a drawn chart point.
  view.rerender(stage([point, alternate], shared.vs));
  await settle();
  expect(pair.baseline).toBe(stagePointKey(point));
  view.rerender(stage([alternate], shared.vs));
  await settle();
  expect(pair.baseline).toBeNull();
  expect(
    document.querySelector('[data-testid="video-results-unavailable"]')?.textContent,
  ).toContain('baseline');
});
