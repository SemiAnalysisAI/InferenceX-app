# Architecture Decisions

## Caching decisions

- React Query runs with infinite `staleTime` and `gcTime` and no refetch on window focus: data changes only when CI ingests results, and a refetch rebuilds the charts and loses the user's zoom.
- The compare `opengraph-image` routes return `[]` from `generateStaticParams` and render on first request; prerendering them cost about 2,000 PNG renders per production build.
- Compare caches one row set per model and GPU pair and recomputes the table transform per request. Do not wrap a selector cache around that pair cache; it would bypass Next.js incremental caching.

## Not yet enforced

- The overview cube and any `shareDecodedResult` value are shared across requests and must not be mutated; nothing freezes them.
- No lint keeps `useSearchParams()` out of the overview tree.
