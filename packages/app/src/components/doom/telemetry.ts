import { useEffect } from 'react';
import { sampleFromChart } from './benchmark';
import { readPass } from './pass';
import { activeAmmoBuckets } from './sector-map';
import { plotBounds } from '@/lib/d3-chart/plot-bounds';
import {
  canvasPointLayerOf,
  CANVAS_POINT_LAYER_SELECTOR as LAYER,
} from '@/lib/d3-chart/layers/canvas-point-registry';
import {
  hookPointFill,
  isPlainTransform,
  measurePointExtent,
  classifyPointShape,
  POINT_HOVER_EXTENT,
  type PointShape,
} from '@/components/effects/canvas-point-paint';
import {
  ns,
  paintStamp,
  releaseStampTiles,
  setClassicStencils,
  stamp,
  stampScale,
  stamps,
  swatches,
} from './uac-glyph';
const svg = (cls: string) => {
  const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  p.setAttribute('class', cls);
  p.setAttribute('fill', 'none');
  p.setAttribute('pointer-events', 'none');
  p.setAttribute('aria-hidden', 'true');
  return p;
};
function attr(el: Element, k: string, v: string) {
  if (el.getAttribute(k) !== v) el.setAttribute(k, v);
}
type AmmoKey = 'bull' | 'shel' | 'rkt' | 'cell';
const ammoBucketOf = (prec: string): AmmoKey => {
  if (/fp4/i.test(prec)) return 'cell';
  if (/fp8/i.test(prec)) return 'rkt';
  if (/bf16|fp16|fp32/i.test(prec)) return 'shel';
  return 'bull';
};
const shapeWidthCache = new Map<string, number>();
function svgShapeWidth(base: SVGGraphicsElement): number {
  const tag = base.tagName.toLowerCase();
  if (tag === 'circle') {
    const r = Number(base.getAttribute('r'));
    if (r > 0) return r * 2;
  }
  if (tag === 'rect') {
    const w = Number(base.getAttribute('width'));
    if (w > 0) return w;
  }
  const d = base.getAttribute('d');
  if (d) {
    const cached = shapeWidthCache.get(d);
    if (cached !== undefined) return cached;
    let minX = Infinity,
      maxX = -Infinity,
      cx = 0;
    const tokens = d.match(/[a-zA-Z]|-?\d*\.?\d+(?:e[-+]?\d+)?/g);
    if (tokens) {
      let cmd = '';
      let i = 0;
      while (i < tokens.length) {
        const tok = tokens[i];
        if (/^[a-zA-Z]$/.test(tok)) {
          cmd = tok;
          i++;
          if (cmd === 'Z' || cmd === 'z') continue;
        }
        const n = Number(tokens[i]);
        if (!Number.isFinite(n)) {
          i++;
          continue;
        }
        if (cmd === 'M' || cmd === 'L' || cmd === 'T') {
          cx = n;
          if (cx < minX) minX = cx;
          if (cx > maxX) maxX = cx;
          i += 2;
        } else if (cmd === 'm' || cmd === 'l' || cmd === 't') {
          cx += n;
          if (cx < minX) minX = cx;
          if (cx > maxX) maxX = cx;
          i += 2;
        } else if (cmd === 'H') {
          cx = n;
          if (cx < minX) minX = cx;
          if (cx > maxX) maxX = cx;
          i += 1;
        } else if (cmd === 'h') {
          cx += n;
          if (cx < minX) minX = cx;
          if (cx > maxX) maxX = cx;
          i += 1;
        } else if (cmd === 'V' || cmd === 'v') {
          i += 1;
        } else if (cmd === 'C') {
          for (const k of [0, 2, 4]) {
            const xk = Number(tokens[i + k]);
            if (Number.isFinite(xk)) {
              if (xk < minX) minX = xk;
              if (xk > maxX) maxX = xk;
            }
          }
          cx = Number(tokens[i + 4]) || cx;
          i += 6;
        } else if (cmd === 'c') {
          for (const k of [0, 2, 4]) {
            const xk = cx + (Number(tokens[i + k]) || 0);
            if (xk < minX) minX = xk;
            if (xk > maxX) maxX = xk;
          }
          cx += Number(tokens[i + 4]) || 0;
          i += 6;
        } else if (cmd === 'A' || cmd === 'a') {
          const rx = Math.abs(n);
          const ex = cmd === 'A' ? Number(tokens[i + 5]) || 0 : cx + (Number(tokens[i + 5]) || 0);
          if (Math.min(cx, ex) - rx < minX) minX = Math.min(cx, ex) - rx;
          if (Math.max(cx, ex) + rx > maxX) maxX = Math.max(cx, ex) + rx;
          cx = ex;
          i += 7;
        } else {
          i++;
        }
      }
    }
    const w = maxX > minX ? maxX - minX : 0;
    if (shapeWidthCache.size > 256) shapeWidthCache.clear();
    shapeWidthCache.set(d, w);
    if (w > 0) return w;
  }
  return base.getBBox().width;
}
export function useTelemetry(on: boolean, zh: boolean, classic = false) {
  useEffect(() => {
    setClassicStencils(classic);
    const signs = new Map<Element, HTMLElement>(),
      vistas = new Map<Element, HTMLElement>(),
      scanners = new Map<Element, HTMLElement>(),
      seals = new Set<HTMLElement>(),
      ink = new Map<Element, SVGElement>(),
      hooks = new Map<HTMLCanvasElement, () => void>(),
      cache = new WeakMap<Path2D, [PointShape, number]>(),
      prevAmmo = new WeakMap<Element, string>(),
      forced = matchMedia('(forced-colors: active)');
    let raf = 0,
      scanTimer = 0,
      lateScan = 0,
      flashTimer = 0,
      lastStatus: Element | null = null,
      reticle: SVGSVGElement | null = null,
      pointRing: SVGPathElement | null = null,
      dead = false;
    const flash = (owner: Element, point: { x: number; y: number }, rail: HTMLElement) => {
      reticle?.remove();
      pointRing?.remove();
      if (lastStatus) lastStatus.textContent = zh ? '信号已捕获' : 'SIGNAL ACQUIRED';
      lastStatus = rail.querySelector('[role="status"]');
      clearTimeout(scanTimer);
      const graph = owner.closest('svg'),
        matrix = (owner as SVGGraphicsElement).getScreenCTM();
      if (!graph || !matrix) return;
      const rect = graph.getBoundingClientRect(),
        project = (p: DOMPoint) => ({
          x: 5 + ((p.x - rect.left) / rect.width) * 90,
          y: 3 + ((p.y - rect.top) / rect.height) * 30,
        });
      reticle = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      attr(reticle, 'class', 'uac-breach-map no-export');
      attr(reticle, 'viewBox', '0 0 100 36');
      attr(reticle, 'aria-hidden', 'true');
      for (const path of graph.querySelectorAll<SVGPathElement>('path.roofline-path')) {
        const dAttr = (path.getAttribute('d') || '').trim();
        if (!dAttr || !/[MLHVCSQTA]/i.test(dAttr) || getComputedStyle(path).display === 'none')
          continue;
        const m = path.getScreenCTM();
        let len = 0;
        try {
          len = path.getTotalLength();
        } catch {
          continue;
        }
        if (!m || !Number.isFinite(len) || len < 4) continue;
        const track = svg('uac-automap-track');
        try {
          attr(
            track,
            'd',
            Array.from({ length: 15 }, (_, j) => {
              const p = project(path.getPointAtLength((len * j) / 14).matrixTransform(m));
              return `${j ? 'L' : 'M'}${p.x.toFixed(2)} ${p.y.toFixed(2)}`;
            }).join(' '),
          );
        } catch {
          continue;
        }
        attr(track, 'stroke', path.getAttribute('stroke') || '#b0afa1');
        attr(track, 'stroke-width', '.7');
        reticle.append(track);
      }
      const p = project(new DOMPoint(point.x, point.y).matrixTransform(matrix)),
        mark = svg('uac-reticle');
      attr(mark, 'd', 'M-4 -1v-3h3m2 0h3v3m0 2v3H1m-2 0h-3V1');
      attr(mark, 'stroke', '#d6ffac');
      attr(mark, 'transform', `translate(${p.x} ${p.y})`);
      reticle.append(mark);
      rail.append(reticle);
      // No label or fill on the plot: a brief four-corner sight brackets the
      // real plotted coordinates rather than replacing or moving a data mark.
      if (!forced.matches) {
        pointRing = svg('uac-point-sight no-export');
        attr(pointRing, 'd', 'M-19 -9v-10h10m18 0h10v10m0 18v10h-10m-18 0h-10v-10');
        attr(pointRing, 'stroke', '#b6ff64');
        attr(pointRing, 'stroke-width', '2');
        attr(pointRing, 'vector-effect', 'non-scaling-stroke');
        const inverse = graph.getScreenCTM()?.inverse();
        if (inverse) {
          const mapped = new DOMPoint(point.x, point.y)
            .matrixTransform(matrix)
            .matrixTransform(inverse);
          attr(pointRing, 'transform', `translate(${mapped.x} ${mapped.y})`);
          graph.append(pointRing);
        }
      }
      scanTimer = window.setTimeout(() => {
        reticle?.remove();
        pointRing?.remove();
        pointRing = null;
        reticle = null;
        if (lastStatus) lastStatus.textContent = zh ? '信号已捕获' : 'SIGNAL ACQUIRED';
        lastStatus = null;
      }, 4600);
    };
    const sign = (el: Element, cl: string, text: string, after?: Element) => {
      if (signs.has(el)) return;
      const s = document.createElement('span');
      s.className = cl;
      s.textContent = text;
      if (after) after.after(s);
      else el.prepend(s);
      signs.set(el, s);
    };
    const scan = () => {
      raf = 0;
      if (dead) return;
      const active = on && !forced.matches;
      for (const seal of seals) if (!seal.isConnected) seals.delete(seal);
      for (const [e, p] of ink)
        if (!active || !e.isConnected || !p.isConnected) {
          p.remove();
          ink.delete(e);
        }
      for (const [c, off] of hooks)
        if (!active || !c.isConnected) {
          off();
          hooks.delete(c);
        }
      for (const [e, p] of signs)
        if (!e.isConnected || !p.isConnected) {
          p.remove();
          signs.delete(e);
        }
      for (const [e, v] of vistas)
        if (!e.isConnected || !v.isConnected || forced.matches) {
          v.remove();
          vistas.delete(e);
        }
      for (const [e, h] of scanners)
        if (!e.isConnected || !h.isConnected) {
          h.remove();
          scanners.delete(e);
        }
      if (active) {
        for (const layer of document.querySelectorAll(LAYER)) {
          const c = layer
            .closest('svg')
            ?.parentElement?.querySelector('canvas.canvas-point-surface');
          if (!(c instanceof HTMLCanvasElement) || hooks.has(c)) continue;
          const off = hookPointFill(c, (ctx, path, fill) => {
            const t = ctx.getTransform();
            if (!isPlainTransform(t)) return fill(path);
            let data = cache.get(path);
            if (!data) {
              const r = measurePointExtent(ctx, path, t);
              if (r <= 0) return fill(path);
              data = [classifyPointShape(ctx, path, t, r), r];
              cache.set(path, data);
            }
            const [key, r] = data;
            const picked = r >= POINT_HOVER_EXTENT[key];
            paintStamp(ctx, fill, key, stampScale(r, picked), picked);
          });
          if (off) {
            hooks.set(c, () => {
              off();
              canvasPointLayerOf(layer)?.invalidate();
            });
            canvasPointLayerOf(layer)?.invalidate();
          }
        }
        for (const g of document.querySelectorAll('.dot-group,.unofficial-overlay-pt')) {
          const base = g.querySelector<SVGGraphicsElement>('.visible-shape');
          if (!base) continue;
          const key = (base.dataset.shapeKey || 'circle') as PointShape;
          if (!stamps[key]) continue;
          const r = svgShapeWidth(base) * (key === 'triangle' ? 0.32 : 0.5);
          if (!r) continue;
          let p = ink.get(g) ?? g.querySelector<SVGGElement>(':scope > .uac-point');
          if (!p) {
            p = document.createElementNS(ns, 'g');
            attr(p, 'class', 'uac-point');
            attr(p, 'pointer-events', 'none');
            attr(p, 'aria-hidden', 'true');
          }
          if (p.previousElementSibling !== base) base.after(p);
          if (base.dataset.uacStamped !== '1') base.dataset.uacStamped = '1';
          ink.set(g, p);
          const picked = r >= POINT_HOVER_EXTENT[key];
          stamp(p, key, base.getAttribute('fill') || 'currentColor', picked);
          attr(p, 'transform', `scale(${stampScale(r, picked)})`);
        }
        // Hardware rows can represent several precisions. Show only the shapes actually
        // reported for that series, in chart order, without adding labels or hit targets.
        for (const list of document.querySelectorAll('[data-testid="chart-legend"]')) {
          const isExport = Boolean(list.closest('[id$="-export"]'));
          const figure = list.closest('figure') ?? list.closest('[id$="-export"]');
          const keys = new Map<string, Set<PointShape>>();
          const add = (hw: string | undefined, key: PointShape) => {
            if (!hw || !Object.hasOwn(stamps, key)) return;
            if (!keys.has(hw)) keys.set(hw, new Set());
            keys.get(hw)?.add(key);
          };
          const layer = canvasPointLayerOf(figure);
          if (layer) {
            let pts: ReturnType<typeof layer.snapshot>;
            try {
              pts = layer.snapshot() ?? [];
            } catch {
              pts = [];
            }
            for (const point of pts) add(point.attrs?.['hw-key'], point.shape);
          } else {
            for (const base of figure?.querySelectorAll<SVGElement>(
              '.dot-group > .visible-shape',
            ) ?? [])
              add(
                base.parentElement?.dataset.hwKey ||
                  base.getAttribute('fill') ||
                  base.style.fill ||
                  getComputedStyle(base).fill,
                base.dataset.shapeKey as PointShape,
              );
          }
          for (const sw of list.querySelectorAll<HTMLElement>(swatches)) {
            let glyph = sw.querySelector<SVGSVGElement>(':scope > .uac-swatch');
            if (!glyph) {
              glyph = document.createElementNS(ns, 'svg');
              attr(glyph, 'class', 'uac-swatch');
              attr(glyph, 'aria-hidden', 'true');
              sw.append(glyph);
            }
            sw.dataset.uacSwatchWrap = '1';
            if (sw.parentElement) sw.parentElement.dataset.uacSwatchOuter = '1';
            ink.set(sw, glyph);
            const id = sw.closest('label')?.htmlFor.replace(/^checkbox-/, '') ?? '';
            const shapes = keys.get(id) ?? keys.get(sw.style.backgroundColor);
            const series: PointShape[] = shapes
              ? (Object.keys(stamps) as PointShape[]).filter((k) => shapes.has(k))
              : ['circle'];
            const shownSeries = !isExport && series.length > 1 ? series.slice(0, 1) : series;
            const swCellPx = isExport ? 15 : 12;
            attr(glyph, 'viewBox', `-8 -8 ${16 * shownSeries.length} 16`);
            attr(glyph, 'width', String(swCellPx * shownSeries.length));
            attr(glyph, 'height', String(swCellPx));
            while (glyph.children.length > shownSeries.length) glyph.lastElementChild?.remove();
            shownSeries.forEach((k, i) => {
              let cell = glyph.children.item(i) as SVGGElement | null;
              if (!cell) {
                cell = document.createElementNS(ns, 'g');
                glyph.append(cell);
              }
              attr(cell, 'transform', `translate(${i * 16} 0)`);
              stamp(cell, k, sw.style.backgroundColor);
            });
          }
        }
      }
      if (active)
        for (const b of document.querySelectorAll<SVGRectElement>('rect.bar')) {
          if (b.closest('[id$="-export"]')) continue;
          const attrW = Number(b.getAttribute('width'));
          const attrH = Number(b.getAttribute('height'));
          const box =
            attrW > 0 && attrH > 0
              ? {
                  x: Number(b.getAttribute('x')) || 0,
                  y: Number(b.getAttribute('y')) || 0,
                  width: attrW,
                  height: attrH,
                }
              : b.getBBox();
          const { x, y, width: w, height: h } = box;
          if (w < 4 || h < 4) continue;
          let p = ink.get(b);
          if (!p) {
            p = svg('uac-piston no-export');
            b.after(p);
            ink.set(b, p);
          }
          const vertical = h > w,
            extent = Math.min(vertical ? h : w, 600);
          let d = '';
          for (let n = 5; n < extent - 2; n += 11)
            d += vertical
              ? `M${x + 1} ${y + n}h${Math.min(4, w - 2)}`
              : `M${x + n} ${y + 1}v${Math.min(4, h - 2)}`;
          attr(p, 'd', d);
          attr(p, 'stroke', '#dfd8ac');
          attr(p, 'stroke-opacity', '.66');
          attr(p, 'stroke-width', '1');
        }
      for (const el of document.querySelectorAll('[data-testid="scatter-empty-state"]')) {
        if (!el.closest('[id$="-export"]'))
          sign(
            el,
            'uac-empty no-export',
            zh ? '需要蓝色门卡 // 零个匹配项' : 'BLUE KEYCARD REQUIRED // 0 MATCHES',
          );
      }
      for (const el of document.querySelectorAll('p[data-slot="eyebrow"]'))
        if (
          el.nextElementSibling?.tagName === 'H1' &&
          el.textContent?.trim() === '404' &&
          el.parentElement
        )
          sign(el.parentElement, 'uac-empty', zh ? '404 / 迷失之魂' : '404 / LOST SOUL');
      for (const calIcon of document.querySelectorAll('.lucide-calendar')) {
        const btn = calIcon.closest<HTMLElement>('button');
        if (btn) btn.dataset.uacCalBtn = '1';
      }
      for (const graph of document.querySelectorAll('svg[data-testid="d3-chart-svg"]')) {
        const surface = graph.closest('figure') || graph.closest('[data-slot="card"]');
        if (
          !surface?.parentElement ||
          surface.closest('[id$="-export"]') ||
          graph.closest('[id$="-export"]')
        )
          continue;
        const caption = surface.querySelector('figcaption');
        if (caption) {
          if (!caption.querySelector('.uac-output-stamp')) {
            // The exporter clones the inner chart ID, not the outer figure/scanner rail.
            // Use its reserved export-only flow so no live heading, axis or plot is covered.
            const seal = document.createElement('span'),
              logo = document.createElement('img');
            seal.className = 'uac-output-stamp export-only';
            logo.src = '/decorative/doom/doom-logo.webp';
            logo.alt = '';
            seal.append(
              logo,
              zh
                ? '关卡结算 // 火卫一遥测 · 完整记录'
                : 'INTERMISSION // PHOBOS TELEMETRY · ALL RUNS',
            );
            caption.prepend(seal);
            seals.add(seal);
          }
          let key = caption.querySelector<HTMLDivElement>('.uac-pickup-key');
          const keyMode = `${Number(classic)}-${Number(zh)}`;
          if (!key) {
            key = document.createElement('div');
            key.className = 'uac-pickup-key';
            caption.append(key);
            seals.add(key);
          }
          caption.dataset.uacPickupReady = '1';
          key.dataset.classic = classic ? 'true' : 'false';
          if (key.dataset.mode !== keyMode) {
            key.dataset.mode = keyMode;
            key.replaceChildren();
            const entries = classic
              ? ([
                  ['circle', 'Scanner reticle', '扫描准星', '#c84938'],
                  ['square', 'Access keycard', '门禁卡', '#467acf'],
                  ['triangle', 'Hazard plate', '警告标牌', '#be3737'],
                  ['diamond', 'Lift plate', '升降信标', '#72b694'],
                ] as const)
              : ([
                  ['circle', 'Imp fireball', '火球', '#c84938'],
                  ['square', 'Keycard', '门卡', '#467acf'],
                  ['triangle', 'Shell', '弹壳', '#be3737'],
                  ['diamond', 'Medkit', '医疗十字', '#72b694'],
                ] as const);
            for (const [shape, en, cn, color] of entries) {
              const item = document.createElement('span'),
                icon = document.createElementNS(ns, 'svg');
              attr(icon, 'viewBox', '-8 -8 16 16');
              attr(icon, 'width', '15');
              attr(icon, 'height', '15');
              attr(icon, 'aria-hidden', 'true');
              stamp(icon, shape, color);
              item.append(icon, zh ? cn : en);
              key.append(item);
            }
            const toggle = document.createElement('button');
            toggle.type = 'button';
            toggle.className = 'uac-classic-toggle no-export';
            toggle.dataset.testid = 'uac-classic-toggle';
            toggle.setAttribute('aria-pressed', String(classic));
            toggle.textContent = classic
              ? zh
                ? '经典标牌 ✓'
                : 'Classic plates ✓'
              : zh
                ? '经典标牌'
                : 'Classic plates';
            toggle.addEventListener('click', () =>
              window.dispatchEvent(new Event('doom-toggle-classic')),
            );
            key.append(toggle);
          }
        }
        const s = signs.get(surface) ?? document.createElement('div');
        const feed = sampleFromChart(graph);
        const pass = readPass();
        let isPulse = false;
        try {
          isPulse = sessionStorage.getItem('doom-record') === 'pulse';
        } catch {
          /* optional */
        }
        if (!scanners.has(surface)) {
          const rail = document.createElement('div');
          rail.className = 'uac-scan-rail';
          const insignia = document.createElement('img');
          insignia.src = '/decorative/doom/doom-logo.webp';
          insignia.alt = '';
          insignia.className = 'uac-scan-logo';
          const tag = document.createElement('strong');
          tag.textContent = 'E1M1: HANGAR';
          const portrait = document.createElement('i');
          portrait.className = 'uac-rail-face';
          portrait.setAttribute('aria-hidden', 'true');
          const marineMeta = document.createElement('span');
          marineMeta.className = 'uac-marine-readout no-export';
          marineMeta.dataset.testid = 'uac-marine-readout';
          const info = document.createElement('span');
          info.className = 'uac-rail-status';
          info.setAttribute('role', 'status');
          info.setAttribute('aria-live', 'polite');
          info.textContent = zh ? '信号已捕获' : 'SIGNAL ACQUIRED';
          const pulseBtn = document.createElement('button');
          pulseBtn.type = 'button';
          pulseBtn.className = 'uac-pulse-toggle no-export';
          pulseBtn.dataset.testid = 'uac-pulse-toggle';
          pulseBtn.setAttribute('aria-pressed', String(isPulse));
          pulseBtn.textContent = zh ? '工业脉冲' : 'Pulse synth';
          pulseBtn.addEventListener('click', () =>
            window.dispatchEvent(new Event('doom-toggle-pulse')),
          );
          const access = document.createElement('button');
          access.type = 'button';
          access.className = 'uac-field-open uac-scanner-open no-export';
          access.setAttribute('aria-controls', 'uac-field-console');
          access.textContent = zh ? '战地控制台' : 'Field console';
          access.addEventListener('click', () =>
            window.dispatchEvent(new CustomEvent('doom-field-open', { detail: access })),
          );
          const button = document.createElement('button');
          button.className = 'no-export';
          button.type = 'button';
          button.textContent = zh ? '定位峰值\u00A0⌖' : 'Locate peak\u00A0⌖';
          button.addEventListener('click', () => {
            const layers = [...graph.querySelectorAll(LAYER)];
            let hi = 0,
              owner: Element | null = null,
              point = { x: 0, y: 0 },
              name = '';
            for (const layer of layers) {
              let data: {
                x: number;
                y: number;
                interactive: boolean;
                opacity: number;
                datum: {
                  x: number;
                  y: number;
                  precision: string;
                  output_tput_per_gpu?: number;
                  hw?: string;
                };
              }[];
              try {
                data =
                  canvasPointLayerOf<{
                    x: number;
                    y: number;
                    precision: string;
                    output_tput_per_gpu?: number;
                    hw?: string;
                  }>(layer)?.snapshot() || [];
              } catch {
                data = [];
              }
              for (const dot of data) {
                if (!dot?.datum) continue;
                const v = dot.datum.output_tput_per_gpu || 0;
                if (dot.interactive && dot.opacity > 0.1 && v > hi) {
                  hi = v;
                  owner = layer;
                  point = dot;
                  name = `${dot.datum.hw || 'GPU'} ${dot.datum.precision || ''}`
                    .trim()
                    .toUpperCase();
                }
              }
            }
            if (!owner) return;
            flash(owner, point, rail);
            info.textContent = `${name} / ${Math.round(hi).toLocaleString(zh ? 'zh' : 'en')} tok/s`;
            window.dispatchEvent(new Event('doom-peak'));
          });
          const play = document.createElement('button');
          play.type = 'button';
          play.className = 'uac-scanner-play no-export';
          play.textContent = zh ? '运行 DOOM' : 'Run DOOM';
          play.addEventListener('click', () =>
            window.dispatchEvent(new CustomEvent('doom-direct', { detail: play })),
          );
          rail.append(insignia, portrait, marineMeta, tag, info, pulseBtn, button, play, access);
          surface.prepend(rail);
          scanners.set(surface, rail);
        }
        if (surface instanceof HTMLElement) surface.dataset.uacScanRail = '1';
        const activeRail = scanners.get(surface);
        if (activeRail) {
          const pulseBtn = activeRail.querySelector<HTMLButtonElement>('.uac-pulse-toggle');
          if (pulseBtn) {
            pulseBtn.setAttribute('aria-pressed', String(isPulse));
            pulseBtn.textContent = isPulse
              ? zh
                ? '工业脉冲 ✓'
                : 'Pulse synth ✓'
              : zh
                ? '工业脉冲'
                : 'Pulse synth';
          }
          const marineMeta = activeRail.querySelector<HTMLElement>('.uac-marine-readout');
          const railFace = activeRail.querySelector<HTMLElement>('.uac-rail-face');
          const god = Boolean(pass.cheats & 1);
          const hp = god
            ? 200
            : feed.count === 0
              ? 24
              : Math.min(100, Math.max(35, Math.round(52 + Math.min(48, feed.sample.tps / 110))));
          const tierIdx = god ? 4 : hp >= 85 ? 0 : hp >= 68 ? 1 : hp >= 48 ? 2 : 3;
          const tierEn = ['PEAK', 'NOMINAL', 'STRAINED', 'CRITICAL', 'GOD'][tierIdx];
          const tierZh = ['满血', '稳态', '承压', '告急', '无敌'][tierIdx];
          const targetHw = (feed.live ? feed.sample.name.split(/\s+/)[0] : 'SECTOR').toUpperCase();
          if (railFace) railFace.style.backgroundPosition = `${tierIdx * 25}% 50%`;
          if (marineMeta) {
            marineMeta.textContent = zh
              ? `HP ${hp}% ${tierZh} · 目视→${targetHw}`
              : `HP ${hp}% ${tierEn} · GAZE→${targetHw}`;
          }
        }
        // Tally visible vs loaded measured benchmark points per active precision inside plot bounds
        // (unified with sectorMap + Intermission KILLS so both denominators match 1:1).
        const ammoVis: Record<AmmoKey, number> = { bull: 0, shel: 0, rkt: 0, cell: 0 };
        const ammoTot: Record<AmmoKey, number> = { bull: 0, shel: 0, rkt: 0, cell: 0 };
        const activePrecs = activeAmmoBuckets(surface.closest('main') ?? document);
        const pb = graph instanceof SVGSVGElement ? plotBounds(graph) : null;
        let tallied = 0;
        for (const layer of graph.querySelectorAll(LAYER)) {
          const snap =
            (
              layer as Element & {
                scatterPoints?: () => {
                  clientX: number;
                  clientY: number;
                  interactive: boolean;
                  opacity: number;
                  attrs: Record<string, string>;
                  datum?: Record<string, unknown>;
                }[];
              }
            ).scatterPoints?.() ??
            canvasPointLayerOf(layer)?.snapshot() ??
            [];
          for (const dot of snap) {
            if (
              dot.attrs?.['class']?.includes('unofficial') ||
              (dot.datum as Record<string, unknown> | undefined)?.unofficial_run
            ) {
              continue;
            }
            if (
              pb &&
              'clientX' in dot &&
              typeof dot.clientX === 'number' &&
              typeof dot.clientY === 'number' &&
              (dot.clientX < pb.left - 2 ||
                dot.clientX > pb.right + 2 ||
                dot.clientY < pb.top - 2 ||
                dot.clientY > pb.bottom + 2)
            ) {
              continue;
            }
            const prec = String(dot.datum?.precision || dot.attrs?.['precision'] || '');
            const k = ammoBucketOf(prec);
            const isVis = Boolean(dot.interactive && dot.opacity > 0.15);
            if (!isVis && activePrecs && !activePrecs.has(k)) continue;
            ammoTot[k]++;
            tallied++;
            if (isVis) ammoVis[k]++;
          }
        }
        if (!tallied) {
          for (const g of graph.querySelectorAll<HTMLElement>('.dot-group,.bar,rect.bar')) {
            const k = ammoBucketOf(g.dataset.precision || '');
            const isVis = getComputedStyle(g).opacity !== '0';
            if (!isVis && activePrecs && !activePrecs.has(k)) continue;
            ammoTot[k]++;
            if (isVis) ammoVis[k]++;
          }
        }
        const ammoRows = [
          ['bull', zh ? '子弹·INT4' : 'BULL·INT4', ammoVis.bull, ammoTot.bull],
          ['shel', zh ? '霰弹·BF16' : 'SHEL·BF16', ammoVis.shel, ammoTot.shel],
          ['rkt', zh ? '火箭·FP8' : 'RKT·FP8', ammoVis.rkt, ammoTot.rkt],
          ['cell', zh ? '电池·FP4' : 'CELL·FP4', ammoVis.cell, ammoTot.cell],
        ] as const;
        const ammoSig = ammoRows.map((row) => `${row[2]}/${row[3]}`).join(',');
        const oldAmmoSig = prevAmmo.get(surface);
        prevAmmo.set(surface, ammoSig);

        // Sync top Precision ammo cells directly inside .uac-pickup-key (right below the Precision selector, in view).
        if (caption) {
          const key = caption.querySelector<HTMLDivElement>('.uac-pickup-key');
          if (key) {
            let topRack = key.querySelector<HTMLDivElement>('[data-uac-ammo="top-rack"]');
            if (!topRack) {
              topRack = document.createElement('div');
              topRack.className = 'uac-ammo-rack uac-top-ammo no-export';
              topRack.dataset.uacAmmo = 'top-rack';
              topRack.setAttribute('role', 'group');
              topRack.setAttribute(
                'aria-label',
                zh ? '图表顶部精度弹药架' : 'Chart precision ammo rack',
              );
              key.append(topRack);
            }
            if (topRack.dataset.sig !== ammoSig) {
              topRack.dataset.sig = ammoSig;
              topRack.replaceChildren();
              if (oldAmmoSig && oldAmmoSig !== ammoSig) {
                topRack.dataset.flash = 'true';
                window.setTimeout(() => {
                  if (topRack) delete topRack.dataset.flash;
                }, 900);
              }
              for (const [kind, tagText, visCount, totCount] of ammoRows) {
                const cell = document.createElement('span');
                cell.className = 'uac-ammo-cell';
                cell.dataset.ammo = kind;
                cell.dataset.active = String(visCount > 0);
                const k = document.createElement('small');
                k.textContent = tagText;
                const num = document.createElement('b');
                num.textContent = `${visCount}/${totCount}`;
                cell.append(k, num);
                topRack.append(cell);
              }
            }
          }
        }

        const label = zh
          ? ['遥测链路', '峰值输出/GPU', '信号完整', '可见运行']
          : ['TELEMETRY LINK', 'PEAK OUTPUT/GPU', 'SIGNAL HEALTH', 'VISIBLE RUNS'];
        const values = [
          label[0],
          feed.live
            ? `${Math.round(feed.sample.tps).toLocaleString(zh ? 'zh' : 'en')} tok/s`
            : 'N/A',
          graph.isConnected ? '100%' : '0%',
          String(feed.count),
        ];
        const sig = `${values.join('|')}|${ammoSig}|${pass.keys}:${pass.rank}:${pass.cheats}`;
        if (s.dataset.values !== sig) {
          const existingBay = s.querySelector('[data-testid="uac-tactical-bay"]');
          s.dataset.values = sig;
          s.className = 'uac-chart-hud no-export';
          s.setAttribute('role', 'group');
          s.title = feed.live ? feed.sample.name : 'UAC';
          s.replaceChildren();
          for (const [j, val] of values.entries()) {
            const a = document.createElement(j ? 'span' : 'strong');
            if (j) {
              const b = document.createElement('small');
              b.textContent = label[j];
              a.append(b);
            }
            a.append(val);
            s.append(a);
          }
          const rack = document.createElement('div');
          rack.className = 'uac-ammo-rack';
          rack.dataset.uacAmmo = 'rack';
          rack.setAttribute('role', 'group');
          rack.setAttribute('aria-label', zh ? '精度弹药架' : 'Precision ammo rack');
          if (oldAmmoSig && oldAmmoSig !== ammoSig) {
            rack.dataset.flash = 'true';
            clearTimeout(flashTimer);
            flashTimer = window.setTimeout(() => {
              delete rack.dataset.flash;
            }, 900);
          }
          for (const [kind, tagText, visCount, totCount] of ammoRows) {
            const cell = document.createElement('span');
            cell.className = 'uac-ammo-cell';
            cell.dataset.ammo = kind;
            cell.dataset.active = String(visCount > 0);
            const k = document.createElement('small');
            k.textContent = tagText;
            const num = document.createElement('b');
            num.textContent = `${visCount}/${totCount}`;
            cell.append(k, num);
            rack.append(cell);
          }
          const trophies = document.createElement('div');
          trophies.className = 'uac-cards uac-hud-trophies';
          trophies.dataset.testid = 'uac-trophy-rack';
          trophies.setAttribute('role', 'group');
          trophies.setAttribute(
            'aria-label',
            zh ? '门卡与骷髅奖杯架' : 'Keycard and skull trophy rack',
          );
          const cardTitles = zh
            ? ['蓝卡', '黄卡', '红卡']
            : ['Blue card', 'Yellow card', 'Red card'];
          for (let n = 0; n < 3; n++) {
            const pip = document.createElement('i');
            pip.dataset.on = String(Boolean(pass.keys & (1 << n)));
            pip.title = cardTitles[n];
            trophies.append(pip);
          }
          for (let n = 0; n < 3; n++) {
            const pip = document.createElement('i');
            pip.dataset.skull = 'true';
            pip.dataset.on = String(pass.rank > n || Boolean(pass.cheats & (1 << (n % 2))));
            pip.title = `E1M${n + 1}`;
            trophies.append(pip);
          }
          const trophyCount = document.createElement('small');
          trophyCount.className = 'uac-trophy-meta';
          trophyCount.textContent = `E1M${pass.rank}/5`;
          trophies.append(trophyCount);
          s.append(rack, trophies);
          if (existingBay) s.append(existingBay);
          signs.set(surface, s);
        }
        if (!s.isConnected || s.previousElementSibling !== surface) {
          surface.after(s);
        }

        // Parallax Hell/Phobos horizon band directly beneath the chart HUD (never above the plot).
        if (!forced.matches) {
          let vista = vistas.get(surface);
          if (!vista) {
            vista = document.createElement('div');
            vista.className = 'uac-vista no-export';
            vista.setAttribute('aria-hidden', 'true');
            const sky = document.createElement('div');
            sky.className = 'uac-vista-sky';
            const ridge = document.createElement('div');
            ridge.className = 'uac-vista-ridge';
            const seam = document.createElement('div');
            seam.className = 'uac-vista-seam';
            vista.append(sky, ridge, seam);
            vistas.set(surface, vista);
          }
          if (!vista.isConnected || vista.previousElementSibling !== s) {
            s.after(vista);
          }
        }
      }
    };
    const schedule = () => {
      const pinAt = (window as Window & { __uacPinAt?: number }).__uacPinAt || 0;
      if (pinAt > 0 && performance.now() - pinAt < 84) {
        clearTimeout(lateScan);
        lateScan = window.setTimeout(() => {
          if (!raf && !dead) raf = requestAnimationFrame(scan);
        }, 72);
        return;
      }
      if (!raf && !dead) raf = requestAnimationFrame(scan);
    };
    const onControlClick = (ev: Event) => {
      const el = ev.target instanceof Element ? ev.target : null;
      if (
        !el ||
        !el.closest(
          '[data-testid="chart-legend"],[role="switch"],[role="option"],[role="menuitem"],[role="menuitemcheckbox"],[data-testid="precision-multiselect"]',
        )
      )
        return;
      clearTimeout(lateScan);
      lateScan = window.setTimeout(schedule, 140);
    };
    const tracked = `${LAYER},canvas.canvas-point-surface,.dot-group,.visible-shape,.unofficial-overlay-pt,rect.bar,svg[data-testid="d3-chart-svg"],[data-testid="scatter-empty-state"],p[data-slot="eyebrow"],${swatches}`;
    const bootAt = performance.now();
    const PIN_SURFACE_SEL =
      'aside,[data-testid="point-details-panel"],[data-slot="point-details-panel"],[data-sheet="true"],[data-chart-tooltip],[data-radix-popper-content-wrapper]';
    const obs = new MutationObserver((rs) => {
      let sawChartChange = false;
      let sawPanelOnly = false;
      for (const r of rs) {
        const tgt = r.target instanceof Element ? r.target : null;
        if (
          tgt?.closest(
            '[id$="-export"],.uac-sector,.uac-sector-under,.uac-tactical-bay,.uac-scan-rail,.uac-chart-hud,.uac-viewport-moment-plate',
          )
        ) {
          continue;
        }
        if (tgt?.closest(PIN_SURFACE_SEL)) {
          sawPanelOnly = true;
          continue;
        }
        if (
          r.type === 'childList' &&
          [...r.addedNodes, ...r.removedNodes].every(
            (n) =>
              !(n instanceof Element) ||
              Boolean(n.matches(PIN_SURFACE_SEL) || n.closest(PIN_SURFACE_SEL)),
          )
        ) {
          if (r.addedNodes.length > 0) sawPanelOnly = true;
          continue;
        }
        const hit =
          r.type === 'attributes'
            ? Boolean(tgt?.matches(`.visible-shape,${LAYER},${swatches}`))
            : [...r.addedNodes, ...r.removedNodes].some(
                (n) =>
                  n instanceof Element &&
                  !n.closest('[id$="-export"],.uac-sector,.uac-sector-under') &&
                  (n.matches(tracked) || n.querySelector(tracked)),
              );
        if (!hit) continue;
        sawChartChange = true;
        break;
      }
      if (sawChartChange) {
        const pinAge =
          performance.now() - ((window as Window & { __uacPinAt?: number }).__uacPinAt ?? -9999);
        if (document.querySelector('[id$="-export"]')) {
          schedule();
        } else if (pinAge >= 0 && pinAge < 320) {
          clearTimeout(lateScan);
          lateScan = window.setTimeout(schedule, 420);
        } else if (performance.now() - bootAt < 1300) {
          clearTimeout(lateScan);
          lateScan = window.setTimeout(schedule, 88);
        } else {
          clearTimeout(lateScan);
          lateScan = window.setTimeout(schedule, 36);
        }
      } else if (sawPanelOnly) {
        const pinAge =
          performance.now() - ((window as Window & { __uacPinAt?: number }).__uacPinAt ?? -9999);
        clearTimeout(lateScan);
        lateScan = window.setTimeout(schedule, pinAge >= 0 && pinAge < 420 ? 380 : 120);
      }
    });
    obs.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: [
        'd',
        'r',
        'x',
        'y',
        'width',
        'height',
        'data-shape-key',
        'fill',
        'data-points-joined',
      ],
    });
    document.addEventListener('click', onControlClick, true);
    window.addEventListener('doom-mix', schedule);
    window.addEventListener('doom-pass', schedule);
    window.addEventListener('storage', schedule);
    forced.addEventListener('change', schedule);
    const retry = window.setTimeout(schedule, 600);
    window.addEventListener('resize', schedule);
    lateScan = window.setTimeout(schedule, 64);
    return () => {
      dead = true;
      obs.disconnect();
      cancelAnimationFrame(raf);
      clearTimeout(scanTimer);
      clearTimeout(lateScan);
      clearTimeout(flashTimer);
      reticle?.remove();
      pointRing?.remove();
      for (const rail of scanners.values()) rail.remove();
      for (const seal of seals) seal.remove();
      clearTimeout(retry);
      document.removeEventListener('click', onControlClick, true);
      window.removeEventListener('doom-mix', schedule);
      window.removeEventListener('doom-pass', schedule);
      window.removeEventListener('storage', schedule);
      window.removeEventListener('resize', schedule);
      forced.removeEventListener('change', schedule);
      for (const off of hooks.values()) off();
      releaseStampTiles();
      for (const base of document.querySelectorAll<HTMLElement>('[data-uac-stamped]'))
        delete base.dataset.uacStamped;
      for (const el of document.querySelectorAll<HTMLElement>('[data-uac-scan-rail]'))
        delete el.dataset.uacScanRail;
      for (const el of document.querySelectorAll<HTMLElement>('[data-uac-pickup-ready]'))
        delete el.dataset.uacPickupReady;
      for (const el of [...ink.values(), ...signs.values(), ...vistas.values()]) el.remove();
    };
  }, [on, zh, classic]);
}
