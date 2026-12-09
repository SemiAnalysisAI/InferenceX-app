import { describe, expect, it } from 'bun:test';
import { ARROWS, consumesArrow, KONAMI } from './konami';

const typeKeys = (keys: string[]) => {
  let sequence = '';
  return keys.map((key) => {
    const held = consumesArrow(sequence, key);
    sequence = (sequence + (ARROWS[key] ?? key.toLowerCase())).slice(-10);
    return held;
  });
};

describe('consumesArrow', () => {
  it('lets a reader who scrolls up twice and then down keep every scroll', () => {
    expect(typeKeys(['ArrowUp', 'ArrowUp', 'ArrowDown', 'ArrowDown'])).toEqual([
      false,
      false,
      false,
      false,
    ]);
  });

  it('holds the arrows that carry the code on past ↑↑↓↓', () => {
    const held = typeKeys([
      'ArrowUp',
      'ArrowUp',
      'ArrowDown',
      'ArrowDown',
      'ArrowLeft',
      'ArrowRight',
      'ArrowLeft',
      'ArrowRight',
    ]);
    expect(held).toEqual([false, false, false, false, true, true, true, true]);
  });

  it('releases an arrow that breaks the code', () => {
    expect(consumesArrow('↑↑↓↓', 'ArrowUp')).toBe(false);
    expect(consumesArrow('↑↑↓↓←', 'ArrowLeft')).toBe(false);
  });

  it('never holds letters, which finish the code without scrolling', () => {
    expect(consumesArrow(KONAMI.slice(0, 8), 'b')).toBe(false);
  });
});
