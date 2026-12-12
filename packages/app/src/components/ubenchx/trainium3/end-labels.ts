/**
 * Where the direct labels at the right ends of a chart's series sit. No React and no DOM.
 */

export interface Trainium3LabelAnchor {
  key: string;
  /** The x pixel the label ends at. Labels that end at the same pixel are in one column. */
  right: number;
  /** The y pixel of the label's baseline as its series asks for it; y grows downwards. */
  y: number;
}

/**
 * The baseline of every label, by key. Labels in one column that would run into each other are
 * moved apart upwards: from the lowest on screen, each sits at least one line above the label
 * under it. A label that has room keeps the place its series asks for. With `top`, the y pixel
 * of the plot's upper edge, a column whose highest label would rise above the plot moves down as
 * a whole until that label's line starts at the edge.
 */
export function stackTrainium3Labels(
  labels: readonly Trainium3LabelAnchor[],
  lineHeight: number,
  top = Number.NEGATIVE_INFINITY,
): Map<string, number> {
  const columns = new Map<number, Trainium3LabelAnchor[]>();
  for (const label of labels) {
    const column = Math.round(label.right);
    columns.set(column, [...(columns.get(column) ?? []), label]);
  }
  const placed = new Map<string, number>();
  for (const column of columns.values()) {
    let below = Number.POSITIVE_INFINITY;
    for (const label of column.toSorted((a, b) => b.y - a.y || a.key.localeCompare(b.key))) {
      const y = Math.min(label.y, below - lineHeight);
      placed.set(label.key, y);
      below = y;
    }
    // `below` is now the baseline of the column's highest label.
    const over = top + lineHeight - below;
    if (over > 0) for (const label of column) placed.set(label.key, placed.get(label.key)! + over);
  }
  return placed;
}
