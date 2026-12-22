const art = '/decorative/south-park/art/';
interface Broadcast {
  headline: string;
  leader: string;
}
const xy = (x: number, y: number) => `translate(${x}px,${y}px)`;
function pictures(name: string, cls: string) {
  const im = document.createElement('img');
  im.alt = '';
  im.src = `${art}${name}.webp`;
  im.className = cls;
  im.draggable = false;
  return im;
}
function type(parent: Element, tag: string, words: string) {
  const n = document.createElement(tag);
  n.textContent = words;
  parent.append(n);
  return n;
}

/** A passive page-edge stage. It never mounts in an exported figure or registers a hit area. */
export function liveTown(zh: boolean, sound: (clip: 'theme' | 'transition') => void) {
  const abort = new AbortController(),
    { signal } = abort;
  const forced = matchMedia('(forced-colors: active)'),
    reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let layer: HTMLElement | null = null,
    end = 0,
    title = '',
    announced = 0;
  function clear() {
    clearTimeout(end);
    layer?.remove();
    layer = null;
  }
  function start(name: string) {
    clear();
    if (document.hidden || forced.matches) return null;
    layer = document.createElement('aside');
    layer.className = 'sp-airwave no-export';
    layer.dataset.spMoment = name;
    layer.setAttribute('aria-hidden', 'true');
    document.body.append(layer);
    return layer;
  }
  function arrival() {
    const el = start('arrival');
    if (!el) return;
    type(el, 'small', zh ? '帕克县交通局　/　第一幕' : 'PARK COUNTY TRANSIT   /   ACT I');
    type(el, 'strong', zh ? '下一站：南方公园' : 'Next stop: South Park');
    const bus = document.createElement('div');
    bus.className = 'sp-arrival-bus';
    bus.append(pictures('school-bus', 'sp-bus-body'), pictures('cartman', 'sp-bus-rider'));
    el.append(bus);
    sound('theme');
    end = window.setTimeout(clear, 4000);
  }
  function broadcast(e: Event) {
    const { headline, leader } = (e as CustomEvent<Broadcast>).detail;
    if (!headline || (headline === title && performance.now() - announced < 8000)) return;
    title = headline;
    announced = performance.now();
    const el = start('channel-four');
    if (!el) return;
    const bug = document.createElement('span');
    bug.className = 'sp-air-logo';
    bug.textContent = '4';
    el.append(bug);
    el.append(pictures('tom', 'sp-air-tom'));
    const panel = document.createElement('div');
    panel.className = 'sp-air-headline';
    el.append(panel);
    type(panel, 'small', zh ? '第四频道　/　帕克县直播' : 'CHANNEL 4   /   LIVE FROM PARK COUNTY');
    type(panel, 'strong', headline);
    if (leader)
      type(
        panel,
        'span',
        `${zh ? '汤姆报道：当前领先' : 'Tom reports: leading series'} · ${leader}`,
      );
    sound('transition');
    end = window.setTimeout(clear, 4500);
  }
  const shots = new Set<HTMLElement>();
  function throwSnow(e: Event) {
    if (document.hidden || forced.matches || reduced.matches || shots.size > 1) return;
    const { from, to, snack } = (
      e as CustomEvent<{
        from: { x: number; y: number };
        to: { x: number; y: number };
        snack: boolean;
      }>
    ).detail;
    const ball = document.createElement('i');
    ball.className = `sp-town-ball no-export${snack ? ' sp-town-poof' : ''}`;
    ball.setAttribute('aria-hidden', 'true');
    document.body.append(ball);
    shots.add(ball);
    const dist = Math.abs(from.x - to.x),
      arc = Math.min(120, 24 + dist * 0.23);
    const side = from.x < to.x ? 1 : -1;
    const motion = ball.animate(
      [
        { transform: xy(from.x, from.y) },
        { transform: xy((from.x + to.x) / 2, (from.y + to.y) / 2 - arc), offset: 0.42 },
        { transform: xy(to.x, to.y), offset: 0.78 },
        { transform: xy(to.x + side * 14, to.y - 9), opacity: 0 },
      ],
      { duration: 1050, easing: 'linear', fill: 'forwards' },
    );
    const done = () => {
      ball.remove();
      shots.delete(ball);
    };
    motion.addEventListener('finish', done, { once: true });
    motion.addEventListener('cancel', done, { once: true });
  }
  document.addEventListener(
    'pointermove',
    (e) => {
      if (!layer) return;
      const y = e.clientY;
      if (y > innerHeight - 152) layer.dataset.edge = 'upper';
      else if (y < 190) delete layer.dataset.edge;
    },
    { passive: true, signal },
  );
  const quiet = () => {
    clear();
    for (const s of shots) {
      for (const a of s.getAnimations()) a.cancel();
      s.remove();
    }
    shots.clear();
  };
  document.addEventListener(
    'visibilitychange',
    () => {
      if (document.hidden) quiet();
    },
    { signal },
  );
  forced.addEventListener(
    'change',
    () => {
      if (forced.matches) quiet();
    },
    { signal },
  );
  window.addEventListener('sp-live-news', broadcast, { signal });
  window.addEventListener('sp-town-throw', throwSnow, { signal });
  if (
    navigator.userActivation?.hasBeenActive &&
    document.activeElement?.closest('[data-testid="theme-toggle"]')
  )
    arrival();
  return () => {
    abort.abort();
    quiet();
  };
}
