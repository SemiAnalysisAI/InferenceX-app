import type { GlossaryEntry } from './glossary';

export function glossarySearchText(entry: GlossaryEntry, categoryLabel: string): string {
  return [
    entry.term,
    entry.abbreviation,
    ...(entry.aliases ?? []),
    categoryLabel,
    entry.plainEnglish,
    entry.definition,
  ]
    .filter(Boolean)
    .join(' ')
    .toLocaleLowerCase();
}

export function matchesGlossaryEntry(
  entry: Pick<GlossaryEntry, 'term' | 'category'> & { searchText: string },
  query: string,
  category: string | null,
  letter: string | null,
): boolean {
  return (
    (!query || entry.searchText.includes(query)) &&
    (!category || entry.category === category) &&
    (!letter || entry.term.toLocaleUpperCase().startsWith(letter))
  );
}
