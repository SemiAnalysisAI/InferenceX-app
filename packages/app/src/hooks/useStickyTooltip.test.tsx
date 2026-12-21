// @test-environment jsdom
import { act } from 'react';
import { expect, it } from 'bun:test';
import { render } from '@/test/dom';
import { stubGlobal } from '@/test/helpers';
import { useStickyTooltip } from './useStickyTooltip';

it.each([false, true])('preserves replacement pins only by opt-in (%s)', (preserve) => {
  let flush!: FrameRequestCallback;
  let tooltip!: ReturnType<typeof useStickyTooltip<string>>;
  function Probe() {
    tooltip = useStickyTooltip<string>(preserve || undefined);
    return null;
  }
  render(<Probe />);
  stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
    flush = callback;
    return 1;
  });
  act(() => tooltip.pinTooltip('first'));
  act(() => tooltip.dismissTooltip(true));
  act(() => tooltip.pinTooltip('replacement', true));
  act(() => flush(0));
  expect(tooltip.pinnedPoint).toBe(preserve ? 'replacement' : null);
  expect(tooltip.pinnedPointIsOverlay).toBe(preserve);
  act(() => tooltip.dismissTooltip(true));
  act(() => flush(1));
  expect(tooltip.pinnedPoint).toBeNull();
  expect(tooltip.pinnedPointIsOverlay).toBe(false);
});

it('leaves no stale pin when a click lands between a deferred dismissal and its frame', () => {
  let flush!: FrameRequestCallback;
  let tooltip!: ReturnType<typeof useStickyTooltip<string>>;
  function Probe() {
    tooltip = useStickyTooltip<string>();
    return null;
  }
  render(<Probe />);
  stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
    flush = callback;
    return 1;
  });
  act(() => tooltip.dismissTooltip(true));
  act(() => tooltip.pinTooltip('B'));
  act(() => flush(0));
  expect(tooltip.pinnedPoint).toBeNull();
  expect(tooltip.isPinned()).toBe(false);
});
