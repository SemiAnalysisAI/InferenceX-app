'use client';

import { analyticsPlacement } from '@/lib/analytics/placement';

import { useRedesignContent } from './provider';
import { useUiv } from './use-uiv';
import { V1Hero } from './v1/hero';
import { V2Hero } from './v2/hero';
import { V3Hero } from './v3/hero';
import { V4Hero } from './v4/hero';
import { V5Hero } from './v5/hero';
import { V6Hero } from './v6/hero';

const HEROES = [V1Hero, V2Hero, V3Hero, V4Hero, V5Hero, V6Hero] as const;

/** The landing opener for the active variant. Renders nothing for the current design. */
export function RedesignLandingHero() {
  const uiv = useUiv();
  const c = useRedesignContent();
  const Hero = HEROES[uiv - 1];
  if (!Hero || !c) return null;
  return (
    <div className="rd-landing-hero" {...analyticsPlacement('landing_hero')}>
      <Hero c={c} />
    </div>
  );
}
