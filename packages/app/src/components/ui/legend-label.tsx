import React from 'react';

import {
  ENGINE_LOGO_TOKEN,
  PREFIX_GAP_EM,
  engineLogoFor,
  type EngineLogo,
} from '@/lib/d3-chart/engine-logos';

/**
 * An engine logo; the parts that follow the text use currentColor. A `replace` logo keeps its
 * word as zero-size SVG text so the label still reads the same. Not an SVG <title>: Next.js
 * client navigation writes the page title into the first <title> in the document.
 */
function EngineLogoMark({ logo }: { logo: EngineLogo }): React.ReactNode {
  const replace = logo.mode === 'replace';
  return (
    <svg
      role={replace ? 'img' : undefined}
      aria-label={replace ? logo.word : undefined}
      aria-hidden={replace ? undefined : true}
      data-testid="legend-engine-logo"
      data-engine={logo.word}
      viewBox={logo.box.join(' ')}
      className="inline-block w-auto align-baseline"
      style={{
        height: `${logo.heightEm}em`,
        marginRight: replace ? undefined : `${PREFIX_GAP_EM}em`,
      }}
    >
      {replace && (
        <text fontSize="0" fill="none">
          {logo.word}
        </text>
      )}
      <g dangerouslySetInnerHTML={{ __html: logo.markup }} />
    </svg>
  );
}

/** Renders a legend label, drawing engine logos in place of (or before) their names. */
export function LegendLabel({ label }: { label: string }): React.ReactNode {
  const parts = label.split(ENGINE_LOGO_TOKEN);
  if (parts.length === 1) return label;
  return parts.flatMap((part, i) => {
    const logo = i % 2 === 1 ? engineLogoFor(part) : undefined;
    if (!logo) return part ? [part] : [];
    const mark = <EngineLogoMark key={i} logo={logo} />;
    return logo.mode === 'prefix' ? [mark, part] : [mark];
  });
}
