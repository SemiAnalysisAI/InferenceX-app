import { ART } from './strings';
import { flightPaper } from './flight-paper';

type Sibling = 'bart' | 'lisa';
const reduced = () =>
  matchMedia('(prefers-reduced-motion: reduce), (forced-colors: active)').matches;

/** The compare timeline is a stock, independently scaled chart. Read its
 * rendered paths, not the source frontier scale or a substitute DOM ledge. */
export function compareRelay(source: SVGSVGElement) {
  let cancel: (() => void) | undefined;
  function send(who: Sibling, actor: HTMLElement, follow: boolean) {
    const figure = source.closest('[data-testid="historical-trend-figure"]');
    const panel = figure?.querySelector<HTMLElement>('[data-testid="frontier-area-timeline"]');
    const path = panel?.querySelector<SVGPathElement>('path[stroke][fill="none"]');
    if (!panel || !path || path.getTotalLength() < 8 || reduced()) return false;
    // An idle prank on the source must not steal the receiving chart's turn.
    if (cancel && document.querySelector('.sp-compare-traveller')) return true;
    let frame = 0,
      gone = false;
    const start = actor.getBoundingClientRect();
    const traveler = document.createElement('span');
    traveler.className = 'sp-compare-traveller sp-transfer-guest no-export';
    traveler.setAttribute('aria-hidden', 'true');
    traveler.dataset.traveller = who;
    traveler.dataset.from = 'historical-frontier';
    traveler.dataset.to = 'frontier-area-timeline';
    const size = innerWidth < 601 ? 45 : 65;
    traveler.style.width = `${size}px`;
    traveler.style.height = `${size}px`;
    const cast = actor.parentElement;
    let home = actor;
    let cel = home.querySelector('img');
    if (!cel) return false;
    traveler.append(cel);
    const ticket = document.createElement('b'),
      stub = document.createElement('img'),
      amount = document.createElement('span');
    const zh = document.documentElement.lang.startsWith('zh');
    ticket.className = 'sp-compare-ticket';
    ticket.hidden = true;
    stub.alt = '';
    stub.src = `${ART}task-tick.webp`;
    ticket.append(stub, amount);
    traveler.append(ticket);
    const clearPaper = flightPaper(traveler, false);
    const a = { x: start.left + start.width / 2 + scrollX, y: start.bottom + scrollY };
    const endpoint = (t: number) => {
      const matrix = path.getScreenCTM();
      if (!matrix) return null;
      const p = path.getPointAtLength(t * path.getTotalLength()).matrixTransform(matrix);
      return { x: p.x + scrollX, y: p.y + scrollY };
    };
    const place = (x: number, y: number, angle = 0) => {
      traveler.style.transform = `translate(${x - size / 2}px,${y - size}px) rotate(${angle}deg)`;
    };
    const canLand = () => {
      const entry = endpoint(0.23),
        end = endpoint(0.77);
      return [entry, end].every(
        (p) => p && p.y - scrollY - size > 64 && p.y - scrollY < innerHeight - 8,
      );
    };
    const checkLanding = () => {
      if (traveler.dataset.phase === 'waiting' && canLand()) startTurn();
    };
    const stop = () => {
      gone = true;
      cancelAnimationFrame(frame);
      document.removeEventListener('scroll', checkLanding, true);
      window.removeEventListener('resize', checkLanding);
      if (cel) home.prepend(cel);
      clearPaper();
      delete panel.dataset.spReceiving;
      if (cancel === stop) cancel = undefined;
    };
    cancel = stop;
    const startTurn = () => {
      if (gone || traveler.dataset.phase === 'receiving') return;
      traveler.dataset.phase = 'receiving';
      panel.dataset.spReceiving = who;
      const began = performance.now();
      // The second chart uses an indexed axis, not the source chart's units.
      // Reconstruct its linear scale from two labelled ticks in path space.
      const ticks = [...(path.parentElement?.querySelectorAll<SVGTextElement>('g > text') ?? [])]
        .filter((e) => /^[\d.e+-]+x$/i.test(e.textContent ?? ''))
        .map((e) => ({
          value: Number.parseFloat(e.textContent!),
          y:
            (e.parentElement as unknown as SVGGElement).transform.baseVal.consolidate()?.matrix.f ??
            NaN,
        }))
        .filter((t) => Number.isFinite(t.y));
      const low = ticks[0],
        high = ticks.at(-1),
        length = path.getTotalLength();
      const roll = (now: number) => {
        if (gone || !source.isConnected || !path.isConnected || document.hidden) return stop();
        const t = Math.min(1, (now - began) / 3900);
        // The receiving child takes possession before the sibling answers
        // on the same measured timeline, in the reverse direction.
        const answer = t >= 0.55;
        const u = answer ? (t - 0.55) / 0.45 : t / 0.55;
        const rival = who === 'bart' ? 'lisa' : 'bart';
        if (answer && traveler.dataset.traveller !== rival) {
          const next = cast?.querySelector<HTMLElement>(`[data-chart-cast="${rival}"]`);
          const other = next?.querySelector('img');
          if (!other || !next) return stop();
          if (cel) home.prepend(cel);
          home = next;
          cel = other;
          traveler.prepend(cel);
          traveler.dataset.traveller = rival;
          panel.dataset.spReceiving = rival;
        }
        const fraction = answer ? 0.77 - u * 0.48 : 0.23 + u * 0.54;
        const pt = endpoint(fraction);
        if (!pt) return stop();
        traveler.dataset.railT = String(fraction);
        place(pt.x, pt.y);
        if (low && high && low.y !== high.y) {
          const y = path.getPointAtLength(length * fraction).y;
          const v = low.value + ((high.value - low.value) * (y - low.y)) / (high.y - low.y);
          ticket.hidden = false;
          const line = `${answer ? (zh ? '巴特换票' : 'Bart swaps the ticket') : zh ? '莉萨验票' : 'Lisa checks the fare'}: ${v.toFixed(2)}×`;
          if (amount.textContent !== line) amount.textContent = line;
          ticket.dataset.left = String(pt.x - scrollX > innerWidth / 2);
        }
        if (t < 1) frame = requestAnimationFrame(roll);
        else stop();
      };
      frame = requestAnimationFrame(roll);
    };
    document.addEventListener('scroll', checkLanding, { passive: true, capture: true });
    window.addEventListener('resize', checkLanding);
    const launched = performance.now();
    traveler.dataset.phase = 'flight';
    place(a.x, a.y);
    const fly = (now: number) => {
      if (gone || document.hidden || !path.isConnected) return stop();
      const b = endpoint(0.23);
      if (!b) return stop();
      const t = Math.min(1, (now - launched) / 1550);
      place(
        a.x + (b.x - a.x) * t,
        a.y + (b.y - a.y) * t - 76 * Math.sin(Math.PI * t),
        -13 * Math.sin(Math.PI * t),
      );
      if (t < 1) frame = requestAnimationFrame(fly);
      else {
        traveler.dataset.phase = 'waiting';
        if (follow && innerWidth > 600 && !canLand())
          panel.scrollIntoView({ block: 'center', behavior: 'instant' });
        checkLanding();
      }
    };
    frame = requestAnimationFrame(fly);
    return true;
  }
  return { send, dispose: () => cancel?.() };
}
