import type { Locale } from '@/lib/i18n/i18n';
import type { UiVariantId } from '@/lib/redesign/variants';

import { ObsidianLanding } from './v1/obsidian-landing';
import { EditorialLanding } from './v2/editorial-landing';
import { TerminalLanding } from './v3/terminal-landing';
import { BentoLanding } from './v4/bento-landing';
import { WorkspaceLanding } from './v5/workspace-landing';
import { BlueprintLanding } from './v6/blueprint-landing';
import { EmeraldLanding } from './v7/emerald-landing';
import { PrismLanding } from './v8/prism-landing';

const LANDINGS = {
  '1': ObsidianLanding,
  '2': EditorialLanding,
  '3': TerminalLanding,
  '4': BentoLanding,
  '5': WorkspaceLanding,
  '6': BlueprintLanding,
  '7': EmeraldLanding,
  '8': PrismLanding,
} as const;

export function RedesignLanding({ variant, locale }: { variant: UiVariantId; locale: Locale }) {
  const Landing = LANDINGS[variant];
  return <Landing locale={locale} />;
}
