# Architecture Decisions

## Not yet enforced

- The overview cube and any `shareDecodedResult` value are shared across requests and must not be mutated; nothing freezes them.
- No lint keeps `useSearchParams()` out of the overview tree.
