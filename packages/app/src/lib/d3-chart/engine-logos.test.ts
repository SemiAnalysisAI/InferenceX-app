// @test-environment jsdom
import { describe, expect, it } from 'bun:test';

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
    expect(ids('B200 (llm-d vLLM)')).toEqual(['B200 (', '<llmd>', ' ', '<vllm>', ')']);
    expect(ids('MI355X (MoRI SGLang)')).toEqual(['MI355X (', '<mori>', ' ', '<sglang>', ')']);
    expect(ids('B300 (Mooncake ATOMesh¹)')).toEqual(['B300 (', '<mooncake>', ' ATOMesh¹)']);
    expect(ids('B200 (TokenSpeed)')).toEqual(['B200 (', '<tokenspeed>', ')']);
    expect(ids('B200 (TileRT)')).toEqual(['B200 (', '<tilert>', ')']);
  });

  it('keeps TRTLLM, ATOM and partial words as text', () => {
    expect(ids('GB200 NVL72 (Dynamo TRTLLM)')).toEqual(['GB200 NVL72 (Dynamo TRTLLM)']);
    expect(ids('MI355X (ATOM¹)')).toEqual(['MI355X (ATOM¹)']);
    expect(ids('vLLMx SGLang-dev')).toEqual(['vLLMx SGLang-dev']);
  });
});

describe('reserveEngineLogos', () => {
  it('hides each engine in a segmented label behind a transparent slot sized to its logo', () => {
    const text = pillText('B200', ' (Dynamo SGLang)');
    expect(reserveEngineLogos(text)).toBe(1);
    const slot = text.querySelector<SVGTSpanElement>('tspan.engine-logo-slot');
    expect(slot?.dataset.engine).toBe('sglang');
    expect(slot?.getAttribute('fill-opacity')).toBe('0');
    expect(Number(slot?.getAttribute('textLength'))).toBeGreaterThan(30);
    expect(text.textContent).toBe('B200 (Dynamo SGLang)');
  });

  it('counts existing slots without nesting them again', () => {
    const text = pillText('H100 (llm-d vLLM)');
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

describe('engineLogoWidthDelta', () => {
  it('swaps each engine name width for its logo width', () => {
    const delta = engineLogoWidthDelta('B200 (vLLM)', 10, () => 20);
    const [, vllm] = splitEngineLogos('B200 (vLLM)');
    expect(delta).toBeCloseTo(engineLogoWidth(vllm as Exclude<typeof vllm, string>, 10) - 20, 5);
    expect(engineLogoWidthDelta('B200 (TRTLLM)', 10, () => 20)).toBe(0);
  });
});
