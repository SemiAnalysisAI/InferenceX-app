import type {
  CanvasPointLayerElement,
  ScatterPointSnapshot,
} from '@/lib/d3-chart/layers/canvas-points';
import { COUNTY_LINES, recordLine, type CountyLine } from './county-lines';
import { figure, seconds } from './plot-moments';
import type { Clip } from './radio';

interface Datum {
  hw: string;
  hwKey: string;
  model: string;
  conc: number;
  tput_per_gpu: number;
  median_ttft: number;
  tokensPerDollarH?: { y: number };
}
type Run = ScatterPointSnapshot<Datum>;
interface Story {
  tag: string;
  art: string;
  title: string;
  detail: string;
  line?: CountyLine;
}
const chart = 'figure[data-testid="chart-figure"],figure:has([data-testid="d3-chart-svg"])';
const empty = '[data-testid="scatter-empty-state"],[data-testid="chart-empty-state"]';
const art = '/decorative/south-park/art/';
const buttons = [
  ['pin', 'Pin sample', '固定样本'],
  ['scale', 'Weigh batch', '称量批次'],
  ['toll', 'Price the toll', '计算过路费'],
  ['profit', 'Audit phase 2', '审查第二步'],
  ['ski', 'Ski the delay', '滑过延迟'],
] as const;
function make<K extends keyof HTMLElementTagNameMap>(tag: K, name?: string, text?: string) {
  const e = document.createElement(tag);
  if (name) e.className = name;
  if (text) e.textContent = text;
  return e;
}
function noteEl() {
  const e = make('div', 'sp-wire-note no-export');
  e.setAttribute('role', 'status');
  e.setAttribute('aria-live', 'polite');
  return e;
}
export function mountCountyDesk(zh: boolean, voice: (clip: Clip) => void) {
  const tr = (a: string, b: string) => (zh ? b : a);
  const fmt = (v: number, places = 1) =>
    v.toLocaleString(zh ? 'zh-CN' : 'en-US', { maximumFractionDigits: places });
  const stop = new AbortController();
  const doc = document,
    timers = new Set<number>(),
    live = new Set<HTMLElement>();
  let legendAt = 0,
    current: HTMLElement | null = null,
    desk: HTMLElement | null = null,
    note: HTMLElement | null = null,
    frame = 0;
  let lastSig = '',
    beforeChange = '',
    changeTimer = 0,
    armed = 0,
    exportUntil = 0,
    emptyShown: Element | null = null,
    watchedEmpty: Element | null = null,
    lastPanel: Element | null = null,
    lastPin = '',
    watchedPanel: Element | null = null;
  let lastClick = { x: 0, y: 0 };
  let pinRun: Run | undefined;
  let pinRead: ReturnType<typeof readPanel>;
  let repinAt = 0;
  let remembered: HTMLElement | null = null,
    proof: HTMLElement | null = null;
  const signal = stop.signal;
  function later(fn: () => void, ms: number) {
    const n = window.setTimeout(() => {
      timers.delete(n);
      fn();
    }, ms);
    timers.add(n);
    return n;
  }
  function reads(): Run[] {
    const layer = current?.querySelector<CanvasPointLayerElement>('.canvas-point-layer');
    return (
      (layer?.scatterPoints?.() as Run[] | undefined)?.filter(
        (r) => r.interactive && !r.faded && r.opacity > 0 && typeof r.datum.hw === 'string',
      ) ?? []
    );
  }
  function file(s: Story, host = note) {
    if (!host?.isConnected || doc.hidden) return false;
    const id = s.line;
    if (id && !recordLine(id)) return false;
    for (const h of live) {
      h.replaceChildren();
      delete h.dataset.spStory;
    }
    live.clear();
    const img = make('img');
    img.alt = '';
    img.src = `${art}${s.art}.webp`;
    const copy = make('div', 'sp-wire-copy');
    copy.append(make('b', undefined, s.title), make('span', undefined, s.detail));
    if (id) {
      const [en, cn, clip] = COUNTY_LINES[id];
      const quote = make('q', undefined, tr(en, cn));
      if (zh) {
        const original = make('small', undefined, en);
        original.lang = 'en';
        quote.append(' ', original);
      }
      copy.append(quote);
      if (clip) voice(clip);
    }
    host.dataset.spStory = s.tag;
    host.replaceChildren(img, copy);
    window.dispatchEvent(new CustomEvent('sp-county-receipt', { detail: s.tag }));
    live.add(host);
    return true;
  }
  function action(kind: string) {
    const all = reads();
    if (all.length === 0) return;
    const max = (fn: (r: Run) => number) =>
      all
        .filter((r) => Number.isFinite(fn(r)) && fn(r) > 0)
        .reduce<Run | undefined>((a, b) => (!a || fn(b) > fn(a) ? b : a), undefined);
    const fast = max((r) => r.datum.tput_per_gpu),
      wide = max((r) => r.datum.conc),
      slow = max((r) => r.datum.median_ttft),
      fare = max((r) => r.datum.tokensPerDollarH?.y ?? 0);
    if (kind === 'pin' && fast) {
      const path = current?.querySelector<SVGPathElement>('path.dot-hit-area');
      if (!path) return;
      const coord = { bubbles: true, view: window, clientX: fast.clientX, clientY: fast.clientY };
      path.dispatchEvent(new MouseEvent('mousemove', coord));
      path.dispatchEvent(new MouseEvent('click', coord));
      return;
    }
    if (kind === 'scale' && wide) {
      const { hw, conc } = wide.datum;
      file({
        tag: 'scale',
        art: 'cartman',
        title: tr('Cartman’s batch scale', '卡特曼的批次秤'),
        detail: tr(
          `${hw.toUpperCase()} • ${conc} simultaneous requests. That’s the batch, not his weight.`,
          `${hw.toUpperCase()} · ${conc} 个并发请求。那是批次，不是体重。`,
        ),
        line: 'scale',
      });
    }
    if (kind === 'toll' && fare) {
      const rate = fare.datum.tokensPerDollarH!.y;
      file({
        tag: 'toll',
        art: 'chef-dad',
        title: tr('Stark’s Pond • toll receipt', '斯塔克池塘 · 过路费收据'),
        detail: tr(
          `${fare.datum.hw.toUpperCase()} • ${fmt(rate, 0)} tok/$ × $3.50 = ${fmt(rate * 3.5, 0)} tokens for Nessie.`,
          `${fare.datum.hw.toUpperCase()} · ${fmt(rate, 0)} 词元/美元 × 3.50 美元 = 尼斯湖水怪的 ${fmt(rate * 3.5, 0)} 个词元。`,
        ),
        line: 'toll',
      });
    }
    if (kind === 'profit' && fast) {
      file({
        tag: 'profit',
        art: 'gnome-plan',
        title: tr('Underpants Gnomes • quarterly filing', '内裤侏儒 · 季度申报'),
        detail: tr(
          `① Collect ${fmt(all.length, 0)} plotted samples. ② ? ③ ${fast.datum.hw.toUpperCase()}: ${figure(fast.datum.tput_per_gpu)} tok/s/GPU. Profit?`,
          `① 收集 ${fmt(all.length, 0)} 个图中样本。② ？ ③ ${fast.datum.hw.toUpperCase()}：${figure(fast.datum.tput_per_gpu)} 词元/秒/GPU。盈利？`,
        ),
        line: 'lesson',
      });
    }
    if (kind === 'ski' && slow) {
      file({
        tag: 'ski',
        art: 'thumper',
        title: tr('Aspen • black-diamond queue', '阿斯彭 · 黑钻队列'),
        detail: tr(
          `Pizza when you should prefill? ${slow.datum.hw.toUpperCase()} has a ${seconds(slow.datum.median_ttft)} s median wait for its first token. You’re gonna have a bad time.`,
          `该预填时却犁式刹车？${slow.datum.hw.toUpperCase()} 首词元延迟中位数 ${seconds(slow.datum.median_ttft)} s。你要倒霉了。`,
        ),
      });
    }
  }
  /** A pinned run whose first token waits longer than the median of the plotted runs brings out Terrance and Phillip. */
  function slowPin() {
    const all = reads().filter((r) => Number.isFinite(r.datum.median_ttft));
    if (all.length < 3) return;
    const near = all.reduce((a, b) =>
      Math.hypot(a.clientX - lastClick.x, a.clientY - lastClick.y) <=
      Math.hypot(b.clientX - lastClick.x, b.clientY - lastClick.y)
        ? a
        : b,
    );
    const sorted = all.map((r) => r.datum.median_ttft).toSorted((a, b) => a - b);
    const median = sorted[Math.floor(sorted.length / 2)];
    if (near.datum.median_ttft > median) window.dispatchEvent(new CustomEvent('sp-ttft-pin'));
    const latest = Math.max(...sorted);
    if (near.datum.median_ttft === latest)
      window.dispatchEvent(
        new CustomEvent('sp-late-token', { detail: { ttft: latest, runs: all.length } }),
      );
    const before = pinRun;
    pinRun = near;
    const now = readPanel();
    const was = pinRead;
    pinRead = now;
    // Only a re-pin that rewrote the panel counts, not a click that left the pin where it was.
    if (
      before &&
      was &&
      now &&
      before.datum !== near.datum &&
      Date.now() - repinAt < 1500 &&
      was.label === now.label &&
      was.value > 0
    ) {
      const pct = ((now.value - was.value) / was.value) * 100;
      const sign = `${pct >= 0 ? '+' : '−'}${Math.abs(pct).toFixed(Math.abs(pct) < 10 ? 1 : 0)}%`;
      const to = `${near.datum.hw}`.toUpperCase(),
        from = `${before.datum.hw}`.toUpperCase();
      // The panel's own first metric and run name; the change is between the two pinned values it printed.
      file({
        tag: 'forecast',
        art: 'professor-chaos',
        title: tr('Professor Chaos • forecast', '混乱教授 · 预测'),
        detail: tr(
          `${now.name}: ${to} over ${from} is ${sign} ${now.unit}.`,
          `${now.name}：${to} 对比 ${from}，${now.unit} ${sign}。`,
        ),
      });
      window.dispatchEvent(
        new CustomEvent('sp-chaos-forecast', { detail: { from, to, pct, unit: now.unit } }),
      );
    }
  }
  /** First metric the pinned panel prints: its unit, the run's name and the full-precision value. */
  function readPanel() {
    const panel = doc.querySelector('[data-testid="point-details-panel"]');
    const label = panel?.querySelector('.pinned-metric-label')?.textContent?.trim();
    const unit = label ? /\((?<u>[^)]+)\)\s*$/.exec(label)?.groups?.u : undefined;
    const value = Number(
      panel?.querySelector('.pinned-exact')?.textContent?.trim().replaceAll(',', ''),
    );
    const name = panel?.querySelector('p.text-sm.font-semibold')?.textContent?.trim();
    return label && unit && name && Number.isFinite(value)
      ? { label, unit, value, name }
      : undefined;
  }
  function claim() {
    if (!note || !desk || remembered === desk) return;
    let ready = false;
    try {
      ready = sessionStorage.getItem('south-park-berry-transfer') === 'punched';
    } catch {}
    if (!ready) return;
    const run = reads()[0];
    if (!run) return;
    remembered = desk;
    try {
      sessionStorage.removeItem('south-park-berry-transfer');
    } catch {}
    const d = run.datum;
    file({
      tag: 'berries',
      art: 'berries',
      title: tr('Transfer redeemed • Member Berries', '换乘票已兑付 · 回忆莓'),
      detail: tr(
        `’Member ${d.model}? ’Member ${d.hw.toUpperCase()} serving ${figure(d.tput_per_gpu)} tok/s/GPU? Yeah, I ’member.`,
        `记得 ${d.model} 吗？记得 ${d.hw.toUpperCase()} 跑到每 GPU 每秒 ${figure(d.tput_per_gpu)} 词元吗？记得呀。`,
      ),
    });
  }
  function onEmpty(el: HTMLElement) {
    if (emptyShown === el) return;
    emptyShown = el;
    let host = el.querySelector<HTMLElement>('.sp-wire-note');
    if (!host) {
      host = noteEl();
      el.append(host);
    }
    file(
      {
        tag: 'gone',
        art: 'banker',
        title: tr('Bank of South Park • balance: 0', '南方公园银行 · 余额：0'),
        detail: tr(
          'Your filters brought us a portfolio of measured runs. And it’s gone: 0 match.',
          '这些筛选条件带来一篮子实测结果。然后就没了：匹配数 0。',
        ),
        line: 'home',
      },
      host,
    );
  }
  const visible = new IntersectionObserver(
    (es) => {
      for (const e of es)
        if (e.isIntersecting) {
          if (e.target.matches(empty)) onEmpty(e.target as HTMLElement);
          else claim();
        }
    },
    { threshold: 0.15 },
  );
  function setup(el: HTMLElement) {
    const h = el.querySelector('figcaption');
    if (!h) return;
    const band = make('section', 'sp-wire-desk no-export');
    band.setAttribute('aria-label', tr('Park County chart desk', '南方公园县图表服务台'));
    const strip = make('div', 'sp-wire-strip');
    const mast = make(
      'b',
      'sp-wire-mast',
      tr('Park County / Field desk', '南方公园县 / 现场服务台'),
    );
    const tools = make('details', 'sp-wire-tools');
    const summary = make('summary', undefined, tr('Inspect samples', '检查样本'));
    summary.dataset.spInspect = '';
    tools.append(summary);
    const buttonsEl = make('div', 'sp-wire-buttons');
    for (const [kind, en, cn] of buttons) {
      const b = make('button', undefined, tr(en, cn));
      b.type = 'button';
      b.dataset.spRead = kind;
      buttonsEl.append(b);
    }
    tools.append(buttonsEl);
    strip.append(mast, tools);
    note = noteEl();
    band.append(strip, note);
    h.after(band);
    el.dataset.spDesk = '';
    if (h.parentElement) h.parentElement.dataset.spDesk = '';
    desk = band;
    visible.observe(band);
  }
  function recut() {
    if (!desk) return;
    const band = desk;
    band.dataset.spRecut = '';
    band.querySelector('.sp-wire-flip')?.remove();
    const flip = make('i', 'sp-wire-flip', tr('Re-cut • new chart sheet', '重新剪裁 · 新图纸'));
    band.prepend(flip);
    later(() => {
      flip.remove();
      if (!band.querySelector('.sp-wire-flip')) delete band.dataset.spRecut;
    }, 1950);
  }
  function scan() {
    frame = 0;
    const el =
      [...doc.querySelectorAll<HTMLElement>(chart)].find(
        (n) => !n.closest('[id$="-export"]') && n.querySelector('.canvas-point-layer'),
      ) ?? null;
    for (const other of doc.querySelectorAll<HTMLElement>(chart))
      if (other !== el && !other.closest('[id$="-export"]')) other.dataset.spNodesk = '';
    if (el) delete el.dataset.spNodesk;
    if (current !== el || !desk?.isConnected) {
      if (desk) {
        visible.unobserve(desk);
        desk.remove();
        current
          ?.querySelectorAll<HTMLElement>('[data-sp-desk]')
          .forEach((n) => delete n.dataset.spDesk);
        if (current) delete current.dataset.spDesk;
      }
      current = el;
      desk = null;
      note = null;
      if (el) setup(el);
    }
    const gone = doc.querySelector<HTMLElement>(empty);
    if (gone !== watchedEmpty) {
      if (watchedEmpty) visible.unobserve(watchedEmpty);
      watchedEmpty = gone;
      emptyShown = null;
      if (gone) visible.observe(gone);
    }
    const panel = doc.querySelector('[data-testid="point-details-panel"]');
    if (panel !== watchedPanel) {
      panelText.disconnect();
      watchedPanel = panel;
      if (panel) panelText.observe(panel, { subtree: true, childList: true, characterData: true });
    }
    const pinned = panel
      ? panel.querySelector('p.text-sm.font-semibold')?.textContent?.trim() ||
        current?.querySelector('h2')?.textContent?.trim() ||
        ''
      : '';
    if (panel && note && (panel !== lastPanel || pinned !== lastPin)) {
      // The lane names the run that is pinned now: a re-pin rewrites the line even though the panel element stays.
      const filed = file({
        tag: 'badge',
        art: 'cop',
        title: tr('Park County • pinned evidence', '南方公园县 · 已固定的证据'),
        detail: tr(`This run is on the record. ${pinned}`, `本次运行已记录。${pinned}`),
        line: 'badge',
      });
      if (filed) {
        if (lastPin && pinned !== lastPin) repinAt = Date.now();
        lastPin = pinned;
      } else if (!doc.hidden && note.isConnected) later(schedule, 380);
    } else if (
      !panel &&
      (note?.dataset.spStory === 'badge' || note?.dataset.spStory === 'forecast')
    ) {
      note?.replaceChildren();
      if (note) delete note.dataset.spStory;
      lastPin = '';
      pinRun = undefined;
      pinRead = undefined;
    } else if (!panel) {
      lastPin = '';
      pinRun = undefined;
      pinRead = undefined;
    }
    lastPanel = panel;
    if (el && desk) {
      const sig = `${location.search}|${el.querySelector<SVGGElement>('.canvas-point-layer')?.dataset.pointsJoined}|${el.querySelector('figcaption')?.textContent}`;
      if (beforeChange && sig !== beforeChange && armed > Date.now() && !changeTimer) {
        changeTimer = later(() => {
          changeTimer = 0;
          if (!desk?.isConnected || reads().length === 0) {
            schedule();
            return;
          }
          armed = 0;
          beforeChange = '';
          recut();
          // A layoff slip owns its own event; don't replace it with a generic revision.
          if (note?.dataset.spStory !== 'jobs')
            file({
              tag: 'okay',
              art: 'mackey',
              title: tr('Mr. Mackey • revised worksheet', '麦基老师 · 修订作业单'),
              detail: tr(
                'The plotted selection changed. Use the new sheet, children.',
                '图中的选择已改变。同学们，请使用新图纸。',
              ),
              line: 'okay',
            });
        }, 360);
      }
      lastSig = sig;
      if (
        !remembered &&
        desk.getBoundingClientRect().top < innerHeight &&
        desk.getBoundingClientRect().bottom > 60
      )
        claim();
    }
    if (
      !proof &&
      new URLSearchParams(location.search).get('sp_plate') === 'loading' &&
      (el || gone)
    ) {
      proof = make('section', 'sp-loading-proof no-export');
      proof.dataset.spLoadingProof = '';
      const sample = make('div', 'sp-bus-loading');
      sample.dataset.slot = 'skeleton';
      const label = make(
        'b',
        undefined,
        tr('Loading plate • held for inspection', '加载版画 · 暂停展示'),
      );
      proof.append(sample, label);
      (el || gone)?.before(proof);
    }
  }
  function schedule() {
    if (!frame) frame = requestAnimationFrame(scan);
  }
  const panelText = new MutationObserver(() => schedule());
  const audit = new MutationObserver((events) => {
    for (const e of events) {
      if (e.type === 'attributes') {
        if (armed > Date.now() || !desk) schedule();
        continue;
      }
      if (
        e.target instanceof Element &&
        (e.target.closest('.sp-wire-desk,.sp-wire-note,[id$="-export"]') ||
          (e.target instanceof SVGElement && !e.target.matches('svg')))
      )
        continue;
      if (
        (e.target instanceof Element && e.target.closest('figcaption')) ||
        [...e.addedNodes, ...e.removedNodes].some(
          (n) =>
            n instanceof Element &&
            (n.matches(
              `${chart},${empty},figcaption,.canvas-point-layer,[data-testid="point-details-panel"]`,
            ) ||
              (!n.closest('svg') &&
                n.querySelector(
                  'figure,.canvas-point-layer,[data-testid="scatter-empty-state"],[data-testid="point-details-panel"]',
                ))),
        )
      ) {
        schedule();
        break;
      }
    }
  });
  audit.observe(doc.body, {
    subtree: true,
    childList: true,
    attributes: true,
    attributeFilter: ['data-points-joined'],
  });
  const interactions =
    '[role="option"],[data-select-option="true"],[role="menuitemradio"],[role="menuitemcheckbox"],[data-testid^="quick-filter-"],[data-testid^="scatter-empty-"],[data-testid="chart-legend"] input';
  function arm(e: Event) {
    if (!(e.target instanceof Element) || !e.target.closest(interactions)) return;
    beforeChange = lastSig;
    armed = Date.now() + 9000;
    for (const ms of [140, 650, 1500, 2800]) later(schedule, ms);
  }
  doc.addEventListener('pointerdown', arm, { capture: true, signal });
  doc.addEventListener(
    'keydown',
    (e) => {
      if (e.key === 'Enter' || e.key === ' ') arm(e);
    },
    { capture: true, signal },
  );
  doc.addEventListener(
    'click',
    (e) => {
      const n = e.target;
      if (!(n instanceof Element)) return;
      const choice = n.closest<HTMLElement>('[data-sp-read]');
      if (choice) {
        action(choice.dataset.spRead!);
        return;
      }
      if (n.closest('[data-testid="export-png-button"]')) {
        exportUntil = Date.now() + 30000;
        // The export menu closes with focus on <body>; hand it back to the control that opened the menu.
        const opener = doc.querySelector<HTMLElement>('[data-testid="export-button"]');
        for (const ms of [1200, 3000, 6000, 10000])
          later(() => {
            if (opener?.isConnected && (!doc.activeElement || doc.activeElement === doc.body))
              opener.focus({ preventScroll: true });
          }, ms);
      }
      lastClick = {
        x: e instanceof MouseEvent ? e.clientX : 0,
        y: e instanceof MouseEvent ? e.clientY : 0,
      };
      if (n.closest('[data-testid="d3-chart-svg"]'))
        later(() => {
          if (doc.querySelector('[data-testid="point-details-panel"]')) slowPin();
        }, 450);
      // The legend decides what is plotted: the note names the series that actually left the plot and counts
      // the runs that went with them, read from the plot a moment after the switch.
      if (
        n.closest(
          '[data-testid="chart-legend"] label, [data-testid="chart-legend"] input[type=checkbox]',
        ) &&
        Date.now() - legendAt > 400
      ) {
        legendAt = Date.now();
        const tally = () => {
          const m = new Map<string, { hw: string; n: number }>();
          for (const r of reads()) {
            const k = String(r.datum.hwKey ?? r.datum.hw);
            const row = m.get(k) ?? { hw: r.datum.hw.toUpperCase(), n: 0 };
            row.n++;
            m.set(k, row);
          }
          return m;
        };
        const before = tally();
        later(() => {
          const after = tally();
          let lost = 0;
          const gone = new Set<string>();
          for (const [k, v] of before) {
            const left = after.get(k)?.n ?? 0;
            if (left < v.n) {
              lost += v.n - left;
              gone.add(v.hw);
            }
          }
          if (lost === 0) return;
          const [only] = gone;
          file({
            tag: 'jobs',
            art: 'darryl',
            title: tr('Goobacks • layoff notice', '未来移民 · 裁员通知'),
            detail:
              gone.size === 1
                ? tr(
                    `${only} just lost ${fmt(lost, 0)} plotted shifts to the legend switch.`,
                    `${only} 被图例开关裁掉了 ${fmt(lost, 0)} 个样本班次。`,
                  )
                : tr(
                    `${fmt(gone.size, 0)} series just lost ${fmt(lost, 0)} plotted shifts to the legend switch.`,
                    `${fmt(gone.size, 0)} 条系列被图例开关裁掉了 ${fmt(lost, 0)} 个样本班次。`,
                  ),
            line: 'jobs',
          });
        }, 350);
      }
      if (n.closest(interactions) && armed <= Date.now()) arm(e);
    },
    { capture: true, signal },
  );
  window.addEventListener(
    'inferencex:action',
    () => {
      if (exportUntil > Date.now() && doc.querySelector('[id$="-export"] .sp-export-id')) {
        exportUntil = 0;
        file({
          tag: 'towel',
          art: 'towelie',
          title: tr('Towelie • print room', '毛巾仔 · 印刷室'),
          detail: tr(
            'PNG sent to downloads. The paper copy is still wet.',
            'PNG 已送往下载。纸质副本的油墨还没干。',
          ),
          line: 'towel',
        });
      }
    },
    { signal },
  );
  let word = '';
  doc.addEventListener(
    'keydown',
    (e) => {
      if (
        e.ctrlKey ||
        e.altKey ||
        e.metaKey ||
        e.isComposing ||
        e.repeat ||
        e.key.length !== 1 ||
        (e.target instanceof Element &&
          e.target.closest('input,textarea,select,[contenteditable=true],[role=dialog]'))
      )
        return;
      word = (word + e.key.toLowerCase()).slice(-6);
      if (word === 'profit') action('profit');
    },
    { signal },
  );
  scan();
  return () => {
    stop.abort();
    audit.disconnect();
    panelText.disconnect();
    visible.disconnect();
    timers.forEach(clearTimeout);
    cancelAnimationFrame(frame);
    desk?.remove();
    doc.querySelectorAll<HTMLElement>('[data-sp-desk]').forEach((n) => delete n.dataset.spDesk);
    proof?.remove();
    doc.querySelectorAll('.sp-wire-note').forEach((n) => n.remove());
    live.clear();
  };
}
