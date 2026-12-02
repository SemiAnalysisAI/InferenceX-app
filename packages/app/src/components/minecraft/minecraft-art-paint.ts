interface PlotBounds {
  l: number;
  r: number;
  t: number;
  b: number;
}

type PaintedNode = HTMLElement | SVGElement;
const inspection = new WeakMap<PaintedNode, object>();
const view = () => ({ l: 0, r: innerWidth, t: 0, b: innerHeight });
const PROOF_MIN_MS = 3000;

export interface PaintLifetime {
  chart?: boolean;
  caption?: () => boolean;
  onEarned?: (until: number) => void;
}

interface PaintProof {
  sprite: PaintedNode;
  art: string;
  keepUntil: number;
  route: string;
  current: () => boolean;
  lifetime: PaintLifetime;
  retired: boolean;
  receipt?: PaintedNode;
}

const proofs = new Set<PaintProof>();
const liveProof = new WeakMap<PaintedNode, PaintProof>();
const chartGesture = "svg[data-testid='d3-chart-svg'], .mc-creeper, [data-mc-creeper-code]";
let monitor: number | undefined;
let transitions: MutationObserver | undefined;
let captureChartContext: (() => (() => boolean) | undefined) | undefined;
let chartContext: (() => boolean) | undefined;
let chartEpoch = 0;
let leaderEpoch = 0;

function publish(node: PaintedNode, art: string) {
  node.dataset.mcArt = art;
  node.dataset.mcPainted = '1';
}

function unpublish(node: PaintedNode) {
  delete node.dataset.mcPainted;
  delete node.dataset.mcArt;
}

function clearProof(proof: PaintProof) {
  if (liveProof.get(proof.sprite) === proof) {
    unpublish(proof.sprite);
    liveProof.delete(proof.sprite);
  }
  proof.receipt?.remove();
  proofs.delete(proof);
}

/** A receipt represents earlier paint, not a second sprite or a new paint observation. */
function holdProof(proof: PaintProof) {
  if (proof.receipt) return;
  const img = proof.sprite instanceof HTMLImageElement;
  const receipt = img ? document.createElement('img') : document.createElement('span');
  if (receipt instanceof HTMLImageElement) receipt.alt = '';
  receipt.setAttribute('aria-hidden', 'true');
  receipt.className = 'mc-art-paint-receipt no-export';
  receipt.dataset.mcArtReceipt = '';
  if (liveProof.get(proof.sprite) === proof) {
    unpublish(proof.sprite);
    liveProof.delete(proof.sprite);
  }
  publish(receipt, proof.art);
  document.body.append(receipt);
  proof.receipt = receipt;
}

function handOffFinishedArt(records: MutationRecord[]) {
  const removed = records.some(({ removedNodes }) => removedNodes.length > 0);
  const stateChanged = records.some(({ type }) => type === 'attributes');
  if (!removed && !stateChanged) return;
  for (const proof of proofs) {
    if (
      !proof.receipt &&
      ((removed && !proof.sprite.isConnected) || (stateChanged && !proof.current()))
    )
      holdProof(proof);
  }
}

function clearEarnedChartProofs() {
  for (const proof of proofs) if (proof.lifetime.chart) clearProof(proof);
  chartContext = undefined;
}

export function clearChartArtProof() {
  clearEarnedChartProofs();
  chartEpoch++;
}

export function clearLeaderArtProof() {
  // A new model can place its portal and rail before its leader settles.
  // Drop the previous chart receipts and any pending old dragon inspection,
  // not the incoming model art that's already checking its own chart context.
  clearEarnedChartProofs();
  leaderEpoch++;
}

export function captureLeaderArtContext() {
  const chart = chartEpoch;
  const leader = leaderEpoch;
  return () => chart === chartEpoch && leader === leaderEpoch;
}

export function syncChartArtProof() {
  if (chartContext && !chartContext()) clearChartArtProof();
}

