# Site Search

- Ranking is a lexical BM25F index with concept groups, not an in-browser embedding model, because an embedding model plus its WASM runtime is tens of megabytes. If revisited, load it only after the user opts in and rerank the lexical top results.
- There is no `SearchAction` structured data, because there is no results URL.
- Give long-form headings in hand-written pages stable `id`s so results can deep-link to them.
