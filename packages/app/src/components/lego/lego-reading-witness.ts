interface PlotBox {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

interface ReadingWitness {
  prop: HTMLElement;
  layer: HTMLElement;
  plot: PlotBox;
  images: readonly HTMLImageElement[];
  caption: () => HTMLElement | null;
  recomputed: Readonly<Record<string, string>>;
  operands: Readonly<Record<string, unknown>>;
  headerBottom: () => number;
}

function fittedPhoto(image: HTMLImageElement, prop: HTMLElement) {
  if (
    !image.complete ||
    !image.naturalWidth ||
    !image.naturalHeight ||
    !image.checkVisibility({ opacityProperty: true, visibilityProperty: true })
  )
    return null;
  const box = image.getBoundingClientRect();
  if (!box.width || !box.height) return null;
  const style = getComputedStyle(image);
  let opacity = Number(style.opacity);
  for (let owner = image.parentElement; owner && owner !== prop; owner = owner.parentElement) {
    opacity *= Number(getComputedStyle(owner).opacity);
  }
  if (style.objectFit !== 'contain') return { box, opacity };
  const scale = Math.min(box.width / image.naturalWidth, box.height / image.naturalHeight);
  const width = image.naturalWidth * scale;
  const height = image.naturalHeight * scale;
  return {
    box: new DOMRect(
      box.x + (box.width - width) / 2,
      box.y + (box.height - height) / 2,
      width,
      height,
    ),
    opacity,
  };
}

function printedToken(value: string) {
  // Match a complete numeric token: a displayed 14 cannot witness an expected 4.
  const escaped = value.replaceAll(/[.*+?^${}()|[\]\\]/g, String.raw`\$&`);
  return new RegExp(String.raw`(?<![a-zA-Z\d.,+\-])${escaped}(?![\dkKmMbBtT]|[.,]\d)`, 'u');
}

/** Reflect the plot evidence on theme-owned nodes without changing their layout. */
export function watchReading({
  prop,
  layer,
  plot,
  images,
  caption,
  recomputed,
  operands,
  headerBottom,
}: ReadingWitness) {
  prop.dataset.legoRecomputed = JSON.stringify(recomputed);
  prop.dataset.legoOperands = JSON.stringify(operands);
  const expectedTokens = Object.entries(recomputed).map(
    ([field, value]) => [field, printedToken(value)] as const,
  );
  let since: number | undefined;
  let previousFrame: number | undefined;
  let publishedCaption: HTMLElement | null = null;
  const clear = () => {
    delete prop.dataset.legoPaintMs;
    delete prop.dataset.legoPaintBounds;
    delete prop.dataset.legoReadingMatch;
    delete prop.dataset.legoPrinted;
    if (
      publishedCaption &&
      publishedCaption.dataset.legoRecomputed === prop.dataset.legoRecomputed
    ) {
      delete publishedCaption.dataset.legoRecomputed;
      delete publishedCaption.dataset.legoReadingMatch;
      delete publishedCaption.dataset.legoPrinted;
    }
    publishedCaption = null;
  };
  const measure = (now: number) => {
    if (!prop.isConnected || !prop.classList.contains('lego-reading-front')) {
      clear();
      return;
    }
    const frame = layer.getBoundingClientRect();
    const stage = {
      left: Math.max(0, frame.left + plot.left),
      right: Math.min(innerWidth, frame.left + plot.right),
      top: Math.max(headerBottom(), frame.top + plot.top),
      bottom: Math.min(innerHeight, frame.top + plot.bottom),
    };
    const art = images.map((image) => fittedPhoto(image, prop)).filter((photo) => photo !== null);
    const width =
      Math.max(...art.map(({ box }) => box.right)) - Math.min(...art.map(({ box }) => box.left));
    const height =
      Math.max(...art.map(({ box }) => box.bottom)) - Math.min(...art.map(({ box }) => box.top));
    let opacity = Math.min(...art.map((photo) => photo.opacity));
    for (let node: HTMLElement | null = prop; node; node = node.parentElement) {
      opacity *= Number(getComputedStyle(node).opacity);
    }
    const painted =
      !document.hidden &&
      prop.checkVisibility({ opacityProperty: true, visibilityProperty: true }) &&
      art.length > 0 &&
      art.length === images.length &&
      art.every(
        ({ box }) =>
          box.left >= stage.left &&
          box.top >= stage.top &&
          box.right <= stage.right &&
          box.bottom <= stage.bottom,
      ) &&
      opacity >= 0.9 &&
      width >= 24 &&
      height >= 24;
    const interrupted = previousFrame !== undefined && now - previousFrame > 200;
    previousFrame = now;
    if (!painted || interrupted) {
      since = undefined;
      if (prop.dataset.legoPaintMs) clear();
    } else {
      since ??= now;
      if (now - since >= 1000) {
        const paintMs = String(Math.floor(now - since));
        const paintBounds = `${Math.floor(width)}x${Math.floor(height)}@${opacity.toFixed(2)}`;
        prop.dataset.legoPaintMs ??= paintMs;
        if (prop.dataset.legoPaintBounds !== paintBounds)
          prop.dataset.legoPaintBounds = paintBounds;
        const label = caption();
        const printed =
          (label?.querySelector('[aria-hidden="true"]') ?? label)?.textContent?.trim() ?? '';
        const displayed = expectedTokens.map(([field, token]) => [field, token.exec(printed)?.[0]]);
        if (
          label?.checkVisibility({ opacityProperty: true, visibilityProperty: true }) &&
          displayed.every(([, value]) => value !== undefined)
        ) {
          if (publishedCaption !== label || !prop.dataset.legoReadingMatch) {
            clear();
            prop.dataset.legoPaintMs = paintMs;
            prop.dataset.legoPaintBounds = paintBounds;
            publishedCaption = label;
            label.dataset.legoRecomputed = prop.dataset.legoRecomputed;
            label.dataset.legoPrinted = JSON.stringify(Object.fromEntries(displayed));
            prop.dataset.legoPrinted = label.dataset.legoPrinted;
            label.dataset.legoReadingMatch = 'true';
            prop.dataset.legoReadingMatch = 'true';
          }
        } else if (publishedCaption) {
          clear();
        }
      }
    }
    requestAnimationFrame(measure);
  };
  requestAnimationFrame(measure);
}
