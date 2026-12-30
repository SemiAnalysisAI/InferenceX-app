export const UI_COOKIE = 'infx-uiv';

export const designs = {
  1: { en: 'Foundry', zh: '算力工厂' },
  2: { en: 'Journal', zh: '技术刊物' },
  3: { en: 'Control Room', zh: '控制室' },
  4: { en: 'Orbit', zh: '轨道' },
  5: { en: 'Mosaic', zh: '拼图' },
  6: { en: 'Index', zh: '索引' },
} as const;

export type Design = keyof typeof designs;

export function parseDesign(raw: string | null | undefined): Design | undefined {
  return raw && Object.hasOwn(designs, raw) ? (Number(raw) as Design) : undefined;
}
