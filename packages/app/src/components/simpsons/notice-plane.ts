const round = (n: number) => Number(n.toFixed(2));

export function paperCutout(
  width: number,
  height: number,
  rects: { l: number; r: number; t: number; b: number }[],
) {
  const xs = [...new Set(rects.flatMap((r) => [r.l, r.r]))].sort((a, b) => a - b);
  let path = `M0 0H${width}V${height}H0Z`;
  for (let i = 1; i < xs.length; i++) {
    const l = xs[i - 1],
      r = xs[i],
      bands: { t: number; b: number }[] = [];
    for (const y of rects.filter((a) => a.l < r && a.r > l).sort((a, b) => a.t - b.t)) {
      const last = bands.at(-1);
      if (last && last.b >= y.t) last.b = Math.max(last.b, y.b);
      else bands.push({ t: y.t, b: y.b });
    }
    for (const y of bands) path += `M${l} ${y.t}V${y.b}H${r}V${y.t}Z`;
  }
  return `path(evenodd, "${path}")`;
}

/** The chart's notices are painted inside its SVG. Our separate HTML art
 * surface must pass behind those rectangles, including tethers and props
 * travelling between poses; lifting the whole stock SVG would hide the cast. */
export function noticePlane(layer: HTMLElement, svg: SVGSVGElement) {
  const origin = svg.getBoundingClientRect();
  const boxes = [...svg.querySelectorAll('.known-issue-annotation rect,.known-issue-dismiss')]
    .map((el) => el.getBoundingClientRect())
    .filter((r) => r.width > 0 && r.height > 0);
  if (boxes.length === 0) {
    layer.style.removeProperty('mask-image');
    layer.style.removeProperty('clip-path');
    delete layer.dataset.noticePlane;
    return;
  }
  // Keep the stock notice and its button in front without rasterising the
  // moving cast through an SVG image mask on every cel. Cut the exact union:
  // overlapping notice and button rectangles must not fill one another in.
  if (CSS.supports('clip-path', 'path(evenodd, "M0 0H1V1Z")')) {
    const rects = boxes.map((r) => ({
      l: round(r.left - origin.left - 1),
      r: round(r.right - origin.left + 1),
      t: round(r.top - origin.top - 1),
      b: round(r.bottom - origin.top + 1),
    }));
    const key = `${origin.width}/${origin.height}/${rects.map((r) => `${r.l},${r.t},${r.r},${r.b}`).join(';')}`;
    if (layer.dataset.noticePlane === key) return;
    layer.style.clipPath = paperCutout(origin.width, origin.height, rects);
    layer.dataset.noticePlane = key;
    return;
  }
  const holes = boxes
    .map(
      (r) =>
        `<rect x="${(r.left - origin.left - 1).toFixed(2)}" y="${(r.top - origin.top - 1).toFixed(2)}" width="${(r.width + 2).toFixed(2)}" height="${(r.height + 2).toFixed(2)}" fill="black"/>`,
    )
    .join('');
  const key = `${origin.width}/${origin.height}/${holes}`;
  if (layer.dataset.noticePlane === key && layer.style.maskImage) return;
  layer.dataset.noticePlane = key;
  const mask = `<svg xmlns="http://www.w3.org/2000/svg" width="${origin.width}" height="${origin.height}"><mask id="n"><rect width="100%" height="100%" fill="white"/>${holes}</mask><rect width="100%" height="100%" fill="white" mask="url(#n)"/></svg>`;
  layer.style.maskImage = `url("data:image/svg+xml,${encodeURIComponent(mask)}")`;
}
