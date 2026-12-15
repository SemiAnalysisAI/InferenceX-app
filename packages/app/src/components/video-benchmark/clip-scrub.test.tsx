// @test-environment jsdom
import { afterEach, expect, it, mock, vi } from 'bun:test';
import { act, Profiler } from 'react';
import { click, dispatch, get, render } from '@/test/dom';
import * as analytics from '@/lib/analytics/analytics';
import VideoClipStage from './VideoClipStage';

mock.module('@/lib/i18n/use-locale', () => ({ useLocale: () => 'en' }));
afterEach(() => vi.restoreAllMocks());

const clip = (id: string) => ({
  id,
  source: id,
  label: id,
  meta: '',
  color: null,
  url: `/${id}.mp4`,
  empty: '',
});

// jsdom has no decoder. Each side completes independently, and fastSeek lands on a keyframe.
function decoder(role: string, fast: boolean) {
  const video = get<HTMLVideoElement>(`[data-side="${role}"] video`);
  const exact: number[] = [];
  const preview: number[] = [];
  let seeking = false;
  let time = 0;
  let ready = true;
  Object.defineProperties(video, {
    readyState: { get: () => (ready ? 4 : 0) },
    currentSrc: { get: () => video.getAttribute('src') },
    duration: { value: 5 },
    seeking: { get: () => seeking },
    currentTime: {
      get: () => time,
      set: (target: number) => {
        exact.push(target);
        time = target;
        seeking = ready;
      },
    },
    fastSeek: {
      value: fast
        ? (target: number) => {
            preview.push(target);
            time = Math.floor(target);
            seeking = true;
          }
        : undefined,
    },
  });
  dispatch(video, new Event('loadedmetadata'));
  return {
    video,
    exact,
    preview,
    fail: () => {
      ready = false;
      seeking = false;
      time = 0;
      dispatch(video, new Event('error'));
      dispatch(video, new Event('emptied'));
    },
    land: () => {
      expect(seeking).toBe(true);
      seeking = false;
      dispatch(video, new Event('seeked'));
    },
  };
}

function mountStage() {
  const track = vi.spyOn(analytics, 'track').mockImplementation(() => {});
  const commits = mock(() => {});
  const stage = (previewUrl?: string) => (
    <Profiler id="stage" onRender={commits}>
      <VideoClipStage
        a={clip('b200')}
        b={{ ...clip('reference'), previewUrl }}
        view="side"
        selection="pair"
        fps={24}
        frames={120}
        onPreviewError={() => mounted.rerender(stage())}
        swapped={false}
        onSwappedChange={() => {}}
      />
    </Profiler>
  );
  const mounted = render(stage('/reference-web.mp4'));
  const a = decoder('a', true);
  const b = decoder('b', false);
  const range = get<HTMLInputElement>('[data-testid="video-results-scrub"]');
  const send = (type: string) => dispatch(range, new Event(type, { bubbles: true }));
  const move = (time: number) => {
    range.valueAsNumber = time;
    send('input');
  };
  const reports = () => track.mock.calls.filter(([event]) => event === 'video_results_clips_scrub');
  commits.mockClear();
  return { a, b, range, move, send, reports, commits };
}

it('keeps only the newest target per clip and commits one exact time per drag', () => {
  const { a, b, range, move, send, reports, commits } = mountStage();
  send('pointerdown');
  for (const time of [1.2, 2.4, 0.8, 1.6]) move(time);
  expect(a.preview).toEqual([1.2]);
  expect(b.exact).toEqual([1.2]);
  a.land();
  expect(a.preview).toEqual([1.2, 1.6]);
  move(3.42);
  expect(commits).not.toHaveBeenCalled();
  expect(reports()).toEqual([]);
  send('pointerup');
  send('change');
  dispatch(a.video, new Event('progress'));
  expect(range.valueAsNumber).toBe(3.42);
  expect(reports()).toEqual([['video_results_clips_scrub', { seconds: 3.42 }]]);
  expect(a.exact).toEqual([]);
  expect(b.exact).toEqual([1.2]);
  b.land();
  expect(b.exact).toEqual([1.2, 3.42]);
  a.land();
  expect(a.exact).toEqual([3.42]);
  for (const side of [a, b]) {
    side.land();
    expect(side.video.seeking).toBe(false);
    expect(side.video.currentTime).toBe(3.42);
  }
});

it('reuses an identical exact seek in flight on release, but never an approximate seek', () => {
  const { a, b, move, send, reports } = mountStage();
  move(1.2);
  move(3);
  move(1.2);
  send('change');
  b.land();
  expect(b.exact).toEqual([1.2]);
  expect(b.video.seeking).toBe(false);
  a.land();
  expect(a.exact).toEqual([1.2]);
  a.land();
  expect(a.video.currentTime).toBe(b.video.currentTime);
  expect(reports()).toEqual([['video_results_clips_scrub', { seconds: 1.2 }]]);
});

