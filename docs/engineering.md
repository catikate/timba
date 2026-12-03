# Engineering practices

TIMBA is also a portfolio piece about how software is built with AI agents. This file says how work is
specified, delegated, verified and shipped, so the repository itself shows the process.

## 1. Spec-driven workflow
- Behaviour lives in `docs/` first, code second. A change to behaviour is a change to a spec, in the same commit.
- Each game rule is a Gherkin scenario in `docs/games/<game>.feature`, written before the engine code
  (example below). Scenarios are executable: a runner compatible with Vitest executes them against `shared/rules`.
  Check current options when setting up (for example vitest-cucumber).
- The HTTP contract is `docs/openapi.yaml`; the WebSocket contract is `docs/protocol.md` plus the zod schemas in
  `shared/protocol.ts`. Contract tests fail if a response drifts from the schema.
- Defaults chosen under uncertainty are listed in `docs/plan.md` and, once implemented, recorded as short ADRs in
  `docs/adr/NNNN-title.md` (context, decision, consequences, how to reverse it).

```gherkin
Feature: Envido
  Scenario: Falta envido is what the leader needs to reach the target
    Given a 1 vs 1 match to 30 where the leader has 24 points
    When the opponent calls "falta envido" and it is accepted
    Then the winner scores 6 points
```

## 2. Test strategy (TDD, then BDD for rules)
| Level | Tool | What it proves |
|---|---|---|
| Unit | Vitest | pure functions in `shared/rules` with seeded `Ctx` (deterministic shuffles) |
| Behaviour | Gherkin + Vitest | every rule and edge case in `docs/games/*.md` |
| Property | fast-check | invariants: no illegal action changes state; scores never decrease; chess never leaves the king in check |
| Simulation | Node script | bots play thousands of seeded truco, chess and sudoku games; the engine never throws or stalls |
| Contract | Vitest | HTTP responses match `openapi.yaml` and zod; invalid input gets 400, never 500 |
| Room | Vitest in the Workers runtime | join, reconnect, alarm expiry, hibernation reload, rate limits |
| End to end | Playwright | two to four browser contexts create, join, chat and finish a match |
| Post-deploy smoke | Node script | creates a room on the live URL, joins over WebSocket, sends chat, checks headers |
Rule: a bug fix starts with a failing test that reproduces it.

## 3. Using AI agents well
Delegating (task breakdown):
- One task = one behaviour change, small enough to review in one sitting, with an explicit acceptance test.
- Context given to the agent: `AGENTS.md`, the spec sections touched, the files to change, what not to touch.
- Phase order in `docs/plan.md` is the first-level breakdown; each phase is split into tasks recorded in `docs/ai-log.md`.

Evaluating results:
- Never accept "done" without the gates in `AGENTS.md` run and pasted.
- Compare the diff with the spec, not only with the tests: a green suite proves only what it covers.
- Read the tests the agent wrote: do they fail without the change? Do they assert behaviour or just mirror the code?

Where human judgment is required (decided by the owner, not the agent):
- Interpreting ambiguous game rules and regional house rules.
- Anything security or privacy related (hidden state, tokens, limits, moderation policy).
- Tone and copy, accessibility trade-offs, new dependencies, deploys, anything that costs money.
`docs/ai-log.md` records, per task, what was delegated, what was wrong, and what the human decided.

## 4. Review checklist (human and AI code)
- Does it match the spec? Is the spec updated if not?
- Is every external input validated (zod) and every failure path tested?
- Could a client learn hidden state? Search the payload, not just the types.
- Determinism: no `Date.now()` or `Math.random()` in `shared/rules`.
- Concurrency: two simultaneous actions on the same `rev`; reconnect during an action; alarm firing mid-request.
- Errors: stable codes, no stack traces to clients, nothing sensitive in logs.
- Accessibility: keyboard, names, contrast, `aria-live`, reduced motion.
- Size: bundle budgets in `docs/frontend.md` still hold.
- Are there tests that were weakened, skipped or deleted? Why?
- Hallucination check for AI output: do the imported packages and APIs exist in the installed versions?

## 5. Quality gates and CI
GitHub Actions on every push and pull request: install, typecheck, lint, tests (unit, Gherkin, contract, room),
build, bundle budget, Playwright. A merge to `main` runs the same gates and then deploys with Wrangler using a scoped
API token stored as a repository secret. Branch protection requires green gates, and changes reach `main`
only through pull requests (`adr/0004-pull-requests-and-branch-protection.md`).

## 6. From problem to production
- Definition of done includes: deployed, smoke test green on the live URL, and one real session played.
- Observability: structured one-line JSON logs per room event without personal data (no chat text, no tokens),
  viewed with Workers logs; check current free-plan limits.
- Operations notes in `README.md`: how to roll back (redeploy previous version), what the quotas are, what to do
  when the daily limit is reached, how moderation works and its gaps.
- Retrospective after phase 8: what the agents got wrong, what the process caught, what to change.

## 7. Backend and frontend stack
- Language: TypeScript everywhere, strict. Node (current LTS) runs the toolchain, tests, simulations and smoke
  scripts; the production runtime is Cloudflare Workers.
- Frontend: Astro. The lobby form is plain TypeScript; React is used only in the room app, as an island.
  The lobby ships almost no JavaScript.
- API: small REST surface plus WebSocket, documented in OpenAPI.
- Not used and why: AWS, NestJS and Next.js. The project is fixed to the Cloudflare free plan and a static-first
  frontend. The same engine in `shared/` could be hosted elsewhere; that is out of scope here.
