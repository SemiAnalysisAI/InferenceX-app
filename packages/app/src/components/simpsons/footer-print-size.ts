/** Leave the stock footer's real content height in flow while its links are offscreen. */
export function reserveFooterLinks(footer: HTMLElement) {
  const links = footer.querySelector<HTMLElement>('[data-testid="footer-links"]');
  if (!links || !CSS.supports('content-visibility', 'auto')) return;
  const apply = (height: number) => {
    if (height <= 0) return;
    const value = `${height}px`;
    if (links.style.getPropertyValue('--sp-link-grid-height') !== value)
      links.style.setProperty('--sp-link-grid-height', value);
    if (!Object.hasOwn(links.dataset, 'simpsonsMeasuredLinks'))
      links.dataset.simpsonsMeasuredLinks = '';
  };
  const resize = new ResizeObserver(([entry]) => apply(entry.contentRect.height));
  resize.observe(links);
  let frame = 0;
  const reflow = () => {
    delete links.dataset.simpsonsMeasuredLinks;
    cancelAnimationFrame(frame);
    // Measure the real new grid, rather than reusing a phone width at desktop.
    frame = requestAnimationFrame(() => apply(links.getBoundingClientRect().height));
  };
  window.addEventListener('resize', reflow);
  return () => {
    cancelAnimationFrame(frame);
    resize.disconnect();
    window.removeEventListener('resize', reflow);
    delete links.dataset.simpsonsMeasuredLinks;
    links.style.removeProperty('--sp-link-grid-height');
  };
}
