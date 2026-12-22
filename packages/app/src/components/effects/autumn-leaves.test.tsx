// @test-environment jsdom
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'bun:test';

import { AutumnLeaves } from './autumn-leaves';

describe('AutumnLeaves', () => {
  const html = renderToStaticMarkup(<AutumnLeaves />);
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const strip = doc.querySelector('[data-testid="autumn-leaves"]')!;
  const leaves = [...doc.querySelectorAll<HTMLElement>('[data-testid="autumn-leaf"]')];

  it('is hidden from assistive tech', () => {
    expect(strip.getAttribute('aria-hidden')).toBe('true');
  });

  it('keeps phones to a few leaves and starts every leaf mid-fall', () => {
    expect(leaves.length).toBeGreaterThan(4);
    expect(leaves.filter((leaf) => !leaf.classList.contains('hidden')).length).toBe(4);
    for (const leaf of leaves) {
      expect(leaf.style.getPropertyValue('--leaf-delay')).toMatch(/^-\d+s$/);
      expect(leaf.style.getPropertyValue('--leaf-rest')).toMatch(/^\d+%$/);
    }
  });

  it('preserves both autumn shapes and their colors by default', () => {
    const paths = [...strip.querySelectorAll('svg > path:first-child')];
    expect(new Set(paths.map((path) => path.getAttribute('d'))).size).toBe(2);
    expect(new Set(paths.map((path) => path.getAttribute('fill'))).size).toBeGreaterThan(1);
  });

  it.each(['maple', 'oval', 'snowflake'] as const)('reuses the layout for %s', (shape) => {
    const selected = new DOMParser().parseFromString(
      renderToStaticMarkup(<AutumnLeaves shape={shape} />),
      'text/html',
    );
    const particles = [...selected.querySelectorAll('[data-testid="autumn-leaf"]')];
    expect(particles.map((particle) => particle.getAttribute('style'))).toEqual(
      leaves.map((leaf) => leaf.getAttribute('style')),
    );
    const paths = particles.map((particle) => particle.querySelector('svg > path')!);
    expect(new Set(paths.map((path) => path.getAttribute('d'))).size).toBe(1);
    if (shape === 'snowflake') {
      expect(paths.every((path) => path.getAttribute('fill') === 'none')).toBe(true);
      expect(paths.every((path) => path.getAttribute('stroke') === 'currentColor')).toBe(true);
    }
  });
});
