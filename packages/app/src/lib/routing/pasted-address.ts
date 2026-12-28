/** An address without the text stuck to its end, such as the `)` of a Markdown link or a sentence. */
export function withoutPastedText(pathname: string): string {
  const { path } = /^\/*(?<path>[\w./-]*)/u.exec(pathname)!.groups!;
  return `/${path.replace(/[./-]+$/u, '')}`;
}
