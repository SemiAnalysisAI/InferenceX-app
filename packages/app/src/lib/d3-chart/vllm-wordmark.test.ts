// @test-environment jsdom
import { describe, expect, it } from 'bun:test';

import { reserveVllmWordmarks } from './vllm-wordmark';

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

describe('reserveVllmWordmarks', () => {
  it('hides each vLLM in a segmented label behind a transparent slot', () => {
    const text = pillText('B200', ' (Dynamo vLLM)');
    expect(reserveVllmWordmarks(text)).toBe(1);
    const slot = text.querySelector('tspan.vllm-slot');
    expect(slot?.getAttribute('fill-opacity')).toBe('0');
    expect(text.textContent).toBe('B200 (Dynamo vLLM)');
  });

  it('counts existing slots without nesting them again', () => {
    const text = pillText('H100 (vLLM)');
    reserveVllmWordmarks(text);
    expect(reserveVllmWordmarks(text)).toBe(1);
    expect(text.querySelectorAll('tspan.vllm-slot')).toHaveLength(1);
  });

  it('leaves other labels untouched', () => {
    const text = pillText('GB300 NVL72', ' (SGLang)', ' (vLLMx)');
    expect(reserveVllmWordmarks(text)).toBe(0);
    expect(text.querySelector('.vllm-slot')).toBeNull();
  });
});
