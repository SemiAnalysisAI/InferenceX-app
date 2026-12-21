// @test-environment jsdom
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { describe, expect, it } from 'bun:test';

import { ENGINE_LOGO_LIST } from './engine-logo-marks';
import {
  drawEngineLogos,
  engineLogoWidth,
  engineLogoWidthDelta,
  reserveEngineLogos,
  splitEngineLogos,
} from './engine-logos';

const SVG_NS = 'http://www.w3.org/2000/svg';

function pillText(...segments: string[]): SVGTextElement {
  const text = document.createElementNS(SVG_NS, 'text');
  text.setAttribute('font-size', '12');
  for (const segment of segments) {
    const tspan = document.createElementNS(SVG_NS, 'tspan');
    tspan.textContent = segment;
    text.append(tspan);
  }
  return text;
}

const ids = (label: string) =>
  splitEngineLogos(label).map((part) => (typeof part === 'string' ? part : `<${part.id}>`));

describe('splitEngineLogos', () => {
  it('replaces each engine name with its logo', () => {
    expect(ids('GB300 NVL72 (Dynamo SGLang)')).toEqual(['GB300 NVL72 (Dynamo ', '<sglang>', ')']);
    expect(ids('MI355X (MoRI SGLang)')).toEqual(['MI355X (MoRI ', '<sglang>', ')']);
    expect(ids('B200 (vLLM)')).toEqual(['B200 (', '<vllm>', ')']);
    expect(ids('B200 (SMG TokenSpeed)')).toEqual(['B200 (SMG ', '<tokenspeed>', ')']);
    expect(ids('MI355X (GPT-Ada)')).toEqual(['MI355X (', '<gpt-ada>', ')']);
    expect(ids('GB300 NVL72 (Dynamo GPT-Ada)')).toEqual(['GB300 NVL72 (Dynamo ', '<gpt-ada>', ')']);
  });

  it('keeps other engines and partial words as text', () => {
    expect(ids('GB200 NVL72 (Dynamo TRTLLM)')).toEqual(['GB200 NVL72 (Dynamo TRTLLM)']);
    expect(ids('MI355X (ATOM¹)')).toEqual(['MI355X (ATOM¹)']);
    expect(ids('vLLMx SGLang-dev')).toEqual(['vLLMx SGLang-dev']);
  });
});

describe('reserveEngineLogos', () => {
  it('hides a wordmark engine behind a transparent slot sized to its logo', () => {
    const text = pillText('B200', ' (vLLM)');
    expect(reserveEngineLogos(text)).toBe(1);
    const slot = text.querySelector<SVGTSpanElement>('tspan.engine-logo-slot');
    expect(slot?.dataset.engine).toBe('vllm');
    expect(slot?.getAttribute('fill-opacity')).toBe('0');
    expect(Number(slot?.getAttribute('textLength'))).toBeGreaterThan(20);
    expect(text.textContent).toBe('B200 (vLLM)');
  });

  it('keeps the slot on the baseline of a vertically centered label', () => {
    const text = pillText('TPU7x (vLLM) · 2026-12-18');
    text.setAttribute('dominant-baseline', 'central');
    reserveEngineLogos(text);
    const slot = text.querySelector<SVGTSpanElement>('tspan.engine-logo-slot');
    expect(slot?.getAttribute('dominant-baseline')).toBe('central');
  });

  it('leaves the SGLang name visible with a gap for its icon', () => {
    const text = pillText('B200', ' (Dynamo SGLang)');
    expect(reserveEngineLogos(text)).toBe(1);
    const slot = text.querySelector<SVGTSpanElement>('tspan.engine-logo-slot');
    expect(slot?.dataset.engine).toBe('sglang');
    expect(slot?.hasAttribute('fill-opacity')).toBe(false);
    expect(Number(slot?.getAttribute('dx'))).toBeGreaterThan(10);
    expect(text.textContent).toBe('B200 (Dynamo SGLang)');
  });

  it('keeps the icon before a TokenSpeed name cut off with an ellipsis', () => {
    const text = pillText('MI355X FP4', ' (TokenSp…)');
    expect(reserveEngineLogos(text)).toBe(1);
    const slot = text.querySelector<SVGTSpanElement>('tspan.engine-logo-slot');
    expect(slot?.dataset.engine).toBe('tokenspeed');
    expect(slot?.textContent).toBe('TokenSp…');
    expect(Number(slot?.getAttribute('dx'))).toBeGreaterThan(10);
    expect(text.textContent).toBe('MI355X FP4 (TokenSp…)');
  });

  it('does not take a short or unrelated cut-off word for an engine', () => {
    for (const label of ['B200 (To…)', 'B200 (TRT…)', 'B200 (vL…)', 'B200 (TokenSpeedy…)'])
      expect(reserveEngineLogos(pillText(label))).toBe(0);
  });

  it('counts existing slots without nesting them again', () => {
    const text = pillText('H100 (SGLang vLLM)');
    reserveEngineLogos(text);
    expect(reserveEngineLogos(text)).toBe(2);
    expect(text.querySelectorAll('tspan.engine-logo-slot')).toHaveLength(2);
  });

  it('leaves labels without a logo untouched', () => {
    const text = pillText('GB300 NVL72', ' (TRTLLM)', ' (ATOM¹)');
    expect(reserveEngineLogos(text)).toBe(0);
    expect(text.querySelector('.engine-logo-slot')).toBeNull();
  });
});

