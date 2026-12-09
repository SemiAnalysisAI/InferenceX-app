// @test-environment jsdom
import { describe, expect, it } from 'bun:test';

import { reserveInlineLogoSlots } from './line-label-layer';

const SVG_NS = 'http://www.w3.org/2000/svg';

function pillText(...segments: string[]): SVGTextElement {
  const text = document.createElementNS(SVG_NS, 'text');
  for (const segment of segments) {
    const tspan = document.createElementNS(SVG_NS, 'tspan');
    tspan.textContent = segment;
    text.append(tspan);
  }
  return text;
}

describe('reserveInlineLogoSlots', () => {
  it('replaces vLLM in a segmented pill with one slot per mention', () => {
    const text = pillText('B200', ' (Dynamo vLLM)');
    const slots = reserveInlineLogoSlots(text);
    expect(text.textContent).toBe('B200 (Dynamo \u2003)');
    expect(slots).toEqual([13]);
  });

  it('leaves labels without vLLM untouched', () => {
    const text = pillText('GB300 NVL72', ' (SGLang)');
    expect(reserveInlineLogoSlots(text)).toEqual([]);
    expect(text.textContent).toBe('GB300 NVL72 (SGLang)');
  });

  it('does not match vLLM inside a longer word', () => {
    const text = pillText('MI355X', ' (vLLMx)');
    expect(reserveInlineLogoSlots(text)).toEqual([]);
  });
});
