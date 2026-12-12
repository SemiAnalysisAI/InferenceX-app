import React from 'react';

import { type EngineLogo, splitEngineLogos } from '@/lib/d3-chart/engine-logos';

/**
 * An engine logo; paths without a brand color follow the surrounding text color. Zero-size SVG
 * text keeps the engine name in the label's text without taking up layout space. Not an SVG
 * <title>: Next.js client navigation writes the page title into the first <title> in the document.
 */
function EngineLogoMark({ logo }: { logo: EngineLogo }): React.ReactNode {
  return (
    <svg
      role="img"
      aria-label={logo.leadingIcon ? undefined : logo.token}
      aria-hidden={logo.leadingIcon ? true : undefined}
      data-testid="legend-engine-logo"
      data-engine={logo.id}
      viewBox={logo.viewBox}
      className="inline-block w-auto"
      style={{
        height: `${logo.heightEm}em`,
        verticalAlign: `-${logo.belowEm}em`,
        marginInlineStart: `${logo.marginStartEm ?? 0}em`,
        marginInlineEnd: `${logo.marginEndEm ?? 0}em`,
      }}
    >
      {!logo.leadingIcon && (
        <text fontSize="0" fill="none">
          {logo.token}
        </text>
      )}
      {logo.paths.map((path, i) => (
        <path key={i} fillRule="evenodd" fill={path.fill ?? 'currentColor'} d={path.d} />
      ))}
    </svg>
  );
}

/** Renders a legend label, drawing each engine's logo in place of its name. */
export function LegendLabel({ label }: { label: string }): React.ReactNode {
  const parts = splitEngineLogos(label);
  if (parts.length === 1 && typeof parts[0] === 'string') return label;
  return parts.map((part, i) => {
    if (typeof part === 'string') return part;
    if (!part.leadingIcon) return <EngineLogoMark key={i} logo={part} />;
    return (
      <React.Fragment key={i}>
        <EngineLogoMark logo={part} />
        {part.token}
      </React.Fragment>
    );
  });
}
