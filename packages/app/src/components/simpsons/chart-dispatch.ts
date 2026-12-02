import type { CanvasPointLayerElement } from '@/lib/d3-chart/layers/canvas-points';
import { plotBounds } from '@/lib/d3-chart/plot-bounds';
import { getHardwareConfig } from '@/lib/catalog/constants';
import { getDisplayLabel } from '@/lib/shared/utils';
import { ART } from './strings';
import { outputUnit, ttftReading, unitInTitle } from './stock-readings';
import { formatHoverValue } from '@/components/inference/utils/tooltipUtils';
import { air, openCaption, placeCaptions } from './caption-seats';

interface Row {
  hwKey?: string;
  hw?: string;
  model: string;
  precision: string;
  x: number;
  y: number;
  tokensPerDollarH?: { y: number };
  output_tput_per_gpu: number;
  median_ttft: number;
}
interface Sample {
  row: Row;
  x: number;
  y: number;
}
type Shot = 'rake' | 'hounds' | 'grampa' | 'moe' | 'solo' | 'doh';
interface Dispatch {
  shot: Shot;
  title: string;
  text: string;
  chalk?: string;
  sample: Sample;
}
const svgSelector = 'figure svg[data-testid="d3-chart-svg"]';
const controls = ['precision-multiselect', 'yaxis-metric-selector', 'model-selector'] as const;
const control = (i: number) =>
  [...document.querySelectorAll<HTMLElement>(`[data-testid="${controls[i]}"]`)].find(
    (n) => n.getClientRects().length,
  ) ?? document.querySelector<HTMLElement>(`[data-testid="${controls[i]}"]`);
const value = (i: number) => control(i)?.textContent?.trim() ?? '';
const series = (d: Row) => getDisplayLabel(getHardwareConfig(d.hwKey ?? d.hw ?? '', d.model));
const releases: Record<string, string> = {
  'deepseek-r1-0528': '2025-05-28',
  'gpt-oss-120b': '2025-08-05',
  'llama-3.3-70b-instruct-fp8': '2024-12-06',
};
const art: Record<Shot, string> = {
  rake: 'sideshow-bob',
  hounds: 'burns',
  grampa: 'cloud',
  moe: 'prank-line',
  solo: 'lisa-sax',
  doh: 'homer',
};
const voices: Record<Shot, string> = {
  rake: 'bob-groan',
  hounds: 'burns-excellent',
  grampa: 'boring',
  moe: 'bart-laugh',
  solo: 'sax',
  doh: 'doh',
};
const finite = Number.isFinite;
function snapshot() {
  const svg = document.querySelector<SVGSVGElement>(svgSelector);
  const raw =
    svg?.querySelector<CanvasPointLayerElement>('.canvas-point-layer')?.scatterPoints?.() ?? [];
  const box = svg?.getBoundingClientRect();
  return {
    svg,
    box,
    samples: raw
      .filter((q) => q.interactive)
      .map((q) => ({
        row: q.datum as Row,
        x: q.clientX - (box?.left ?? 0),
        y: q.clientY - (box?.top ?? 0),
      }))
      .filter((p) => finite(p.row.y) && finite(p.row.x)),
  };
}

