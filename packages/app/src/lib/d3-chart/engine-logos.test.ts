// @test-environment jsdom
import { describe, expect, it } from 'bun:test';

import { ENGINE_LOGO_LIST } from './engine-logo-marks';
import {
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
  });

  it('keeps other engines and partial words as text', () => {
    expect(ids('GB200 NVL72 (Dynamo TRTLLM)')).toEqual(['GB200 NVL72 (Dynamo TRTLLM)']);
    expect(ids('MI355X (ATOM¹)')).toEqual(['MI355X (ATOM¹)']);
    expect(ids('B200 (SMG TokenSpeed)')).toEqual(['B200 (SMG TokenSpeed)']);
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

  it('leaves the SGLang name visible with a gap for its icon', () => {
    const text = pillText('B200', ' (Dynamo SGLang)');
    expect(reserveEngineLogos(text)).toBe(1);
    const slot = text.querySelector<SVGTSpanElement>('tspan.engine-logo-slot');
    expect(slot?.dataset.engine).toBe('sglang');
    expect(slot?.hasAttribute('fill-opacity')).toBe(false);
    expect(Number(slot?.getAttribute('dx'))).toBeGreaterThan(10);
    expect(text.textContent).toBe('B200 (Dynamo SGLang)');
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

  it('centers the SGLang icon on the cap height with a gap before the name', () => {
    const { heightEm, belowEm, marginEndEm } = logo('sglang');
    expect(heightEm - belowEm - heightEm / 2).toBeCloseTo(0.7 / 2, 5);
    expect(heightEm).toBeLessThanOrEqual(0.8);
    expect(marginEndEm).toBeGreaterThan(0);
  });

  it('counts margins in the logo width', () => {
    const sglang = logo('sglang');
    const [w, h] = sglang.viewBox.split(' ').slice(2).map(Number);
    expect(engineLogoWidth(sglang, 10)).toBeCloseTo(((0.8 * w) / h + 0.05 + 0.25) * 10, 5);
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
