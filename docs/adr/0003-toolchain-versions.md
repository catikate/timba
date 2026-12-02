# 0003: Toolchain versions

Date: 2026-12-02. Status: accepted.

## Context
The newest releases of some tools do not work together yet.

## Decision
- Node 24 LTS (`.nvmrc`; at least 24.16, required by `eslint-plugin-astro`).
- TypeScript 6.0, not 7: `typescript-eslint` and `@astrojs/check` do not accept 7.
- Vitest 5, required by `@amiceli/vitest-cucumber` 8.
- `@cloudflare/vitest-plugin` for tests in the Workers runtime. It is the new name of the deprecated
  `@cloudflare/vitest-pool-workers`.

## Consequences
TypeScript is held back one major version. `npm audit` reports a high severity `ws` advisory through
`miniflare` (used by `wrangler` and the Vitest plugin). These are development tools and
`npm audit --omit=dev` is clean. Recheck when updating `wrangler`.

## How to reverse
Raise TypeScript when both packages declare support for 7, then run all gates.
