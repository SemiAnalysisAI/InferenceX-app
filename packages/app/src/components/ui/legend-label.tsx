import React from 'react';

import { VLLM_TOKEN, VLLM_WORDMARK } from '@/lib/d3-chart/vllm-wordmark';

/**
 * The full vLLM logo; its "LLM" letters follow the surrounding text color. Zero-size SVG text
 * keeps "vLLM" in the label's text without taking up layout space. Not an SVG <title>: Next.js
 * client navigation writes the page title into the first <title> in the document.
 */
function VllmWordmark(): React.ReactNode {
  return (
    <svg
      role="img"
      aria-label="vLLM"
      data-testid="legend-vllm-logo"
      viewBox={VLLM_WORDMARK.viewBox}
      className="inline-block h-[0.74em] w-auto align-baseline"
    >
      <text fontSize="0" fill="none">
        vLLM
      </text>
      {VLLM_WORDMARK.marks.map((mark) => (
        <path key={mark.fill} fill={mark.fill} d={mark.d} />
      ))}
      <path fill="currentColor" d={VLLM_WORDMARK.letters} />
    </svg>
  );
}

/** Renders a legend label, drawing the vLLM logo in place of the word "vLLM". */
export function LegendLabel({ label }: { label: string }): React.ReactNode {
  const parts = label.split(VLLM_TOKEN);
  if (parts.length === 1) return label;
  return parts.flatMap((part, i) => (i === 0 ? [part] : [<VllmWordmark key={i} />, part]));
}