/** One live assignment at a time. Read the very same interactive samples used by the stock hit layer. */
export function mountDispatch() {
  const zh = document.documentElement.lang.startsWith('zh'),
    L = (en: string, cn: string) => (zh ? cn : en);
  const fmt = formatHoverValue;
  let arm: { index: number; before: string; samples: Sample[]; hint: string } | null = null;
  let active: Dispatch | null = null,
    timer = 0,
    answer = 0,
    hide = 0,
    paint = 0,
    announced = false,
    pins = 0;
  const card = document.createElement('aside'),
    performer = document.createElement('div'),
    cel = document.createElement('img'),
    prop = document.createElement('i'),
    picture = document.createElement('img'),
    title = document.createElement('b'),
    text = document.createElement('span'),
    chalkLine = document.createElement('small'),
    smithers = document.createElement('i');
  performer.className = 'sp-dispatch-player no-export';
  performer.setAttribute('aria-hidden', 'true');
  cel.alt = '';
  performer.append(cel, prop);
  card.className = 'sp-dispatch-card no-export';
  card.setAttribute('role', 'status');
  card.setAttribute('aria-live', 'polite');
  card.style.pointerEvents = 'none';
  picture.alt = '';
  smithers.setAttribute('aria-hidden', 'true');
  smithers.className = 'sp-smithers';
  const partner = document.createElement('span');
  partner.className = 'sp-smithers';
  performer.append(partner);
  card.append(picture, smithers, title, text, chalkLine);
  card.hidden = true;
  const tipChange = new MutationObserver(() => schedule());
  const sizeChange = new ResizeObserver(() => schedule());
  function cut() {
    if (active && !card.hidden && !card.dataset.retired) {
      const ticker = document.querySelector<HTMLElement>('.sp-fan-caption');
      // Guests own the other ticker until their actual actor leaves. Only
      // collapse dispatches whose speaker remains on the permanent chart cast.
      if (ticker && !ticker.dataset.episodeOwner && ['moe', 'solo', 'doh'].includes(active.shot)) {
        ticker.dataset.moment = active.shot;
        air(ticker, `${active.title} · ${active.text}`);
        const prior = ticker.textContent;
        window.setTimeout(() => {
          if (ticker.textContent === prior) {
            ticker.textContent = '';
            delete ticker.dataset.moment;
          }
        }, 2600);
      }
    }
    stop();
  }
  function stop() {
    clearTimeout(compactClock);
    delete card.dataset.compact;
    clearTimeout(phoneReply);
    clearTimeout(phoneEnd);
    delete card.dataset.caller;
    clearTimeout(answer);
    clearTimeout(hide);
    tipChange.disconnect();
    sizeChange.disconnect();
    active = null;
    performer.hidden = true;
    card.hidden = true;
    announced = false;
  }
  function draw() {
    paint = 0;
    if (!active) return;
    const { box, svg, samples } = snapshot(),
      layer = svg?.parentElement?.querySelector<HTMLElement>('.sp-family-plot');
    if (!box || !svg) return;
    const orig = active.sample.row;
    const point = samples.find(
      (p) =>
        p.row.model === orig.model &&
        p.row.x === orig.x &&
        p.row.y === orig.y &&
        (p.row.hwKey ?? p.row.hw) === (orig.hwKey ?? orig.hw) &&
        p.row.precision === orig.precision,
    );
    if (!point) {
      card.hidden = true;
      performer.hidden = true;
      return;
    }
    const grid = plotBounds(svg);
    if (!grid) return;
    const dock =
      active.shot === 'hounds' &&
      innerWidth <= 600 &&
      (!layer?.dataset.ready ||
        grid.bottom < 130 ||
        grid.top > innerHeight - 180 ||
        point.y + box.top < 76 ||
        point.y + box.top > innerHeight - 45);
    if (!layer && !dock) return;
    const holder = dock ? document.body : layer!;
    if (card.parentElement !== holder) holder.append(card);
    if (dock) card.dataset.docked = point.y + box.top > innerHeight / 2 ? 'top' : 'bottom';
    else delete card.dataset.docked;
    if (layer && performer.parentElement !== layer) layer.append(performer);
    performer.hidden = false;
    performer.style.transform = `translate(${point.x}px,${point.y}px)`;
    if (active.shot === 'rake') {
      const sheet = document.querySelector<HTMLElement>('[data-testid="point-details-panel"]');
      if (sheet?.checkVisibility({ opacityProperty: true, visibilityProperty: true })) {
        const q = sheet.getBoundingClientRect(),
          a = cel.getBoundingClientRect(),
          b = prop.getBoundingClientRect();
        if (
          Math.max(a.right, b.right) > q.left &&
          Math.min(a.left, b.left) < q.right &&
          Math.max(a.bottom, b.bottom) > q.top &&
          Math.min(a.top, b.top) < q.bottom
        ) {
          const origin = box.top + point.y,
            shift = q.top - 12 - Math.max(a.bottom, b.bottom);
          if (origin + shift - a.height > grid.top)
            performer.style.transform = `translate(${point.x}px,${point.y + shift}px)`;
          else {
            const dx = q.left - 14 - Math.max(a.right, b.right);
            performer.style.transform = `translate(${point.x + dx}px,${point.y}px)`;
          }
        }
      }
    }
    card.hidden = false;
    card.dataset.anchorX = String(point.x);
    card.dataset.anchorY = String(point.y);
    if (dock) card.style.transform = 'none';
    placeCaptions(svg);
    const bounds = card.getBoundingClientRect();
    if (
      !announced &&
      (dock || (bounds.bottom > 0 && bounds.top < innerHeight && bounds.right > 0))
    ) {
      announced = true;
      if (navigator.userActivation?.hasBeenActive)
        window.dispatchEvent(new CustomEvent('sp-chart-voice', { detail: voices[active.shot] }));
      hide = window.setTimeout(stop, active.shot === 'grampa' ? 10500 : 6500);
    }
  }
  const schedule = () => {
    if (active && !paint) paint = requestAnimationFrame(draw);
  };
  function show(s: Dispatch) {
    stop();
    active = s;
    card.dataset.shot = s.shot;
    performer.dataset.shot = s.shot;
    cel.src = `${ART}${s.shot === 'moe' ? 'bart-ollie' : art[s.shot]}.webp`;
    picture.src = `${ART}${art[s.shot]}.webp`;
    title.textContent = s.title;
    text.textContent = s.text;
    chalkLine.textContent = s.chalk ?? '';
    chalkLine.hidden = !s.chalk;
    openCaption(card, [s.title, s.text, s.chalk].filter(Boolean).join(' '));
    for (const tooltip of document.querySelectorAll('[data-chart-tooltip]'))
      tipChange.observe(tooltip, { attributes: true, childList: true, subtree: true });
    const surface = document.querySelector(svgSelector);
    if (surface) sizeChange.observe(surface);
    draw();
    // The stock hover and sheet are laid out just after the pin handler.
    schedule();
    if (s.shot === 'moe' || s.shot === 'solo')
      window.dispatchEvent(
        new CustomEvent('sp-dispatch-flight', {
          detail: { lead: s.shot === 'moe' ? 'bart' : 'lisa', row: s.sample.row },
        }),
      );
  }
  function act(before: NonNullable<typeof arm>, attempt: number) {
    const { samples } = snapshot(),
      metric = value(1),
      next = value(before.index);
    const retry = () => {
      if (attempt < 45) timer = window.setTimeout(() => act(before, attempt + 1), 160);
    };
    if (samples.length === 0 || (!before.hint && next === before.before)) return retry();
    if (before.index === 0) {
      // The two precision leaders can be different machines; print both names rather than implying a matched machine.
      const leader = (candidates: Sample[], prec: string) =>
        candidates
          .filter(
            (p) => p.row.precision?.toLowerCase() === prec && finite(p.row.output_tput_per_gpu),
          )
          .sort((a, b) => b.row.output_tput_per_gpu - a.row.output_tput_per_gpu)[0];
      const fp8 = leader(before.samples, 'fp8') ?? leader(samples, 'fp8'),
        fp4 = leader(samples, 'fp4');
      if (!fp4 || !fp8) return retry();
      const d = fp4.row.output_tput_per_gpu - fp8.row.output_tput_per_gpu;
      show({
        shot: 'rake',
        sample: fp4,
        title: L('Sideshow Bob’s precision rake', '杂耍鲍勃的精度耙子'),
        text: `FP8 ${series(fp8.row)} ${fmt(fp8.row.output_tput_per_gpu)} → FP4 ${series(fp4.row)} ${fmt(fp4.row.output_tput_per_gpu)} · Δ ${d >= 0 ? '+' : ''}${fmt(d)} ${outputUnit}`,
      });
    } else if (before.index === 1) {
      if (
        !/TCO/i.test(metric) ||
        control(1)?.dataset.value !== 'y_tokensPerDollarH' ||
        !samples.every((p) => p.row.tokensPerDollarH?.y === p.row.y)
      )
        return retry();
      // A measured anchor, compared only to peers that bracket its interactivity.
      // Interpolate those peers between measured samples; never extrapolate.
      const groups = new Map<string, Sample[]>();
      for (const p of samples) {
        const id = `${p.row.hwKey ?? p.row.hw}/${p.row.precision}`,
          a = groups.get(id) ?? [];
        a.push(p);
        groups.set(id, a);
      }
      for (const a of groups.values()) a.sort((l, r) => l.row.x - r.row.x);
      const worst = [...samples]
        .sort((a, b) => a.row.y - b.row.y)
        .find((p) => {
          const peers: number[] = [];
          for (const a of groups.values()) {
            if ((a[0].row.hwKey ?? a[0].row.hw) === (p.row.hwKey ?? p.row.hw)) continue;
            const i = a.findIndex((q) => q.row.x >= p.row.x);
            if (i === -1) continue;
            if (a[i].row.x === p.row.x) {
              peers.push(a[i].row.y);
              continue;
            }
            if (!i) continue;
            const lo = a[i - 1].row,
              hi = a[i].row;
            peers.push(lo.y + ((hi.y - lo.y) * (p.row.x - lo.x)) / (hi.x - lo.x));
          }
          return peers.length > 0 && peers.every((y) => y >= p.row.y);
        });
      if (!worst) return retry();
      show({
        shot: 'hounds',
        sample: worst,
        title: L('“Smithers, release the hounds!”', '“史密瑟斯，放猎犬！”'),
        text: L(
          `Smithers’ placard: ${series(worst.row)} · ${fmt(worst.row.y)} tokens/$ at ${fmt(worst.row.x)} interactivity. Lowest against interpolated peers.`,
          `史密瑟斯举牌：${series(worst.row)} · 交互性 ${fmt(worst.row.x)} 时为 ${fmt(worst.row.y)}  token /美元，低于同一交互性下的对手插值。`,
        ),
      });
    } else {
      const model = samples[0].row.model?.toLowerCase(),
        published = releases[model];
      const selectedModel = new URLSearchParams(location.search).get('g_model')?.toLowerCase();
      const token = model?.replaceAll(/[-_\s.]/g, '').replace(/instructfp8$/, '');
      const name = value(2)
        .toLowerCase()
        .replaceAll(/[-_\s.]/g, '');
      if (
        attempt < 4 ||
        !published ||
        before.before === next ||
        !(selectedModel === model || (token && name.includes(token)))
      )
        return retry();
      const anniversary = new Date(`${published}T00:00:00Z`);
      anniversary.setUTCFullYear(anniversary.getUTCFullYear() + 1);
      if (Date.now() <= Number(anniversary)) return;
      const fastest = samples
        .filter((p) => finite(p.row.median_ttft) && p.row.median_ttft > 0)
        .sort((a, b) => a.row.median_ttft - b.row.median_ttft)[0];
      if (!fastest) return retry();
      show({
        shot: 'grampa',
        sample: fastest,
        title: L('Grampa: “In my day…”', '爷爷：“想当年……”'),
        text: L(
          `${value(2)}, released ${published}. Fastest measured TTFT: ${ttftReading(fastest.row.median_ttft)} on ${series(fastest.row)}.`,
          `${value(2)}，发布于 ${published}。${series(fastest.row)} 的实测最短首个 token延迟：${ttftReading(fastest.row.median_ttft)}。`,
        ),
      });
    }
  }
  const prep = (e: Event) => {
    const node = e.target instanceof Element ? e.target : null;
    if (!node) return;
    const index = controls.findIndex((id) => node.closest(`[data-testid="${id}"]`));
    if (index !== -1) {
      clearTimeout(timer);
      arm = { index, before: value(index), samples: snapshot().samples, hint: '' };
      return;
    }
    const option = node.closest('[role="option"],[role^="menuitem"],[cmdk-item],label,button');
    if (!option || !arm) return;
    const a = { ...arm, hint: option.textContent?.trim() ?? '' };
    if (a.index === 0 && !/fp4/i.test(a.hint)) return;
    if (a.index === 1 && !/TCO/i.test(a.hint)) return;
    if (a.index === 2 && !option.matches('[role="option"]')) return;
    clearTimeout(timer);
    timer = window.setTimeout(() => act(a, 0), 320);
  };
  const pinned = (e: Event) => {
    const detail = (e as CustomEvent<{ hw: string; row?: Row; guestBeat?: number }>).detail;
    if (!detail?.row) return;
    const { samples } = snapshot(),
      r = detail.row;
    const anchor =
      samples.find(
        (p) => p.row.y === r.y && p.row.x === r.x && (p.row.hwKey ?? p.row.hw) === detail.hw,
      ) ?? samples.find((p) => p.row.y === r.y && p.row.x === r.x);
    if (!anchor) return;
    const axis =
      document.querySelector(svgSelector)?.querySelector('.y-axis-label')?.textContent ?? '';
    const unit = unitInTitle(axis);
    const reading = (n: number) => `${fmt(n)} ${unit}`.trim();
    const leader = samples.reduce((a, b) => (a.row.y >= b.row.y ? a : b)),
      chalk = L(
        `Pin: ${series(r)}. I will not round ${reading(r.y)} to a donut.`,
        `固定点：${series(r)}。我不会把 ${reading(r.y)} 四舍五入成甜甜圈。`,
      );
    pins++;
    const dominated = samples.some(
      (s) => s.row.x >= r.x && s.row.y >= r.y && (s.row.x > r.x || s.row.y > r.y),
    );
    if (pins % 3 === 2)
      show({
        shot: 'solo',
        sample: leader,
        title: L('Lisa steals the solo', '莉萨抢先独奏'),
        text: L(
          `Eat my shorts? Try this high note: ${series(leader.row)} · ${fmt(leader.row.y)} (${value(1)}).`,
          `“吃我的短裤”？听这个高音：${series(leader.row)} · ${fmt(leader.row.y)}（${value(1)}）。`,
        ),
        chalk,
      });
    else if (
      pins % 3 === 0 &&
      dominated &&
      /interactivity|交互/i.test(
        document.querySelector('[data-testid=xaxis-metric-selector]')?.textContent ??
          document.querySelector(svgSelector)?.textContent ??
          '',
      ) &&
      !/latency|time|延迟/i.test(value(1))
    )
      answer = window.setTimeout(
        () =>
          show({
            shot: 'doh',
            sample: anchor,
            title: L('Homer: “D’oh!”', '霍默：“哎呀！”'),
            text: L(
              `${series(r)} · ${fmt(r.y)}. Another plotted run beats this pin.`,
              `${series(r)} · ${fmt(r.y)}。另一条实测记录胜过这个固定点。`,
            ),
            chalk,
          }),
        1500,
      );
    else if (pins % 3 !== 0) {
      const reply = () =>
        show({
          shot: 'moe',
          sample: anchor,
          title: L('Bart calls Moe’s Tavern', '巴特恶作剧电话打到莫酒馆'),
          text: L(
            `“Is ${series(r)} here? I’ve got a pin for ${reading(r.y)}!”`,
            `“${series(r)} 在吗？这里有个 ${reading(r.y)} 的固定点！”`,
          ),
          chalk,
        });
      // A plain pin has two speakers. Count the pin immediately so a rapid
      // re-pin still gets its own shot; let the critic finish before Moe answers.
      if (detail.guestBeat) answer = window.setTimeout(reply, detail.guestBeat);
      else reply();
    }
  };
  const key = (e: KeyboardEvent) => {
    if (e.key === 'Enter' || e.key === ' ') prep(e);
  };
  let phoneReply = 0,
    phoneEnd = 0,
    compactClock = 0;
  const compactCard = (event: Event) => {
    const { value: figure, id } = (event as CustomEvent<{ value: string; id: string }>).detail;
    if (innerWidth > 600 || !active || (active.shot !== 'moe' && active.shot !== 'solo')) return;
    const saved = active;
    clearTimeout(compactClock);
    compactClock = window.setTimeout(
      () => {
        if (saved !== active || innerWidth > 600) return;
        card.dataset.compact = id;
        picture.src = `${ART}${id === 'phone' ? 'prank-line' : 'hamster-fair'}.webp`;
        title.textContent = figure;
        schedule();
      },
      id === 'phone' ? 3100 : 650,
    );
  };
  const phoneDialogue = (event: Event) => {
    if (active?.shot !== 'moe') return;
    const { name, value: reading } = (event as CustomEvent<{ name: string; value: string }>).detail;
    const saved = active;
    card.dataset.caller = 'bart';
    title.textContent = L('Bart calling', '巴特来电');
    text.textContent = L(
      `“Al Coholic? ${name} calling.”`,
      `“阿尔·科霍利克在吗？是 ${name} 打来的。”`,
    );
    chalkLine.hidden = true;
    schedule();
    phoneReply = window.setTimeout(() => {
      if (active !== saved) return;
      card.dataset.caller = 'moe';
      title.textContent = L('Moe answers', '莫接电话');
      text.textContent = L(
        `“When I catch you, punk! That pin reads ${reading}.”`,
        `“等我逮住你这小子！固定点是 ${reading}。”`,
      );
      schedule();
    }, 1850);
    phoneEnd = window.setTimeout(() => {
      if (active !== saved || card.dataset.compact) return;
      delete card.dataset.caller;
      title.textContent = saved.title;
      text.textContent = saved.text;
      chalkLine.hidden = !saved.chalk;
      schedule();
    }, 4450);
  };
  window.addEventListener('sp-phone-dialogue', phoneDialogue);
  window.addEventListener('sp-compact-reading', compactCard);
  document.addEventListener('pointerdown', prep, true);
  document.addEventListener('keydown', key, true);
  window.addEventListener('sp-dispatch-pin', pinned);
  window.addEventListener('sp-pin-cut', cut);
  window.addEventListener('sp-pin-release', stop);
  window.addEventListener('resize', schedule);
  window.addEventListener('sp-plot-mounted', schedule);
  window.addEventListener('sp-guest-placed', schedule);
  document.addEventListener('pointermove', schedule, { passive: true });
  document.addEventListener('scroll', schedule, true);
  return () => {
    document.removeEventListener('pointerdown', prep, true);
    document.removeEventListener('keydown', key, true);
    window.removeEventListener('sp-dispatch-pin', pinned);
    window.removeEventListener('sp-phone-dialogue', phoneDialogue);
    window.removeEventListener('sp-compact-reading', compactCard);
    window.removeEventListener('sp-pin-cut', cut);
    window.removeEventListener('sp-pin-release', stop);
    window.removeEventListener('resize', schedule);
    window.removeEventListener('sp-plot-mounted', schedule);
    window.removeEventListener('sp-guest-placed', schedule);
    document.removeEventListener('pointermove', schedule);
    document.removeEventListener('scroll', schedule, true);
    clearTimeout(timer);
    cancelAnimationFrame(paint);
    stop();
    card.remove();
    performer.remove();
  };
}
