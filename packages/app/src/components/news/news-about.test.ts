import { existsSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'bun:test';

import { NEWS_ABOUT_ENDORSERS, NEWS_ABOUT_FACTS } from './news-about';

const PUBLIC = join(import.meta.dirname, '../../../public');

describe('NewsAbout', () => {
  it('counts only what the registries hold', () => {
    expect(NEWS_ABOUT_FACTS.chips).toBeGreaterThan(0);
    expect(NEWS_ABOUT_FACTS.models).toBeGreaterThan(0);
  });

  it('names the five endorsing companies in order, each with a shipped logo', () => {
    expect(NEWS_ABOUT_ENDORSERS.map(({ name }) => name)).toEqual([
      'OpenAI',
      'Microsoft',
      'Oracle',
      'Meta',
      'Amazon',
    ]);
    for (const { logo } of NEWS_ABOUT_ENDORSERS)
      expect(existsSync(join(PUBLIC, 'logos', logo))).toBe(true);
    expect(existsSync(join(PUBLIC, 'brand/social/home.jpg'))).toBe(true);
  });
});
