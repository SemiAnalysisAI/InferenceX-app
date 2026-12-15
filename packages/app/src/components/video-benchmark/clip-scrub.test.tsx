// @test-environment jsdom
import { afterEach, expect, it, mock, vi } from 'bun:test';
import { act, Activity, Profiler } from 'react';
import { click, dispatch, get, render } from '@/test/dom';
import * as analytics from '@/lib/analytics/analytics';
import VideoClipStage from './VideoClipStage';

mock.module('@/lib/i18n/use-locale', () => ({ useLocale: () => 'en' }));
afterEach(() => vi.restoreAllMocks());

const clip = (id: string) => ({
  id,
  source: id,
  label: id,
  url: `/${id}.mp4`,
  meta: '',
  empty: '',
  color: null,
});
const control = (id: string) => `[data-testid="video-results-${id}"]`;
const paint = () =>
  act(async () => {
    await new Promise<number>(requestAnimationFrame);
    await new Promise<number>(requestAnimationFrame);
  });

// jsdom cannot decode. Each side lands independently. Only A supports approximate seeking.
function decoder(role: string, cold: boolean) {
  const video = get<HTMLVideoElement>(`[data-side="${role}"] video`);
  const load = vi.spyOn(video, 'load').mockImplementation(() => {});
  let ready = false;
  let seeking = false;
  let paused = true;
  const seeks: number[] = [];
  const seek = (time: number) => {
    expect(seeking).toBe(false);
    seeks.push(time);
    seeking = ready;
  };
  const fast = mock((time: number) => seek(Math.floor(time)));
  Object.defineProperties(video, {
    currentTime: { get: () => seeks.at(-1) ?? 0, set: seek },
    currentSrc: { get: () => video.getAttribute('src') },
    duration: { get: () => (ready ? 5 : NaN) },
    readyState: { get: () => (ready ? 4 : 0) },
    seeking: { get: () => seeking },
    fastSeek: { value: role === 'a' ? fast : undefined },
    paused: { get: () => paused },
  });
  video.play = () => {
    paused = false;
    return Promise.resolve();
  };
  video.pause = () => {
    paused = true;
  };
  const metadata = () => {
    ready = true;
    dispatch(video, new Event('loadedmetadata'));
  };
  const land = () => {
    expect(seeking).toBe(true);
    seeking = false;
    dispatch(video, new Event('seeked'));
  };
  const fail = () => {
    ready = false;
    seeking = false;
    dispatch(video, new Event('error'));
  };
  if (!cold) metadata();
  return { video, load, seeks, fast, metadata, land, fail };
}

function mount(cold = false) {
  const track = vi.spyOn(analytics, 'track').mockImplementation(() => {});
  const renders = mock(() => {});
  const stage = (view?: 'telemetry' | 'next' | 'original') => (
    <Activity mode={view === 'telemetry' ? 'hidden' : 'visible'}>
      <Profiler id="stage" onRender={renders}>
        <VideoClipStage
          a={clip('a')}
          b={
            view === 'next'
              ? clip('next')
              : { ...clip('b'), previewUrl: view === 'original' ? undefined : '/preview.mp4' }
          }
          view="side"
          selection={view === 'next' ? 'next' : 'pair'}
          frames={view === 'next' ? null : 120}
          fps={24}
          onPreviewError={() => mounted.rerender(stage('original'))}
          swapped={false}
          onSwappedChange={() => {}}
        />
      </Profiler>
    </Activity>
  );
  const mounted = render(stage());
  const show = (view?: 'telemetry' | 'next') => mounted.rerender(stage(view));
  const range = get<HTMLInputElement>(control('scrub'));
  const send = (event: string) => dispatch(range, new Event(event, { bubbles: true }));
  const move = (time: number) => {
    range.valueAsNumber = time;
    send('input');
  };
  return { a: decoder('a', cold), b: decoder('b', cold), show, track, renders, range, send, move };
}

it('keeps only the latest target, reuses an exact seek in flight and commits once', async () => {
  const { a, b, move, send, track, renders } = mount();
  move(1.2);
  renders.mockClear();
  move(3.5);
  move(2.4);
  a.land();
  move(1.2);
  expect(renders).not.toHaveBeenCalled();
  expect(track).not.toHaveBeenCalled();
  send('pointerup');
  send('change');
  expect(track.mock.calls).toEqual([['video_results_clips_scrub', { seconds: 1.2 }]]);
  b.land();
  a.land();
  expect(b.seeks).toEqual([1.2]);
  expect(a.seeks).toEqual([1, 2]);
  expect(a.fast.mock.calls[0][0]).not.toBe(1.2);
  await paint();
  a.land();
  expect(a.seeks).toEqual([1, 2, 1.2]);
});

it('steps from a pending release on native change, superseding earlier WebKit callbacks', async () => {
  const { a, b, move, send, track } = mount();
  move(1);
  a.land();
  send('change');
  expect(track.mock.calls).toEqual([['video_results_clips_scrub', { seconds: 1 }]]);
  click(get(control('inspect-toggle')));
  click(get(control('frame-next')));
  click(get(control('frame-next')));
  b.land();
  await paint();
  for (const side of [a, b]) {
    side.land();
    expect(side.seeks).toEqual([1, 26.5 / 24]);
  }
});

