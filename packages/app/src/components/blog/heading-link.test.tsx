// @test-environment jsdom
import { act } from 'react';
import { afterEach, describe, expect, it, vi } from 'bun:test';

import { registerAnalyticsClient } from '@/lib/analytics/analytics';
import { click, contains, eventually, get, isVisible, render } from '@/test/dom';
import { advanceTimersByTime, getTimerCount, useFakeTimers, useRealTimers } from '@/test/helpers';

import { HeadingLink } from './heading-link';

describe('Blog shared chrome', () => {
  it('localizes heading-link feedback and tracks a Chinese copy interaction', async () => {
    const capture = vi.fn();
    const writeText = vi.fn(() => Promise.resolve());
    registerAnalyticsClient({ capture });
    window.history.replaceState(null, '', '/zh/blog/example');
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });

    render(<HeadingLink id="test-section" locale="zh" />);
    click(get('a[aria-label="复制本节链接"]'));

    expect(writeText).toHaveBeenCalledWith(
      `${window.location.origin}/zh/blog/example#test-section`,
    );
    await eventually(() => expect(isVisible(contains('链接已复制'))).toBe(true));
    expect(capture).toHaveBeenCalledWith('blog_heading_link_copied', { id: 'test-section' });
  });
});

describe('HeadingLink copy confirmation', () => {
  afterEach(() => useRealTimers());

  it('keeps the latest confirmation visible when two copies settle 1 s apart', async () => {
    useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const resolvers: (() => void)[] = [];
    const writeText = vi.fn(() => {
      const { promise, resolve } = Promise.withResolvers<void>();
      resolvers.push(resolve);
      return promise;
    });
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
    const settle = async (index: number) => {
      await act(async () => {
        resolvers[index]();
        await Promise.resolve();
      });
    };

    const { container } = render(<HeadingLink id="s" />);
    const link = () => container.querySelector('a')!;
    act(() => link().click());
    act(() => link().click());
    await settle(0);
    act(() => advanceTimersByTime(1000));
    await settle(1);
    act(() => advanceTimersByTime(1500));

    expect(link().className).toContain('opacity-100');
    expect(link().textContent).toBe('Link copied');
  });

  it('leaves no confirmation timer running after unmount', async () => {
    useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: vi.fn(() => Promise.resolve()) },
    });
    const { container, unmount } = render(<HeadingLink id="s" />);
    await act(async () => {
      container.querySelector('a')!.click();
      await Promise.resolve();
    });
    expect(getTimerCount()).toBe(1);
    unmount();
    expect(getTimerCount()).toBe(0);
  });
});
