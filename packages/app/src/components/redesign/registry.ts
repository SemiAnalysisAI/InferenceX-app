import { type ComponentType, lazy } from 'react';

import type { Locale } from '@/lib/i18n/i18n';
import type { UivId } from '@/lib/redesign/uiv';

export type UivSlotName = 'header' | 'footer' | 'landing' | 'band';
/** Pages that render a variant band above their content. */
export type UivBandPage = 'dashboard' | 'news' | 'about';

export interface UivSlotProps {
  locale: Locale;
  page: UivBandPage;
}

type VariantModule = Partial<
  Record<'Header' | 'Footer' | 'Landing' | 'Band', ComponentType<UivSlotProps>>
>;

/** One code-split chunk per variant, loaded only when that variant is active. */
const LOADERS: Record<UivId, () => Promise<VariantModule>> = {
  1: () => import('./v1'),
  2: () => import('./v2'),
  3: () => import('./v3'),
  4: () => import('./v4'),
  5: () => import('./v5'),
  6: () => import('./v6'),
  7: () => import('./v7'),
};

const EXPORT_NAME = {
  header: 'Header',
  footer: 'Footer',
  landing: 'Landing',
  band: 'Band',
} as const;

function Empty() {
  return null;
}

const cache = new Map<string, ComponentType<UivSlotProps>>();

export function variantComponent(uiv: UivId, slot: UivSlotName): ComponentType<UivSlotProps> {
  const key = `${uiv}:${slot}`;
  let component = cache.get(key);
  if (!component) {
    component = lazy(async () => {
      const module = await LOADERS[uiv]();
      return { default: module[EXPORT_NAME[slot]] ?? Empty };
    });
    cache.set(key, component);
  }
  return component;
}
