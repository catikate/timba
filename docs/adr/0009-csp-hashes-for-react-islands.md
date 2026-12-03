# 0009: Allow the room's inline code by hash

Date: 2026-12-03. Status: accepted (owner decision: the safest option). To be implemented in phase 2.

## Context
React itself ships as same-origin files, which `script-src 'self'` allows. Astro also writes inline code into
a page with a React island to start it: two scripts and one style block. The CSP in `public/_headers`
blocks them.

## Decision
List the SHA-256 hash of each inline script and style in the CSP. Never use `'unsafe-inline'` or
`'unsafe-eval'`. A test recalculates the hashes from the built pages and fails if the policy does not match.

## Consequences
Injected inline code stays blocked. An Astro or React integration update can change the inline code; the test
then fails in CI and the new hashes must be reviewed before they are accepted.

## How to reverse
Remove the hashes from `public/_headers`. A different way of starting the room would need a new ADR.
