# AGENTS.md: rules for any coding agent working on TIMBA

This file is the harness. Read it before every task. `CLAUDE.md` must contain only `@AGENTS.md` plus
tool-specific notes, so every agent follows one set of rules.

## Source of truth
Specs in `docs/` are the contract. Order: `docs/games/*.md` and `docs/protocol.md` > `docs/architecture.md`
> `docs/frontend.md` > `design/*.html`. If code and spec disagree, stop and report; do not pick silently.

## Loop for every task (spec-driven, test-first)
1. Restate the task in two sentences and list the spec sections it touches.
2. Write or extend the tests first (Gherkin scenario for a rule, Vitest for logic, contract test for HTTP).
   Run them and confirm they fail for the right reason.
3. Implement the smallest change that makes them pass.
4. Run the gates below. All green, or say exactly which one is red and why.
5. Update the spec if behaviour changed, and add an entry to `docs/ai-log.md`.
6. Stop. One task per change; no drive-by refactors.

Work on a branch and open a pull request. Never push to `main`; the owner merges.

## Gates (must pass before saying "done")
`npm run typecheck` · `npm run lint` · `npm test` (unit, Gherkin, contract, room) · `npm run build` · `npm run budget`
(bundle sizes) · `npm run e2e` when UI or protocol changed. Commands are defined in phase 0; do not invent others.
After a deploy, also run `npm run smoke -- <url>`. Use the Node version in `.nvmrc`.

## Stop and ask a human when
- A rule of a game is ambiguous or the spec is silent (truco especially: house rules vary by region).
- The change touches security or privacy: hidden cards, the Garabato word list, tokens, Origin checks, limits.
- The task needs a new dependency, a paid service, a deploy, or anything outside the Cloudflare free plan.
- A test must be weakened, skipped or deleted to go green.
- You are about to make an assumption that changes behaviour a player would notice.
Write the assumption in the task summary and in `docs/adr/` if it is lasting. Never hide it in code.

## Hard rules
- TypeScript strict. No `any` without a comment saying why. Validate every inbound message and HTTP body with zod.
- Server authoritative. Clients never receive other players' hidden state (cards, the word).
- `shared/rules` is pure: no platform APIs, no `Date.now()`, no `Math.random()`; take a seeded `Ctx`.
- Do not commit secrets. Do not read `.dev.vars`. Do not run `wrangler deploy` unless asked.
- UI copy: Rioplatense Spanish (voseo). Code, comments, commits and docs: English.
- No explicit content, no real brands, no scanned or copied magazine material.

## Reviewing AI-generated code (including yours)
Before handing back a diff, check it against `docs/engineering.md` section "Review checklist" and report
anything you could not verify. Say "not verified" rather than implying it works.
