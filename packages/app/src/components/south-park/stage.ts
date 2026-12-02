import type { CanvasPointLayerElement } from '@/lib/d3-chart/layers/canvas-points';
import { plotBounds } from '@/lib/d3-chart/plot-bounds';

interface Spot {
  x: number;
  y: number;
}
const selector = 'svg[data-testid="d3-chart-svg"]';
/** The postcard ensemble visits card margins; the chart director seats its own ranked cast. */
export function buildStage(
  scene: HTMLElement,
  banner: HTMLElement,
  caption: string,
  stuntLabel: string,
  boyLabels: readonly string[] = [],
) {
  const actors = [...scene.querySelectorAll<HTMLElement>('.sp-kid')],
    homes = [...banner.querySelectorAll<HTMLElement>('.sp-home-mark')];
  const reduced = matchMedia('(prefers-reduced-motion: reduce)'),
    forced = matchMedia('(forced-colors: active)');
  const rails = new Map<Element, HTMLElement>(),
    anim: (Animation | null)[] = [null, null, null, null];
  let landed: (Spot | null)[] = [null, null, null, null],
    frame = 0,
    round = 0,
    plotted = false,
    filming = false,
    locked = false,
    stopped = false,
    structureChanged = true,
    curtain = 0,
    summonedUntil = 0;
  const railLines: readonly (readonly [string, string, string, string, string])[] = [
    ['stan', 'Stan', '斯坦', 'Dude, we are looking at {m} now.', '老兄，现在看的是 {m}。'],
    [
      'kyle',
      'Kyle',
      '凯尔',
      '{m}. Check the runs before you say anything, Cartman.',
      '{m}。卡特曼，先看看数据再说话。',
    ],
    [
      'cartman',
      'Cartman',
      '卡特曼',
      '{m}? Whatever. I am taking the leader line.',
      '{m}？随便。领先那条线归我。',
    ],
    ['kenny', 'Kenny', '肯尼', '(mmph mmph {m} mmph)', '（唔唔 {m} 唔唔）'],
    [
      'kyle',
      'Kyle',
      '凯尔',
      'New model, new curve. {m}, you guys.',
      '换了模型，曲线也换了。{m}，伙计们。',
    ],
    ['stan', 'Stan', '斯坦', 'Okay, {m}. Let us see who leads.', '好，{m}。看看谁领先。'],
    ['cartman', 'Cartman', '卡特曼', 'Screw you guys, {m} is my pick.', '你们这些家伙，我选 {m}。'],
    ['kenny', 'Kenny', '肯尼', '(mmph {m}? mmph mmph)', '（唔唔 {m}？唔唔唔）'],
  ];
  const modelSelect = '[data-testid="model-selector"]';
  let model = '',
    modelNode: Element | null = null,
    talk: { boy: string; name: string; text: string } | null = null,
    talkTimer = 0,
    talkCount = 0;
  const modelWatch = new MutationObserver(() => syncModel());
  function readModel() {
    return (document.querySelector(modelSelect)?.textContent ?? '').replaceAll(/\s+/g, ' ').trim();
  }
  function watchModel() {
    const node = document.querySelector(modelSelect);
    if (node === modelNode) return;
    modelWatch.disconnect();
    modelNode = node;
    if (node) modelWatch.observe(node, { childList: true, characterData: true, subtree: true });
    syncModel();
  }
  /** One line from a bus-stop boy for each model change, read from the model selector's own text. */
  function syncModel() {
    const next = readModel();
    if (!next) return;
    const was = model;
    model = next;
    if (!was || was === next || stopped) return;
    const zh = document.documentElement.lang.startsWith('zh');
    const row = railLines[talkCount++ % railLines.length]!;
    talk = {
      boy: row[0],
      name: zh ? row[2] : row[1],
      text: (zh ? row[4] : row[3]).replaceAll('{m}', () => next),
    };
    renderTalk();
    clearTimeout(talkTimer);
    talkTimer = window.setTimeout(() => {
      talk = null;
      renderTalk();
    }, 7000);
  }
  function renderTalk() {
    for (const rail of rails.values()) {
      const say = rail.querySelector<HTMLElement>('.sp-rail-say');
      if (!say) continue;
      for (const pose of rail.querySelectorAll<HTMLElement>('.sp-photo-boy'))
        if (talk && pose.dataset.spBoy === talk.boy) pose.dataset.talking = '';
        else delete pose.dataset.talking;
      if (!talk) {
        say.hidden = true;
        continue;
      }
      const who = document.createElement('b');
      who.textContent = `${talk.name}: `;
      say.replaceChildren(who, document.createTextNode(talk.text));
      say.hidden = false;
    }
  }
  function reconcile() {
    watchModel();
    for (const [owner, rail] of rails)
      if (!owner.isConnected || !owner.querySelector(selector)) {
        const home = rail.closest<HTMLElement>('[data-testid="inference-chart-display"]');
        rail.remove();
        if (home && !home.querySelector('.sp-chart-rail')) delete home.dataset.spRailed;
        rails.delete(owner);
      }
    for (const svg of document.querySelectorAll(selector)) {
      if (svg.closest('[id$="-export"],[role=dialog],[aria-hidden=true]')) continue;
      const owner = svg.closest('figure[data-testid="chart-figure"],figure');
      if (!owner || rails.has(owner) || owner.parentElement?.closest('[id$="-export"]')) continue;
      const display = owner.closest<HTMLElement>('[data-testid="inference-chart-display"]');
      const rail = document.createElement('div');
      rail.className = 'sp-chart-rail no-export';
      if (display) rail.dataset.spRail = 'inference';
      rail.setAttribute('role', 'group');
      rail.setAttribute('aria-label', caption);
      const label = document.createElement('span');
      label.textContent = caption;
      rail.append(label);
      for (let i = 0; i < 4; i++) rail.append(document.createElement('i'));
      const play = document.createElement('button');
      play.type = 'button';
      play.dataset.spStunt = '';
      play.disabled = locked;
      play.textContent = stuntLabel;
      rail.append(play);
      const schoolPhoto = document.createElement('div');
      schoolPhoto.className = 'sp-platform-photo';
      ['stan', 'kyle', 'cartman', 'kenny'].forEach((name, i) => {
        // Each boy in the platform photo is a real control: same action as his town-strip button.
        const pose = document.createElement('button');
        pose.type = 'button';
        pose.className = 'sp-photo-boy';
        pose.dataset.spBoy = name;
        pose.dataset.spPhoto = '';
        if (boyLabels[i]) {
          pose.setAttribute('aria-label', boyLabels[i]);
          pose.title = boyLabels[i];
        }
        const image = document.createElement('img');
        image.src = `/decorative/south-park/art/${name}.webp`;
        image.alt = '';
        image.draggable = false;
        pose.append(image);
        schoolPhoto.append(pose);
      });
      rail.append(schoolPhoto);
      if (display) {
        const say = document.createElement('div');
        say.className = 'sp-rail-say';
        say.setAttribute('role', 'status');
        say.hidden = true;
        rail.append(say);
      }
      owner.before(rail);
      if (display) display.dataset.spRailed = '';
      rails.set(owner, rail);
      renderTalk();
    }
  }
  function arrange(place: string, points: (Spot | null)[], clip: DOMRect | null, hop: boolean) {
    scene.dataset.place = place;
    scene.style.clipPath = clip
      ? `inset(${Math.max(0, clip.top)}px ${Math.max(0, innerWidth - clip.right)}px ${Math.max(0, innerHeight - clip.bottom)}px ${Math.max(0, clip.left)}px)`
      : 'none';
    actors.forEach((kid, i) => {
      const p = points[i],
        was = landed[i];
      anim[i]?.cancel();
      anim[i] = null;
      if (!p) {
        kid.hidden = true;
        return;
      }
      kid.hidden = false;
      kid.style.transform = `translate(${Math.round(p.x)}px,${Math.round(p.y)}px)`;
      kid.dataset.edge = p.x > innerWidth - 142 ? 'right' : 'left';
      if (hop && was && !reduced.matches && !(locked && i === 3)) {
        const dx = Math.max(-innerWidth, Math.min(innerWidth, was.x - p.x));
        anim[i] =
          kid
            .querySelector('.sp-leap')
            ?.animate(
              [
                { transform: `translateX(${dx}px)` },
                { transform: `translate(${dx * 0.4}px,-34px) rotate(-5deg)` },
                { transform: 'translate(0,-3px) rotate(2deg)', offset: 0.86 },
                { transform: 'translate(0,0)' },
              ],
              { duration: 630, delay: i * 70, easing: 'steps(10,end)' },
            ) ?? null;
      }
    });
    landed = points;
  }
  function shot() {
    for (const [owner, rail] of rails) {
      const r = rail.getBoundingClientRect(),
        svg = owner.querySelector(selector);
      if (!svg || r.top < 50 || r.bottom > innerHeight || r.width < 180) continue;
      const bounds = plotBounds(svg);
      if (!bounds) continue;
      const surf = svg.querySelector<CanvasPointLayerElement>('.canvas-point-layer');
      const samples = (surf?.scatterPoints?.() ?? [])
        .filter((p) => p.opacity > 0.05 && p.interactive)
        .map((p) => ({ x: p.clientX, y: p.clientY }));
      // The live Canvas layer already returns measured screen coordinates. Only the
      // SVG fallback needs per-mark style and transformation reads.
      if (samples.length === 0)
        for (const g of svg.querySelectorAll<SVGGraphicsElement>(
          '.dot-group,.unofficial-overlay-pt',
        )) {
          const m = g.getScreenCTM();
          if (m && Number(getComputedStyle(g).opacity) > 0.05) samples.push({ x: m.e, y: m.f });
        }
      const lo = Math.max(r.left + 22, bounds.left + 3),
        hi = Math.min(r.right - 22, bounds.right - 3);
      const valid = samples
        .map((p) => p.x)
        .filter((x) => x >= lo && x <= hi)
        .sort((a, b) => a - b);
      if (valid.length === 0 || hi <= lo) continue;
      // Assign separated observed x positions near the four stops; never invent a mark or move chart data.
      const used: number[] = [];
      const targets = [0.1, 0.36, 0.63, 0.9];
      for (const [i, q] of targets.entries()) {
        const desired =
          lo + (hi - lo) * Math.max(0.04, Math.min(0.96, q + (((round + i) % 3) - 1) * 0.04));
        const available = valid.filter((x) =>
          used.every((v) => Math.abs(v - x) > (innerWidth < 600 ? 44 : 81)),
        );
        const x = available.reduce<number | null>(
          (best, v) =>
            best === null || Math.abs(v - desired) < Math.abs(best - desired) ? v : best,
          null,
        );
        used.push(x ?? NaN);
      }
      rail.dataset.geometry = surf ? 'canvas' : 'svg';
      rail.dataset.anchors = used.filter(Number.isFinite).map(Math.round).join(',');
      // Compress real y to a shallow snowbank. Each footprint is an individual
      // observation; connecting unrelated series would imply a fictitious curve.
      const all = used.map((x, i) => {
        const sample = samples.find((p) => p.x === x),
          pin = rail.children[i + 1] as HTMLElement;
        pin.hidden = !sample;
        if (!sample) return null;
        const rise =
          Math.max(
            0,
            Math.min(1, (bounds.bottom - sample.y) / Math.max(1, bounds.bottom - bounds.top)),
          ) * 12;
        const y = r.bottom - 10 - rise;
        pin.style.left = `${x - r.left}px`;
        pin.style.bottom = `${rise + 4}px`;
        return { x, y };
      });
      return { r, all };
    }
    return null;
  }
  function layout(hop = false) {
    if (stopped) return;
    if (structureChanged) {
      structureChanged = false;
      reconcile();
    }
    plotted = false;
    if (
      forced.matches ||
      document.hidden ||
      document.querySelector('[role="dialog"][aria-modal=true],dialog[open]')
    ) {
      arrange('off', [], null, false);
      return;
    }
    const br = banner.querySelector('.sp-postcard')?.getBoundingClientRect();
    const s = shot();
    if (
      br &&
      homes[0]?.getClientRects().length &&
      br.bottom > 100 &&
      br.top < innerHeight &&
      !filming
    ) {
      const all = homes.map((m) => {
        const r = m.getBoundingClientRect();
        return { x: r.left + r.width / 2, y: r.bottom };
      });
      arrange('home', all, br, hop);
      return;
    }
    if (s) {
      plotted = true;
      arrange('plot', s.all, s.r, hop && !reduced.matches);
      return;
    }
    filming = false;
    delete scene.dataset.opening;
    const livePlot = [...document.querySelectorAll('.sp-chart-stage:not([hidden])')].some((el) => {
      const r = el.getBoundingClientRect();
      return r.bottom > 74 && r.top < innerHeight - 35;
    });
    if (livePlot) {
      arrange('off', [], null, false);
      return;
    }
    const cards = [
      ...document.querySelectorAll<HTMLElement>(
        'main [data-slot="card"],main article,main [data-model]',
      ),
    ].filter((c) => !c.querySelector('svg[data-testid="d3-chart-svg"]'));
    const card = cards.find((c) => {
      const r = c.getBoundingClientRect();
      return r.width > 190 && r.height > 100 && r.bottom > 125 && r.bottom < innerHeight - 6;
    });
    if (card) {
      const r = card.getBoundingClientRect(),
        y = r.bottom - 5;
      const avoid = [...card.querySelectorAll('button,a,input,h1,h2,p,td,th')]
        .map((c) => c.getBoundingClientRect())
        .filter((q) => q.height && q.top < y + 1 && q.bottom > y - 45);
      const options = Array.from(
        { length: 25 },
        (_, j) => r.left + 23 + ((r.width - 46) * j) / 24,
      ).filter((x) => !avoid.some((q) => x > q.left - 20 && x < q.right + 20));
      if (options.length >= 4) {
        const placed: Spot[] = [];
        for (const x of options) {
          if (placed.every((spot) => Math.abs(spot.x - x) > 38)) {
            placed.push({ x, y });
            if (placed.length === 4) break;
          }
        }
        if (placed.length === 4) {
          arrange('card', placed, r, hop);
          return;
        }
      }
    }
    const footer = document.querySelector('[data-testid="footer"]')?.getBoundingClientRect();
    if (footer && footer.top > 52 && footer.top < innerHeight - 82 && !reduced.matches) {
      arrange(
        'footer',
        actors.map((_, i) => ({
          x:
            footer.left +
            footer.width * 0.5 +
            (footer.width < 550 ? 0 : 118) +
            (i - 1.5) * (footer.width < 550 ? 29 : 36),
          y: footer.top + 164,
        })),
        new DOMRect(footer.left, footer.top + 14, footer.width, 162),
        hop,
      );
      return;
    }
    if (Date.now() < summonedUntil) {
      const y = innerHeight - 18,
        w = Math.min(202, innerWidth - 24),
        x = innerWidth - w - 12;
      arrange(
        'curtain',
        actors.map((_, i) => ({ x: x + 20 + i * ((w - 38) / 3), y })),
        new DOMRect(x - 8, y - 150, w + 10, 160),
        hop,
      );
      return;
    }
    arrange('off', [], null, false);
  }
  const schedule = () => {
    if (!frame)
      frame = requestAnimationFrame(() => {
        frame = 0;
        layout();
      });
  };
  const resized = new ResizeObserver(schedule);
  resized.observe(banner);
  resized.observe(document.body);
  const changed = new MutationObserver((records) => {
    if (
      records.some((r) =>
        [...r.addedNodes, ...r.removedNodes].some(
          (n) =>
            n instanceof Element &&
            (n.matches(`${selector},figure,[role=dialog],.canvas-point-layer`) ||
              (n.firstElementChild &&
                n.querySelector(`${selector},figure,[role=dialog],.canvas-point-layer`))),
        ),
      )
    ) {
      structureChanged = true;
      schedule();
    }
  });
  changed.observe(document.body, { childList: true, subtree: true });
  window.addEventListener('scroll', schedule, { passive: true });
  window.addEventListener('resize', schedule);
  reduced.addEventListener('change', schedule);
  forced.addEventListener('change', schedule);
  layout();
  return {
    startOpening() {
      if (reduced.matches || forced.matches || !shot()) return false;
      filming = true;
      scene.dataset.opening = 'full';
      layout(true);
      return plotted;
    },
    openingVisible() {
      return filming && plotted && !reduced.matches;
    },
    finishOpening() {
      filming = false;
      delete scene.dataset.opening;
      layout();
    },
    summon() {
      summonedUntil = Date.now() + 5800;
      clearTimeout(curtain);
      curtain = window.setTimeout(schedule, 5820);
      layout();
    },
    jump() {
      round++;
      layout(true);
    },
    point: (i: number) => landed[i],
    isPlot: () => plotted,
    lock: (v: boolean) => {
      locked = v;
      for (const rail of rails.values()) {
        const button = rail.querySelector<HTMLButtonElement>('[data-sp-stunt]');
        if (button) button.disabled = v;
      }
    },
    dispose() {
      clearTimeout(curtain);
      clearTimeout(talkTimer);
      modelWatch.disconnect();
      stopped = true;
      changed.disconnect();
      resized.disconnect();
      cancelAnimationFrame(frame);
      anim.forEach((a) => a?.cancel());
      rails.forEach((rail) => rail.remove());
      document
        .querySelectorAll<HTMLElement>('[data-sp-railed]')
        .forEach((n) => delete n.dataset.spRailed);
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
      forced.removeEventListener('change', schedule);
      reduced.removeEventListener('change', schedule);
    },
  };
}
