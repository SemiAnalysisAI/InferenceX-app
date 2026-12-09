import { paperCutout } from './notice-plane';

/** A chart-to-chart cel crosses stacking contexts. Keep its arc intact, but
 * let the printed figures on the charts in its path paint in front of it. */
export function flightPaper(cel: HTMLElement, fixed: boolean) {
  const plane = document.createElement('div');
  plane.className = 'sp-flight-paper no-export';
  plane.inert = true;
  plane.setAttribute('aria-hidden', 'true');
  const page = fixed ? plane : document.createElement('div');
  if (page !== plane) plane.append(page);
  page.append(cel);
  document.body.append(plane);
  let frame = 0;
  const cut = () => {
    frame = 0;
    if (!fixed) page.style.transform = `translate(${-scrollX}px,${-scrollY}px)`;
    const sheet = plane.getBoundingClientRect();
    const holes = [
      ...document.querySelectorAll<HTMLElement>('.sp-family-plot [data-simpsons-number]'),
    ]
      .map((tag) => tag.getBoundingClientRect())
      .filter((r) => r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < innerHeight)
      .map((r) => ({
        l: r.left - sheet.left,
        r: r.right - sheet.left,
        t: r.top - sheet.top,
        b: r.bottom - sheet.top,
      }));
    plane.style.clipPath = holes.length > 0 ? paperCutout(sheet.width, sheet.height, holes) : '';
  };
  const schedule = () => {
    if (!frame) frame = requestAnimationFrame(cut);
  };
  cut();
  window.addEventListener('sp-number-seat', schedule);
  window.addEventListener('scroll', schedule, { passive: true, capture: true });
  window.addEventListener('resize', schedule);
  return () => {
    cancelAnimationFrame(frame);
    window.removeEventListener('sp-number-seat', schedule);
    window.removeEventListener('scroll', schedule, true);
    window.removeEventListener('resize', schedule);
    plane.remove();
  };
}
