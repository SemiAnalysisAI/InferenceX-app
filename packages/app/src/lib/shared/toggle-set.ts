export function computeToggle(prev: Set<string>, item: string, allItems: Set<string>): Set<string> {
  if (prev.has(item)) {
    if (prev.size <= 1) return allItems;
    return new Set([item]);
  }
  return new Set([...prev, item]);
}

/** Legend names isolate/restore; the separate Hide action must leave one series visible. */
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
  if (hide && active.size > 1) active.delete(id);
  const visible = hide ? active : computeToggle(active, id, all);
  return new Set(keys.filter((key) => !visible.has(key)));
}
