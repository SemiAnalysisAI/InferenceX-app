/**
 * Drawings for the chart cast and the page moments, kept as SVG strings so the cast can build
 * them without React. Original line art in the theme's ink and lacquer colours (not brand artwork).
 */
const INK = '#4a1e0a';

const PEIPEI = (spoon: boolean) => `<svg viewBox="0 0 100 124" aria-hidden="true" focusable="false">
<ellipse cx="50" cy="118" rx="30" ry="4" fill="rgb(74 30 10 / .2)"/>
<g stroke="${INK}" stroke-width="2.6" stroke-linejoin="round">
<ellipse cx="34" cy="108" rx="12" ry="9" fill="#2b1f1a"/><ellipse cx="66" cy="108" rx="12" ry="9" fill="#2b1f1a"/>
<ellipse cx="50" cy="82" rx="28" ry="28" fill="#fffdf6"/>
<path d="M29 70Q17 84 23 98" fill="none" stroke="#2b1f1a" stroke-width="11" stroke-linecap="round"/>
<path d="M31 62Q50 70 69 62L72 70Q50 80 28 70Z" fill="#c8321c"/>
<g class="ocx-arm">${spoon ? `<path d="M84 94L92 30" stroke="#945024" stroke-width="4" stroke-linecap="round"/><ellipse cx="92" cy="24" rx="8" ry="9" fill="#d8dde3" stroke="${INK}" stroke-width="2.2"/>` : ''}
<path d="M71 70Q86 76 84 94" fill="none" stroke="${INK}" stroke-width="13" stroke-linecap="round"/>
<path d="M71 70Q86 76 84 94" fill="none" stroke="#2b1f1a" stroke-width="9" stroke-linecap="round"/></g>
<g class="ocx-head">
<circle cx="27" cy="19" r="10" fill="#2b1f1a"/><circle cx="73" cy="19" r="10" fill="#2b1f1a"/>
<ellipse cx="50" cy="40" rx="28" ry="25" fill="#fffdf6"/>
<ellipse cx="37" cy="38" rx="7.5" ry="10" fill="#2b1f1a" transform="rotate(18 37 38)" stroke="none"/>
<ellipse cx="63" cy="38" rx="7.5" ry="10" fill="#2b1f1a" transform="rotate(-18 63 38)" stroke="none"/>
<g stroke="none"><circle cx="37" cy="37" r="3" fill="#fff"/><circle cx="63" cy="37" r="3" fill="#fff"/><circle cx="37.6" cy="37.4" r="1.5" fill="${INK}"/><circle cx="62.4" cy="37.4" r="1.5" fill="${INK}"/></g>
<ellipse cx="50" cy="47" rx="4.5" ry="3.2" fill="#2b1f1a" stroke="none"/>
<path d="M44 52Q50 58 56 52" fill="none" stroke-linecap="round"/>
<circle cx="29" cy="49" r="3.6" fill="#f08a6a" stroke="none" opacity=".6"/><circle cx="71" cy="49" r="3.6" fill="#f08a6a" stroke="none" opacity=".6"/>
</g></g></svg>`;

export const peiPeiSvg = PEIPEI(true);
export const peiPeiPlainSvg = PEIPEI(false);

export const wokSvg = `<svg viewBox="0 0 100 90" aria-hidden="true" focusable="false">
<g class="ocx-flames"><path d="M20 80Q22 64 30 72Q32 58 40 70Q46 56 52 70Q60 58 64 72Q72 64 74 80Z" fill="#f6b93b" stroke="${INK}" stroke-width="2" stroke-linejoin="round"/><path d="M34 80Q38 70 44 76Q50 66 56 80Z" fill="#e8731a"/></g>
<g stroke="${INK}" stroke-width="2.6" stroke-linejoin="round" stroke-linecap="round">
<path d="M70 38L98 24" stroke-width="7" fill="none"/>
<g class="ocx-wokbowl"><path d="M6 36Q8 74 44 74Q80 74 82 36Z" fill="#2f343c"/><ellipse cx="44" cy="36" rx="38" ry="8" fill="#454c57"/>
<g class="ocx-wokfood" stroke-width="1.6"><circle cx="30" cy="32" r="8" fill="#e8731a"/><circle cx="46" cy="29" r="9" fill="#d94c0c"/><circle cx="60" cy="33" r="7.5" fill="#f08a1f"/><circle cx="40" cy="36" r="2" fill="#ffd23f" stroke="none"/></g>
<circle cx="32" cy="54" r="4" fill="#fff" stroke="none"/><circle cx="56" cy="54" r="4" fill="#fff" stroke="none"/><circle cx="33" cy="55" r="1.8" fill="${INK}" stroke="none"/><circle cx="57" cy="55" r="1.8" fill="${INK}" stroke="none"/><path d="M38 62Q44 67 50 62" fill="none" stroke="#fff"/></g>
</g></svg>`;

