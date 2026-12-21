// @test-environment jsdom
import { afterEach, describe, expect, it } from 'bun:test';

import { lineColourFor } from '@/components/ui/editable-tco-badges';

afterEach(() => {
  document.body.innerHTML = '';
});

function mount(html: string): HTMLElement {
  document.body.innerHTML = html;
  return document.querySelector<HTMLElement>('#anchor')!;
}

describe('lineColourFor', () => {
  it('returns the stroke of the curve for the chip in the same chart card', () => {
    const anchor = mount(`
      <section>
        <svg>
          <path class="roofline-path" data-hw-key="gb300_dynamo-sglang" stroke="#111"></path>
          <path class="roofline-path" data-hw-key="b300_dynamo-sglang" stroke="oklch(0.55 0.15 145)"></path>
        </svg>
        <table><tr><td><span id="anchor"></span></td></tr></table>
      </section>
      <section><svg><path class="roofline-path" data-hw-key="b300_vllm" stroke="#999"></path></svg></section>
    `);
    expect(lineColourFor(anchor, 'b300')).toBe('oklch(0.55 0.15 145)');
    expect(lineColourFor(anchor, 'gb300')).toBe('#111');
  });

  it('prefers a visible curve and ignores gradient strokes', () => {
    const anchor = mount(`
      <div>
        <svg>
          <path class="roofline-path" data-hw-key="mi355x_vllm" stroke="#aaa" style="opacity: 0"></path>
          <path class="roofline-path" data-hw-key="mi355x_sglang" stroke="#c00"></path>
          <path class="roofline-path" data-hw-key="h200_vllm" stroke="url(#g)"></path>
        </svg>
        <span id="anchor"></span>
      </div>
    `);
    expect(lineColourFor(anchor, 'mi355x')).toBe('#c00');
    expect(lineColourFor(anchor, 'h200')).toBeNull();
  });

  it('returns null without a line chart or chip key', () => {
    const anchor = mount('<div><span id="anchor"></span></div>');
    expect(lineColourFor(anchor, 'b300')).toBeNull();
    expect(lineColourFor(anchor, undefined)).toBeNull();
  });
});
