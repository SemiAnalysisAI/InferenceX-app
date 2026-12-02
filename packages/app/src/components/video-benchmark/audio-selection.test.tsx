// @test-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import React, { Activity, act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, expect, it, vi, mock } from 'bun:test';
import { registerAnalyticsClient } from '@/lib/analytics/analytics';
import { settle, stubGlobal, unstubAllGlobals } from '@/test/helpers';
import { stagePointKey } from './clip-stage';
import VideoResultsClips from './VideoResultsClips';
import { videoHistoryEntry, type VideoHistoryPage } from './history';
import { namedRunPoints } from './points';
import { referenceQualityFixture } from './reference-quality.fixture';
import { verifiedQuality } from './reference-quality';
import { publishedResultsSide } from './results-clips';
import { videoClipSourceKey } from './initial-data';

mock.module('@/lib/i18n/use-locale', () => ({ useLocale: () => 'en' }));

let root: Root | undefined;
let container: HTMLDivElement | undefined;
afterEach(() => {
  if (root) act(() => root?.unmount());
  container?.remove();
  unstubAllGlobals();
  vi.restoreAllMocks();
});

it('keeps one clip audible, including after the overview is hidden and revealed', async () => {
  stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue();
  const fixture = referenceQualityFixture(20);
  fixture.stored.sources[0].assets = [
    [fixture.attachment.pairs[0].candidate.media_path, { url: '/a.mp4', downloadUrl: '/a.mp4' }],
  ];
  const [quality] = verifiedQuality(
    fixture.attachment,
    fixture.descriptor,
    fixture.stored,
    '9'.repeat(64),
  ).pairs;
  quality.reference.url = '/reference.mp4';
  fixture.stored.quality = [quality];
  const page: VideoHistoryPage = {
    schemaVersion: 1,
    entries: [videoHistoryEntry(fixture.stored, null)],
    nextPage: null,
  };
  const point = namedRunPoints([page], '123').find((candidate) => candidate.cell === 'c1')!;
  const queryClient = new QueryClient();
  const Overview = ({ hidden }: { hidden: boolean }) => (
    <QueryClientProvider client={queryClient}>
      <Activity mode={hidden ? 'hidden' : 'visible'}>
        <VideoResultsClips
          points={[point]}
          initialSides={{
            [videoClipSourceKey(point)]: publishedResultsSide(fixture.stored, point),
          }}
          colorFor={() => 'black'}
          against="reference"
          onAgainstChange={() => {}}
          onSubjectChange={() => {}}
          onShow={() => {}}
          reveal={0}
        />
      </Activity>
    </QueryClientProvider>
  );
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
  act(() => root!.render(<Overview hidden={false} />));
  // The clips read their sides on mount, so let those reads land inside act.
  await settle();
  const side = (role: 'a' | 'b') => ({
    video: container!.querySelector<HTMLVideoElement>(`[data-side="${role}"] video`)!,
    speaker: container!.querySelector<HTMLButtonElement>(
      `[data-side="${role}"] [data-testid="video-results-speaker"]`,
    )!,
  });
  expect([side('a').video.muted, side('b').video.muted]).toEqual([true, true]);

  act(() => side('a').speaker.click());
  expect([side('a').video.muted, side('b').video.muted]).toEqual([false, true]);
  act(() => side('b').speaker.click());
  expect([side('a').video.muted, side('b').video.muted], 'one audible clip').toEqual([true, false]);

  act(() => root!.render(<Overview hidden />));
  act(() => root!.render(<Overview hidden={false} />));
  // Revealing the overview re-runs its effects, which read the sides again.
  await settle();
  expect(side('b').video.muted, 'audible clip after the detail view closes').toBe(false);
  expect(side('b').speaker.getAttribute('aria-pressed')).toBe('true');
});

