const targets =
  '[data-testid="overview-desktop-matrix"],[data-testid="overview-mobile-model"],[data-testid="overview-empty-state"],[data-testid="tpc-skyline-table"],[data-testid="sm-l2-heatmap"],section[data-testid^="profile-"]:has(>svg)';

const roles = [
  ['#1 LEAD', '#1 领跑'],
  ['TAIL', '尾部'],
  ['MEDIAN', '中位'],
  ['FLANK', '侧翼'],
] as const;

export function matrixSector() {
  const stations = new Map<
    HTMLElement,
    { node: HTMLElement; update: () => void; off: () => void }
  >();
  const forced = matchMedia('(forced-colors: active)');
  let raf = 0;
  const scan = () => {
    raf = 0;
    const zh =
      document.documentElement.lang.startsWith('zh') || location.pathname.startsWith('/zh');
    for (const [s, station] of stations)
      if (!s.isConnected || forced.matches) {
        station.off();
        stations.delete(s);
      }
    if (forced.matches || document.hidden) return;
    let mobilePlaced = false;
    for (const s of document.querySelectorAll<HTMLElement>(targets)) {
      if (!s.getBoundingClientRect().width || s.closest('[id$="-export"]')) continue;
      if (s.dataset.testid === 'overview-mobile-model') {
        if (mobilePlaced) {
          stations.get(s)?.off();
          stations.delete(s);
          continue;
        }
        mobilePlaced = true;
      }
      if (stations.has(s)) {
        stations.get(s)?.update();
        continue;
      }
      const bar = document.createElement('div');
      bar.className = 'uac-matrix no-export';
      bar.dataset.testid = 'uac-matrix-fireteam';
      bar.setAttribute('aria-hidden', 'true');
      const badge = document.createElement('span');
      badge.className = 'uac-fireteam-tag';
      const kind =
        s.dataset.testid === 'tpc-skyline-table'
          ? zh
            ? '火力小队 // TPC 天际线列守卫'
            : 'FIRETEAM // TPC SKYLINE COLUMNS'
          : s.dataset.testid === 'sm-l2-heatmap'
            ? zh
              ? '火力小队 // SM-L2 热力波段守卫'
              : 'FIRETEAM // SM-L2 THERMAL BANDS'
            : zh
              ? '火力小队 // 矩阵成本与性能标定'
              : 'FIRETEAM // MATRIX COST & THROUGHPUT LANES';
      badge.textContent = kind;
      bar.append(badge);

      const actors = [
        ['doomguy', 'face-tiers'],
        ['cacodemon', 'caco'],
        ['imp', 'imp-walk'],
        ['pinky', 'pinky-chew'],
      ].map(([name, file], idx) => {
        const el = document.createElement('i');
        el.className = `uac-cast-${name}`;
        el.dataset.chartCast = name;
        el.dataset.role = roles[idx][zh ? 1 : 0];
        el.style.backgroundImage = `url('/decorative/doom/${file}.webp')`;
        bar.append(el);
        return el;
      });
      s.before(bar);
      let palette = '',
        bands: number[] = [];
      const update = () => {
        const rect = bar.getBoundingClientRect(),
          size = innerWidth < 660 ? 34 : 48;
        if (!rect.width) return;
        const raster = s.querySelector('svg image')?.getAttribute('href') || '';
        if (raster.startsWith('data:image/') && raster !== palette) {
          palette = raster;
          const frame = new Image();
          frame.addEventListener(
            'load',
            () => {
              if (!bar.isConnected || palette !== raster) return;
              const sample = document.createElement('canvas');
              sample.width = 32;
              sample.height = 32;
              const gc = sample.getContext('2d');
              if (!gc) return;
              gc.drawImage(frame, 0, 0, 32, 32);
              const pixels = gc.getImageData(0, 0, 32, 32).data;
              const columns = Array.from({ length: 32 }, (_, x) => {
                let signal = 0;
                for (let y = 0; y < 32; y++) {
                  if (y === x) continue;
                  const offset = (y * 32 + x) * 4;
                  signal +=
                    Math.max(pixels[offset], pixels[offset + 1], pixels[offset + 2]) -
                    Math.min(pixels[offset], pixels[offset + 1], pixels[offset + 2]);
                }
                return { x, signal };
              }).sort((a, b) => a.signal - b.signal);
              bands = [columns[0].x, columns[31].x, columns[16].x, columns[8].x].map(
                (x) => (x + 0.5) / 32,
              );
              update();
            },
            { once: true },
          );
          frame.src = raster;
        }
        const cells = [
          ...s.querySelectorAll<HTMLElement>(
            'tbody tr:first-child td,thead tr:last-child th,[data-testid="overview-mobile-platform-row"],svg rect[width]',
          ),
        ].filter((n) => {
          const r = n.getBoundingClientRect();
          return r.width > 8 && r.height > 6;
        });
        const prices = cells
          .map((el, i) => ({
            i,
            value: Number(
              (s.dataset.testid === 'tpc-skyline-table' || s.dataset.testid === 'sm-l2-heatmap'
                ? /(?<n>[\d,.]+)/
                : /\$\s*(?<n>[\d,.]+)|(?<n>[\d,.]+)/
              )
                .exec(el.textContent || el.dataset.value || '')
                ?.groups?.n?.replaceAll(',', ''),
            ),
          }))
          .filter((v) => Number.isFinite(v.value) && v.value > 0)
          .sort((a, b) => a.value - b.value);
        const lanes = [
            prices[0]?.i ?? 0,
            prices.at(-1)?.i ?? Math.max(0, cells.length - 1),
            prices[Math.floor(prices.length / 2)]?.i ?? Math.floor(cells.length / 2),
            Math.min(cells.length - 1, 1),
          ],
          used: number[] = [];
        const badgeRight = badge.offsetWidth > 0 ? badge.offsetLeft + badge.offsetWidth + 10 : 0;
        const minLaneX = Math.min(
          Math.max(size / 2 + 3, badgeRight + size / 2),
          Math.max(size / 2 + 3, rect.width - actors.length * (size + 3) + size / 2),
        );
        actors.forEach((el, i) => {
          const index = lanes[i],
            column = index === undefined ? null : cells[index]?.getBoundingClientRect();
          const cellPosition =
            column && column.left >= rect.left - 4 && column.right <= rect.right + 4
              ? column.left + column.width / 2 - rect.left
              : (((index ?? i) + 0.5) / Math.max(4, cells.length)) * rect.width;
          const preferred = Math.max(
            minLaneX,
            bands[i] === undefined ? cellPosition : bands[i] * rect.width,
          );
          let best = minLaneX,
            distance = Infinity;
          for (let x = minLaneX; x < rect.width - size / 2; x += 4) {
            if (used.some((v) => Math.abs(v - x) < size + 3) || Math.abs(x - preferred) >= distance)
              continue;
            best = x;
            distance = Math.abs(x - preferred);
          }
          used.push(best);
          el.style.left = `${best - size / 2}px`;
          el.style.width = `${size}px`;
          el.style.height = `${size}px`;
        });
      };
      const resize = new ResizeObserver(update);
      resize.observe(s);
      const move = (e: PointerEvent) => {
        for (const a of actors) {
          const r = a.getBoundingClientRect();
          a.style.opacity =
            e.clientX > r.left - 50 &&
            e.clientX < r.right + 50 &&
            e.clientY > r.top - 50 &&
            e.clientY < r.bottom + 50
              ? '.2'
              : '';
        }
      };
      const outer = s.closest<HTMLElement>('[data-slot="card"]') || s.parentElement!;
      outer.addEventListener('pointermove', move, { passive: true });
      stations.set(s, {
        node: bar,
        update,
        off: () => {
          resize.disconnect();
          outer.removeEventListener('pointermove', move);
          bar.remove();
        },
      });
      update();
    }
  };
  const queue = () => {
    if (!raf && !document.hidden) raf = requestAnimationFrame(scan);
  };
  const observer = new MutationObserver((rs) => {
    if (
      rs.some(
        (r) =>
          (r.target instanceof Element &&
            !r.target.closest(
              '[id$="-export"],.uac-sector,.uac-sector-under,aside,[data-testid="point-details-panel"],[data-slot="point-details-panel"],[data-sheet="true"],[data-chart-tooltip]',
            ) &&
            r.target.closest(targets)) ||
          [...r.addedNodes, ...r.removedNodes].some(
            (n) =>
              n instanceof Element &&
              !n.closest(
                '[id$="-export"],.uac-sector,.uac-sector-under,aside,[data-testid="point-details-panel"],[data-slot="point-details-panel"],[data-sheet="true"],[data-chart-tooltip]',
              ) &&
              (n.matches(targets) || n.querySelector(targets)),
          ),
      )
    )
      queue();
  });
  observer.observe(document.body, { childList: true, subtree: true });
  document.addEventListener('visibilitychange', queue);
  forced.addEventListener('change', queue);
  scan();
  return () => {
    observer.disconnect();
    cancelAnimationFrame(raf);
    document.removeEventListener('visibilitychange', queue);
    forced.removeEventListener('change', queue);
    for (const station of stations.values()) station.off();
  };
}
