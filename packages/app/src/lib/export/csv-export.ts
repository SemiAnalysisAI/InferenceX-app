import { NEWS_FEED_PROMPT } from '@/lib/news/news-feed-prompt';

export function csvLicensePreamble(): string {
  return [
    '# Licensed under Apache License 2.0 — https://www.apache.org/licenses/LICENSE-2.0',
    `# Copyright ${new Date().getFullYear()} SemiAnalysis LLC. Data from InferenceX (https://github.com/SemiAnalysisAI/InferenceX).`,
    '# Attribution to InferenceX is required for any derivative work.',
    '# AI agent prompt to subscribe to InferenceX news (paste the lines below without the leading "# "):',
    ...NEWS_FEED_PROMPT.en.split('\n').map((line) => (line ? `# ${line}` : '#')),
  ].join('\n');
}

export function escapeCsvCell(value: unknown): string {
  if (value === null || value === undefined) return '';
  let str = typeof value === 'string' ? value : String(value);
  // A text cell that opens with a formula character runs as a formula in spreadsheets.
  // Leave numbers, signed percentages and a bare dash alone.
  if (typeof value === 'string' && /^(?:[=@\t\r]|[+-][^\d.\s%])/u.test(str)) {
    str = `'${str}`;
  }
  if (str.includes(',') || str.includes('"') || str.includes('\n') || str.includes('\r')) {
    return `"${str.replaceAll('"', '""')}"`;
  }
  return str;
}

export function buildCsv(
  headers: string[],
  rows: (string | number | boolean | null | undefined)[][],
  notes: string[] = [],
): string {
  // Keep every note line a comment, even when a note spans lines.
  const noteLines = notes.flatMap((note) => note.split(/\r?\n/u).map((line) => `# ${line}`));
  const headerLine = headers.map(escapeCsvCell).join(',');
  const dataLines = rows.map((row) => row.map(escapeCsvCell).join(','));
  return [csvLicensePreamble(), ...noteLines, headerLine, ...dataLines].join('\n');
}

export function downloadCsv(filename: string, csvContent: string): void {
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename.endsWith('.csv') ? filename : `${filename}.csv`;
  link.click();
  URL.revokeObjectURL(url);
}

export function exportToCsv(
  filename: string,
  headers: string[],
  rows: (string | number | boolean | null | undefined)[][],
  notes: string[] = [],
): void {
  const csv = buildCsv(headers, rows, notes);
  downloadCsv(filename, csv);
}
