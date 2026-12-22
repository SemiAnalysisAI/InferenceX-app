import { describe, expect, it, mock } from 'bun:test';

const actual = { ...(await import('shiki/core')) };
let broken = false;
let loads = 0;
mock.module('shiki/core', () => ({
  ...actual,
  createHighlighterCore: (...args: Parameters<typeof actual.createHighlighterCore>) => {
    loads++;
    if (broken) return Promise.reject(new Error('Failed to load chunk'));
    return actual.createHighlighterCore(...args);
  },
}));

const { compileBlogMdx } = await import('./blog-mdx');

describe('compileBlogMdx', () => {
  it('loads the highlighter again after a failed load', async () => {
    broken = true;
    await expect(compileBlogMdx('# Title')).rejects.toThrow('Failed to load chunk');
    broken = false;
    const compiled = await compileBlogMdx('# Title');
    expect(compiled.content).toBeDefined();
    expect(loads).toBe(2);
    await compileBlogMdx('# Again');
    expect(loads).toBe(2);
  });
});
