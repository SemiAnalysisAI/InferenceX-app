const compact = (text: string) => text.toLowerCase().replaceAll(/[^\p{L}\p{N}]+/gu, '');

/**
 * Every word of the query has to appear in one of the values. Order, spacing and punctuation do
 * not matter in text. Numbers match by their digits, with or without thousands separators.
 */
export function matchesSearch(values: readonly (string | number)[], query: string): boolean {
  return query
    .trim()
    .split(/\s+/u)
    .every((word) => {
      const text = compact(word);
      const digits = word.replaceAll(',', '');
      return values.some((value) =>
        typeof value === 'number' ? String(value).includes(digits) : compact(value).includes(text),
      );
    });
}
