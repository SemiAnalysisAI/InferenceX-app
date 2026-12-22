import { describe, expect, it } from 'bun:test';

import {
  SYSTOLIC_ROLE_CLASSES,
  SYSTOLIC_ROLE_COLORS,
  SYSTOLIC_ROLE_STYLE,
  SYSTOLIC_ROLES,
  SYSTOLIC_SURFACE,
  SYSTOLIC_TOKENS,
  systolicRoleColors,
} from './colors';

const channel = (value: number) =>
  value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((start) =>
    channel(Number.parseInt(hex.slice(start, start + 2), 16) / 255),
  );
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG 2 contrast ratio of two sRGB colours. */
function contrast(a: string, b: string): number {
  const [low, high] = [luminance(a), luminance(b)].toSorted((x, y) => x - y);
  return (high + 0.05) / (low + 0.05);
}

describe('systolic array role colours', () => {
  it('measures contrast as WCAG does', () => {
    expect(contrast('#000000', '#ffffff')).toBeCloseTo(21, 5);
    expect(contrast('#767676', '#ffffff')).toBeCloseTo(4.54, 2);
  });

  it.each(['light', 'dark'] as const)('keeps every role legible in the %s theme', (theme) => {
    const colors = systolicRoleColors(theme);
    const surface = SYSTOLIC_SURFACE[theme];
    for (const role of SYSTOLIC_ROLES) {
      const { fill, stroke, text, ink } = colors[role];
      for (const color of [fill, stroke, text, ink]) expect(color).toMatch(/^#[0-9a-f]{6}$/u);
      // The label inside a cell, and the role's name in running text.
      expect(contrast(text, fill)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(ink, surface)).toBeGreaterThanOrEqual(4.5);
      // A cell outline and an active wire are marks, held to 3:1 against the card.
      expect(contrast(stroke, surface)).toBeGreaterThanOrEqual(3);
    }
  });

  it.each(['light', 'dark'] as const)('gives the three roles distinct colours in %s', (theme) => {
    const colors = systolicRoleColors(theme);
    for (const token of ['fill', 'stroke', 'text', 'ink'] as const)
      expect(new Set(SYSTOLIC_ROLES.map((role) => colors[role][token])).size).toBe(3);
  });

  it('hands the drawing references that CSS resolves per theme', () => {
    const classes = SYSTOLIC_ROLE_CLASSES.split(' ');
    for (const role of SYSTOLIC_ROLES)
      for (const token of SYSTOLIC_TOKENS) {
        const name = `--systolic-${role}-${token}`;
        expect(SYSTOLIC_ROLE_COLORS[role][token]).toBe(`var(${name})`);
        // Both themes' values are written on the element, and one class per theme picks between them.
        expect(SYSTOLIC_ROLE_STYLE[`${name}-light`]).toBe(systolicRoleColors('light')[role][token]);
        expect(SYSTOLIC_ROLE_STYLE[`${name}-dark`]).toBe(systolicRoleColors('dark')[role][token]);
        expect(classes).toContain(`[${name}:var(${name}-light)]`);
        expect(classes).toContain(`dark:[${name}:var(${name}-dark)]`);
      }
    expect(Object.keys(SYSTOLIC_ROLE_STYLE)).toHaveLength(24);
    expect(classes).toHaveLength(24);
    expect(new Set(classes).size).toBe(24);
  });

  it('uses the artifact palette: x green, y orange, z purple', () => {
    expect(systolicRoleColors('light').x.stroke).toBe('#1d9e75');
    expect(systolicRoleColors('light').y.stroke).toBe('#d85a30');
    expect(systolicRoleColors('light').z.stroke).toBe('#7f77dd');
    expect(systolicRoleColors('dark').x.stroke).toBe('#5dcaa5');
    expect(systolicRoleColors('dark').y.stroke).toBe('#f0997b');
    expect(systolicRoleColors('dark').z.stroke).toBe('#afa9ec');
  });
});
