# Testing

## What a test must do

- A behavior change ships a test that fails without it, at the cheapest layer that reproduces it: a unit test beside the source for logic, a Cypress component test for component-local UI, a Cypress E2E test for routing and cross-component flows.
- A regression test reproduces the bug with the input that triggered it.
- Assert a specific value a user or caller can observe. A test that restates its fixture, or only checks that something is visible, catches nothing.
- Server-cache performance tests assert source-reader call counts for repeated identical inputs, never elapsed time: CI scheduling makes wall-clock thresholds flaky.
- `bun run test:e2e` is the local smoke suite and needs a running dev server; CI runs the full suite.

## Not yet enforced

- No inline Cypress `{ timeout: N }`; use `defaultCommandTimeout` in `cypress.config.ts`.
- Unit tests sit beside their source; `__tests__/` folders in `agentic-workload-explorer` and `inference` break this today.
- No easter-egg test files beyond the two isolation checks, which stay: `packages/app/src/lib/optional-theme-imports.test.ts` and `packages/app/cypress/e2e/optional-theme-isolation.cy.ts`.
