// @test-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, mock, vi } from 'bun:test';

const track = vi.fn();
mock.module('@/lib/analytics/analytics', () => ({ track }));

import RecapVideo from './recap-video';

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean;
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let root: Root;
let container: HTMLElement;
let video: HTMLVideoElement;
const player = { currentTime: 0, seeking: false, playbackRate: 1 };

const fire = (type: string) => act(() => void video.dispatchEvent(new Event(type)));
const playTo = (time: number) => {
  player.currentTime = time;
  fire('timeupdate');
};
const watched = () =>
  track.mock.calls
    .filter(([name]) => name === 'recap_modal_watched')
    .map(([, properties]) => properties.watched_seconds);

beforeEach(() => {
  track.mockClear();
  Object.assign(player, { currentTime: 0, seeking: false, playbackRate: 1 });
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
  act(() => root.render(<RecapVideo locale="en" />));
  video = container.querySelector('video')!;
  for (const key of ['currentTime', 'seeking', 'playbackRate'] as const) {
    Object.defineProperty(video, key, { configurable: true, get: () => player[key] });
  }
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

describe('RecapVideo watch time', () => {
  it('sends only the seconds played since the last event', () => {
    playTo(0);
    playTo(4);
    player.currentTime = 5;
    fire('pause');
    // Paused: closing now adds nothing.
    window.dispatchEvent(new Event('pagehide'));
    playTo(7.5);
    fire('pause');
    expect(watched()).toEqual([5, 2.5]);
  });

  it('leaves out skipped video and counts a replay', () => {
    playTo(0);
    playTo(3);
    player.seeking = true;
    playTo(60);
    fire('seeking');
    player.seeking = false;
    playTo(60);
    playTo(62);
    // A seek that finished before its event was handled.
    player.currentTime = 1;
    fire('seeking');
    playTo(1);
    playTo(3);
    fire('pause');
    expect(watched()).toEqual([7]);
  });

  it('converts sped-up playback to real time', () => {
    player.playbackRate = 2;
    playTo(0);
    playTo(10);
    fire('pause');
    expect(watched()).toEqual([5]);
  });

  it('sends the remainder by beacon when the page is hidden and when the dialog closes', () => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'hidden' });
    playTo(0);
    playTo(2);
    document.dispatchEvent(new Event('visibilitychange'));
    Reflect.deleteProperty(document, 'visibilityState');
    playTo(6);
    act(() => root.render(null));
    expect(watched()).toEqual([2, 4]);
    expect(track.mock.calls.at(-1)?.[2]).toEqual({ transport: 'sendBeacon' });
  });

  it('sends nothing when the video was never played', () => {
    act(() => root.render(null));
    expect(watched()).toEqual([]);
  });
});
