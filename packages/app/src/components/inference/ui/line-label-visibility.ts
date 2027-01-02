export interface LabelAttrs {
  hwKey?: string;
  lineKey?: string;
  precision?: string;
  visible?: string;
  focusLabel?: string;
}

const renderKept = (attrs: LabelAttrs): boolean => attrs.visible !== '0';

export const labelOpacityForHover = (attrs: LabelAttrs, hoveredHwKey: string): 0 | 1 => {
  if (!attrs.hwKey) return 0;
  if (!renderKept(attrs) && attrs.focusLabel !== '1') return 0;
  return attrs.hwKey === hoveredHwKey ? 1 : 0;
};

export const labelOpacityForActiveState = (
  attrs: LabelAttrs,
  activeHwTypes: ReadonlySet<string>,
  selectedPrecisions: readonly string[],
  activeOverlayHwTypes?: ReadonlySet<string>,
): 0 | 1 => {
  const { hwKey, precision } = attrs;
  if (!hwKey || !renderKept(attrs)) return 0;
  const isOverlay = attrs.lineKey?.startsWith('overlay-') ?? false;
  const active = isOverlay && activeOverlayHwTypes ? activeOverlayHwTypes : activeHwTypes;
  return active.has(hwKey) && (!precision || selectedPrecisions.includes(precision)) ? 1 : 0;
};
