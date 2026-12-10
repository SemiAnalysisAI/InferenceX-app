import {
  CANVAS_UNDERLAY_ATTRIBUTE,
  canvasPointLayerOf,
} from '@/lib/d3-chart/layers/canvas-point-registry';
import { KNOWN_CONFIG_ISSUES } from '@/lib/benchmarks/known-issues';
import { getHardwareConfig } from '@/lib/catalog/constants';
import { getDisplayLabel } from '@/lib/shared/utils';
import { HALO_ART, HALO_FRONTIER, haloPainted } from './halo-archive';

export const liveCharts = 'svg[data-testid="d3-chart-svg"]';
export const frontierPaths = '.roofline-path, .overlay-roofline-path, .line-path';
export const laneSelector = '.halo-chart-keel';
export const noticesSelector = '.known-issue-annotations';
const svgNs = 'http://www.w3.org/2000/svg';

function art(file: string, width: number, height: number) {
  const image = document.createElement('img');
  image.src = `${HALO_ART}${file}.webp`;
  image.alt = '';
  image.width = width;
  image.height = height;
  image.decoding = 'async';
  image.draggable = false;
  image.addEventListener('load', () => haloPainted(image), { once: true });
  return image;
}

export function visor(zh: boolean) {
  const lane = document.createElement('div');
  lane.className = 'halo-chart-keel';
  lane.setAttribute('aria-hidden', 'true');
  const chief = art('spartan-117', 55, 74);
  // Characters and weapons stay on the live strip; the PNG keeps the frame and stamp.
  chief.className = 'halo-chart-helmet no-export';
  const ident = document.createElement('div');
  ident.className = 'halo-chart-ident';
  const label = document.createElement('small');
  label.textContent = zh ? '117 · 士官长护目镜' : '117 · MJOLNIR VISOR';
  ident.append(art('halo-logo', 78, 15), label);
  const ring = document.createElement('div');
  ring.className = 'halo-chart-ring';
  const shield = document.createElement('i');
  shield.className = 'halo-chart-shield';
  const uplink = document.createElement('small');
  uplink.className = 'halo-chart-uplink no-export';
  uplink.textContent = zh ? '遥测链路已锁定' : 'TELEMETRY LOCKED';
  ring.append(shield, uplink);
  const kit = document.createElement('div');
  kit.className = 'halo-chart-kit no-export';
  const sword = art('energy-sword', 62, 37);
  sword.className = 'halo-energy-sword';
  kit.append(art('ma5b', 65, 27), art('needler', 49, 28), sword);
  const trace = document.createElementNS(svgNs, 'svg');
  trace.setAttribute('viewBox', '0 0 224 42');
  trace.setAttribute('class', 'halo-nav-trace no-export');
  // Not a span: the PNG exporter forces every span to 14px, which clipped the stamp at 390.
  const stamp = document.createElement('strong');
  stamp.className = 'halo-export-stamp';
  stamp.textContent = zh ? 'UNSC · 117 野战报告' : 'UNSC · 117 FIELD RECORD';
  lane.append(chief, ident, ring, kit, trace, stamp);
  return lane;
}

export function legendPlate() {
  const plate = document.createElement('div');
  plate.className = 'halo-legend-plate';
  plate.setAttribute('aria-hidden', 'true');
  const chief = art('spartan-117', 105, 135);
  chief.className = 'halo-legend-chief no-export';
  const vehicle = art('m12-warthog', 126, 81);
  vehicle.className = 'halo-legend-warthog no-export';
  const logo = art('halo-logo', 126, 25);
  logo.className = 'halo-legend-logo';
  plate.append(chief, vehicle, logo);
  return plate;
}

