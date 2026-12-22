/**
 * Page-wide moments (2 to 6 seconds, pointer-transparent, removed when done):
 * - the theme-switch entrance: Pei Pei pushes the serving cart across the page with the service bell;
 * - the Panda Cares bell on a finished chart export: a bell swings down with a ribbon and coins;
 * - the sold-out sign that swings from the top of the page when a filter leaves the chart empty.
 * Each is one wrapper element that this module owns; one filter (a warm tint) may sit on the wrapper only.
 */
import { foodDataUri } from './orange-chicken-art';
import { playOcSfx } from './orange-chicken-audio';
import { bagSvg, bellSvg, cartSvg, peiPeiPlainSvg } from './orange-chicken-cast-art';
import { calmEnabled } from './orange-chicken-store';

let live: HTMLElement | null = null;
let timer = 0;
let entranceDone = false;

function part<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string) {
  const el = document.createElement(tag);
  el.className = cls;
  return el;
}

function stage(kind: string, ms: number, draw: (el: HTMLElement) => void): HTMLElement | null {
  if (typeof document === 'undefined' || document.hidden) return null;
  live?.remove();
  window.clearTimeout(timer);
  const el = document.createElement('div');
  el.className = `ocm ocm-${kind} no-export`;
  el.setAttribute('aria-hidden', 'true');
  el.dataset.ocMoment = kind;
  draw(el);
  document.body.append(el);
  live = el;
  timer = window.setTimeout(() => {
    el.remove();
    if (live === el) live = null;
  }, ms);
  return el;
}

/** Removes whatever moment is up (theme switched off, route left). */
export function clearMoments() {
  window.clearTimeout(timer);
  live?.remove();
  live = null;
  entranceDone = false;
}

export function finishEntrance() {
  if (live?.dataset.ocMoment === 'entrance') clearMoments();
  entranceDone = true;
}

/** The IP's most recognisable character crosses the page when the theme turns on. */
export function playEntrance(lang: 'en' | 'zh') {
  if (entranceDone) return;
  entranceDone = true;
  if (calmEnabled()) return;
  const box = foodDataUri('chicken');
  const words = lang === 'zh' ? '炒锅开火！' : 'Wok on!';
  const moment = stage('entrance', 5200, (el) => {
    const run = part('div', 'ocm-run');
    const pei = part('div', 'ocm-pei');
    pei.innerHTML = peiPeiPlainSvg;
    const cart = part('div', 'ocm-cart');
    cart.innerHTML = cartSvg;
    const say = part('p', 'ocm-say');
    say.textContent = words;
    run.append(pei, cart, say);
    el.append(run);
    for (let i = 1; i <= 3; i++) {
      const image = part('img', `ocm-hop ocm-h${i}`);
      image.src = box;
      image.alt = '';
      el.append(image);
    }
  });
  if (moment) {
    // The overlay stays outside the export tree. Track the real counter through
    // stock scroll-to-pin, page scroll, and the chart's first resize: measure when
    // one of those happens (once per frame at most) and write only what changed.
    // A slow tick covers a shift that fires none of those events.
    const written = new Map<string, string>();
    const put = (name: string, value: string) => {
      if (written.get(name) === value) return;
      written.set(name, value);
      moment.style.setProperty(name, value);
    };
    const watched = new Set<Element>();
    let frame = 0;
    const queue = () => {
      frame ||= requestAnimationFrame(follow);
    };
    const sizes = new ResizeObserver(queue);
    const follow = () => {
      frame = 0;
      if (!moment.isConnected) {
        sizes.disconnect();
        window.clearInterval(tick);
        removeEventListener('scroll', queue, true);
        removeEventListener('resize', queue);
        return;
      }
      const roadHost = document.querySelector('.ocx-road-host');
      const domain = document.querySelector('svg[data-testid="d3-chart-svg"] .x-axis .domain');
      const boarding = document.querySelector('.oc-boarding-lane');
      // A size report also arrives when one of these is hidden or leaves the page.
      for (const el of [moment, document.body, roadHost, domain?.closest('svg'), boarding])
        if (el && !watched.has(el)) {
          watched.add(el);
          sizes.observe(el);
        }
      const road = roadHost?.getBoundingClientRect();
      const axis = domain?.getBoundingClientRect();
      const lane = boarding?.getBoundingClientRect();
      if (lane && lane.height > 0) {
        put('inset', `${lane.top}px auto auto ${lane.left}px`);
        put('width', `${lane.width}px`);
        put('height', `${lane.height}px`);
        put('--oc-cart-bottom', '8px');
        put('--oc-food-bottom', '18px');
        put('--oc-food-left', '4px');
        put('--oc-flight', `${Math.max(0, lane.width - 44)}px`);
        put('--oc-arc-high', '-52px');
        put('--oc-arc-low', '-44px');
      } else if (axis && (road || innerWidth > 640)) {
        const baseline =
          road && innerWidth <= 640 ? road.bottom - 21 : Math.min(innerHeight - 28, axis.top - 12);
        put('--oc-cart-bottom', `${innerHeight - baseline}px`);
        put('--oc-food-bottom', `${innerHeight - axis.top + 12}px`);
        put('--oc-food-left', `${axis.left + 8}px`);
        put('--oc-flight', `${Math.max(0, axis.width - 50)}px`);
      } else {
        // Nothing to stand on yet (the chart is still mounting): look again next frame.
        queue();
      }
    };
    addEventListener('scroll', queue, { capture: true, passive: true });
    addEventListener('resize', queue);
    const tick = window.setInterval(queue, 250);
    follow();
  }
  playOcSfx('bell');
  window.setTimeout(() => playOcSfx('sizzle'), 700);
}

