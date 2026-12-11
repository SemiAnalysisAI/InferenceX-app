import type { TopologyStrings } from './strings';
import type { LinkClass } from './structure';
import type { ColorMode, Selection } from './view-model';

/** What the pointer or the keyboard cursor is on in the scene. */
export type SceneTarget =
  | { kind: 'core'; core: number }
  | { kind: 'chip'; chip: number }
  | { kind: 'link'; id: string };

/** What the 3D model and the 2D schematic both take, so either can stand in for the other. */
export interface SceneProps {
  t: TopologyStrings;
  colorMode: ColorMode;
  /** Link classes the legend has switched off. */
  hidden: ReadonlySet<LinkClass>;
  selection: Selection | null;
  /** A pair hovered in a heatmap, raised in the scene. */
  externalHover: Selection | null;
  /** A click on a mark, or on empty space (`null`). */
  onPick: (target: SceneTarget | null) => void;
  /** The mark under the pointer and where it is, in pixels from the scene's top-left corner. */
  onHover: (target: SceneTarget | null, position: { x: number; y: number } | null) => void;
}

export const sameTarget = (a: SceneTarget | null, b: SceneTarget | null) =>
  a === b ||
  (a !== null &&
    b !== null &&
    a.kind === b.kind &&
    (a.kind === 'core'
      ? a.core === (b as typeof a).core
      : a.kind === 'chip'
        ? a.chip === (b as typeof a).chip
        : a.id === (b as typeof a).id));