it('starts a fallback source at the released target while its peer is still seeking', () => {
  const { a, b, move, send } = mountStage();
  move(1);
  move(2.52);
  send('change');
  b.fail();
  expect(b.video.getAttribute('src')).toBe('/reference.mp4');
  expect(a.video.currentTime).toBe(1);
  expect(b.video.currentTime).toBe(2.52);
  a.land();
  a.land();
  expect(a.video.currentTime).toBe(b.video.currentTime);
});

it.each(['touch', 'mouse'])(
  'captures %s and follows small coalesced movements without waiting for native input',
  (pointerType) => {
    const pointer = (type: string, clientX: number, pointerId = 7) =>
      new PointerEvent(type, {
        bubbles: true,
        cancelable: true,
        pointerType,
        isPrimary: pointerId === 7,
        pointerId,
        clientX,
      });

    const { a, b, range, reports, send, commits } = mountStage();
    const rect = vi
      .spyOn(range, 'getBoundingClientRect')
      .mockReturnValue(DOMRect.fromRect({ x: 12, width: 266, height: 44 }));
    const capture = vi.spyOn(range, 'setPointerCapture');
    const inputs = mock(() => {});
    range.addEventListener('input', inputs);

    if (pointerType === 'mouse') {
      Object.defineProperty(range, 'onpointerrawupdate', { value: null });
      dispatch(range, new PointerEvent('pointerdown', { pointerType, button: 2, isPrimary: true }));
      expect(capture).not.toHaveBeenCalled();
    }
    dispatch(range, pointer('pointerdown', 70));
    expect(capture).toHaveBeenCalledWith(7);
    expect(a.preview).toEqual([1]);
    if (pointerType === 'touch') {
      const touch = new Event('touchstart', { cancelable: true });
      dispatch(range, touch);
      expect(touch.defaultPrevented).toBe(true);
    }
    const move = pointer('pointermove', 71);
    Object.defineProperty(move, 'getCoalescedEvents', {
      value: () => [pointer('pointermove', 72)],
    });
    dispatch(range, move);
    dispatch(range, pointer('pointermove', 72));
    dispatch(range, pointer('pointerup', 186, 9));
    expect(range.valueAsNumber).toBeCloseTo(1.04);
    expect(inputs).toHaveBeenCalledTimes(2);
    expect(reports()).toEqual([]);
    expect(rect).toHaveBeenCalledTimes(1);
    expect(commits).not.toHaveBeenCalled();
    a.land();
    expect(a.preview.at(-1)).toBeCloseTo(1.04);

    dispatch(range, pointer('pointerrawupdate', 80));
    dispatch(range, pointer('pointermove', 72));
    expect(range.valueAsNumber).toBeCloseTo(1.2);
    expect(inputs).toHaveBeenCalledTimes(3);
    dispatch(range, pointer('pointerup', 350));
    send('lostpointercapture');
    send('change');
    expect(reports()).toEqual([['video_results_clips_scrub', { seconds: 5 }]]);
    for (const side of [a, b]) {
      side.land();
      side.land();
      expect(side.video.currentTime).toBe(5);
      expect(side.video.seeking).toBe(false);
    }
  },
);

it('commits on native change alone and counts repeated frame steps from the pending target', () => {
  const { a, b, move, send, reports } = mountStage();
  move(1);
  send('change');
  expect(reports()).toEqual([['video_results_clips_scrub', { seconds: 1 }]]);
  click(get('[data-testid="video-results-inspect-toggle"]'));
  const next = get('[data-testid="video-results-frame-next"]');
  click(next);
  click(next);
  for (const side of [a, b]) {
    side.land();
    expect(side.video.currentTime).toBe(26.5 / 24);
    side.land();
    expect(side.video.seeking).toBe(false);
  }
});

const tick = () =>
  act(async () => {
    await new Promise<number>(requestAnimationFrame);
  });

it('holds playback until both exact release seeks land', async () => {
  const play = vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue();
  const { a, b, move, send } = mountStage();
  click(get('[data-testid="video-results-play"]'));
  expect(play).toHaveBeenCalledTimes(2);
  move(2.64);
  a.land();
  b.land();
  await tick();
  expect(play).toHaveBeenCalledTimes(2);
  send('change');
  a.land();
  await tick();
  expect(play).toHaveBeenCalledTimes(2);
  b.land();
  expect(play).toHaveBeenCalledTimes(4);
  await tick();
  expect(play).toHaveBeenCalledTimes(4);
});