/** Panda Cares: a bell swings down, coins fall. */
export function playBellMoment(lang: 'en' | 'zh') {
  if (calmEnabled()) return;
  const words =
    lang === 'zh' ? '谢谢你为熊猫关爱凑整捐款' : 'Thank you for rounding up for Panda Cares';
  const moment = stage('bell', 4200, (el) => {
    const rope = part('div', 'ocm-bellrope');
    const bell = part('div', 'ocm-bell');
    bell.innerHTML = bellSvg;
    const ribbon = part('p', 'ocm-ribbon');
    const bag = part('span', 'oc-export-bag');
    bag.innerHTML = bagSvg;
    const logo = document.createElement('img');
    logo.alt = '';
    logo.src = '/decorative/orange-chicken/oc-panda-express-logo.svg';
    bag.append(logo);
    ribbon.append(bag, words);
    rope.append(bell, ribbon);
    el.append(rope);
    for (let i = 0; i < 14; i++) {
      const coin = part('i', 'ocm-coin');
      coin.style.left = `${6 + ((i * 37) % 88)}%`;
      coin.style.animationDelay = `${(i % 7) * 0.18}s`;
      el.append(coin);
    }
  });
  if (moment && innerWidth <= 640) {
    const forbidden = [...document.querySelectorAll('.oc-burners,[data-export-table]')].map((el) =>
      el.getBoundingClientRect(),
    );
    const safe =
      [70, innerHeight - 220, innerHeight * 0.36].find((y) =>
        forbidden.every((r) => r.bottom < y || r.top > y + 180),
      ) ?? 70;
    moment.style.setProperty('--oc-bell-y', `${safe}px`);
  }
  window.setTimeout(() => playOcSfx('coin'), 900);
}

/** The sign that hangs from the top of the page. */
export function playSoldOutMoment(lang: 'en' | 'zh') {
  if (calmEnabled()) return;
  const words = lang === 'zh' ? '售罄' : 'Sold out';
  const sub = lang === 'zh' ? '换一单试试' : 'Try another order';
  stage('soldout', 3400, (el) => {
    const sign = part('div', 'ocm-sign');
    const title = document.createElement('strong');
    const subtitle = document.createElement('small');
    title.textContent = words;
    subtitle.textContent = sub;
    sign.append(title, subtitle);
    el.append(sign);
  });
}
