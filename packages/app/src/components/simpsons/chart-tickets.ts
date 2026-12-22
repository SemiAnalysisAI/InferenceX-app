// The first ticket sits beside the controls, not beside its chart. Keep the
// association per surface so replay never targets another graph in a compare view.
export const chartForTicket = new WeakMap<Element, Element>();
export const ticketForChart = new WeakMap<Element, HTMLElement>();
export const chartTicket = (surface?: Element | null) => surface && ticketForChart.get(surface);
