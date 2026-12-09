import React from 'react';

import { VLLM_TOKEN, VLLM_WORDMARK } from '@/lib/d3-chart/vllm-wordmark';

/**
 * The full vLLM logo; its "LLM" letters follow the surrounding text color. The word stays as
 * visually hidden text, so the label's text, copy and accessible name still read "vLLM".
 */
function VllmWordmark(): React.ReactNode {
  return (
    <>
      <svg
        aria-hidden="true"
        data-testid="legend-vllm-logo"
        viewBox={VLLM_WORDMARK.viewBox}
        className="inline-block h-[0.74em] w-auto align-baseline"
      >
        {VLLM_WORDMARK.marks.map((mark) => (
          <path key={mark.fill} fill={mark.fill} d={mark.d} />
        ))}
        <path fill="currentColor" d={VLLM_WORDMARK.letters} />
      </svg>
      <span className="sr-only">vLLM</span>
    </>
  );
}

/** Renders a legend label, drawing the vLLM logo in place of the word "vLLM". */
export function LegendLabel({ label }: { label: string }): React.ReactNode {
  const parts = label.split(VLLM_TOKEN);
  if (parts.length === 1) return label;
  return parts.flatMap((part, i) => (i === 0 ? [part] : [<VllmWordmark key={i} />, part]));
}
