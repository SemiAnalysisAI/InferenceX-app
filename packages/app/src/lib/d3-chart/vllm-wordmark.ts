import * as d3 from 'd3';

/**
 * The full vLLM logo (github.com/vllm-project/media-kit, vLLM-Full-Logo.svg), cropped to its
 * glyphs. The "LLM" letters take the caller's text color; the "v" keeps its brand colors.
 */
export const VLLM_WORDMARK = {
  viewBox: '30.8 43.4 308.4 95',
  width: 308.4,
  height: 95,
  minX: 30.8,
  minY: 43.4,
  letters:
    'm172.66676 136.49417l-58.875 0l0 -93.0625l12.375 0l0 82.0625l46.5 0l0 11.0zm71.25 0l-58.875 0l0 -93.0625l12.375 0l0 82.0625l46.5 0l0 11.0zm95.249985 0l-12.375 0l0 -80.1875l-25.875 54.5625l-7.375 0l-25.6875 -54.5625l0 80.1875l-11.5625 0l0 -93.0625l16.875 0l24.8125 51.8125l24.0 -51.8125l17.1875 0l0 93.0625z',
  marks: [
    { fill: '#fdb515', d: 'm58.465023 81.84252l0 55.30709l-27.653543 -55.30709z' },
    {
      fill: '#30a2ff',
      d: 'm58.46389 137.14961l21.72966 0l18.653542 -70.38583l-25.574806 13.461945z',
    },
  ],
} as const;

export const VLLM_TOKEN = /\bvLLM\b/u;
const VLLM_TOKEN_GLOBAL = /\bvLLM\b/gu;
const SLOT_CLASS = 'vllm-slot';
const WORDMARK_CLASS = 'vllm-wordmark';

/**
 * Wraps each "vLLM" in an SVG text element in a transparent tspan. The text keeps its width and
 * accessible name, and `drawVllmWordmarks` paints the logo over the hidden word.
 */
export function reserveVllmWordmarks(text: SVGTextElement): number {
  let count = 0;
  const textNodes: Text[] = [];
  const collect = (node: Node) => {
    if (node.nodeType === 3) textNodes.push(node as Text);
    else if (node instanceof Element && node.classList.contains(SLOT_CLASS)) count += 1;
    else for (const child of node.childNodes) collect(child);
  };
  collect(text);
  for (const node of textNodes) {
    const parts = node.data.split(VLLM_TOKEN_GLOBAL);
    if (parts.length === 1) continue;
    const doc = node.ownerDocument;
    const fragment = doc.createDocumentFragment();
    for (const [i, part] of parts.entries()) {
      if (i > 0) {
        const slot = doc.createElementNS('http://www.w3.org/2000/svg', 'tspan');
        slot.setAttribute('class', SLOT_CLASS);
        slot.setAttribute('fill-opacity', '0');
        slot.textContent = 'vLLM';
        fragment.append(slot);
        count += 1;
      }
      if (part) fragment.append(doc.createTextNode(part));
    }
    node.replaceWith(fragment);
  }
  return count;
}

interface WordmarkBox {
  x: number;
  y: number;
  width: number;
}

function slotBoxes(text: SVGTextElement): WordmarkBox[] {
  if (typeof text.getExtentOfChar !== 'function') return [];
  const boxes: WordmarkBox[] = [];
  let offset = 0;
  const walk = (node: Node) => {
    if (node.nodeType === 3) {
      offset += node.nodeValue?.length ?? 0;
      return;
    }
    if (node instanceof Element && node.classList.contains(SLOT_CLASS)) {
      const length = node.textContent?.length ?? 0;
      try {
        const first = text.getExtentOfChar(offset);
        const last = text.getExtentOfChar(offset + length - 1);
        boxes.push({
          x: first.x,
          y: first.y + first.height / 2,
          width: last.x + last.width - first.x,
        });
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
 * Paints the vLLM logo over each slot reserved in `text`. The logo spans the hidden word's width
 * and is centered on its line. Logos are drawn into `parent` and replaced on every call.
 */
export function drawVllmWordmarks(parent: Element, text: SVGTextElement, letterFill: string): void {
  const boxes = slotBoxes(text);
  const { width, height, minX, minY, letters, marks } = VLLM_WORDMARK;
  const groups = d3
    .select(parent)
    .selectAll<SVGGElement, WordmarkBox>(`:scope > g.${WORDMARK_CLASS}`)
    .data(boxes)
    .join((enter) => {
      const g = enter
        .append('g')
        .attr('class', WORDMARK_CLASS)
        .attr('aria-hidden', 'true')
        .style('pointer-events', 'none');
      for (const mark of marks) g.append('path').attr('fill', mark.fill).attr('d', mark.d);
      g.append('path').attr('class', `${WORDMARK_CLASS}-letters`).attr('d', letters);
      return g;
    });
  groups.attr('transform', (box) => {
    const scale = box.width / width;
    const top = box.y - (height * scale) / 2;
    return `translate(${box.x - minX * scale},${top - minY * scale}) scale(${scale})`;
  });
  groups.select(`.${WORDMARK_CLASS}-letters`).attr('fill', letterFill);
}
