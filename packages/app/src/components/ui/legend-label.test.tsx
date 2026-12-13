// @test-environment jsdom
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it } from 'bun:test';

import { LegendLabel } from './legend-label';

function render(label: string): HTMLElement {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  const container = document.createElement('span');
  act(() => createRoot(container).render(<LegendLabel label={label} />));
  return container;
}

describe('LegendLabel', () => {
  it('draws the vLLM logo in place of its name and the SGLang icon before its name', () => {
    const el = render('B200 (SGLang vLLM)');
    const logos = [...el.querySelectorAll<SVGSVGElement>('svg[data-testid="legend-engine-logo"]')];
    expect(logos.map((logo) => logo.dataset.engine)).toEqual(['sglang', 'vllm']);
    expect(logos.map((logo) => logo.getAttribute('aria-label'))).toEqual([null, 'vLLM']);
    expect(el.querySelector('title')).toBeNull();
    expect(el.textContent).toBe('B200 (SGLang vLLM)');
  });

  it('sizes both logos to the cap height and spaces them with margins', () => {
    const el = render('B200 (SGLang vLLM)');
    const [sglang, vllm] = el.querySelectorAll<SVGSVGElement>(
      'svg[data-testid="legend-engine-logo"]',
    );
    expect(sglang.style.height).toBe('0.85em');
    expect(sglang.style.verticalAlign).toBe('-0.075em');
    expect(sglang.style.marginInlineEnd).toBe('0.2em');
    expect(vllm.style.height).toBe('0.7em');
    expect(vllm.style.marginInlineStart).toBe('0.05em');
  });

  it('renders labels without a logo as plain text', () => {
    const el = render('B300 (Dynamo TRTLLM)');
    expect(el.querySelector('svg')).toBeNull();
    expect(el.textContent).toBe('B300 (Dynamo TRTLLM)');
  });
});
