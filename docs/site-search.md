# Site Search

The header magnifying glass (also `Cmd/Ctrl+K` or `/`) opens a client-only search over the
site's pages. There is no search backend or API route; the index is a static file built with the
site.

## How results are produced

1. **Build-time index.** After `next build`, `scripts/build-site-search-index.ts` reads the
   prerendered HTML of every page in the corpus (primary dashboard tabs, core pages and the
   `/llms.txt` pages), splits it into heading-delimited sections with the same `extract.ts` rules
   the browser uses, and writes `public/site-search/en.json` and `public/site-search/zh.json`.
   Pages without prerendered HTML, or over 2.5 MB of HTML, keep their llms.txt title and summary
   as a `seed` doc. Redirects in the routes manifest are followed so results link to the final
   path. If fewer than half the pages have prerendered HTML, no file is written and the browser
   uses the fallback below. The files are gitignored build output.
2. **Live page.** When the dialog opens, the page on screen is split into sections from the live
   DOM. It replaces that page's build-time copy, so revalidated pages show current text.
3. **Fallback.** If the index file is missing or has another `version` or `locale` (for example
   in `next dev`, which does not run the build step), search seeds from `/llms.txt` and fetches
   pages one by one while the dialog stays open, parsing each with an inert `DOMParser` during
   idle time. Pages whose seed metadata matches the current query are fetched first.

The index is in memory for the tab's lifetime, one per locale. Pages are listed by their English
path, which always exists. The `/zh` index uses the `/zh` sibling when it was prerendered;
`hasZhSibling` is a route-family check, so untranslated members such as some blog posts fall back
to the English page instead of linking a 404.

## Ranking

`src/lib/site-search/search-index.ts` is a small lexical BM25F index, and concept groups in
`concepts.ts` give it semantic reach. We chose this over an in-browser embedding model because a
small sentence-embedding model plus its WASM runtime is tens of megabytes, which conflicts with
the performance budget. If we revisit, load it only after the user opts in, and rerank the
lexical top results rather than embedding every section.

## Performance and SEO guarantees

- The header ships only the button and a keydown listener. The dialog, index and extractor are
  a separate chunk, loaded on first open and warmed on hover or focus.
  `site-search-imports.test.ts` guards this.
- Nothing is fetched until the user shows intent. Hovering or focusing the search button loads
  the dialog chunk and the locale's index file (skipped when Data Saver is on); opening search
  loads them if they are not loaded yet. Visitors who never reach for search download neither.
- The fallback crawl pauses (in-flight requests abort) when the dialog closes, stops at 160
  pages, and is disabled when Data Saver is on.
- Crawled HTML is parsed into an inert document: no scripts run, no subresources load, no
  analytics fire.
- The server-rendered HTML gains one `<button>` with an `aria-label`. No links, routes, or
  metadata change, and no `SearchAction` structured data is emitted, because there is no
  search results URL to point crawlers at.

## Extraction rules

`extract.ts` skips page chrome, controls, charts and anything marked `data-site-search-ignore`,
and anchors results to heading `id`s (or an enclosing `section[id]`). Give new long-form
headings stable `id`s so results can deep-link to them.

## API coverage exclusion

Site search is presentation-only navigation over already public page text. It adds no data
selector, filter, unit, or calculation, so it has no `/api/v1/views` or
`@semianalysisai/inferencex-skills` counterpart.
