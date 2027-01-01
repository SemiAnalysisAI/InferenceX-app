'use client';

import { ChevronDown, ChevronRight, RotateCcw, Undo2 } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { LabelWithTooltip } from '@/components/ui/label-with-tooltip';
import { Switch } from '@/components/ui/switch';
import { track } from '@/lib/analytics/analytics';

import { Trn3Select } from '../Trn3Select';
import type { TopologyStrings } from './strings';
import { TopologyPanel } from './TopologyPanel';
import {
  COLOR_MODES,
  SHOW_MODES,
  type ColorMode,
  type Selection,
  type ShowMode,
  type ViewMode,
} from './view-model';

const TEST = 'topology';
const ID = 'trainium3-topology';
const VIEWS: readonly ViewMode[] = ['3d', '2d'];

export interface TopologyMenuProps {
  t: TopologyStrings;
  colorMode: ColorMode;
  onColorMode: (mode: ColorMode) => void;
  showMode: ShowMode;
  onShowMode: (mode: Exclude<ShowMode, 'custom'>) => void;
  view: ViewMode;
  onView: (view: ViewMode) => void;
  /** The 3D model is mounted, so the camera controls have something to act on. */
  modelMounted: boolean;
  reducedMotion: boolean;
  autoRotate: boolean;
  onAutoRotate: (enabled: boolean) => void;
  zoomToSelection: boolean;
  onZoomToSelection: (enabled: boolean) => void;
  /** How many views the camera can return through. */
  views: number;
  onReturn: () => void;
  onReset: () => void;
  /** The settings are folded away when a selection opened the menu, to leave room for its details. */
  settingsOpen: boolean;
  onSettingsOpen: (open: boolean) => void;
  selection: Selection | null;
  onSelect: (selection: Selection | null) => void;
}

/**
 * The menu of the scene: how it is drawn, where the camera is, and the details of the selection.
 * It lies over the left of the scene on a wide screen and under it on a narrow one, and opens by
 * itself when something is selected.
 */
export function TopologyMenu({
  t,
  colorMode,
  onColorMode,
  showMode,
  onShowMode,
  view,
  onView,
  modelMounted,
  reducedMotion,
  autoRotate,
  onAutoRotate,
  zoomToSelection,
  onZoomToSelection,
  views,
  onReturn,
  onReset,
  settingsOpen,
  onSettingsOpen,
  selection,
  onSelect,
}: TopologyMenuProps) {
  const showOptions: ShowMode[] =
    showMode === 'custom' ? [...SHOW_MODES, 'custom'] : [...SHOW_MODES];
  const toggles = [
    {
      id: `${ID}-zoom-to-selection`,
      label: t.zoomToSelection,
      tooltip: t.zoomToSelectionTooltip,
      checked: zoomToSelection && modelMounted,
      disabled: !modelMounted,
      control: 'zoom_to_selection',
      onChange: onZoomToSelection,
    },
    {
      id: `${ID}-auto-rotate`,
      label: t.autoRotate,
      tooltip: t.autoRotateTooltip,
      checked: autoRotate && modelMounted && !reducedMotion,
      disabled: !modelMounted || reducedMotion,
      control: 'auto_rotate',
      onChange: onAutoRotate,
    },
  ];
  const Chevron = settingsOpen ? ChevronDown : ChevronRight;
  return (
    <div
      id={`${ID}-menu`}
      className="no-export flex flex-col gap-3 overflow-y-auto border-t border-border/60 bg-card p-3 text-card-foreground lg:absolute lg:bottom-3 lg:left-3 lg:top-14 lg:w-[21rem] lg:rounded-lg lg:border"
      data-testid={`${ID}-menu`}
    >
      {/* The camera buttons stay at the top of the menu however far its contents are scrolled. */}
      <div className="sticky top-0 z-10 -mx-3 -mt-3 flex shrink-0 flex-wrap gap-2 bg-card px-3 pb-1 pt-3">
        <Button
          type="button"
          variant="outline"
          size="xs"
          data-testid={`${ID}-return-view`}
          title={t.returnViewTooltip}
          disabled={!modelMounted || views === 0}
          onClick={() => {
            onReturn();
            track('ubenchx_view_returned', { test: TEST });
          }}
        >
          <Undo2 />
          {t.returnView}
        </Button>
        <Button
          type="button"
          variant="outline"
          size="xs"
          data-testid={`${ID}-reset-view`}
          disabled={!modelMounted}
          onClick={() => {
            onReset();
            track('ubenchx_view_reset', { test: TEST });
          }}
        >
          <RotateCcw />
          {t.resetView}
        </Button>
      </div>
      <section className="shrink-0 border-y border-border">
        <h3>
          <button
            type="button"
            className="flex min-h-11 w-full items-center gap-1.5 rounded-lg py-2 text-left text-sm font-semibold outline-none focus-visible:ring-2 focus-visible:ring-ring md:min-h-9"
            aria-expanded={settingsOpen}
            aria-controls={`${ID}-menu-settings`}
            data-testid={`${ID}-menu-settings-toggle`}
            onClick={() => {
              onSettingsOpen(!settingsOpen);
              track('ubenchx_topology_settings_toggled', { test: TEST, enabled: !settingsOpen });
            }}
          >
            <Chevron className="size-4 shrink-0" aria-hidden="true" />
            {t.menuSettings}
          </button>
        </h3>
        {settingsOpen && (
          <div id={`${ID}-menu-settings`} className="space-y-3 pb-3">
            <div className="grid min-w-0 gap-3 sm:grid-cols-3 lg:grid-cols-1">
              <Trn3Select
                id={`${ID}-color`}
                label={t.colorBy}
                tooltip={t.colorByTooltip}
                value={colorMode}
                options={COLOR_MODES.map((value) => ({ value, label: t.colorModes[value] }))}
                onChange={onColorMode}
                test={TEST}
                control="color_by"
              />
              <Trn3Select
                id={`${ID}-show`}
                label={t.show}
                tooltip={t.showTooltip}
                value={showMode}
                options={showOptions.map((value) => ({ value, label: t.showModes[value] }))}
                onChange={(value) => {
                  if (value !== 'custom') onShowMode(value);
                }}
                test={TEST}
                control="show_links"
              />
              <Trn3Select
                id={`${ID}-view`}
                label={t.view}
                tooltip={t.viewTooltip}
                value={view}
                options={VIEWS.map((value) => ({ value, label: t.views[value] }))}
                onChange={onView}
                test={TEST}
                control="view"
              />
            </div>
            <div className="flex flex-wrap gap-x-6 gap-y-2">
              {toggles.map((toggle) => (
                <div key={toggle.id} className="flex min-h-11 items-center gap-2 md:min-h-8">
                  <Switch
                    id={toggle.id}
                    data-testid={toggle.id}
                    checked={toggle.checked}
                    disabled={toggle.disabled}
                    onCheckedChange={(enabled) => {
                      toggle.onChange(enabled);
                      track('ubenchx_control_changed', {
                        test: TEST,
                        control: toggle.control,
                        enabled,
                      });
                    }}
                  />
                  <LabelWithTooltip
                    htmlFor={toggle.id}
                    label={toggle.label}
                    tooltip={toggle.tooltip}
                  />
                </div>
              ))}
            </div>
          </div>
        )}
      </section>
      <TopologyPanel t={t} selection={selection} onSelect={onSelect} />
    </div>
  );
}