const logo = (id: string) => ENGINE_LOGO_LIST.find((entry) => entry.id === id)!;

describe('logo sizing', () => {
  it('sets the vLLM wordmark at cap height on the baseline', () => {
    expect(logo('vllm').heightEm).toBe(0.7);
    expect(logo('vllm').belowEm).toBe(0);
  });

  it('centers the SGLang icon on the cap height with room on both sides', () => {
    const { heightEm, belowEm, marginStartEm = 0, marginEndEm = 0 } = logo('sglang');
    expect(heightEm - belowEm - heightEm / 2).toBeCloseTo(0.7 / 2, 5);
    expect(heightEm).toBeLessThanOrEqual(0.9);
    // The icon must not touch the opening parenthesis before it.
    expect(marginStartEm).toBeGreaterThan(0.1);
    expect(marginEndEm).toBeGreaterThanOrEqual(marginStartEm);
    expect(marginEndEm).toBeLessThan(2 * marginStartEm);
  });

  it('counts margins in the logo width', () => {
    const sglang = logo('sglang');
    const [w, h] = sglang.viewBox.split(' ').slice(2).map(Number);
    const margins = (sglang.marginStartEm ?? 0) + (sglang.marginEndEm ?? 0);
    expect(engineLogoWidth(sglang, 10)).toBeCloseTo(((sglang.heightEm * w) / h + margins) * 10, 5);
  });
});

/** A pill text whose characters sit on a 12px line, which jsdom cannot lay out. */
function laidOutPill(label: string): { parent: SVGGElement; text: SVGTextElement } {
  const parent = document.createElementNS(SVG_NS, 'g');
  const text = pillText(label);
  parent.append(text);
  reserveEngineLogos(text);
  Object.assign(text, {
    getExtentOfChar: (index: number) => ({ x: index * 7, y: 0, width: 7, height: 12 }),
  });
  return { parent, text };
}

const SGLANG_LIGHT_FILL = '#FADDCD';

