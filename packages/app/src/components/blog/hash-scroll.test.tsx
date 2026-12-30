// @test-environment jsdom
import { afterEach, describe, expect, it, vi } from 'bun:test';

import { render } from '@/test/dom';
import { advanceTimersByTime, useFakeTimers, useRealTimers } from '@/test/helpers';

import { HashScroll } from './hash-scroll';

function sectionTarget() {
  window.history.replaceState(null, '', '/blog/post#section');
  const target = document.createElement('h2');
  target.id = 'section';
  target.scrollIntoView = vi.fn();
  document.body.append(target);
  return target;
}

afterEach(() => {
  useRealTimers();
  document.querySelector('#section')?.remove();
  window.history.replaceState(null, '', '/');
});

describe('HashScroll', () => {
  it('scrolls to the hash target after mount', () => {
    useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const target = sectionTarget();
    render(<HashScroll />);
    advanceTimersByTime(100);
    expect(target.scrollIntoView).toHaveBeenCalledTimes(1);
  });

  it('does not pull back a reader who starts scrolling before it runs', () => {
    useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const target = sectionTarget();
    render(<HashScroll />);
    advanceTimersByTime(50);
    window.dispatchEvent(new WheelEvent('wheel', { deltaY: 400 }));
    advanceTimersByTime(100);
    expect(target.scrollIntoView).not.toHaveBeenCalled();
  });
});
