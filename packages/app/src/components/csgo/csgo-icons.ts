/**
 * The sourced Valve HUD icons the plays and plates draw. Each entry is a file in the theme's art folder
 * (see its README for the source and any change); the sizes are the files' own proportions at the HUD height
 * the plates use, so a plate is laid out at its final size before the picture has loaded.
 */
import type { PlateIcon } from './csgo-moments';

const DIR = '/decorative/csgo/';

/** An icon at a given height, keeping the file's proportions (wide: width over height of the file). */
function at(file: string, ratio: number, h: number, id: string): PlateIcon {
  return { src: `${DIR}${file}`, w: Math.round(h * ratio), h, id };
}

export const HUD = 28;

export const ICON = {
  knife: at('knife.svg', 76.833 / 32, HUD, 'knife'),
  wallbang: at('kill-wallbang.svg', 1, HUD, 'wallbang'),
  noscope: at('kill-noscope.svg', 1, HUD, 'noscope'),
  blind: at('kill-blind.svg', 1, HUD, 'blind'),
  smoke: at('kill-smoke.svg', 1, HUD, 'smoke'),
  headshot: at('kill-headshot.svg', 1, HUD, 'headshot'),
  usp: at('buy-usp.svg', 69.25 / 32, HUD, 'usp'),
  deagle: at('buy-deagle.svg', 50.75 / 32, HUD, 'deagle'),
  ak47: at('buy-ak47.svg', 88.5 / 32, HUD, 'ak47'),
  awp: at('buy-awp.svg', 109.5 / 32, HUD, 'awp'),
  kit: at('defuse-kit.svg', 27.5 / 32, HUD, 'kit'),
} as const;

/** The buy menu's four rows, in price order, with the id each price tier carries. */
export const BUY_ROW: readonly { tier: string; icon: PlateIcon }[] = [
  { tier: 'eco', icon: ICON.usp },
  { tier: 'force', icon: ICON.deagle },
  { tier: 'half', icon: ICON.ak47 },
  { tier: 'full', icon: ICON.awp },
];

/** The five kill-feed icons an ACE row carries: headshot, noscope, blind, through the smoke, wallbang. */
export const ACE_ICONS: readonly PlateIcon[] = [
  ICON.headshot,
  ICON.noscope,
  ICON.blind,
  ICON.smoke,
  ICON.wallbang,
];

/** The eighteen matchmaking skill groups in Valve's order, as the sprite stacks them (English and Chinese). */
export const RANKS: readonly { en: string; zh: string }[] = [
  { en: 'Silver I', zh: '白银 I' },
  { en: 'Silver II', zh: '白银 II' },
  { en: 'Silver III', zh: '白银 III' },
  { en: 'Silver IV', zh: '白银 IV' },
  { en: 'Silver Elite', zh: '白银精英' },
  { en: 'Silver Elite Master', zh: '白银精英大师' },
  { en: 'Gold Nova I', zh: '黄金新星 I' },
  { en: 'Gold Nova II', zh: '黄金新星 II' },
  { en: 'Gold Nova III', zh: '黄金新星 III' },
  { en: 'Gold Nova Master', zh: '黄金新星大师' },
  { en: 'Master Guardian I', zh: '大师守卫 I' },
  { en: 'Master Guardian II', zh: '大师守卫 II' },
  { en: 'Master Guardian Elite', zh: '精英大师守卫' },
  { en: 'Distinguished Master Guardian', zh: '卓越大师守卫' },
  { en: 'Legendary Eagle', zh: '传奇之鹰' },
  { en: 'Legendary Eagle Master', zh: '传奇之鹰大师' },
  { en: 'Supreme Master First Class', zh: '至尊大师一等' },
  { en: 'The Global Elite', zh: '全球精英' },
];

/** The skill group a series earns from the share of the frontier it holds: no points is Silver I, all of it is the Global Elite. */
export function rankFor(held: number, total: number): number {
  if (total <= 0 || held <= 0) return 1;
  return Math.min(18, 1 + Math.round((17 * held) / total));
}

export const DRAGON_LORE_SRC = '/decorative/csgo/awp-dragon-lore.webp';

/** Valve's AWP | Dragon Lore art at the HUD height, for the AWP a leader that holds the whole frontier carries. */
export const DRAGON_LORE: PlateIcon = {
  src: DRAGON_LORE_SRC,
  w: Math.round((HUD * 492) / 184),
  h: HUD,
  id: 'awp-dragon-lore',
};
export const SKILL_CAPSULE_SRC = '/decorative/csgo/skill-groups-capsule.webp';
