import React from 'react';

const VLLM_TOKEN = /\bvLLM\b/;

/** Renders a legend label, drawing the vLLM mark in place of the word "vLLM". */
export function LegendLabel({ label }: { label: string }): React.ReactNode {
  const parts = label.split(VLLM_TOKEN);
  if (parts.length === 1) return label;
  return parts.flatMap((part, i) =>
    i === 0
      ? [part]
      : [
          <img
            key={i}
            src="/logos/vllm.svg"
            alt="vLLM"
            data-testid="legend-vllm-logo"
            className="inline-block size-4 align-[-0.2em]"
            draggable={false}
          />,
          part,
        ],
  );
}
