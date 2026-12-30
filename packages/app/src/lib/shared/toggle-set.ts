export function setsEqual<T>(a: Set<T>, b: Set<T>): boolean {
  if (a.size !== b.size) return false;
  for (const value of a) {
    if (!b.has(value)) return false;
  }
  return true;
}

export function computeToggle(prev: Set<string>, item: string, allItems: Set<string>): Set<string> {
  if (prev.has(item)) {
    if (prev.size <= 1) return new Set(allItems);
    return new Set([item]);
  }
  return new Set([...prev, item]);
}

export function computeLegendSelection(
  active: Set<string>,
  item: string,
  all: Set<string>,
  hide = false,
): Set<string> {
  if (!all.has(item)) return active;
  if (!hide) return computeToggle(active, item, all);
  if (active.size <= 1 || !active.has(item)) return active;
  const next = new Set(active);
  next.delete(item);
  return next;
}

export function computeHiddenToggle(
  keys: readonly string[],
  hidden: ReadonlySet<string>,
  id: string,
  hide = false,
): Set<string> {
  const all = new Set(keys);
  const active = new Set(keys.filter((key) => !hidden.has(key)));
  if (active.size === 0) return new Set();
  if (!all.has(id)) return new Set(hidden);
  const visible = computeLegendSelection(active, id, all, hide);
  return new Set(keys.filter((key) => !visible.has(key)));
}
