# 0008: Static pages, strict headers and inert lobby controls

Date: 2026-12-03. Status: accepted for phase 1.

## Context
Phase 1 ships the lobby and `/reglas` before rooms exist.

## Decision
- Astro builds `reglas.html` (`build.format: "file"`), so `/reglas` answers without a redirect.
- `public/_headers` sets a CSP starting at `default-src 'none'` with only same-origin sources. Styles are
  never inlined and assets are never turned into `data:` URLs.
- Lobby buttons and the entry coupon are visible but do nothing until phase 2. The coupon has no `<form>`
  and no field names, so what is typed cannot be sent.

## Consequences
- A React island page has inline scripts and an inline style that this CSP blocks. Phase 2 must add their
  hashes before `/sala` works. This is a security change that needs the owner's approval.
- `_headers` does not apply to responses built by the Worker. Phase 2 sets headers on API responses in code.
- A visitor to a phase 1 deploy sees buttons that do nothing.

## How to reverse
Edit `public/_headers` and the Astro `build` options. The inert controls are replaced in phase 2.
