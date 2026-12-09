export const chartCases = {
  drop: [11, 'His line was switched off.', '他的线被关掉了。'],
  label: [8, 'Loose legend label!', '图例标签掉下来了！'],
  crosshair: [2, 'Cut by the crosshair.', '被十字准线切开了。'],
  squeeze: [0, 'Squashed between the axes.', '被坐标轴挤扁了。'],
  redraw: [5, 'The new frontier cut through him.', '新前沿线把他切开了。'],
  pin: [7, 'Pinned under a sample.', '被样本点钉住了。'],
  shove: [1, 'Cartman claimed his line.', '卡特曼抢走了他的线。'],
  rewind: [10, 'Rewound into the frozen axis wall.', '倒回去冻在了坐标轴的冰墙上。'],
  stamp: [3, 'Flattened by the county PNG press.', '被县里的 PNG 印章压扁了。'],
  repin: [12, 'Strung up between two pins.', '被两枚图钉拉成了一条线。'],
  metric: [13, 'Flipped upside-down with the new metric.', '随着新指标一起翻了个底朝天。'],
  empty: [14, 'Fell through the empty chart.', '掉进了空空的图表里。'],
  zh: [15, 'Lost in translation.', '在翻译里走丢了。'],
  lost: [16, 'Page not found. Neither was he.', '页面找不到了，他也是。'],
  leader: [17, 'Struck by the new leader.', '被新的领跑者撞中了。'],
  zoom: [18, 'Zoomed off his line.', '缩放后他的线跑出了范围。'],
  log: [19, 'Flattened by the log axis.', '被对数坐标轴压扁了。'],
  bus: [20, 'Run over by the school bus.', '被校车碾过去了。'],
} as const;
export type Cause = keyof typeof chartCases;
export const incidentFile = 'south-park-plot-incidents';
export function caseBits() {
  try {
    return Number(localStorage.getItem(incidentFile)) & ((1 << Object.keys(chartCases).length) - 1);
  } catch {
    return 0;
  }
}
export function logChartCase(id: Cause) {
  try {
    localStorage.setItem(
      incidentFile,
      String(caseBits() | (1 << Object.keys(chartCases).indexOf(id))),
    );
  } catch {}
}
