// Overview uses priced model cards, not the D3 plot. Give each visible model
// a seat beside its title; leave every price, evidence link and badge intact.
const rows = '[data-testid="overview-desktop-model"],[data-testid="overview-mobile-model"]';
/** The first number a cell prints, thousands separators and all ("13,370,021" is 13370021, not 13370). */
const firstNumber = (text: string) => {
  const v = /\d[\d,]*(?:\.\d+)?/.exec(text)?.[0];
  return v ? Number(v.replaceAll(',', '')) : undefined;
};
function price(row: Element, selector: string) {
  const values = [...row.querySelectorAll<HTMLElement>(selector)].map(
    (el) => firstNumber(el.textContent) ?? Infinity,
  );
  return Math.min(...values);
}
const line = (who: string, tag: string, r: { row: Element; value: number }) =>
  [who, tag, `${modelName(r.row)} ${shown(r.row, r.value)}`] as const;
const zh = () => document.documentElement.lang.startsWith('zh');
const modelName = (row: Element) =>
  row.querySelector('h2, h3')?.textContent.trim().replaceAll(/\s+/g, ' ') ?? '';
const shown = (row: Element, value: number) => {
  const el = [
    ...row.querySelectorAll<HTMLElement>(
      '[data-testid="overview-pair-value"],[data-testid="overview-api-source-link"]',
    ),
  ].find((e) => firstNumber(e.textContent) === value);
  return el?.textContent.trim().replaceAll(/\s+/g, ' ') ?? '';
};
export function mountScorecardCast(signal: AbortSignal) {
  const ink = new Map<HTMLElement, HTMLImageElement>();
  let tick = 0;
  let sting: HTMLElement | undefined;
  let stingKey = '';
  // Lower-third naming the rows the boys are standing on, read from the same
  // cells the scorecard prints, so it follows every filter or scope change.
  function announce(peers: { row: Element; value: number; basis: string }[], unpriced: number) {
    const card = peers[0]?.row.closest('[class*="bg-card"]');
    if (peers.length < 3 || !card?.parentElement) {
      sting?.remove();
      sting = undefined;
      stingKey = '';
      return;
    }
    const first = peers[0]!,
      second = peers[1]!,
      last = peers.at(-1)!;
    const lines = zh()
      ? [
          line('卡特曼', '最便宜', first),
          line('史丹', '第二', second),
          line('小肯尼', '最贵', last),
        ]
      : [
          line('Cartman', 'cheapest', first),
          line('Stan', '2nd', second),
          line('Kenny', 'priciest', last),
        ];
    const key = lines.map((l) => l.join('|')).join('/') + unpriced;
    if (key === stingKey && sting?.isConnected) return;
    stingKey = key;
    sting?.remove();
    const box = document.createElement('div');
    box.className = 'sp-sting no-export';
    box.setAttribute('role', 'status');
    const faces = ['cartman', 'stan', 'kenny'];
    lines.forEach(([who, tag, what], i) => {
      const row = document.createElement('p');
      const img = document.createElement('img');
      img.alt = '';
      img.src = `/decorative/south-park/art/${faces[i]}.webp`;
      const b = document.createElement('b');
      b.textContent = `${who} · ${tag}`;
      row.append(img, b, ` ${what}`);
      box.append(row);
    });
    if (unpriced > 0) {
      const row = document.createElement('p');
      const img = document.createElement('img');
      img.alt = '';
      img.src = '/decorative/south-park/art/butters.webp';
      const b = document.createElement('b');
      b.textContent = zh() ? '巴特斯 · 没有价格' : 'Butters · no price';
      row.append(img, b, ` ${unpriced}`);
      box.append(row);
    }
    card.parentElement.insertBefore(box, card);
    sting = box;
  }
  function paint() {
    tick = 0;
    if (document.hidden) return;
    const visible = [...document.querySelectorAll<HTMLElement>(rows)].filter(
      (row) => row.offsetWidth > 0,
    );
    const ranked = visible
      .map((row) => {
        const measured = price(row, '[data-testid="overview-pair-value"]');
        return Number.isFinite(measured)
          ? { row, value: measured, basis: 'benchmark' }
          : { row, value: price(row, '[data-testid="overview-api-source-link"]'), basis: 'api' };
      })
      .toSorted((a, b) => a.value - b.value);
    const prices = ranked.filter((r) => Number.isFinite(r.value));
    announce(
      prices.filter((r) => r.basis === (prices[0]?.basis ?? 'api')),
      ranked.length - prices.length,
    );
    const active = new Set<HTMLElement>();
    for (const { row, value, basis } of ranked) {
      const peers = prices.filter((r) => r.basis === basis),
        rank = peers.findIndex((r) => r.row === row);
      const parent = row.matches('tr')
        ? row.querySelector<HTMLElement>('th')
        : row.firstElementChild;
      if (!(parent instanceof HTMLElement)) continue;
      active.add(parent);
      let actor = ink.get(parent);
      if (!actor) {
        actor = document.createElement('img');
        actor.alt = '';
        actor.draggable = false;
        actor.className = 'sp-scorecard-reader no-export';
        parent.classList.add('sp-scorecard-seat');
        parent.append(actor);
        ink.set(parent, actor);
      }
      const who = Number.isFinite(value)
        ? rank === 0
          ? 'cartman'
          : rank === peers.length - 1
            ? 'kenny'
            : rank === 1
              ? 'stan'
              : 'kyle'
        : 'butters';
      if (actor.dataset.chartCast !== who) {
        actor.dataset.chartCast = who;
        actor.src = `/decorative/south-park/art/${who}.webp`;
      }
      actor.dataset.basis = basis;
    }
    for (const [host, actor] of ink) {
      if (active.has(host)) continue;
      actor.remove();
      host.classList.remove('sp-scorecard-seat');
      ink.delete(host);
    }
  }
  function schedule() {
    if (!tick && (/\/overview(?:\/|$)/.test(location.pathname) || ink.size > 0))
      tick = window.setTimeout(paint, 85);
  }
  const mo = new MutationObserver((changes) => {
    if (ink.size === 0 && !location.pathname.includes('/overview')) return;
    if (
      changes.some(
        (r) =>
          ![...r.addedNodes, ...r.removedNodes].every(
            (n) => n instanceof Element && n.matches('.sp-scorecard-reader'),
          ),
      )
    )
      schedule();
  });
  mo.observe(document.querySelector('main')?.parentElement ?? document.body, {
    childList: true,
    subtree: true,
  });
  window.addEventListener('resize', schedule, { signal });
  document.addEventListener('visibilitychange', schedule, { signal });
  schedule();
  signal.addEventListener(
    'abort',
    () => {
      clearTimeout(tick);
      sting?.remove();
      mo.disconnect();
      for (const [host, actor] of ink) {
        host.classList.remove('sp-scorecard-seat');
        actor.remove();
      }
      ink.clear();
    },
    { once: true },
  );
}
