'use client';

import type { ReactNode } from 'react';

import type { UiVariantId } from '@/lib/redesign/variants';

import { VariantPicker } from './shared/variant-picker';
import { ObsidianShell } from './v1/obsidian-shell';
import { EditorialShell } from './v2/editorial-shell';
import { TerminalShell } from './v3/terminal-shell';
import { BentoShell } from './v4/bento-shell';
import { WorkspaceShell } from './v5/workspace-shell';
import { BlueprintShell } from './v6/blueprint-shell';
import { EmeraldShell } from './v7/emerald-shell';
import { PrismShell } from './v8/prism-shell';

const SHELLS = {
  '1': ObsidianShell,
  '2': EditorialShell,
  '3': TerminalShell,
  '4': BentoShell,
  '5': WorkspaceShell,
  '6': BlueprintShell,
  '7': EmeraldShell,
  '8': PrismShell,
} as const;

export function RedesignAppShell({
  variant,
  children,
}: {
  variant: UiVariantId;
  children: ReactNode;
}) {
  const Shell = SHELLS[variant];
  return (
    <>
      <Shell>{children}</Shell>
      <VariantPicker variant={variant} />
    </>
  );
}