export function watchChartArtProof(capture: typeof captureChartContext) {
  captureChartContext = capture;
  return () => {
    clearChartArtProof();
    if (captureChartContext === capture) captureChartContext = undefined;
  };
}

const onChartGesture = (event: Event) => {
  if (!event.isTrusted || !(event.target instanceof Element) || !event.target.closest(chartGesture))
    return;
  for (const proof of proofs) if (proof.lifetime.chart) proof.retired = true;
  sweepProofs();
};

function sweepProofs() {
  syncChartArtProof();
  const now = performance.now();
  for (const proof of proofs) {
    if (
      proof.route !== location.pathname ||
      !document.documentElement.classList.contains('minecraft')
    ) {
      clearProof(proof);
      continue;
    }
    const active = proof.sprite.isConnected && proof.current();
    if (!proof.retired && !(proof.lifetime.caption?.() ?? active)) proof.retired = true;
    if (proof.retired && now >= proof.keepUntil) {
      clearProof(proof);
    } else if (!proof.receipt) {
      const style = active ? getComputedStyle(proof.sprite) : undefined;
      if (!style || style.visibility !== 'visible' || style.display === 'none') holdProof(proof);
    }
  }
  if (![...proofs].some((proof) => proof.lifetime.chart)) chartContext = undefined;
  if (proofs.size === 0 && monitor !== undefined) {
    window.clearInterval(monitor);
    monitor = undefined;
    transitions?.disconnect();
    transitions = undefined;
    document.removeEventListener('click', onChartGesture, true);
    document.removeEventListener('keydown', onChartGesture, true);
    document.removeEventListener('pointerdown', onChartGesture, true);
    document.removeEventListener('wheel', onChartGesture, true);
  }
}

function latchProof(
  sprite: PaintedNode,
  art: string,
  current: () => boolean,
  lifetime: PaintLifetime,
) {
  const previous = liveProof.get(sprite);
  if (previous) holdProof(previous);
  if (lifetime.chart) {
    syncChartArtProof();
    chartContext ??= captureChartContext?.();
  }
  for (const proof of proofs) {
    // An earned newer proof of the same scene replaces its receipt without
    // interrupting the selector's continuous availability.
    if (proof.art === art) clearProof(proof);
  }
  const proof: PaintProof = {
    sprite,
    art,
    current,
    lifetime,
    keepUntil: performance.now() + PROOF_MIN_MS,
    route: location.pathname,
    retired: false,
  };
  publish(sprite, art);
  proofs.add(proof);
  liveProof.set(sprite, proof);
  lifetime.onEarned?.(proof.keepUntil);
  if (monitor === undefined) {
    monitor = window.setInterval(sweepProofs, 100);
    document.addEventListener('click', onChartGesture, true);
    document.addEventListener('keydown', onChartGesture, true);
    document.addEventListener('pointerdown', onChartGesture, { capture: true, passive: true });
    document.addEventListener('wheel', onChartGesture, { capture: true, passive: true });
  }
  if (!transitions) {
    transitions = new MutationObserver(handOffFinishedArt);
    transitions.observe(document.body, { subtree: true, childList: true });
  }
  transitions.observe(sprite, { attributes: true, attributeFilter: ['src', 'hidden'] });
  if (sprite.parentElement)
    transitions.observe(sprite.parentElement, {
      attributes: true,
      attributeFilter: ['data-state', 'data-swell', 'data-mining', 'data-fly', 'hidden'],
    });
}

/** Arm viewport-only art when it first comes onscreen, not on every scroll. */
export function markViewportArt(sprite: HTMLImageElement, art: string) {
  const watch = new IntersectionObserver(([entry]) => {
    if (!entry?.isIntersecting) return;
    watch.disconnect();
    markPaintedArt(sprite, art, view, 12_000);
  });
  watch.observe(sprite);
  return () => watch.disconnect();
}

