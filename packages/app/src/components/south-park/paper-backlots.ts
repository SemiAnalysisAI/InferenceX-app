/** Five cut-paper dioramas along a contiguous highway. Panning never moves the input lanes. */
const skies = ['#afdbdc', '#f0c399', '#bde1df', '#8985a6', '#31354f'];
const mountains = ['#77a59a', '#b98f7c', '#7ea99b', '#666782', '#575773'];
const grounds = ['#e9f0dd', '#f0dbc5', '#d6eeee', '#dfdae9', '#cecde0'];
export const lanePapers = ['#eaf1dc', '#fbecd5', '#deeeec', '#ebe5ed', '#e3e2ed'];
type C = CanvasRenderingContext2D;
function poly(c: C, color: string, p: number[][]) {
  c.fillStyle = color;
  c.beginPath();
  p.forEach(([x, y], i) => {
    if (i) c.lineTo(x, y);
    else c.moveTo(x, y);
  });
  c.closePath();
  c.fill();
}
function pine(c: C, x: number, y: number, s: number) {
  poly(c, '#325c4c', [
    [x, y],
    [x - s * 0.33, y + s * 0.56],
    [x - s * 0.15, y + s * 0.52],
    [x - s * 0.47, y + s],
    [x + s * 0.44, y + s * 0.98],
    [x + s * 0.17, y + s * 0.52],
    [x + s * 0.28, y + s * 0.55],
  ]);
}
function cabin(c: C, x: number, h: number, s: number, wall: string) {
  c.fillStyle = wall;
  c.fillRect(x, h - s * 0.55, s, s * 0.55);
  poly(c, '#65564e', [
    [x - s * 0.14, h - s * 0.51],
    [x + s * 0.48, h - s * 0.92],
    [x + s * 1.12, h - s * 0.52],
  ]);
  poly(c, '#fbf4df', [
    [x - s * 0.12, h - s * 0.53],
    [x + s * 0.48, h - s * 0.91],
    [x + s * 0.98, h - s * 0.59],
    [x + s * 0.46, h - s * 0.73],
  ]);
  c.fillStyle = '#c9decd';
  c.fillRect(x + s * 0.15, h - s * 0.42, s * 0.2, s * 0.16);
  c.fillStyle = '#4b5549';
  c.fillRect(x + s * 0.59, h - s * 0.37, s * 0.21, s * 0.37);
}
function diorama(c: C, zone: number, w: number, h: number, image: HTMLImageElement | undefined) {
  c.fillStyle = skies[zone];
  c.fillRect(0, 0, w, h);
  const peak = [
    [0.16, 0.43],
    [0.31, 0.72],
    [0.68, 0.82],
    [0.76, 0.98],
    [0.22, 0.92],
  ][zone];
  for (const [i, x] of peak.entries()) {
    poly(c, mountains[zone], [
      [x * w - w * 0.29, h],
      [x * w, h * (i ? 0.08 : 0.18)],
      [x * w + w * 0.32, h],
    ]);
    poly(c, '#eeeedf', [
      [x * w - w * 0.057, h * 0.36],
      [x * w, h * (i ? 0.08 : 0.18)],
      [x * w + w * 0.072, h * 0.39],
      [x * w + 0.02 * w, h * 0.29],
    ]);
  }
  if (zone === 0 && image?.complete && image.naturalWidth) {
    c.drawImage(
      image,
      0,
      image.naturalHeight * 0.19,
      image.naturalWidth,
      image.naturalHeight * 0.76,
      0,
      0,
      w,
      h,
    );
  }
  poly(c, grounds[zone], [
    [0, h * 0.8],
    [w * 0.28, h * 0.67],
    [w * 0.52, h * 0.85],
    [w * 0.83, h * 0.64],
    [w, h * 0.74],
    [w, h],
    [0, h],
  ]);
  for (let i = 0; i < 9; i++)
    pine(
      c,
      (((i * 71 + 37) % 100) / 100) * w,
      h * (0.36 + (i % 3) * 0.07),
      h * (0.36 + (i % 2) * 0.14),
    );
  if (zone === 0) {
    cabin(c, w * 0.61, h * 0.89, h * 0.66, '#c98a63');
  }
  if (zone === 1) {
    for (let i = 0; i < 5; i++) {
      const x = w * (0.18 + i * 0.115),
        s = h * (0.61 + (i % 3) * 0.08);
      c.fillStyle = ['#bf8c78', '#828e80', '#bfab77'][i % 3];
      c.fillRect(x, h * 0.87 - s * 0.55, s * 1.25, s * 0.55);
      c.fillStyle = '#514d43';
      c.fillRect(x - 2, h * 0.87 - s * 0.58, s * 1.26 + 4, 3);
      c.fillStyle = '#bcdad2';
      c.fillRect(x + 3, h * 0.87 - s * 0.42, s * 0.6, s * 0.29);
    }
  }
  if (zone === 4) {
    const x = w * 0.58,
      s = h;
    c.fillStyle = '#c56e59';
    c.fillRect(x, h * 0.41, s * 1.45, h * 0.48);
    c.fillRect(x + 0.48 * s, h * 0.16, s * 0.39, h * 0.7);
    poly(c, '#9a4656', [
      [x + 0.41 * s, h * 0.18],
      [x + 0.67 * s, 0],
      [x + 0.96 * s, h * 0.18],
    ]);
    c.fillStyle = '#834c49';
    for (let i = 0; i < 5; i++) c.fillRect(x + (i * 0.24 + 0.08) * s, h * 0.59, 0.14 * s, 0.3 * s);
  }
  if (zone === 2) {
    poly(c, '#70a6af', [
      [w * 0.1, h * 0.93],
      [w * 0.36, h * 0.72],
      [w * 0.64, h * 0.76],
      [w * 0.82, h * 0.95],
      [w * 0.68, h],
      [w * 0.19, h],
    ]);
    poly(c, '#c3e0df', [
      [w * 0.21, h * 0.9],
      [w * 0.4, h * 0.8],
      [w * 0.58, h * 0.8],
      [w * 0.38, h * 0.86],
    ]);
    cabin(c, w * 0.73, h * 0.83, h * 0.48, '#c7a178');
  }
  if (zone === 3) {
    const x = w * 0.37;
    c.fillStyle = '#bd8a6f';
    c.fillRect(x, h * 0.31, w * 0.3, h * 0.55);
    c.fillStyle = '#584f48';
    c.fillRect(x - 3, h * 0.29, w * 0.3 + 6, 4);
    c.fillStyle = '#c3d9cf';
    for (let i = 0; i < 7; i++)
      c.fillRect(x + w * (0.012 + i * 0.04), h * 0.44, w * 0.025, h * 0.18);
    c.fillStyle = '#526859';
    c.fillRect(x + w * 0.127, h * 0.53, w * 0.043, h * 0.33);
    c.fillRect(x + w * 0.31, h * 0.13, 2, h * 0.7);
    poly(c, '#c67252', [
      [x + w * 0.31, h * 0.13],
      [x + w * 0.35, h * 0.2],
      [x + w * 0.31, h * 0.27],
    ]);
  }
  if (zone === 4) {
    for (let i = 0; i < 17; i++) {
      c.fillStyle = i % 2 ? '#eddeb6' : '#a6adbd';
      c.fillRect((((i * 31 + 9) % 100) / 100) * w, (((i * 17) % 51) / 100) * h, 2, 2);
    }
    const x = w * 0.66,
      y = h * 0.38;
    c.fillStyle = '#95b8ae';
    c.beginPath();
    c.ellipse(x, y, h * 0.25, h * 0.18, 0, Math.PI, 0);
    c.fill();
    c.fillStyle = '#a4a0b4';
    c.beginPath();
    c.ellipse(x, y, h * 0.57, h * 0.12, 0, 0, 7);
    c.fill();
    poly(c, '#e8d16d80', [
      [x - h * 0.16, y + 4],
      [x + h * 0.14, y + 4],
      [x + h * 0.4, h],
      [x - h * 0.32, h],
    ]);
  }
}
export function paintHorizon(
  c: C,
  w: number,
  h: number,
  zone: number,
  travel: number,
  reduce: boolean,
  image?: HTMLImageElement,
) {
  c.save();
  c.beginPath();
  c.rect(0, 0, w, h);
  c.clip();
  const t = reduce ? 1 : Math.max(0, Math.min(1, 1 - travel / 0.85)),
    off = Math.floor(((1 - t) * w) / 5) * 5;
  if (off > 0 && zone > 0) {
    c.save();
    c.translate(off - w, 0);
    diorama(c, zone - 1, w, h, image);
    c.restore();
  }
  c.translate(off, 0);
  diorama(c, zone, w, h, image);
  c.restore();
}
