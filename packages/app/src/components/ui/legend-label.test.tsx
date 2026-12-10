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
  it('draws each engine logo in place of its name', () => {
    const el = render('B200 (llm-d vLLM)');
    const logos = [...el.querySelectorAll('svg[data-testid="legend-engine-logo"]')];
    expect(logos.map((logo) => logo.getAttribute('aria-label'))).toEqual(['llm-d', 'vLLM']);
    expect(el.querySelector('title')).toBeNull();
    expect(el.textContent).toBe('B200 (llm-d vLLM)');
  });

  it('renders labels without a logo as plain text', () => {
    const el = render('B300 (Dynamo TRTLLM)');
    expect(el.querySelector('svg')).toBeNull();
    expect(el.textContent).toBe('B300 (Dynamo TRTLLM)');
  });
});
