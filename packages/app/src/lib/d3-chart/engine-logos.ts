import * as d3 from 'd3';

import { ENGINE_LOGO_DATA, type EngineLogoData } from './engine-logo-data';

export type EngineLogo = EngineLogoData;

/** Space between a prefix mark and its word, in ems. */
export const PREFIX_GAP_EM = 0.25;
const DEFAULT_FONT_SIZE = 12;

const BY_WORD = new Map(ENGINE_LOGO_DATA.map((logo) => [logo.word, logo]));
const escape = (word: string) => word.replaceAll(/[.*+?^${}()|[\]\\]/gu, String.raw`\$&`);
const WORDS = ENGINE_LOGO_DATA.map((logo) => escape(logo.word)).join('|');

/** Splits a label on engine names that have a logo; odd indices of the split are the names. */
export const ENGINE_LOGO_TOKEN = new RegExp(`(?<![\\w-])(${WORDS})(?![\\w-])`, 'u');
const ENGINE_LOGO_TOKEN_GLOBAL = new RegExp(ENGINE_LOGO_TOKEN.source, 'gu');
const SLOT_CLASS = 'engine-logo-slot';
const LOGO_CLASS = 'engine-logo';

export function engineLogoFor(word: string): EngineLogo | undefined {
  return BY_WORD.get(word);
}

/** Width of `logo` drawn at `fontSize`, including the gap after a prefix mark. */
export function engineLogoWidth(logo: EngineLogo, fontSize: number): number {
  const width = logo.box[2];
  const height = logo.box[3];
  const drawn = (width / height) * logo.heightEm * fontSize;
  return logo.mode === 'prefix' ? drawn + PREFIX_GAP_EM * fontSize : drawn;
}

/**
 * How much wider `label` gets once its engine names are drawn as logos, given a function that
 * measures plain text. Used where a box is sized from the label before the logos are drawn.
 */
export function engineLogoWidthDelta(
  label: string,
  fontSize: number,
  measure: (text: string) => number,
): number {
  let delta = 0;
  for (const [i, part] of label.split(ENGINE_LOGO_TOKEN).entries()) {
    const logo = i % 2 === 1 ? engineLogoFor(part) : undefined;
    if (!logo) continue;
    delta += engineLogoWidth(logo, fontSize) - (logo.mode === 'replace' ? measure(part) : 0);
  }
  return delta;
}

function fontSizeOf(text: SVGTextElement): number {
  const view = text.ownerDocument.defaultView;
  const computed = view ? Number.parseFloat(view.getComputedStyle(text).fontSize) : Number.NaN;
  if (Number.isFinite(computed) && computed > 0) return computed;
  const attr = Number.parseFloat(text.getAttribute('font-size') ?? '');
  return Number.isFinite(attr) && attr > 0 ? attr : DEFAULT_FONT_SIZE;
}

/**
 * Reserves room for each engine logo in an SVG text element. A `replace` logo hides its word in a
 * transparent slot stretched to the logo's width; a `prefix` mark shifts its visible word right by
 * the mark's width. Text content is unchanged, measuring the text afterwards gives the final label
 * width, and `drawEngineLogos` paints the logos into the room. Returns the number of slots.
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
  const fontSize = textNodes.some((node) => ENGINE_LOGO_TOKEN.test(node.data))
    ? fontSizeOf(text)
    : DEFAULT_FONT_SIZE;
  for (const node of textNodes) {
    const parts = node.data.split(ENGINE_LOGO_TOKEN_GLOBAL);
    if (parts.length === 1) continue;
    const doc = node.ownerDocument;
    const fragment = doc.createDocumentFragment();
    for (const [i, part] of parts.entries()) {
      const logo = i % 2 === 1 ? engineLogoFor(part) : undefined;
      if (!logo) {
        if (part) fragment.append(doc.createTextNode(part));
        continue;
      }
      const slot = doc.createElementNS('http://www.w3.org/2000/svg', 'tspan');
      const width = engineLogoWidth(logo, fontSize).toFixed(2);
      slot.setAttribute('class', SLOT_CLASS);
      slot.dataset.engine = logo.word;
      if (logo.mode === 'replace') {
        slot.setAttribute('fill-opacity', '0');
        slot.setAttribute('textLength', width);
        slot.setAttribute('lengthAdjust', 'spacingAndGlyphs');
      } else {
        // The word stays visible, shifted right to leave room for the mark.
        slot.setAttribute('dx', width);
      }
      slot.textContent = part;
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
  y: number;
  width: number;
}

function slotBoxes(text: SVGTextElement): LogoBox[] {
  if (typeof text.getExtentOfChar !== 'function') return [];
  const boxes: LogoBox[] = [];
  let offset = 0;
  const walk = (node: Node) => {
    if (node.nodeType === 3) {
      offset += node.nodeValue?.length ?? 0;
      return;
    }
    if (node instanceof Element && node.classList.contains(SLOT_CLASS)) {
      const length = node.textContent?.length ?? 0;
      const logo = engineLogoFor((node as SVGElement).dataset.engine ?? '');
      try {
        const first = text.getExtentOfChar(offset);
        const last = text.getExtentOfChar(offset + length - 1);
        if (logo?.mode === 'prefix') {
          const shift = Number(node.getAttribute('dx')) || 0;
          boxes.push({ logo, x: first.x - shift, y: first.y + first.height / 2, width: shift });
        } else if (logo) {
          boxes.push({
            logo,
            x: first.x,
            y: first.y + first.height / 2,
            width: last.x + last.width - first.x,
          });
        }
      } catch {
        // The slot was truncated away or the text has no layout yet.
      }
      offset += length;
      return;
    }
    for (const child of node.childNodes) walk(child);
  };
  walk(text);
  return boxes;
}

/**
 * Paints the engine logo over each slot reserved in `text`, centered on its line. Logos are drawn
 * into `parent` and replaced on every call; `letterFill` colors the parts that follow the text.
 * On line-label `pill`s, logos marked `pillMonochrome` are drawn entirely in `letterFill`.
 */
export function drawEngineLogos(
  parent: Element,
  text: SVGTextElement,
  letterFill: string,
  { pill = false }: { pill?: boolean } = {},
): void {
  const boxes = slotBoxes(text);
  const groups = d3
    .select(parent)
    .selectAll<SVGGElement, LogoBox>(`:scope > g.${LOGO_CLASS}`)
    .data(boxes)
    .join((enter) =>
      enter
        .append('g')
        .attr('class', LOGO_CLASS)
        .attr('aria-hidden', 'true')
        .style('pointer-events', 'none'),
    );
  groups.each(function (box) {
    const monochrome = pill && box.logo.pillMonochrome === true;
    const key = `${box.logo.word}${monochrome ? ':mono' : ''}`;
    if (this.dataset.engine === key) return;
    this.dataset.engine = key;
    this.innerHTML = monochrome
      ? box.logo.markup.replaceAll(/(?<attr>fill|stroke)="#[\da-f]+"/giu, '$<attr>="currentColor"')
      : box.logo.markup;
  });
  groups.attr('color', letterFill).attr('transform', (box) => {
    const [minX, minY, width, height] = box.logo.box;
    const perEm = engineLogoWidth(box.logo, 1);
    const drawnWidth =
      box.logo.mode === 'prefix' ? (box.width * (perEm - PREFIX_GAP_EM)) / perEm : box.width;
    const scale = drawnWidth / width;
    const top = box.y - (height * scale) / 2;
    return `translate(${box.x - minX * scale},${top - minY * scale}) scale(${scale})`;
  });
}
