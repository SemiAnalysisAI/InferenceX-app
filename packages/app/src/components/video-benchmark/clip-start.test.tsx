// @test-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, expect, it, vi, mock } from 'bun:test';
import { stubGlobal, unstubAllGlobals } from '@/test/helpers';
import VideoResultsClips from './VideoResultsClips';
import { videoHistoryEntry, type VideoHistoryPage } from './history';
import { namedRunPoints } from './points';
import { referenceQualityFixture } from './reference-quality.fixture';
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

const flush = () =>
  act(
    () =>
      new Promise<void>((resolve) => {
        setTimeout(resolve, 0);
      }),
  );

it('plays a clip without data from the tap, and keeps playing when that play() is rejected as aborted', async () => {
  stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const frames: FrameRequestCallback[] = [];
  stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => frames.push(callback));
  stubGlobal('cancelAnimationFrame', () => {});
  const plays: { reject: (reason: unknown) => void; resolve: () => void }[] = [];
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockImplementation(
    () =>
      new Promise<void>((resolve, reject) => {
        plays.push({ resolve, reject });
      }),
  );
  const pause = vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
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
  const side = publishedResultsSide(fixture.stored, point);
  side.records[1].valid = null;
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
  act(() =>
    root!.render(
      <QueryClientProvider client={new QueryClient()}>
        <VideoResultsClips
          points={[point]}
          initialSides={{ [videoClipSourceKey(point)]: side }}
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
  // The run has no sealed reference clip, so there is no pair to judge blind.
  const blind = container.querySelector<HTMLButtonElement>('[data-testid="video-blind-toggle"]')!;
  expect(blind.getAttribute('aria-disabled')).toBe('true');
  act(() => blind.click());
  expect(container.querySelector('[data-testid="video-blind-bar"]')).toBeNull();
  // A succeeded request whose receipt records no validity is missing, not a failed clip.
  expect(container.querySelector('[data-testid="video-results-readout-not-valid"]')).toBeNull();
  expect(
    container.querySelector('[data-testid="video-results-readout-validity-unrecorded"]')
      ?.textContent,
  ).toBe(
    `Validity not recorded: ${side.records[1].caseId} (seed ${side.records[1].seed}): succeeded, 120 s`,
  );
  const video = container.querySelector<HTMLVideoElement>(
    `[data-hardware="${point.hardwareKey}"] video`,
  )!;
  // Metadata only, as on a phone before play() is asked of the clip.
  let readyState = 1;
  Object.defineProperty(video, 'readyState', { get: () => readyState, configurable: true });
  Object.defineProperty(video, 'duration', { value: 5, configurable: true });
  Object.defineProperty(video, 'buffered', {
    configurable: true,
    value: { length: 1, start: () => 0, end: () => (readyState > 1 ? 5 : 0) },
  });
  act(() => video.dispatchEvent(new Event('loadedmetadata')));
  const button = container.querySelector<HTMLButtonElement>('[data-testid="video-results-play"]')!;
  expect(video.preload, 'no media request before Play').toBe('none');

  act(() => button.click());
  expect(video.preload).toBe('auto');
  expect(plays, 'play() is asked for inside the tap').toHaveLength(1);
  // A phone loads nothing for a clip that is paused before its play() takes effect.
  expect(pause, 'and is not taken back').not.toHaveBeenCalled();
  expect(button.getAttribute('aria-pressed')).toBe('true');

  readyState = 4;
  act(() => frames.shift()!(16));
  expect(plays, 'the group starts once the clip can play').toHaveLength(2);

  act(() => plays[0].reject(new DOMException('interrupted', 'AbortError')));
  await flush();
  expect(button.getAttribute('aria-pressed'), 'the aborted play() leaves the start alone').toBe(
    'true',
  );
  expect(container.textContent, 'and is not a media failure').not.toContain(
    'This clip could not be played.',
  );
  expect(pause, 'the clip keeps playing').not.toHaveBeenCalled();

  act(() => plays[1].resolve());
  await flush();
  expect(button.getAttribute('aria-pressed')).toBe('true');
});
