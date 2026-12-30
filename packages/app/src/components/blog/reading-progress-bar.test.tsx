// @test-environment jsdom
import { afterEach, beforeEach, describe, expect, it, mock, vi } from 'bun:test';
import { act } from 'react';

import { render } from '@/test/dom';
import { stubGlobal, unstubAllGlobals } from '@/test/helpers';

const trackOncePerSession = vi.fn();
mock.module('@/lib/analytics/analytics', () => ({ track: vi.fn(), trackOncePerSession }));

import { ReadingProgressBar } from './reading-progress-bar';

const frames: FrameRequestCallback[] = [];

function mountArticle(rect: { top: number; height: number }) {
  const article = document.createElement('article');
  article.dataset.blogArticle = '';
  article.getBoundingClientRect = () => rect as DOMRect;
  document.body.append(article);
  const { container } = render(<ReadingProgressBar slug="post" />);
  act(() => {
    for (const frame of frames.splice(0)) frame(0);
  });
  return container;
}

beforeEach(() => {
  trackOncePerSession.mockClear();
  frames.length = 0;
  stubGlobal('innerHeight', 1000);
  stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => frames.push(cb));
  stubGlobal('cancelAnimationFrame', () => {});
});

afterEach(() => {
  unstubAllGlobals();
  document.querySelector('[data-blog-article]')?.remove();
});

describe('ReadingProgressBar', () => {
  it('shows progress and read milestones on mount when the page is already scrolled', () => {
    const container = mountArticle({ top: -1000, height: 3000 });

    expect(container.querySelector<HTMLElement>('.bg-brand')?.style.width).toBe('50%');
    expect(trackOncePerSession).toHaveBeenCalledTimes(2);
  });

  it('reports nothing on mount for an article shorter than the viewport', () => {
    const container = mountArticle({ top: 0, height: 600 });

    expect(container.querySelector('.bg-brand')).toBeNull();
    expect(trackOncePerSession).not.toHaveBeenCalled();
  });
});
