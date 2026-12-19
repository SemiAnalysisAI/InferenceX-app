import * as d3 from 'd3';

import { ENGINE_LOGO_LIST } from './engine-logo-marks';

export interface EngineLogo {
  id: string;
  /** The word in a chart label that the logo replaces. */
  token: string;
  viewBox: string;
  /** Logo height, in em of the surrounding text. */
  heightEm: number;
  /** How far the logo extends below the text baseline, in em. */
  belowEm: number;
  /** Space before and after the logo, in em. The viewBox is cropped to the ink, so spacing lives here. */
  marginStartEm?: number;
  marginEndEm?: number;
  /**
   * Draw the logo in the text color on colored line-label pills, where its brand colors would
   * blend into the series color. A path's `monoOpacity` draws it as a tint of the text color there.
   */
  monoOnColor?: boolean;
  /** The logo is an icon drawn before the engine name, which stays as text. */
  leadingIcon?: boolean;
  /** Paths in paint order; a path without a fill takes the surrounding text color. */
  paths: readonly { fill?: string; monoOpacity?: number; d: string }[];
}

const LOGO_BY_TOKEN = new Map(ENGINE_LOGO_LIST.map((logo) => [logo.token, logo]));
const LOGO_BY_ID = new Map(ENGINE_LOGO_LIST.map((logo) => [logo.id, logo]));
/** Engine names as whole words; tokens are letters, digits and hyphens, so none need escaping. */
const TOKEN_PATTERN = new RegExp(
  String.raw`(?<![\w-])(?:${[...LOGO_BY_TOKEN.keys()].toSorted((a, b) => b.length - a.length).join('|')})(?![\w-])`,
  'gu',
);
const SLOT_CLASS = 'engine-logo-slot';
const LOGO_CLASS = 'engine-logo';
/** Text center to baseline, in em: half a cap height. */
const CENTER_TO_BASELINE_EM = 0.36;

function viewBoxSize(logo: EngineLogo): {
  minX: number;
  minY: number;
  width: number;
  height: number;
} {
  const [minX, minY, width, height] = logo.viewBox.split(' ').map(Number);
  return { minX, minY, width, height };
}

/** Rendered logo width at `fontSize` px, including its margins. */
export function engineLogoWidth(logo: EngineLogo, fontSize: number): number {
  const { width, height } = viewBoxSize(logo);
  const margins = (logo.marginStartEm ?? 0) + (logo.marginEndEm ?? 0);
  return ((logo.heightEm * width) / height + margins) * fontSize;
}

/** A cut-off word, as a chart pill shortens it: at least three characters and an ellipsis. */
const TRUNCATED_PATTERN = /(?<![\w-])[\w-]{3,}…/gu;

interface LogoMatch {
  logo: EngineLogo;
  /** The label text the logo stands for: the engine name, or the start of it and an ellipsis. */
  text: string;
  index: number;
}

/**
 * Engine names in `label`. With `truncated`, a leading icon also marks the start of its name cut
 * off with an ellipsis, such as "TokenSp…", so a shortened pill keeps the icon.
 */
function matchEngineLogos(label: string, truncated: boolean): LogoMatch[] {
  const matches: LogoMatch[] = [];
  for (const match of label.matchAll(TOKEN_PATTERN))
    matches.push({ logo: LOGO_BY_TOKEN.get(match[0])!, text: match[0], index: match.index });
  if (truncated) {
    for (const match of label.matchAll(TRUNCATED_PATTERN)) {
      const prefix = match[0].slice(0, -1);
      const logo = ENGINE_LOGO_LIST.find(
        (candidate) =>
          candidate.leadingIcon === true &&
          candidate.token.length > prefix.length &&
          candidate.token.startsWith(prefix),
      );
      if (logo) matches.push({ logo, text: match[0], index: match.index });
    }
  }
  return matches.toSorted((a, b) => a.index - b.index);
}

function splitMatches(label: string, truncated: boolean): (string | LogoMatch)[] {
  const parts: (string | LogoMatch)[] = [];
  let last = 0;
  for (const match of matchEngineLogos(label, truncated)) {
    if (match.index > last) parts.push(label.slice(last, match.index));
    parts.push(match);
    last = match.index + match.text.length;
  }
  if (last < label.length) parts.push(label.slice(last));
  return parts;
}

/** Splits a label into text and the engine logos that replace engine names in it. */
export function splitEngineLogos(label: string): (string | EngineLogo)[] {
  return splitMatches(label, false).map((part) => (typeof part === 'string' ? part : part.logo));
}

/**
 * Width a label gains once its engine names are drawn as logos, counting a leading icon before a
 * name cut off with an ellipsis.
 */
export function engineLogoWidthDelta(
  label: string,
  fontSize: number,
  measure: (text: string) => number,
): number {
  let delta = 0;
  for (const part of splitMatches(label, true)) {
    if (typeof part !== 'string')
      delta +=
        engineLogoWidth(part.logo, fontSize) - (part.logo.leadingIcon ? 0 : measure(part.text));
  }
  return delta;
}

function fontSizeOf(text: SVGTextElement): number {
  const computed = typeof getComputedStyle === 'function' ? getComputedStyle(text).fontSize : '';
  return Number.parseFloat(computed || text.getAttribute('font-size') || '') || 0;
}