// Preserve the chart's own warning text, links and dismissal behavior. Each notice is drawn
// over the plot on the box the chart's own callout has there (kept inside the plot where that
// callout runs off its edge at 390px), so the plot does not move when a notice arrives or is
// dismissed.
export function placeNotices(chart: SVGSVGElement, row: HTMLElement, zh: boolean) {
  const anchors = [...chart.querySelectorAll<SVGElement>('.known-issue-annotation')];
  if (anchors.length === 0) {
    row.remove();
    delete chart.dataset.haloNoticeRail;
    return;
  }
  const signature = JSON.stringify(
    anchors.map((anchor) => [anchor.textContent, anchor.getAttribute('href')]),
  );
  if (row.dataset.revision !== signature) {
    row.dataset.revision = signature;
    row.replaceChildren(
      ...anchors.map((anchor, index) => {
        const entry = document.createElement('div');
        entry.className = 'halo-chart-notice';
        const notice = document.createElement('div');
        notice.className = 'halo-chart-notice-copy';
        const title = document.createElement('strong');
        const [label, detail] = anchor.querySelectorAll('text');
        const href = anchor.getAttribute('href');
        const issue = KNOWN_CONFIG_ISSUES.find(({ url }) => url === href);
        title.textContent = issue
          ? getDisplayLabel(getHardwareConfig(issue.hwKey, issue.model))
          : (label?.textContent ?? '');
        notice.append(title);
        const description = document.createElement('span');
        description.textContent = detail?.querySelector('tspan')?.textContent ?? '';
        if (href) {
          const link = document.createElement('a');
          link.href = href;
          link.target = '_blank';
          link.rel = 'noopener noreferrer';
          link.textContent = detail?.lastElementChild?.textContent ?? href;
          description.append(link);
        }
        notice.append(description);
        entry.append(notice);
        if (chart.querySelectorAll('.known-issue-dismiss').length > index) {
          const dismiss = document.createElement('button');
          dismiss.type = 'button';
          dismiss.className = 'no-export';
          dismiss.textContent = '×';
          dismiss.setAttribute('aria-label', zh ? '关闭提示' : 'Dismiss notice');
          dismiss.addEventListener('click', () => {
            const native = chart.querySelectorAll('.known-issue-dismiss')[index];
            native?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
          });
          entry.append(dismiss);
        }
        return entry;
      }),
    );
  }
  if (chart.parentElement && row.parentElement !== chart.parentElement) chart.after(row);
  if (!row.isConnected) return;
  chart.dataset.haloNoticeRail = '';
  const frame = chart.getBoundingClientRect();
  [...row.children].forEach((entry, index) => {
    const box = anchors[index]?.getBoundingClientRect();
    if (!(entry instanceof HTMLElement) || !box?.width) return;
    // Held by its right edge, as the callout is: at least the callout's width, wider (to the
    // left) only as far as its two lines need, and never past the plot's own edges.
    const right = Math.max(4, frame.right - Math.min(box.right, frame.right - 4));
    const seat = [right, box.top - frame.top, Math.min(box.width, frame.width - 8), box.height]
      .map((v) => v.toFixed(1))
      .join(' ');
    if (entry.dataset.haloSeat === seat) return;
    entry.dataset.haloSeat = seat;
    const [x, y, w, h] = seat.split(' ');
    entry.style.right = `${x}px`;
    entry.style.top = `${y}px`;
    entry.style.minWidth = `${w}px`;
    entry.style.minHeight = `${h}px`;
    entry.style.setProperty('--halo-notice-size', `${h}px`);
  });
}

function overlaps(a: DOMRect, b: DOMRect) {
  return a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
}