it('resumes a failed preview at the queued release, even before its peer lands', () => {
  const { b, move, send } = mount();
  move(1);
  move(2.52);
  send('change');
  b.fail();
  expect(b.video.getAttribute('src')).toBe('/b.mp4');
  expect(b.video.currentTime).toBe(2.52);
});

it.each(['touch', 'mouse'])(
  'captures %s and follows small coalesced moves immediately',
  (pointerType) => {
    const { range, track, send } = mount();
    const rect = vi
      .spyOn(range, 'getBoundingClientRect')
      .mockReturnValue(DOMRect.fromRect({ width: 266 }));
    const capture = vi.spyOn(range, 'setPointerCapture');
    const pointer = (type: string, clientX: number, pointerId = 7) =>
      new PointerEvent(type, { pointerType, clientX, pointerId, isPrimary: true });
    if (pointerType === 'mouse')
      Object.defineProperty(range, 'onpointerrawupdate', { value: null });
    dispatch(range, pointer('pointerdown', 58));
    expect(capture).toHaveBeenCalledWith(7);
    if (pointerType === 'touch') {
      const touch = new Event('touchstart', { cancelable: true });
      dispatch(range, touch);
      expect(touch.defaultPrevented).toBe(true);
    }
    const move = pointer('pointermove', 59);
    Object.defineProperty(move, 'getCoalescedEvents', {
      value: () => [pointer('pointermove', 60)],
    });
    dispatch(range, move);
    expect(range.valueAsNumber).toBeCloseTo(1.04);
    dispatch(range, pointer('pointerrawupdate', 68));
    dispatch(range, pointer('pointermove', 60));
    dispatch(range, pointer('pointerup', 140, 9));
    expect(range.valueAsNumber).toBeCloseTo(1.2);
    dispatch(range, pointer('pointerup', 350));
    send('lostpointercapture');
    expect(rect).toHaveBeenCalledTimes(1);
    expect(track.mock.calls).toEqual([['video_results_clips_scrub', { seconds: 5 }]]);
  },
);

it('loads only on intent and waits for WebKit’s first decoded frame before the exact seek', async () => {
  const { a, b, range, move, send } = mount(true);
  expect(range.disabled).toBe(false);
  expect(a.video.preload).toBe('none');
  expect(a.load).not.toHaveBeenCalled();
  move(2);
  move(3.12);
  const frame = mock((_draw: () => void) => 1);
  Object.assign(a.video, { requestVideoFrameCallback: frame, cancelVideoFrameCallback: () => {} });
  dispatch(a.video, new Event('emptied'));
  b.metadata();
  a.metadata();
  move(4.18);
  send('pointerup');
  dispatch(a.video, new Event('progress'));
  expect(range.valueAsNumber).toBe(4.18);
  expect(document.querySelector(control('buffering'))).not.toBeNull();
  b.land();
  dispatch(a.video, new Event('loadeddata'));
  await paint();
  expect(a.seeks).toEqual([]);
  act(frame.mock.calls[0][0]);
  expect(a.seeks).toEqual([4.18]);
  expect(b.seeks).toEqual([3.12, 4.18]);
  for (const side of [a, b]) {
    side.land();
    expect(side.video.paused).toBe(true);
    expect(side.load).toHaveBeenCalledTimes(1);
  }
  await paint();
  expect(document.querySelector(control('buffering'))).toBeNull();
});

it('drops a cold seek on prompt change and waits for metadata without a recorded length', () => {
  const { a, b, move, send, show } = mount(true);
  move(2.52);
  send('change');
  show('next');
  expect(b.video.hasAttribute('src')).toBe(false);
  const next = get<HTMLInputElement>(control('scrub'));
  expect(next.disabled).toBe(true);
  a.metadata();
  expect(next.disabled).toBe(false);
  expect(a.video.currentTime).toBe(0);
  show();
  expect(get<HTMLVideoElement>('[data-side="b"] video').preload).toBe('none');
});

it('resumes after both exact seeks land, then pauses at that frame on telemetry Back', async () => {
  const { a, b, move, send, show } = mount();
  click(get(control('play')));
  const pause = vi.spyOn(a.video, 'pause');
  move(2.64);
  a.land();
  b.land();
  await paint();
  expect(b.video.paused).toBe(true);
  send('change');
  expect(pause).toHaveBeenCalledTimes(1);
  await paint();
  a.land();
  expect(a.video.paused).toBe(true);
  b.land();
  expect(a.video.paused).toBe(false);
  show('telemetry');
  expect(b.video.paused).toBe(true);
  show();
  for (const side of [a, b]) {
    expect(side.video.paused).toBe(true);
    expect(side.video.currentTime).toBe(2.64);
  }
  expect(document.querySelector(control('buffering'))).toBeNull();
});
