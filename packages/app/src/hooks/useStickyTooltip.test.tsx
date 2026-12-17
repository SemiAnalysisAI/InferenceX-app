// @test-environment jsdom
import { act } from 'react';
import { expect, it } from 'bun:test';
import { render } from '@/test/dom';
import { stubGlobal } from '@/test/helpers';
import { useStickyTooltip } from './useStickyTooltip';

it('only closes the dismissed pin when the next frame runs', () => {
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
  act(() => tooltip.pinTooltip('first'));
  act(() => tooltip.dismissTooltip(true));
  act(() => tooltip.pinTooltip('replacement', true));
  act(() => flush(0));
  expect(tooltip.pinnedPoint).toBe('replacement');
  expect(tooltip.pinnedPointIsOverlay).toBe(true);
  act(() => tooltip.dismissTooltip(true));
  act(() => flush(1));
  expect(tooltip.pinnedPoint).toBeNull();
  expect(tooltip.pinnedPointIsOverlay).toBe(false);
});