/**
 * Wraps each engine name in an SVG text element in a tspan that makes room for its logo: a
 * transparent slot sized to a wordmark, or a gap before the name for a leading icon. The text keeps
 * its accessible name, and `drawEngineLogos` paints the logos into the reserved space.
 */
export function reserveEngineLogos(text: SVGTextElement): number {
  let count = 0;
  const textNodes: Text[] = [];
  const collect = (node: Node) => {
    if (node.nodeType === 3) textNodes.push(node as Text);
    else if (node instanceof Element && node.classList.contains(SLOT_CLASS)) count += 1;
    else for (const child of node.childNodes) collect(child);
  };
  collect(text);
  const fontSize = fontSizeOf(text);
  const baseline = text.getAttribute('dominant-baseline');
  for (const node of textNodes) {
    const parts = splitMatches(node.data, true);
    if (parts.every((part) => typeof part === 'string')) continue;
    const doc = node.ownerDocument;
    const fragment = doc.createDocumentFragment();
    for (const part of parts) {
      if (typeof part === 'string') {
        fragment.append(doc.createTextNode(part));
        continue;
      }
      const { logo } = part;
      const slot = doc.createElementNS('http://www.w3.org/2000/svg', 'tspan');
      slot.setAttribute('class', SLOT_CLASS);
      slot.dataset.engine = logo.id;
      // WebKit does not inherit dominant-baseline into a tspan, which would lift the slot off the line.
      if (baseline) slot.setAttribute('dominant-baseline', baseline);
      if (logo.leadingIcon) {
        // The name stays visible, shifted right to leave room for the icon.
        if (fontSize > 0) slot.setAttribute('dx', engineLogoWidth(logo, fontSize).toFixed(2));
      } else {
        slot.setAttribute('fill-opacity', '0');
        if (fontSize > 0) {
          slot.setAttribute('textLength', engineLogoWidth(logo, fontSize).toFixed(2));
          slot.setAttribute('lengthAdjust', 'spacingAndGlyphs');
        }
      }
      slot.textContent = part.text;
      fragment.append(slot);
      count += 1;
    }
    node.replaceWith(fragment);
  }
  return count;
}

interface LogoBox {
  logo: EngineLogo;
  x: number;
  centerY: number;
  fontSize: number;
}

function slotBoxes(text: SVGTextElement): LogoBox[] {
  if (typeof text.getExtentOfChar !== 'function') return [];
  const fontSize = fontSizeOf(text);
  const boxes: LogoBox[] = [];
  let offset = 0;
  const walk = (node: Node) => {
    if (node.nodeType === 3) {
      offset += node.nodeValue?.length ?? 0;
      return;
    }
    if (node instanceof Element && node.classList.contains(SLOT_CLASS)) {
      const logo = LOGO_BY_ID.get((node as SVGElement).dataset.engine ?? '');
      try {
        const first = text.getExtentOfChar(offset);
        if (logo) {
          const x = logo.leadingIcon ? first.x - engineLogoWidth(logo, fontSize) : first.x;
          boxes.push({ logo, x, centerY: first.y + first.height / 2, fontSize });
        }
      } catch {
        // The slot was truncated away or the text has no layout yet.
      }
      offset += node.textContent?.length ?? 0;
      return;
    }
    for (const child of node.childNodes) walk(child);
  };
  walk(text);
  return boxes;
}

/**
 * Paints the engine logo over each slot reserved in `text`, sitting on the text's baseline.
 * Logos are drawn into `parent` and replaced on every call. `onColor` marks a colored background,
 * where logos with `monoOnColor` are drawn in `letterFill` alone.
 */
export function drawEngineLogos(
  parent: Element,
  text: SVGTextElement,
  letterFill: string,
  { onColor = false }: { onColor?: boolean } = {},
): void {
  const groups = d3
    .select(parent)
    .selectAll<SVGGElement, LogoBox>(`:scope > g.${LOGO_CLASS}`)
    .data(slotBoxes(text))
    .join('g')
    .attr('class', LOGO_CLASS)
    .attr('data-engine', (box) => box.logo.id)
    .attr('aria-hidden', 'true')
    .style('pointer-events', 'none');
  groups
    .selectAll<SVGPathElement, { d: string; fill?: string; opacity?: number }>('path')
    .data((box) => {
      const mono = onColor && box.logo.monoOnColor === true;
      return box.logo.paths.map((path) => ({
        d: path.d,
        fill: mono ? undefined : path.fill,
        opacity: mono ? path.monoOpacity : undefined,
      }));
    })
    .join('path')
    .attr('fill-rule', 'evenodd')
    .attr('d', (path) => path.d)
    .attr('fill', (path) => path.fill ?? letterFill)
    .attr('fill-opacity', (path) => path.opacity ?? null);
  groups.attr('transform', ({ logo, x, centerY, fontSize }) => {
    const { minX, minY, height } = viewBoxSize(logo);
    const scale = (logo.heightEm * fontSize) / height;
    const top = centerY + (CENTER_TO_BASELINE_EM + logo.belowEm - logo.heightEm) * fontSize;
    const left = x + (logo.marginStartEm ?? 0) * fontSize;
    return `translate(${left - minX * scale},${top - minY * scale}) scale(${scale})`;
  });
}