/** Every hex `--background` a theme in globals.css paints charts and legends on. */
function themeBackgrounds(): string[] {
  const css = readFileSync(resolve(import.meta.dirname, '../../app/globals.css'), 'utf8');
  return [...css.matchAll(/--background:\s*(?<hex>#[0-9a-f]{6})\b/giu)].map(
    (match) => match.groups?.hex ?? '',
  );
}

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = Number.parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.039_28 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

const drawnFills = (parent: Element) =>
  [...parent.querySelectorAll('g.engine-logo path')].map((path) => path.getAttribute('fill'));

describe('drawEngineLogos', () => {
  it('draws the SGLang icon two-toned, with an outline that holds 3:1 on every theme', () => {
    const { parent, text } = laidOutPill('MI355X (SGLang)');
    drawEngineLogos(parent, text, 'white');
    const fills = new Set(drawnFills(parent));
    expect(fills.size).toBe(2);
    expect(fills.has(SGLANG_LIGHT_FILL)).toBe(true);
    const [outline] = [...fills].filter((fill) => fill !== SGLANG_LIGHT_FILL) as string[];
    const backgrounds = themeBackgrounds();
    expect(backgrounds.length).toBeGreaterThan(5);
    for (const background of [...backgrounds, SGLANG_LIGHT_FILL]) {
      expect(contrast(outline, background)).toBeGreaterThanOrEqual(3);
    }
  });

  it('draws the TokenSpeed T in the text color and its S at 3:1 on every theme', () => {
    const { parent, text } = laidOutPill('GB200 (TokenSpeed)');
    drawEngineLogos(parent, text, 'white');
    const [t, s] = drawnFills(parent) as string[];
    expect(t).toBe('white');
    for (const background of themeBackgrounds()) {
      expect(contrast(s, background)).toBeGreaterThanOrEqual(3);
    }
  });

  it('draws the SGLang icon on a colored pill as a text-colored outline over a faint tint', () => {
    const { parent, text } = laidOutPill('MI355X (SGLang)');
    drawEngineLogos(parent, text, 'white');
    const inColor = drawnFills(parent).length;
    drawEngineLogos(parent, text, 'white', { onColor: true });
    const mono = drawnFills(parent);
    expect(mono.every((fill) => fill === 'white')).toBe(true);
    expect(mono).toHaveLength(inColor);
    // Only the light fill is a translucent tint, so the outline stays distinct from the inside.
    const opacities = [...parent.querySelectorAll('g.engine-logo path')].map((path) =>
      path.getAttribute('fill-opacity'),
    );
    expect(opacities.filter((opacity) => opacity !== null)).toHaveLength(1);
    expect(Number(opacities.find((opacity) => opacity !== null))).toBeLessThan(0.5);
  });

  it('places the SGLang icon in the gap before the name', () => {
    const { parent, text } = laidOutPill('MI355X (SGLang)');
    drawEngineLogos(parent, text, 'white');
    const sglang = logo('sglang');
    const [minX, height] = sglang.viewBox
      .split(' ')
      .map(Number)
      .filter((_, i) => i % 3 === 0);
    const scale = (sglang.heightEm * 12) / height;
    const transform = parent.querySelector('g.engine-logo')?.getAttribute('transform') ?? '';
    const left = Number(/translate\((?<x>[-\d.]+),/u.exec(transform)?.groups?.x) + minX * scale;
    const nameStart = 'MI355X ('.length * 7;
    const iconStart = nameStart - engineLogoWidth(sglang, 12) + (sglang.marginStartEm ?? 0) * 12;
    expect(left).toBeCloseTo(iconStart, 5);
  });
});

describe('engineLogoWidthDelta', () => {
  it('swaps each engine name width for its logo width', () => {
    const delta = engineLogoWidthDelta('B200 (vLLM)', 10, () => 20);
    expect(delta).toBeCloseTo(((0.7 * 308.4) / 93.75 + 0.05 + 0.03) * 10 - 20, 5);
    const sglang = engineLogoWidthDelta('B200 (SGLang)', 10, () => 20);
    expect(sglang).toBeGreaterThan(0);
    expect(sglang).toBeLessThan(20);
    expect(engineLogoWidthDelta('B200 (TRTLLM)', 10, () => 20)).toBe(0);
  });
});