export const carSvg = `<svg viewBox="0 0 120 70" aria-hidden="true" focusable="false">
<ellipse cx="60" cy="66" rx="50" ry="3" fill="rgb(74 30 10 / .2)"/>
<g stroke="${INK}" stroke-width="2.6" stroke-linejoin="round">
<path d="M6 48Q6 32 22 30L38 14H82L98 30Q114 32 114 48V54H6Z" fill="#c8321c"/>
<path d="M42 19H60V30H33Z M64 19H80L90 30H64Z" fill="#fff6e6"/>
<circle cx="60" cy="8" r="7" fill="#fffdf6"/><circle cx="55" cy="3" r="2.6" fill="#2b1f1a"/><circle cx="65" cy="3" r="2.6" fill="#2b1f1a"/>
<path d="M6 42H114" fill="none" stroke="#ffd23f" stroke-width="3"/>
<g class="ocx-wheel"><circle cx="30" cy="56" r="9" fill="#2b1f1a"/><circle cx="30" cy="56" r="3.5" fill="#d8dde3" stroke="none"/></g>
<g class="ocx-wheel"><circle cx="90" cy="56" r="9" fill="#2b1f1a"/><circle cx="90" cy="56" r="3.5" fill="#d8dde3" stroke="none"/></g>
</g></svg>`;

export const bagSvg = `<svg viewBox="0 0 40 48" aria-hidden="true" focusable="false">
<g stroke="${INK}" stroke-width="2.4" stroke-linejoin="round"><path d="M6 14H34L37 44H3Z" fill="#f2d3a1"/><path d="M13 14Q13 4 20 4Q27 4 27 14" fill="none"/><path d="M8 24H32" stroke="#c8321c" stroke-width="4"/><circle cx="20" cy="34" r="5" fill="#fffdf6" stroke-width="1.6"/></g></svg>`;

const FIGS = [
  ['#2f8f83', '#2b1f1a'],
  ['#7a4fb0', '#8a5a2b'],
  ['#e8b82e', '#2b1f1a'],
  ['#c8321c', '#d9a05b'],
  ['#3f6fb5', '#2b1f1a'],
];
export const customersSvg = `<svg viewBox="0 0 150 64" aria-hidden="true" focusable="false">
${FIGS.map(
  (
    [shirt, hair],
    i,
  ) => `<g class="ocx-cust" style="--i:${i}" transform="translate(${i * 29 + 2} 0)" stroke="${INK}" stroke-width="2" stroke-linejoin="round">
<rect x="4" y="30" width="20" height="26" rx="8" fill="${shirt}"/><circle cx="14" cy="20" r="10" fill="#f6d2a8"/>
<path d="M4 18Q6 6 14 6Q22 6 24 18Q18 12 14 12Q9 12 4 18Z" fill="${hair}"/><circle cx="11" cy="21" r="1.2" fill="${INK}" stroke="none"/><circle cx="17" cy="21" r="1.2" fill="${INK}" stroke="none"/>
<rect x="6" y="57" width="6" height="6" rx="2" fill="#2b1f1a"/><rect x="16" y="57" width="6" height="6" rx="2" fill="#2b1f1a"/></g>`,
).join('')}</svg>`;

export const tongsSvg = `<svg viewBox="0 0 60 120" aria-hidden="true" focusable="false">
<g stroke="${INK}" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" fill="none">
<g class="ocx-tong-l"><path d="M30 6Q20 40 18 90L26 104" stroke="#b8bec6" stroke-width="7"/><path d="M30 6Q20 40 18 90L26 104" stroke="#e6eaee" stroke-width="3.4"/></g>
<g class="ocx-tong-r"><path d="M30 6Q40 40 42 90L34 104" stroke="#b8bec6" stroke-width="7"/><path d="M30 6Q40 40 42 90L34 104" stroke="#e6eaee" stroke-width="3.4"/></g>
<circle cx="30" cy="8" r="5" fill="#c8321c"/></g></svg>`;

export const bellSvg = `<svg viewBox="0 0 80 96" aria-hidden="true" focusable="false">
<g stroke="${INK}" stroke-width="2.8" stroke-linejoin="round" stroke-linecap="round">
<path d="M40 4V14" fill="none"/><path d="M14 66Q16 22 40 18Q64 22 66 66Z" fill="#f6b93b"/><path d="M8 68H72" fill="none" stroke-width="5"/>
<path d="M28 34Q26 52 28 62" fill="none" stroke="#fff3b9" stroke-width="3"/><g class="ocx-clapper"><circle cx="40" cy="78" r="7" fill="#c8921c"/></g></g></svg>`;

export const cartSvg = `<svg viewBox="0 0 150 90" aria-hidden="true" focusable="false">
<g stroke="${INK}" stroke-width="2.6" stroke-linejoin="round" stroke-linecap="round">
<path d="M10 40H140L130 70H20Z" fill="#c8321c"/><path d="M10 40H140" stroke-width="4"/>
<g fill="#fff6e6"><path d="M22 40L26 14H52L56 40Z"/><path d="M60 40L64 8H92L96 40Z"/><path d="M100 40L104 14H130L134 40Z"/></g>
<g fill="#e8731a" stroke-width="1.8"><circle cx="39" cy="22" r="7"/><circle cx="78" cy="16" r="8"/><circle cx="117" cy="22" r="7"/></g>
<circle cx="42" cy="76" r="9" fill="#2b1f1a"/><circle cx="108" cy="76" r="9" fill="#2b1f1a"/><circle cx="42" cy="76" r="3" fill="#d8dde3" stroke="none"/><circle cx="108" cy="76" r="3" fill="#d8dde3" stroke="none"/>
<path d="M10 40L-8 30" fill="none" stroke-width="4"/></g></svg>`;
