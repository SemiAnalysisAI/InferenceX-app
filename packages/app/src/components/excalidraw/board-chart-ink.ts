const figure = '[data-testid="chart-figure"]';
const line = '.line-path, .roofline-path, .overlay-roofline-path';
const lines = `${figure} svg[data-testid="d3-chart-svg"] :is(${line})`;
const humanStroke = 'excalidraw-chart-pen-trace';
const emptySelector = '[data-testid="scatter-empty-state"], [data-testid="chart-empty-state"]';
const emptyInk = 'excalidraw-chart-despair';
const metricInk = 'excalidraw-chart-box-joke';
const roughBorderClass = 'excalidraw-rough-card-frame';
const metricSelector = '[data-testid="yaxis-metric-selector"]';
const skeleton = 'excalidraw-chart-loading-preview';
const svg = 'http://www.w3.org/2000/svg';

/** Trace real projected paths without changing/hiding the underlying chart or accepting input. */
export function mountChartInk() {
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  const highContrast = matchMedia('(forced-colors: active)');
  let sample = 0;
  let finish = 0;
  let lastFigure: HTMLElement | null = null;
  let lastReading = '';
  let lastMetric = '';
  const clear = () => {
    document.querySelectorAll(`.${humanStroke}`).forEach((path) => path.remove());
    delete lastFigure?.dataset.excalidrawInking;
  };

  const trace = () => {
    const chart = document.querySelector<HTMLElement>(figure);
    const zh =
      document.documentElement.lang.startsWith('zh') || /^\/zh(?:\/|$)/.test(location.pathname);
    for (const state of document.querySelectorAll<HTMLElement>(emptySelector)) {
      let note = state.querySelector<HTMLElement>(`.${emptyInk}`);
      if (!note) {
        note = document.createElement('p');
        note.className = `${emptyInk} no-export`;
        const icon = document.createElement('img');
        icon.src = '/decorative/excalidraw/despair.webp';
        icon.alt = '';
        icon.width = 32;
        icon.height = 32;
        icon.dataset.excalidrawSprite = 'despair';
        const label = document.createElement('span');
        note.append(icon, label);
        state.append(note);
      }
      const hidden = state.dataset.reason === 'hidden';
      const clipped = state.dataset.reason === 'clipped';
      const copy = hidden
        ? zh
          ? '绝望涂鸦：筛选找到了数据，可图例把芯片都藏起来了。'
          : 'Despair: The filters found points. The legend hid every chip.'
        : clipped
          ? zh
            ? '绝望涂鸦：前沿还在，只是画到轴线外面去了。'
            : 'Despair: There is a frontier. I drew it beyond the axis limits.'
          : zh
            ? '绝望涂鸦：画了半天帕累托前沿，当前选择却只剩 0 个数据点。'
            : 'Despair: I drew a whole Pareto frontier. This selection returned 0 points.';
      const labelEl = note.querySelector('span');
      if (labelEl) {
        if (labelEl.textContent !== copy) labelEl.textContent = copy;
      } else if (note.textContent !== copy) {
        note.textContent = copy;
      }
    }
    // The real skeleton is styled CSS-only. This opt-in preview keeps it on
    // screen for screenshot tools without delaying the request or hiding data.
    if (
      chart &&
      new URLSearchParams(location.search).get('excalidraw-preview') === 'loading' &&
      !chart.querySelector(`.${skeleton}`)
    ) {
      const preview = document.createElement('section');
      preview.className = `${skeleton} no-export`;
      preview.setAttribute('role', 'status');
      preview.dataset.slot = 'skeleton';
      preview.dataset.preview = 'chart-loading';
      preview.textContent = zh
        ? '加载状态预览 · 正在绘制图表…'
        : 'Loading preview · Sketching the chart…';
      chart.prepend(preview);
    }
    if (!chart) return;
    const cardHost = chart.closest<HTMLElement>('[data-testid="inference-chart-display"]') ?? chart;
    if (!cardHost.querySelector(`.${roughBorderClass}`)) {
      if (getComputedStyle(cardHost).position === 'static') {
        cardHost.style.position = 'relative';
      }
      // Four 6px perimeter edge strips outside the inner plot bounding box (0% over-plot area).
      const edges: readonly {
        side: 'top' | 'right' | 'bottom' | 'left';
        viewBox: string;
        d1: string;
        d2: string;
        testId?: string;
      }[] = [
        {
          side: 'top',
          viewBox: '0 0 1000 10',
          d1: 'M 2 5 L 498 3.2 L 998 5.2',
          d2: 'M 4 7 L 504 5.2 L 996 7',
          testId: 'excalidraw-rough-border',
        },
        {
          side: 'bottom',
          viewBox: '0 0 1000 10',
          d1: 'M 2.5 5.2 L 501 6.8 L 997 5',
          d2: 'M 4 3.2 L 496 4.8 L 995.5 3.4',
        },
        {
          side: 'left',
          viewBox: '0 0 10 1000',
          d1: 'M 5 3 L 3.4 498 L 5.2 997',
          d2: 'M 7 4.5 L 5.4 504 L 7 995.5',
        },
        {
          side: 'right',
          viewBox: '0 0 10 1000',
          d1: 'M 5 3 L 6.6 502 L 4.8 997.5',
          d2: 'M 3.2 4.5 L 4.8 496 L 3.4 995.5',
        },
      ];
      for (const edge of edges) {
        const edgeSvg = document.createElementNS(svg, 'svg');
        edgeSvg.setAttribute(
          'class',
          `${roughBorderClass} excalidraw-rough-edge excalidraw-rough-edge-${edge.side} no-export`,
        );
        if (edge.testId) edgeSvg.dataset.testid = edge.testId;
        edgeSvg.dataset.edge = edge.side;
        edgeSvg.setAttribute('viewBox', edge.viewBox);
        edgeSvg.setAttribute('preserveAspectRatio', 'none');
        edgeSvg.setAttribute('aria-hidden', 'true');
        const pass1 = document.createElementNS(svg, 'path');
        pass1.setAttribute('d', edge.d1);
        pass1.setAttribute('class', 'excalidraw-rough-pass-1');
        const pass2 = document.createElementNS(svg, 'path');
        pass2.setAttribute('d', edge.d2);
        pass2.setAttribute('class', 'excalidraw-rough-pass-2');
        edgeSvg.append(pass1, pass2);
        cardHost.append(edgeSvg);
      }
    }
    const paths = [...chart.querySelectorAll<SVGPathElement>(lines)].filter(
      (path) =>
        !path.closest('[id$="-export"]') &&
        Boolean(path.getAttribute('d')) &&
        path.style.opacity !== '0' &&
        path.style.display !== 'none' &&
        path.getAttribute('opacity') !== '0',
    );
    if (paths.length === 0) return;
    const metric = document.querySelector(metricSelector)?.textContent?.trim() ?? '';
    if (lastMetric && metric && metric !== lastMetric && chart === lastFigure) {
      document.querySelector(`.${metricInk}`)?.remove();
      const note = document.createElement('p');
      note.className = `${metricInk} no-export`;
      note.setAttribute('role', 'status');
      const art = document.createElement('img');
      art.src = '/decorative/excalidraw/architecture-strip.webp';
      art.alt = '';
      art.width = 86;
      art.height = 25;
      const text = document.createElement('span');
      text.textContent = zh
        ? `「就改一个指标」：${metric}。结果画了三层方框解释这个分母。`
        : `“Just change one metric”: ${metric}. Three boxes later, we’re still explaining the denominator.`;
      const dismiss = document.createElement('button');
      dismiss.type = 'button';
      dismiss.textContent = '×';
      dismiss.setAttribute('aria-label', zh ? '关闭指标便签' : 'Dismiss metric note');
      dismiss.addEventListener('click', () => note.remove());
      note.append(art, text, dismiss);
      (chart.querySelector('figcaption') ?? chart).append(note);
    }
    lastMetric = metric;
    // Geometry changes due to zoom/resize do not restart the sketch. Metadata changes
    // and a different set of visible series are chart updates.
    const reading = [
      location.pathname,
      location.search,
      metric,
      chart.querySelector('figcaption h2')?.textContent,
      ...paths.map(
        (path) => path.dataset.lineKey ?? path.dataset.hwKey ?? path.getAttribute('class'),
      ),
    ].join('|');
    if (chart === lastFigure && reading === lastReading) return;
    clear();
    lastFigure = chart;
    lastReading = reading;
    if (reduce.matches || highContrast.matches) return;
    chart.dataset.excalidrawInking = 'true';
    for (const [index, source] of paths.slice(0, 18).entries()) {
      const path = document.createElementNS(svg, 'path');
      path.setAttribute('d', source.getAttribute('d')!);
      path.setAttribute('stroke', source.getAttribute('stroke') ?? 'currentColor');
      path.setAttribute('fill', 'none');
      path.setAttribute('pathLength', '1');
      path.setAttribute('aria-hidden', 'true');
      path.setAttribute('pointer-events', 'none');
      const clip = source.getAttribute('clip-path');
      if (clip) path.setAttribute('clip-path', clip);
      path.classList.add(humanStroke, 'no-export');
      path.style.animationDelay = `${Math.min(index, 8) * 24}ms`;
      source.after(path);
    }
    window.clearTimeout(finish);
    finish = window.setTimeout(clear, 1380);
  };
  const mountedAt = performance.now();
  let lastPressAt = 0;
  let clearTimer = 0;
  const onPress = (event: Event) => {
    if (event.type === 'keydown' && (event as KeyboardEvent).key !== 'Escape') return;
    lastPressAt = performance.now();
    if (finish) {
      window.clearTimeout(finish);
      finish = 0;
      window.clearTimeout(clearTimer);
      clearTimer = window.setTimeout(() => {
        clearTimer = 0;
        clear();
      }, 640);
    }
    if (sample) {
      window.clearTimeout(sample);
      sample = window.setTimeout(() => {
        sample = 0;
        if (!document.documentElement.classList.contains('excalidraw')) return;
        requestAnimationFrame(trace);
      }, 1150);
    }
  };
  const queue = () => {
    // Batch React/D3 writes and yield past initial hydration and interactive Reset->Pin windows.
    const now = performance.now();
    const delay = now - mountedAt < 1650 ? 320 : now - lastPressAt < 1250 ? 1150 : 420;
    window.clearTimeout(sample);
    sample = window.setTimeout(() => {
      sample = 0;
      if (!document.documentElement.classList.contains('excalidraw')) return;
      requestAnimationFrame(trace);
    }, delay);
  };
  const observer = new MutationObserver((records) => {
    if (!document.documentElement.classList.contains('excalidraw')) return;
    if (performance.now() - lastPressAt < 260) {
      queue();
      return;
    }
    if (
      records.some(
        ({ target, addedNodes, removedNodes }) =>
          (target instanceof Element &&
            (target.matches(`${line}, figcaption h2`) || target.closest(metricSelector))) ||
          [...addedNodes, ...removedNodes].some(
            (node) =>
              node instanceof Element &&
              (node.matches(`${figure}, ${line}, ${emptySelector}`) ||
                (node.tagName !== 'path' &&
                  Boolean(node.querySelector(`${figure}, ${line}, ${emptySelector}`)))),
          ),
      )
    )
      queue();
  });
  observer.observe(document.body, {
    subtree: true,
    childList: true,
    attributes: true,
    attributeFilter: ['d'],
  });
  window.addEventListener('pointerdown', onPress, { capture: true, passive: true });
  window.addEventListener('touchstart', onPress, { capture: true, passive: true });
  window.addEventListener('click', onPress, { capture: true, passive: true });
  window.addEventListener('keydown', onPress, true);
  window.addEventListener('popstate', queue);
  reduce.addEventListener('change', clear);
  highContrast.addEventListener('change', clear);
  queue();
  return () => {
    observer.disconnect();
    window.removeEventListener('pointerdown', onPress, true);
    window.removeEventListener('touchstart', onPress, true);
    window.removeEventListener('click', onPress, true);
    window.removeEventListener('keydown', onPress, true);
    window.removeEventListener('popstate', queue);
    reduce.removeEventListener('change', clear);
    highContrast.removeEventListener('change', clear);
    window.clearTimeout(clearTimer);
    window.clearTimeout(sample);
    window.clearTimeout(finish);
    clear();
    document
      .querySelectorAll(`.${emptyInk}, .${skeleton}, .${metricInk}, .${roughBorderClass}`)
      .forEach((node) => node.remove());
  };
}
