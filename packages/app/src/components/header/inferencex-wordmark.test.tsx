// @test-environment jsdom
import { expect, test } from 'bun:test';
import { get, render } from '@/test/dom';
import { InferenceXWordmark } from './inferencex-wordmark';

test('the compact and standard headers share one accessible two-tone copper mark', () => {
  render(<InferenceXWordmark />);
  const mark = get('[data-testid="inferencex-wordmark"]');
  expect(mark.getAttribute('aria-label')).toBe('InferenceX');
  expect(mark.getAttribute('role')).toBe('img');
  expect(mark.textContent).toBe('InferenceX');
  expect(mark.querySelector('svg')?.getAttribute('aria-hidden')).toBe('true');
  expect(Array.from(mark.querySelectorAll('path'), (path) => path.getAttribute('stroke'))).toEqual([
    'var(--ix-series-a)',
    'var(--ix-signal)',
  ]);
});
