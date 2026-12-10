// @test-environment jsdom
import { describe, expect, it } from 'bun:test';

import { ENGINE_LOGO_DATA } from './engine-logo-data';
import { ENGINE_LOGO_TOKEN, engineLogoWidthDelta, reserveEngineLogos } from './engine-logos';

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

const measure = (text: string) => text.length * 6;

const slots = (text: SVGTextElement) =>
  [...text.querySelectorAll('tspan.engine-logo-slot')].map((slot) => ({
    engine: (slot as SVGElement).dataset.engine,
    text: slot.textContent,
  }));

describe('reserveEngineLogos', () => {
  it('hides each logo word in a segmented label behind a transparent slot', () => {
    const text = pillText('B200', ' (MoRI SGLang)');
    expect(reserveEngineLogos(text)).toBe(2);
    expect(slots(text)).toEqual([
      { engine: 'MoRI', text: 'MoRI' },
      { engine: 'SGLang', text: 'SGLang' },
    ]);
    const slot = text.querySelector('tspan.engine-logo-slot');
    expect(slot?.getAttribute('fill-opacity')).toBe('0');
    expect(Number(slot?.getAttribute('textLength'))).toBeGreaterThan(0);
    expect(text.textContent).toBe('B200 (MoRI SGLang)');
  });

  it('keeps a prefix mark word visible after its slot', () => {
    const text = pillText('GB300 NVL72 (Dynamo vLLM)');
    expect(reserveEngineLogos(text)).toBe(2);
    expect(slots(text)).toEqual([
      { engine: 'Dynamo', text: 'Dynamo' },
      { engine: 'vLLM', text: 'vLLM' },
    ]);
    const dynamo = text.querySelector('tspan[data-engine="Dynamo"]');
    expect(Number(dynamo?.getAttribute('dx'))).toBeGreaterThan(0);
    expect(dynamo?.getAttribute('fill-opacity')).toBeNull();
    expect(text.textContent).toBe('GB300 NVL72 (Dynamo vLLM)');
  });

  it('counts existing slots without nesting them again', () => {
    const text = pillText('H100 (llm-d vLLM)');
    reserveEngineLogos(text);
    expect(reserveEngineLogos(text)).toBe(2);
    expect(text.querySelectorAll('tspan.engine-logo-slot')).toHaveLength(2);
  });

  it('leaves TRTLLM, ATOM and partial matches untouched', () => {
    const text = pillText('B200 (TRTLLM)', ' (ATOM¹)', ' (Mooncake ATOMesh¹)', ' (vLLMx)');
    expect(reserveEngineLogos(text)).toBe(0);
    expect(text.querySelector('.engine-logo-slot')).toBeNull();
  });
});

describe('ENGINE_LOGO_TOKEN', () => {
  it('matches every engine with a logo', () => {
    const label = 'vLLM SGLang Dynamo llm-d MoRI TokenSpeed TileRT';
    expect(label.split(ENGINE_LOGO_TOKEN).filter((_, i) => i % 2 === 1)).toEqual([
      'vLLM',
      'SGLang',
      'Dynamo',
      'llm-d',
      'MoRI',
      'TokenSpeed',
      'TileRT',
    ]);
  });
});

describe('engineLogoWidthDelta', () => {
  it('adds a prefix mark and swaps replaced words for their logo width', () => {
    expect(engineLogoWidthDelta('B200 (TRTLLM)', 12, measure)).toBe(0);
    expect(engineLogoWidthDelta('B200 (Dynamo TRTLLM)', 12, measure)).toBeGreaterThan(0);
  });
});

describe('ENGINE_LOGO_DATA', () => {
  it('carries no ids, styles or scripts that could clash across repeated logos', () => {
    for (const logo of ENGINE_LOGO_DATA) {
      expect(logo.markup).not.toMatch(/\sid=|<style|<script|url\(#/u);
    }
  });
});