/** Mark actual scene art only after it has been decoded and painted in the plot for a second. */
export function markPaintedArt(
  sprite: HTMLImageElement,
  art: string,
  plot: () => PlotBounds | null,
  maxWait = Infinity,
  current = () => true,
  lifetime: PaintLifetime = {},
) {
  const source = sprite.src;
  checkPaint(
    sprite,
    art,
    plot,
    maxWait,
    sprite.decode(),
    () => sprite.src === source && current(),
    () => {
      if (sprite.src !== source && current())
        markPaintedArt(sprite, art, plot, maxWait, current, lifetime);
    },
    lifetime,
  );
}

/** Prepare the same texture a CSS or SVG scene paints, before its animation starts. */
export function decodePropArt(source: string): Promise<void> {
  const image = new Image();
  image.src = source;
  return image.decode();
}

/** SVG images and painted CSS props use the same geometry and opacity checks as HTML images. */
export function markPropArt(
  sprite: PaintedNode,
  art: string,
  source: string | Promise<void> | null,
  plot: () => PlotBounds | null = view,
  maxWait = 4000,
  current = () => true,
  lifetime: PaintLifetime = {},
) {
  const loaded = typeof source === 'string' ? decodePropArt(source) : source;
  checkPaint(sprite, art, plot, maxWait, loaded ?? Promise.resolve(), current, undefined, lifetime);
}

function checkPaint(
  sprite: PaintedNode,
  art: string,
  plot: () => PlotBounds | null,
  maxWait: number,
  decoded: Promise<void>,
  current: () => boolean,
  changed: (() => void) | undefined,
  lifetime: PaintLifetime,
) {
  const attempt = {};
  const epoch = chartEpoch;
  const leader =
    lifetime.chart && (art === 'dragon-flight' || art === 'dragon-perch') ? leaderEpoch : undefined;
  const stillSelected = lifetime.chart ? captureChartContext?.() : undefined;
  inspection.set(sprite, attempt);
  const existing = liveProof.get(sprite);
  if (existing) {
    existing.retired = true;
    holdProof(existing);
  }
  void decoded
    .then(() => {
      let since: number | null = null;
      let previous = 0;
      const deadline = performance.now() + maxWait;
      const sample = (now: number) => {
        if (
          !sprite.isConnected ||
          inspection.get(sprite) !== attempt ||
          (lifetime.chart && chartEpoch !== epoch) ||
          (leader !== undefined && leaderEpoch !== leader) ||
          now > deadline
        )
          return;
        if (!current()) return changed?.();
        if (now - previous >= 125 || document.hidden) since = null;
        previous = now;
        const p = plot();
        const r = sprite.getBoundingClientRect();
        const width = p ? Math.min(r.right, p.r, innerWidth) - Math.max(r.left, p.l, 0) : 0;
        const height = p ? Math.min(r.bottom, p.b, innerHeight) - Math.max(r.top, p.t, 0) : 0;
        let opacity = 0;
        if (!document.hidden && width >= 24 && height >= 24) {
          opacity = 1;
          for (let node: Element | null = sprite; node; node = node.parentElement) {
            const style = getComputedStyle(node);
            opacity *= Number(style.opacity);
            // `visibility` is inherited but can be overridden on the painted
            // child. An ancestor's display and opacity still affect the child.
            if (style.display === 'none' || (node === sprite && style.visibility !== 'visible'))
              opacity = 0;
            if (opacity < 0.9) break;
          }
        }
        if (opacity < 0.9) since = null;
        else if (since === null) since = now;
        else if (now - since >= 1000) {
          if (stillSelected?.() ?? true) latchProof(sprite, art, current, lifetime);
          return;
        }
        afterPaint();
      };
      const afterPaint = () =>
        requestAnimationFrame((now) => window.setTimeout(() => sample(now), 0));
      afterPaint();
    })
    .catch(() => {
      if (sprite.isConnected && inspection.get(sprite) === attempt) changed?.();
    });
}