it('hides both sides of a blind prompt until it is answered, then reveals them and counts the vote', async () => {
  stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
  const capture = vi.fn();
  registerAnalyticsClient({ capture });
  // Seed 2 trades this prompt's sides, so the subject is on the left.
  vi.spyOn(crypto, 'getRandomValues').mockReturnValue(new Uint32Array([2]));
  const fixture = referenceQualityFixture(20);
  fixture.stored.sources[0].assets = [
    [fixture.attachment.pairs[0].candidate.media_path, { url: '/a.mp4', downloadUrl: '/a.mp4' }],
  ];
  const [quality] = verifiedQuality(
    fixture.attachment,
    fixture.descriptor,
    fixture.stored,
    '9'.repeat(64),
  ).pairs;
  quality.reference.url = '/reference.mp4';
  fixture.stored.quality = [quality];
  const page: VideoHistoryPage = {
    schemaVersion: 1,
    entries: [videoHistoryEntry(fixture.stored, null)],
    nextPage: null,
  };
  const point = namedRunPoints([page], '123').find((candidate) => candidate.cell === 'c1')!;
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
  act(() =>
    root!.render(
      <QueryClientProvider client={new QueryClient()}>
        <VideoResultsClips
          points={[point]}
          initialSides={{
            [videoClipSourceKey(point)]: publishedResultsSide(fixture.stored, point),
          }}
          colorFor={() => 'black'}
          against="reference"
          onAgainstChange={() => {}}
          onSubjectChange={() => {}}
          onShow={() => {}}
          reveal={0}
        />
      </QueryClientProvider>,
    ),
  );
  await settle();
  const get = <T extends HTMLElement = HTMLElement>(testId: string) =>
    container!.querySelector<T>(`[data-testid="${testId}"]`)!;
  const pill = (role: 'a' | 'b') =>
    container!.querySelector(`[data-side="${role}"] [data-testid="video-results-pill"]`)!
      .textContent;
  const readout = () => get('video-results-readout').parentElement!;
  expect(pill('a')).toContain('H200');
  expect(pill('b')).toContain('Diffusers reference');

  act(() => get('video-blind-toggle').click());
  expect([pill('a'), pill('b')]).toEqual(['A', 'B']);
  const stage = get('video-results-stage');
  expect(stage.getAttribute('aria-label')).toBe('A against B');
  for (const name of ['H200', 'Diffusers', 'official', 'GPU'])
    expect(stage.outerHTML, name).not.toContain(name);
  expect(get('video-results-compare').hidden).toBe(true);
  expect(readout().hidden).toBe(true);
  expect(get('video-results-swap').hidden).toBe(true);
  expect(get<HTMLButtonElement>('video-results-view-diff').disabled).toBe(true);
  expect(get('video-blind-tally').textContent).toBe('0 of 1 answered');

  act(() => get('video-blind-answer-left').click());
  expect(capture.mock.calls.filter(([name]) => name === 'video_results_blind_vote')).toEqual([
    [
      'video_results_blind_vote',
      {
        playing: stagePointKey(point),
        baseline: 'reference',
        case: quality.candidate.case_id,
        seed: quality.candidate.seed,
        preferred: stagePointKey(point),
        side: 'left',
      },
    ],
  ]);
  expect(pill('a')).toContain('H200');
  expect(pill('b')).toContain('Diffusers reference');
  expect(readout().hidden).toBe(false);
  expect(get('video-blind-tally').textContent).toBe(
    '1 of 1 answered: Diffusers reference 0, H200 · 2 GPU 1, no difference 0',
  );
  expect(get('video-blind-pick').textContent).toBe('Your pick: H200 · 2 GPU');
  // The only prompt is answered, so there is none to go to.
  expect(container.querySelector('[data-testid="video-blind-next"]')).toBeNull();

  act(() => get('video-blind-toggle').click());
  expect(get('video-results-compare').hidden).toBe(false);
  act(() => get('video-blind-toggle').click());
  expect(get('video-blind-tally').textContent, 'leaving clears the tally').toBe('0 of 1 answered');
});
