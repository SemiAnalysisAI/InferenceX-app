import type { Dot } from './chart-rail';

type Input =
  | { kind: 'scale' }
  | { kind: 'reset'; target: Element; count?: number }
  | { kind: 'legend'; id: string; before: boolean; points?: Dot[] }
  | { kind: 'zoom'; transform: string; points: Dot[] };
const route = () =>
  `${location.pathname}?${new URLSearchParams(location.search).get('g_model') ?? ''}`;
let tickets = new WeakMap<Element, { page: string; input: Input }>();
const earlyEvents = new WeakSet<Event>();
export const wasBuffered = (event: Event) => earlyEvents.has(event);
export const inputFor = (chart: Element) => {
  const ticket = tickets.get(chart);
  if (ticket && chart.isConnected && ticket.page === route()) return ticket.input;
  tickets.delete(chart);
};
export const finishInput = (chart: Element, input: Input) => {
  if (tickets.get(chart)?.input === input) tickets.delete(chart);
};
export const dropDetachedInput = (chart: Element) => {
  if (!chart.isConnected) tickets.delete(chart);
};
export const keepInput = (chart: Element, input: Input, event: Event) => {
  tickets.set(chart, { page: route(), input });
  earlyEvents.add(event);
  chart.dispatchEvent(new Event('sp-stock-input'));
};
const clear = () => {
  tickets = new WeakMap();
};

const click = (event: Event) => {
  if (!document.documentElement.classList.contains('simpsons')) return;
  const button =
    event.target instanceof Element && event.target.closest('button#scatter-log-scale');
  const chart = button && button.closest('figure');
  if (!chart || chart.closest('[data-export-clone],[id$="-export"]')) return;
  // Capture sees the state before the stock handler. A checked switch on
  // initial render isn't an input, and a switch back cancels the real one.
  if (button.getAttribute('aria-checked') === 'true') tickets.delete(chart);
  else keepInput(chart, { kind: 'scale' }, event);
};
/** This entry imports no plot, artwork or stock rendering code. */
export function watchEntryInput() {
  document.addEventListener('click', click, { capture: true, passive: true });
  window.addEventListener('popstate', clear);
  window.addEventListener('pagehide', clear);
  return () => {
    document.removeEventListener('click', click, true);
    window.removeEventListener('popstate', clear);
    window.removeEventListener('pagehide', clear);
    clear();
  };
}
