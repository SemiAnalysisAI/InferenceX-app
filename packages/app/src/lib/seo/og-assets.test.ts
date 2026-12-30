import { describe, expect, it, mock } from 'bun:test';

const actual = { ...(await import('node:fs/promises')) };
let broken = false;
let reads = 0;
mock.module('node:fs/promises', () => ({
  ...actual,
  readFile: (path: Parameters<typeof actual.readFile>[0], ...rest: unknown[]) => {
    reads++;
    if (broken) {
      return Promise.reject(
        Object.assign(new Error('EMFILE: too many open files'), { code: 'EMFILE' }),
      );
    }
    return (actual.readFile as (...args: unknown[]) => Promise<Buffer>)(path, ...rest);
  },
}));

const { getCjkFonts, getLogoSrc } = await import('./og-assets');

describe('og-assets', () => {
  it('reads the logo again after a failed read', async () => {
    broken = true;
    expect(await getLogoSrc()).toBeNull();
    broken = false;
    expect(await getLogoSrc()).toStartWith('data:image/png;base64,');
    const settled = reads;
    await getLogoSrc();
    expect(reads).toBe(settled);
  });

  it('reads the CJK fonts again after a failed read', async () => {
    broken = true;
    await expect(getCjkFonts()).rejects.toThrow('EMFILE');
    broken = false;
    const fonts = await getCjkFonts();
    expect(fonts.map((font) => font.weight)).toEqual([400, 800]);
    expect(fonts.every((font) => font.data.byteLength > 0)).toBe(true);
    const settled = reads;
    await getCjkFonts();
    expect(reads).toBe(settled);
  });
});