export function populateTrace(chart: SVGSVGElement, lane: HTMLElement) {
  const preview = lane.querySelector<SVGSVGElement>('.halo-nav-trace');
  if (!preview) return;
  const chartBox = chart.getBoundingClientRect();
  const laneBox = lane.getBoundingClientRect();
  const reserved = [
    chartBox,
    ...[
      ...document.querySelectorAll(
        'main :is(h1, h2, figcaption, [role="toolbar"], [data-slot="chart-legend-wrapper"], [data-testid="export-button"])',
      ),
    ].map((node) => node.getBoundingClientRect()),
  ];
  const plot = chart.querySelector<SVGGElement>('.zoom-group');
  const plotClip = plot?.getAttribute('clip-path')?.match(/^url\(#(?<id>.+)\)$/)?.groups?.id;
  const bounds = plotClip
    ? chart.querySelector<SVGRectElement>(`#${CSS.escape(plotClip)} > rect`)
    : null;
  const matrix = (bounds ? plot : chart)?.getScreenCTM();
  const maxX = bounds?.width.baseVal.value ?? chartBox.width;
  const maxY = bounds?.height.baseVal.value ?? chartBox.height;
  const paths: { points: DOMPoint[]; color: string; canvas: boolean }[] = [];
  // Every frontier the chart draws in the plot; the visor traces the first four of them.
  let eligible = 0;
  if (matrix && laneBox.height > 0 && !reserved.some((box) => overlaps(laneBox, box))) {
    const intoPlot = matrix.inverse();
    for (const path of chart.querySelectorAll<SVGPathElement>(frontierPaths)) {
      const style = getComputedStyle(path);
      // The canvas underlay draws these exact SVG path commands, then hides their SVG copies.
      const canvas = path.hasAttribute(CANVAS_UNDERLAY_ATTRIBUTE);
      if (
        style.display === 'none' ||
        Number(style.opacity) <= 0 ||
        (style.visibility !== 'visible' && !canvas) ||
        style.stroke === 'none' ||
        (canvas && !canvasPointLayerOf(chart))
      )
        continue;
      const length = path.getTotalLength();
      const pathMatrix = path.getScreenCTM();
      if (!pathMatrix || !Number.isFinite(length) || length < 8) continue;
      const coordinates = intoPlot.multiply(pathMatrix);
      const points = [];
      for (let index = 0; index <= 48; index++) {
        const point = path.getPointAtLength((length * index) / 48).matrixTransform(coordinates);
        if (point.x >= 0 && point.x <= maxX && point.y >= 0 && point.y <= maxY) points.push(point);
      }
      if (points.length < 3) continue;
      eligible += 1;
      if (paths.length === 4) continue;
      const stop = style.stroke.match(/url\(["']?[^#]*#(?<id>[^)"']+)/)?.groups?.id;
      const gradient = stop ? document.querySelector(`#${CSS.escape(stop)} stop`) : null;
      paths.push({
        points,
        color: gradient?.getAttribute('stop-color') ?? (stop ? '#a7edff' : style.stroke),
        canvas,
      });
    }
  }
  const allPoints = paths.flatMap((path) => path.points);
  if (allPoints.length === 0) {
    delete lane.dataset.haloTraceSource;
    if (preview.firstChild) preview.replaceChildren();
    return;
  }
  const lowX = Math.min(...allPoints.map(({ x }) => x));
  const lowY = Math.min(...allPoints.map(({ y }) => y));
  const dx = Math.max(1, ...allPoints.map(({ x }) => x - lowX));
  const dy = Math.max(1, ...allPoints.map(({ y }) => y - lowY));
  const signature = paths.map(({ points, color, canvas }) => ({
    color,
    canvas,
    d: points
      .map(
        ({ x, y }, i) =>
          `${i === 0 ? 'M' : 'L'}${(7 + (210 * (x - lowX)) / dx).toFixed(1)} ${(5 + (32 * (y - lowY)) / dy).toFixed(1)}`,
      )
      .join(''),
  }));
  // The eligible count is part of the revision: a frontier past the fourth changes the total.
  const revision = JSON.stringify({ eligible, signature });
  if (lane.dataset.haloTraceSource && preview.dataset.haloTraceRevision === revision) return;
  const segments = signature.map(({ color, d }) => {
    const segment = document.createElementNS(svgNs, 'path');
    segment.setAttribute('d', d);
    segment.setAttribute('stroke', color);
    segment.setAttribute('pathLength', '1');
    return segment;
  });
  // Fly the beach insertion along the first real frontier, normalized into the
  // HUD frame. This never adds or intercepts anything over the data plot.
  const pelican = document.createElementNS(svgNs, 'g');
  pelican.setAttribute('class', 'halo-cartographer-pelican');
  const img = document.createElementNS(svgNs, 'image');
  img.setAttribute('href', `${HALO_ART}pelican-skiff.webp`);
  // Large enough to read as the Pelican (about 43x27 CSS px at full trace width).
  img.setAttribute('x', '-22');
  img.setAttribute('y', '-13.75');
  img.setAttribute('width', '44');
  img.setAttribute('height', '27.5');
  pelican.append(img);
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
    const last = signature[0]!.d.split('L').at(-1)?.split(' ').join(',');
    if (last) pelican.setAttribute('transform', `translate(${last})`);
  } else {
    const move = document.createElementNS(svgNs, 'animateMotion');
    move.setAttribute('dur', '2.2s');
    move.setAttribute('fill', 'freeze');
    move.setAttribute('path', signature[0]!.d);
    pelican.append(move);
  }
  preview.replaceChildren(...segments, pelican);
  preview.dataset.haloTraceRevision = revision;
  lane.dataset.haloTraceSource = paths.some(({ canvas }) => canvas) ? 'canvas' : 'svg';
  lane.dataset.haloFrontierTotal = String(eligible);
  window.dispatchEvent(new CustomEvent(HALO_FRONTIER, { detail: paths.length }));
}
