/**
 * Small node builders for the theme's props and figures. Every value goes in as an attribute or as text
 * content, never through a string parsed as markup, so nothing read from the page is ever reinterpreted as HTML.
 */

const SVG_NS = 'http://www.w3.org/2000/svg';

export type Attrs = Record<string, string | number>;
export type Piece = Node | string;
export type Kid = Node | string | null | false | undefined;

function fill<T extends Element>(node: T, attrs: Attrs, kids: Kid[]): T {
  for (const [name, value] of Object.entries(attrs)) node.setAttribute(name, String(value));
  node.append(
    ...kids.filter(
      (kid): kid is Node | string => kid !== null && kid !== false && kid !== undefined,
    ),
  );
  return node;
}

/** An HTML element with its attributes and children. Strings become text nodes. */
export function htmlEl(tag: string, attrs: Attrs = {}, ...kids: Kid[]): HTMLElement {
  return fill(document.createElement(tag), attrs, kids);
}

/** An SVG element with its attributes and children. Strings become text nodes. */
export function svgEl(tag: string, attrs: Attrs = {}, ...kids: Kid[]): SVGElement {
  return fill(document.createElementNS(SVG_NS, tag), attrs, kids);
}

/**
 * Nodes for a fixed piece of markup that is written out in the source (an inline drawing). Only ever called
 * with a literal: nothing read from the page goes through it.
 */
export function literalNodes(markup: string): Node[] {
  const holder = document.createElement('template');
  holder.innerHTML = markup;
  return [...holder.content.childNodes];
}
